import assert from "node:assert/strict"
import {readFileSync,writeFileSync,rmSync,mkdirSync,readdirSync,realpathSync,renameSync} from "node:fs"
import {join,dirname,basename} from "node:path"

// Copy the consumers verbatim except for the indicated producer seams
// and observations. Stop on source drift, including duplicate matches.
function transform(src,edits){
  for(const [old,replacement] of edits){
    assert.equal(src.split(old).length,2,old)
    src=src.replace(old,()=>replacement)
  }
  return src
}
function section(src,name){
  const start=src.indexOf("priv fn "+name+"(")
  assert(start>=0,name)
  return src.slice(start,src.indexOf("\n}",start)+2)
}
function source(){
  const play=readFileSync("src/play.blood","utf8"),direct=readFileSync("src/direct.blood","utf8")
  const parts=[readFileSync("tools/semantics/tags.blood","utf8")]
  const args=play.slice(play.indexOf("        let args = std.os.args()"),play.indexOf("        let dir = if engine"))
  assert(args.includes("Engine.Resident"))
  const conflict=play.match(/if args\.contains\("--stock"\) && args\.contains\("--direct"\)/)[0]
  parts.push(`priv fn container_args(fault:str) needs { std.sys.Env, std.sys.Stdio } {
${transform(args,[["let args = std.os.args()",`let args = std.os.args()
        if fault != "argv" { args.push("--direct") }
        if fault == "argv_both" { args.push("--stock") }
        let size = args.len()
        std.sys.Stdio.eprintln("argc:$size")`]])}
    ${conflict} { std.sys.Stdio.eprintln("conflict"); return }
    std.sys.Stdio.eprintln(if engine is .Resident { "resident" } else if engine is .Direct { "direct" } else { "stock" })
}`)
  parts.push(transform(section(play,"compiler_path"),[
    ["compiler_path()","tag_compiler(fault:str)"],
    ["needs {","needs { std.sys.Stdio,"],
    ["let bin =",`std.sys.Stdio.eprintln("home-present")\n        let bin =`],
    ['"$home/.blood/bin/blood"',`"$home/.blood/bin/blood"
        if fault == "find_compiler" { bin = "$bin alternative" }
        if fault == "find_compiler_missing" { bin = "$bin absent" }`],
    ['std.sys.Fs.exists(bin)','path_exists(bin,fault,fault == "compiler_stat")']
  ]))
  parts.push(transform(section(play,"sibling"),[
    ["sibling(name: str)","tag_sibling(name:str,fault:str)"],
    ["needs {","needs { std.sys.Stdio,"],
    ["let dir =",`std.sys.Stdio.eprintln("exe-present")\n    let dir =`],
    ["std.sys.Process.self_path()",`tag_exe(fault == "exe")`],
    ["let bin = std.path.join(dir,name)",`if fault == "find_parent" { dir = "$dir/alternate directory" }
    if fault == "find_parent_missing" { dir = "$dir/missing directory" }
    let bin = std.path.join(dir,name)
    if fault == "find_name" { bin = "$bin alternative" }
    if fault == "find_name_missing" { bin = "$bin absent" }`],
    ["std.sys.Fs.exists(bin)",`path_exists(bin,fault,fault == "sibling_stat")`]
  ]))
  const setup=play.slice(play.indexOf("        let td ="),play.indexOf("        let compiler = compiler_path()"))
  const select=play.match(/        let dir = if engine is .Resident .*td\.path\(\) }/)[0]
  parts.push(transform(section(play,"worker"),[
    ["worker(engine:Engine","path_worker(engine:Engine"],
    ["direct_turns(driver,dir,move rules,jobs,results)",'tag_turns(driver,dir,move rules,jobs,results,"directory")']
  ]))
  parts.push(`priv fn tag_directory(fault:str) needs { std.sys.Env, std.sys.Fs, std.sys.Process, std.sys.Stdio } fails { std.sys.IoError } {
${setup}
    let other = std.r#test.TempDir.with_prefix("alternate-directory-")?
    defer std.r#test.TempDir.close_quiet(move other)
    let engine = Engine.Direct
${select}
    if fault == "directory_other" { prepare_game(other)? }
    if fault != "directory_base" { dir = other.path() }
    if fault == "directory_missing" { dir = "$dir/absent" }
    else { std.sys.write_text(std.path.join(dir,"scenario"),"directory")? }
    let jobs = std.sync.Channel.new<TypedMsg>(1)
    let results = std.sync.Channel.new<Option<Snapshot>>(1)
    defer { std.sync.Channel.release(move jobs); std.sys.Stdio.eprintln("release:jobs") }
    defer { std.sync.Channel.release(move results); std.sys.Stdio.eprintln("release:results") }
    assert jobs.try_send(.New).is_ok()
    jobs.close()
    path_worker(engine,"","./peer",dir,jobs,results)
    if fault == "directory_missing" {
        assert !results.try_send(.None).is_ok()
    } else {
        let .Ok(.Some(s)) = results.try_recv() else { assert false; return }
        assert s.gun == 15 && s.x == 13 && s.y == 0
        assert !(std.sys.Fs.exists(std.path.join(if fault == "directory_base" { other.path() } else { td.path() },"main.blood"))?)
    }
}`)
  parts.push(`priv fn tag_prepare(fault:str) needs { std.sys.Env, std.sys.Fs, std.sys.Process, std.sys.Stdio } fails { std.sys.IoError } {
${transform(setup,[
  ['with_prefix("stellar-turns-")','with_prefix(if fault == "temp" { "bad/name" } else { "stellar-turns-" })'],
  ["defer std.r#test.TempDir.close_quiet(move td)",'defer { std.r#test.TempDir.close_quiet(move td); std.sys.Stdio.eprintln("removed") }']
])}
    std.sys.Stdio.eprintln("created")
    tag_copy(td,fault)?
}`)
  parts.push(transform(section(play,"prepare_game"),[
    ["prepare_game(td: std.r#test.TempDir)", "tag_copy(td:std.r#test.TempDir,fault:str)"],
    ["needs {","needs { std.sys.Stdio,"],
    ["let _ = std.sys.Fs.copy_file(std.path.join(rules,f),td.join(f)?",`let source = std.path.join(rules,f)
        if fault == "copy" && f == "game.blood" { source = std.path.join(rules,"absent") }
        if fault == "source_other" && f == "game.blood" { source = "$source alternative" }
        if fault == "source_missing" && f == "game.blood" { source = "$source absent" }
        if fault.starts_with("source_") && f == "game.blood" { std.sys.Stdio.eprintln("source:$source") }
        let _ = std.sys.Fs.copy_file(source,
            td.join(if fault == "join" && f == "game.blood" { "../escape" } else { f })?`],
    [")?\n    }",`)?
        let dst = std.sys.Fs.read_text(td.join(f)?) ?? { assert false; return }
        if fault.starts_with("source_") && f == "game.blood" { std.sys.write_text("work/copied.txt",dst)? }
        let src = std.sys.Fs.read_text(source) ?? { assert false; return }
        assert dst == src
        std.sys.Stdio.eprintln("copied:$f")
    }`]
  ]))
  parts.push(transform(section(direct,"launch_driver"),[
    ["launch_driver(driver: str, dir: str)","tag_launch(driver:str,dir:str,fault:str)"],
    ["needs {","needs { std.sys.Stdio,"],
    ["std.sys.spawn_io(cmd,std.sys.SpawnOptions.piped())?",`let options = std.sys.SpawnOptions.piped()
    if fault == "pipe_null" { options.stdin = .Null }
    std.sys.spawn_io(cmd,options)?`],
    ['std.path.join(dir,"main.blood")','std.path.join(dir,if fault == "launch_write" { "absent/main.blood" } else { "main.blood" })'],
    ["let cmd = std.sys.command(driver)",`std.sys.Stdio.eprintln("launch-written")
    let cmd = std.sys.command(if fault == "spawn" { "./absent" } else { driver })
    let extra = "extra argument with spaces and owned storage"
    if fault == "command_first" { std.sys.arg(mut cmd,extra) }`],
    ["std.sys.arg(mut cmd,dir)",`std.sys.arg(mut cmd,dir)
    if fault == "command_middle" { std.sys.arg(mut cmd,extra) }`],
    ['std.sys.arg(mut cmd,"--headers")',`std.sys.arg(mut cmd,"--headers")
    if fault == "command_last" { std.sys.arg(mut cmd,extra) }`]
  ]))
  parts.push(transform(section(direct,"request_type"),[
    ["request_type(mut child: std.sys.IoChild, dir: str, source: str)","tag_request(mut child:std.sys.IoChild,dir:str,source:str,fault:str)"],
    ["needs {","needs { std.sys.Stdio,"],
    ['std.path.join(dir,"main.blood")','std.path.join(dir,if fault == "request_write" { "absent/main.blood" } else { "main.blood" })'],
    ['child.write_all("check\\n")?',`std.sys.Stdio.eprintln("request-written")
    tag_write(mut child,fault == "stdin")?
    std.sys.Stdio.eprintln("sent")`],
    ["child.read_stdout_within(mut chunk,5_000_000_000-elapsed)",'tag_read(mut child,mut chunk,fault == "stdout",5_000_000_000-elapsed)'],
    ["let bytes = std.bytes.Bytes.with_capacity(16384)",`let bytes = receive_buffer(fault)
    if fault.starts_with("bytes") {
        let size = bytes.len()
        std.sys.Stdio.eprintln("buffer:$size")
    }`],
    ["let line = bytes.to_str()",`if fault.starts_with("bytes") {
            let size = bytes.len()
            std.sys.Stdio.eprintln("read:$size")
        }
        let line = bytes.to_str()`],
    ["return .Some(line",'std.sys.Stdio.eprintln("received"); return .Some(line']
  ]))
  parts.push(transform(section(direct,"direct_turns"),[
    ["direct_turns(driver:str","tag_turns(driver:str"],
    ["results:std.sync.Channel<Option<Snapshot>>)","results:std.sync.Channel<Option<Snapshot>>,fault:str)"],
    ["needs {","needs { std.sys.Stdio,"],
    ["launch_driver(driver,dir)","tag_launch(driver,dir,fault)"],
    ["defer std.sys.IoChild.abort(move child)",`let pid = child.pid()
    std.sys.Stdio.eprintln("pid:$pid")
    defer { std.sys.IoChild.abort(move child); std.sys.Stdio.eprintln("aborted") }
    if fault.starts_with("pipe_") {
        let hello = std.bytes.Bytes.with_capacity(8)
        let count = child.read_stdout_within(mut hello,5_000_000_000)?
        assert count == 1
        let kind = hello.to_str() ?? return false
        std.sys.Stdio.eprintln("peer:$kind")
    }`],
    ["    loop {",`    seed_cache(mut tape,fault)
    if fault.starts_with("cache") {
        let initial = tape.answers.len()
        std.sys.Stdio.eprintln("seed:$initial")
    }
    let index = 0u64
    defer {
        let state = tape.state.clone()
        let size = tape.answers.len()
        std.sys.Stdio.eprintln("final:$size:$state")
    }
    loop {`],
    ["let request = request_for(key)",`index += 1
        std.sys.Stdio.eprintln("job:$index")
        let request = request_for(if fault == "request" { TypedMsg.Quit } else { key })`],
    ["request_type(mut child,dir,source)","tag_response(mut child,dir,source,fault)"],
    ["let next = accept_answer(mut tape,request,line)",`let accepted = accept_answer(mut tape,request,line)
        let cached = tape.answers.get_cloned(source)
        if fault == "cache_last" || fault == "cache_full" {
            let sentinel = tape.answers.get_cloned("independent unused source number 0")
            if index == 1 && fault == "cache_last" { assert sentinel is .Some(value) && value == "owned synthetic response number 0" }
            else { assert sentinel is .None }
        }
        if accepted is .Some(_) { assert cached is .Some(value) && value == line }
        else if fault == "cache_bad" { assert cached is .Some(value) && value == "Receipt<broken>" }
        else { assert cached is .None }
        let next = if fault == "answer" && index == 1 {
            assert accepted is .Some(_)
            Option<Snapshot>.None
        } else { move accepted }
        let state = tape.state.clone()
        let size = tape.answers.len()
        let present = next is .Some(_)
        std.sys.Stdio.eprintln("reply:$present:$size:$state")`],
    ["if !results.try_send(move next).is_ok() { return true }",`let sent = results.try_send(move next)
        if !sent.is_ok() {
            let .Err(.Full { item }) = sent else { assert false; return false }
            let .Some(frame) = item else { assert false; return false }
            let gun = frame.gun
            let x = frame.x
            let y = frame.y
            std.sys.Stdio.eprintln("full:$gun:$x:$y")
            return true
        }`]
  ]))
  return parts.join("\n")
}

function observeContainers(dir){
  const targets=new Map([
    ["container_args",["A",/@blood\$std\.os\.args_.*\n  store .*?, ptr (%slot_\d+),/]],
    ["tag_launch",["C",/@blood\$std\.sys\.command\$.*?align 8 (%slot_\d+),/]],
    ["tag_request",["B",/@blood\$stellar_stellar\.receive_buffer\$.*?align 8 (%slot_\d+),/]],
    ["tag_turns",["T",/@blood\$stellar_stellar\.seed_cache\$\w+\(ptr (%slot_\d+),/]]
  ])
  for(const file of readdirSync(dir).filter(f=>f.endsWith(".ll"))){
    const path=join(dir,file),src=readFileSync(path,"utf8")
    const code=src.replace(/^define (?:hidden|internal).*stellar_stellar\.(tag_request|tag_launch|tag_turns|container_args)(?:_\w+)?\$\w+\(.*\n[\s\S]*?^}/gm,(body,name)=>{
      if(!/call .*@blood\$(?:std\.os\.args_|std\.sys\.command\$|stellar_stellar\.(?:receive_buffer|seed_cache)\$)/.test(body))return body
      const [letter,producer]=targets.get(name)
      const slot=body.match(producer)[1]
      const drop=new RegExp(`^  call void @__blood_drop_t_\\w+\\(ptr nonnull ${slot}\\)$`,"gm")
      assert(body.match(drop)?.length,name)
      targets.delete(name)
      return body.replace(drop,line=>`${line}\n  call i32 @putchar(i32 ${letter.charCodeAt(0)})`)
    })
    if(code!==src)writeFileSync(path,code+"\ndeclare i32 @putchar(i32)\n")
  }
  assert.equal(targets.size,0)
}
export function checkTags(cwd,blood,oracle){
  cwd=realpathSync(cwd)
  const path=f=>join(cwd,f)
  // The previous pipe scenario wrote a compiler query here. It is not
  // part of the audit package and Blood discovers sources recursively.
  rmSync(path("work/main.blood"),{force:true})
  writeFileSync(path("src/driver.blood"),source())
  const build=Bun.spawnSync([blood,"build","--db","tag-db","--emit","ir","-o","tag-ir"],{cwd,timeout:180000})
  rmSync(path("tag-db"),{recursive:true,force:true})
  assert.equal(build.exitCode,0,build.stderr.toString().slice(0,2400))
  const dir=path("tag-ir")
  observeContainers(dir)
  const script=readFileSync(join(dir,"bootstrap.sh"),"utf8").replace(".obj/*.o -lm",
    ".obj/*.o -lm -framework AppKit -framework Carbon -framework Metal -framework QuartzCore -framework CoreVideo -framework CoreText -framework CoreGraphics -framework IOSurface -framework ImageIO -framework UniformTypeIdentifiers")
  writeFileSync(join(dir,"link.sh"),script)
  const link=Bun.spawnSync(["sh","link.sh"],{cwd:dir,timeout:180000})
  assert.equal(link.exitCode,0,link.stderr.toString().slice(-1400))
  renameSync(join(dir,"blood0"),path("tags"))
  rmSync(dir,{recursive:true})
  mkdirSync(path("temp"))
  mkdirSync(path(".blood/bin"),{recursive:true})
  writeFileSync(path(".blood/bin/blood"),"")
  const compiler=`compiler:${path(".blood/bin/blood")}`,sibling=`sibling:${path("peer")}`
  const files=["numbers","random","game","engine","forecast","raster","film","package"].map(f=>"copied:"+f+".blood")
  const start=["launch-written","pid"],read=["request-written","sent","received"]
  const [boot,,left]=oracle.states.map(s=>s.state)
  const release=["release:results","release:jobs"]
  const finish=(count,state,ok,...frames)=>[`final:${count}:${state}`,"aborted",`done:${ok}`,...frames,...release,"ok"]
  const error=(events,why)=>[...start,...events,"final:0:","aborted",...release,why]
  const frame="frame:15:13:0"
  const history=(drop,seed=0)=>[...start,...(seed?[`seed:${seed}`]:[]),"job:1",...read,`reply:${!drop}:${seed===1023?1024:1}:${boot}`,
    "job:2",`reply:true:1:${boot}`,"job:3",...read,`reply:false:1:${boot}`,
    "job:4",...read,`reply:true:2:${left}`,...finish(2,left,true,drop?"none":frame,frame,"none","frame:14:14:1")]
  const cases=[
    ["paths",null,["home-present","exe-present",compiler,sibling,"ok"]],
    ["bin","compiler_path:1",["exe-present","compiler:alternate",sibling,"ok"]],
    ["home","compiler_path:9",["exe-present","compiler:blood",sibling,"ok"]],
    ["compiler_stat","compiler_path:24",["home-present","exe-present","compiler:blood",sibling,"ok"]],
    ["exe","sibling:0",["home-present",compiler,"sibling:","ok"]],
    ["sibling_stat","sibling:15",["home-present","exe-present",compiler,"sibling:","ok"]],
    ["prepare",null,["created",...files,"removed","ok"]],
    ["temp","main:1",["invalid:bad/name"]],
    ["join","prepare_game:31",["created",...files.slice(0,2),"removed","invalid:../escape"]],
    ["copy","prepare_game:35",["created",...files.slice(0,2),"removed","missing"]],
    ["turns",null,history(false)],
    ["launch_write","launch_driver:7",[...release,"missing"]],
    ["spawn","launch_driver:17",["launch-written",...release,"missing"]],
    ["recv","direct_turns:10",[...start,...finish(0,"",true)]],
    ["request","direct_turns:20",[...start,"job:1",...finish(0,"",false)]],
    ["request_write","request_type:4",error(["job:1"],"missing")],
    ["stdin","request_type:7",error(["job:1","request-written"],"invalid:stdin")],
    ["stdout","request_type:40",error(["job:1","request-written","sent"],"timeout:stdout")],
    ["response","direct_turns:45",error(["job:1",...read],"invalid:response")],
    ["answer","direct_turns:64",history(true)],
    ["send","direct_turns:68",[...start,"job:1",...read,`reply:true:1:${boot}`,"full:15:13:0",
      ...finish(1,boot,true,"none","none","none","none")]]
  ]
  const evidence=new Map()
  const containers=new Map()
  const single=[...start,"job:1",...read,`reply:true:1:${boot}`,...finish(1,boot,true,frame)]
  const sent=[...start,"job:1","request-written","sent"]
  const refused=finish(0,"",false)
  const alternatives=[
    ["argv",null,["argc:0","resident","ok"]],
    ["argv_direct","main:13",["argc:1","direct","ok"]],
    ["argv_both","main:13",["argc:2","conflict","ok"]],
    ["cache_last","direct_turns:5",history(false,1023)],
    ["cache_full","direct_turns:5",history(false,1024)],
    ["single",null,single],
    ["cache_bad","direct_turns:5",[...start,"seed:1","job:1","reply:false:1:",...finish(1,"",true,"none")]],
    ...["first","middle","last"].map((part,i)=>["command_"+part,"launch_driver:"+[9,12,14][i],[...sent,...refused],i]),
    ["bytes_empty",null,[...sent,"buffer:0","read:1","received","reply:false:0:",...finish(0,"",true,"none")]],
    ["bytes_last","request_type:9",[...sent,"buffer:65535","read:65536","received","reply:false:0:",...finish(0,"",true,"none")]],
    ["bytes_full","request_type:9",[...sent,"buffer:65536",...refused]]
  ]
  mkdirSync(path("alternate directory"))
  for(const f of [".blood/bin/blood alternative","alternate directory/peer","peer alternative"])writeFileSync(path(f),f)
  const alternate="// alternate copy source with distinct bytes\n"
  writeFileSync(path("typed/game.blood alternative"),alternate)
  const lookup=(c,s,bin=c.slice(9),peer=s.slice(8))=>["home-present","stat:"+bin,"exe-present","stat:"+peer,c,s,"ok"]
  const copied=(suffix,missing=false)=>["created",...files.slice(0,2),"source:"+path("typed/game.blood")+suffix,
    ...(missing?[]:files.slice(2)),"removed",missing?"missing":"ok"]
  const directory=[...start,"job:1",...read,`reply:true:1:${boot}`,`final:1:${boot}`,"aborted",...release,"ok"]
  const pathCases=[
    ["find_base",null,lookup(compiler,sibling)],
    ["find_compiler","compiler_path:17",lookup(compiler+" alternative",sibling)],
    ["find_compiler_missing","compiler_path:17",lookup("compiler:blood",sibling,path(".blood/bin/blood absent"))],
    ["find_parent","sibling:5",lookup(compiler,"sibling:"+path("alternate directory/peer"))],
    ["find_parent_missing","sibling:5",lookup(compiler,"sibling:",undefined,path("missing directory/peer"))],
    ["find_name","sibling:12",lookup(compiler,sibling+" alternative")],
    ["find_name_missing","sibling:12",lookup(compiler,"sibling:",undefined,path("peer absent"))],
    ["source_base",null,copied("")],
    ["source_other","prepare_game:28",copied(" alternative")],
    ["source_missing","prepare_game:28",copied(" absent",true)],
    ["directory_base",null,directory],
    ["directory_other","main:37",directory],
    ["directory_missing","main:37",["Cannot verify turns: rules unavailable",...release,"ok"]]
  ]
  const paths=new Map()
  const pipes=[
    ["pipe_base",null,[...start,"peer:P",...single.slice(2)]],
    ["pipe_null","launch_driver:15",[...start,"peer:N","job:1","request-written","final:0:","aborted",...release,"broken:./peer"]]
  ]
  const pipe=[]
  let baseline,turns
  for(const [mode,key,want,position] of [...cases,...alternatives,...pathCases,...pipes]){
    for(const file of ["copied.txt","directory.json"])rmSync(path("work/"+file),{force:true})
    writeFileSync(path("work/scenario"),mode.startsWith("pipe_")?"stdin-probe":mode.startsWith("bytes")?"newline":"recover")
    rmSync(path("work/argv.json"),{force:true})
    const env={...process.env,TAG_CASE:mode,TMPDIR:path("temp"),HOME:cwd}
    delete env.BLOOD_BIN
    if(mode==="bin")env.BLOOD_BIN="alternate"
    if(mode==="home")delete env.HOME
    const r=Bun.spawnSync([path("tags")],{cwd,env,timeout:15000})
    const text=r.stderr.toString().trimEnd()
    assert.equal(r.exitCode,0,mode+":"+text.slice(-500))
    const actual=text.split("\n").map(line=>{
      if(!line.startsWith("pid:"))return line
      const pid=Number(line.slice(4))
      assert(Number.isInteger(pid)&&pid>1)
      assert.throws(()=>process.kill(pid,0),e=>e.code==="ESRCH")
      return "pid"
    })
    assert.deepEqual(readdirSync(path("temp")),[])
    assert.deepEqual(actual,want,mode)
    const drops=r.stdout.toString()
    if(mode.startsWith("pipe_")){
      assert.equal(drops,key?"CT":"CBT")
      pipe.push({mode,drops,peer:actual[2],outcome:actual.at(-1),exit:r.exitCode})
      continue
    }
    if(pathCases.some(([name])=>name===mode)){
      const copiedFile=readdirSync(path("work")).includes("copied.txt")
      const launched=readdirSync(path("work")).includes("directory.json")
      assert.equal(copiedFile,mode==="source_base"||mode==="source_other")
      assert.equal(launched,mode==="directory_base"||mode==="directory_other")
      assert.equal(drops,launched?"CBT":"",mode)
      const outcome=[...actual]
      if(copiedFile){
        const bytes=readFileSync(path("work/copied.txt"),"utf8")
        assert.equal(bytes,mode==="source_base"?readFileSync(path("typed/game.blood"),"utf8"):alternate)
        outcome.push(bytes)
      }
      if(launched){
        const {dir,source}=JSON.parse(readFileSync(path("work/directory.json"),"utf8"))
        const prefix=mode==="directory_base"?"stellar-turns-":"alternate-directory-"
        assert.equal(dirname(dir),path("temp"))
        assert(basename(dir).startsWith(`.${prefix}.blood-tmp-`),dir)
        assert.equal(source,`namespace arcade;\npub fn main() {\n    let result = receipt(${oracle.queries[0]} {})\n    let _state = result\n}\n`)
        outcome.push(prefix)
      }
      if(!key){baseline=outcome;continue}
      assert.notDeepEqual(outcome,baseline,mode)
      const id="stellar."+key
      const records=paths.get(id)??[]
      records.push({mode,events:actual.length,exit:0,copiedFile,launched,drops})
      paths.set(id,records)
      continue
    }
    if(mode==="turns"||alternatives.some(([name])=>name===mode)){
      const expected=mode.startsWith("argv")?"A":"C"+"B".repeat(want.filter(x=>x==="sent").length)+"T"
      assert.equal(drops,expected,mode)
    }
    if(position!==undefined){
      const argv=["work","--headers"]
      argv.splice(position,0,"extra argument with spaces and owned storage")
      assert.deepEqual(JSON.parse(readFileSync(path("work/argv.json"),"utf8")),argv)
    }else assert(!readdirSync(path("work")).includes("argv.json"))
    if(mode==="turns")turns=actual
    if(!key){baseline=actual;continue}
    assert.notDeepEqual(actual,["cache_last","cache_full"].includes(mode)?turns:baseline,mode)
    if(alternatives.some(([name])=>name===mode)){
      const id="stellar."+key
      const records=containers.get(id)??[]
      records.push({mode,events:actual.length,exit:0,drops})
      containers.set(id,records)
      continue
    }
    evidence.set("stellar."+key,{mode,events:actual.length,exit:0})
  }
  assert.equal(evidence.size,18)
  console.error("typed tag alternatives: 18/18; baselines: 3/3")
  assert.equal(containers.size,6)
  assert.equal(paths.size,5)
  console.error("owned paths: 5 sites, 10 alternatives, 3 baselines")
  assert.equal(pipe.length,2)
  console.error("stdin: pipe accepted, null EOF and BrokenPipe, clean exits")
  return {evidence,containers,paths,pipe}
}
