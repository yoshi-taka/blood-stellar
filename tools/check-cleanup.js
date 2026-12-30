import assert from "node:assert/strict"
import {cpSync,mkdirSync,mkdtempSync,rmSync,readFileSync,writeFileSync,renameSync,readdirSync} from "node:fs"
import {tmpdir,homedir} from "node:os"
import {join,resolve} from "node:path"
import {instrument} from "./semantics/cleanup-ir.js"

const ir=resolve(process.argv[2]),blood=join(homedir(),".blood/bin/blood")
function run(cmd,cwd){
  const r=Bun.spawnSync(cmd,{cwd,timeout:240000,maxBuffer:16<<20})
  assert.equal(r.exitCode,0,r.stderr.toString().slice(0,1500)+r.stdout.toString().slice(-200))
  return r.stdout.toString()
}
const rows=run([process.execPath,"tools/ast/host-paths.js",ir,"--semantics","--list"],process.cwd())
  .trim().split("\n").slice(1).map(s=>s.split("\t"))
const classes={"local-link":"unit","callee-link":"unit","output-link":"output","service-link":"service",
  "boundary-link":"boundary","framing-link":"framing","codec-io":"codec","cleanup-cfg":"cleanup","outside-main":"outside"}
const groups=Object.groupBy(rows,r=>classes[r[4]])
assert.equal(new Set(rows.map(r=>r[0])).size,1048)
const counts=Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length]))
assert.deepEqual(counts,{unit:624,output:176,service:62,boundary:51,framing:14,codec:15,cleanup:37,outside:69})
const listing=process.argv.includes("--list")
const log=listing?console.error:console.log
log(counts)
const sites=new Map(groups.cleanup.map(([key,,,op],i)=>[key,{id:i+1,op}]))
const cwd=mkdtempSync(join(tmpdir(),"stellar-cleanup-"))
try{
  for(const f of ["src","package.blood","package.lock","typed"])cpSync(f,join(cwd,f),{recursive:true})
  const dir=join(cwd,"llvm"),db=join(cwd,"db")
  run([blood,"build","--emit","ir","--db",db,"-o",dir],cwd)
  rmSync(db,{recursive:true,force:true})
  assert.match(readFileSync(join(dir,"MANIFEST.txt"),"utf8"),/^target: aarch64-apple-darwin$/m)
  instrument(dir,ir,sites)
  cpSync("tools/semantics/cleanup.c",join(dir,"cleanup.c"))
  const script=readFileSync(join(dir,"bootstrap.sh"),"utf8")
    .replace(' -o blood0 .obj/*.o -lm',' -o blood0 .obj/*.o cleanup.c -lm -framework AppKit -framework Carbon -framework Metal -framework QuartzCore -framework CoreVideo -framework CoreText -framework CoreGraphics -framework IOSurface -framework ImageIO -framework UniformTypeIdentifiers')
  assert(script.includes("cleanup.c"))
  writeFileSync(join(dir,"build.sh"),script)
  log(run(["sh","build.sh"],dir).trim())
  renameSync(join(dir,"blood0"),join(cwd,"game"))
  rmSync(dir,{recursive:true,force:true})
  exercise(cwd)
}finally{rmSync(cwd,{recursive:true,force:true})}

// Independent scenario table, not read from lifecycle.routes or the CFG.
// A pool worker can start before the submit call returns. Check thread
// projections separately and enforce only the join and start barriers.
function expected(mode){
  const keys=(owner,...ids)=>ids.map(id=>`stellar.${owner}:${id}`)
  const main=(...ids)=>keys("main",...ids)
  const early={copyFailure:363,conflict:367,missing:371}[mode]
  if(early)return [main(13,early),[]]
  const window=mode==="sendFailure"?[53,54,61,62]:[57,58,65,66]
  const pipe={closed:[86],key:[91,90,92],state:[95,94,96],io:[98],
    eof:[103,102,104],full:[107,106,108]}[mode]??[]
  return [
    [...main(13,83,85,88,92,103,95),...keys("desktop",...window),...main(347,351,375)],
    [...keys("main/closure0",7),...keys("direct_turns",...pipe),...keys("main/closure0",65)]
  ]
}
function exercise(cwd){
  const ids=new Map([...sites].map(([key,s])=>[s.id,key]))
  const driver=join(cwd,"blood-direct")
  const temp=join(cwd,"temp")
  mkdirSync(temp)
  const peer=`#!${process.execPath}
for await(const line of console){
  if(process.env.SCENARIO==="eof")process.exit(0)
  if(process.env.SCENARIO!=="io")console.log("Receipt<invalid>")
}
`
  const covered=new Map(),observations=new Map(),mutations=new Map()
  let count=0,controls=0
  function execute(mode,fault=0,keep=false){
    const args=mode==="conflict"?["--stock","--direct"]:mode==="copyFailure"?["--stock"]:
      ["resident","sendFailure"].includes(mode)?[]:["--direct"]
    rmSync(driver,{force:true})
    if(mode!=="missing")writeFileSync(driver,mode==="spawnFailure"?"#!/nonexistent/interpreter\n":peer,{mode:0o700})
    const hidden=join(cwd,"hidden"),game=join(cwd,"typed/game.blood")
    if(mode==="copyFailure")renameSync(game,hidden)
    const r=Bun.spawnSync([join(cwd,"game"),...args],{cwd,timeout:18000,
      env:{...process.env,TMPDIR:temp,SCENARIO:mode,FAULT:String(fault),KEEP_POLICY:String(+keep)}})
    if(mode==="copyFailure")renameSync(hidden,game)
    const text=r.stderr.toString()
    assert(r.exitCode!==null&&!r.signalCode,mode+text)
    const records=[...text.matchAll(/^audit:(\d+):(\d+):(\d+)$/gm)].map(([,id,b,a])=>{
      const key=ids.get(+id)
      assert(key,id)
      return {key,b:+b,a:+a}
    })
    const target=ids.get(fault),op=sites.get(target)?.op
    const leaked=readdirSync(temp)
    if(mode==="copyFailure")assert(r.exitCode>0&&r.exitCode<86,text)
    else assert.equal(r.exitCode,["conflict","missing","sendFailure"].includes(mode)?2:0,mode+text)
    assert.equal(leaked.length,op?.endsWith("close_quiet")?1:0,mode+text)
    for(const d of leaked)rmSync(join(temp,d),{recursive:true})
    return records
  }
  function check(mode,records,drain=false){
    const threads=expected(mode)
    for(const [i,path] of threads.entries()){
      const actual=records.filter(r=>Number(/\.direct_turns:|\/closure0:/.test(r.key))===i)
      for(let j=0;j<path.length;j++){
        const key=path[j],op=sites.get(key).op
        const argc=["resident","sendFailure"].includes(mode)?0:mode==="conflict"?2:1
        const value=drain&&["stellar.main:85","stellar.main:351"].includes(key)?1:
          op==="std.os.args"?argc:op==="std.tasks.Tasks#3"?+(key!=="stellar.main:83"):
          +["std.tasks.Tasks#2","std.tasks.Tasks#4"].includes(op)
        const [b,a]=op==="UnwindBegin"?[0,1]:op==="UnwindEnd"?[1,0]:[0,value]
        assert.deepEqual(actual[j],{key,b,a},`${mode} ${key} got ${JSON.stringify(actual[j])}`)
      }
      assert.equal(actual.length,path.length,mode)
    }
    if(threads[1].length){
      const pos=key=>records.findIndex(r=>r.key==="stellar."+key)
      assert(pos("main:103")<pos("main/closure0:7"))
      assert(pos("main/closure0:65")<pos("main:347"))
    }
  }
  for(const mode of ["resident","sendFailure","copyFailure","conflict","missing","spawnFailure","closed","key","state","full","eof","io"]){
    const records=execute(mode)
    check(mode,records)
    for(const {key,b,a} of records){
      if(!covered.has(key))covered.set(key,mode)
      const list=observations.get(key)??[]
      list.push(sites.get(key).op.startsWith("Unwind")?{mode,before:b,after:a}:{mode,value:a})
      observations.set(key,list)
    }
    count+=records.length
    log(mode,records.length,"completed",covered.size,"unique")
  }
  assert.deepEqual(new Set(covered.keys()),new Set(sites.keys()))
  for(const [key,mode] of covered){
    const {id,op}=sites.get(key),records=execute(mode,id)
    const actual=records.filter(r=>r.key===key)
    if(op.startsWith("Unwind")){
      assert.equal(actual.length,1)
      assert.equal(actual[0].a,actual[0].b)
    }else if(/\.abort$|\.close_quiet$/.test(op))assert.equal(actual.length,0)
    else assert.equal(actual.length,1)
    assert.throws(()=>check(mode,records),e=>e.code==="ERR_ASSERTION"&&e.message.split(" ")[1]===key,key)
    if(sites.get(key).fault){
      actual[0].a^=1
      check(mode,records)
    }
    mutations.set(key,sites.get(key).fault??(op.startsWith("Unwind")?"flip-depth-bit":"skip-call"))
    controls++
  }
  assert.equal(count,164)
  assert.equal(controls,37)
  const scope=sites.get("stellar.main:85")
  const records=execute("resident",scope.id,true)
  assert.throws(()=>check("resident",records),/resident stellar.main:85/)
  check("resident",records,true)
  scope.propagation={policy:"Drain",cancelled:false}
  log({sites:covered.size,records:count,controls,propagated:1})
  if(listing){
    // The other categories are inventory labels only. This invocation
    // executes the native cleanup checks, not the other suites.
    const strength={output:"native-output",boundary:"native-boundary",service:"native-service",
      codec:"vm-dispatch",cleanup:"native-instruction",framing:"source-framing"}
    for(const [key,location,,callee,status,,,,,test] of rows){
      const group=classes[status]
      if(!strength[group])continue
      console.log(JSON.stringify({key,location,callee,test,strength:strength[group],
        records:observations.get(key)??null,detected:mutations.get(key)??null,field:sites.get(key)?.field,
        normalExit:mutations.has(key)||undefined,propagation:sites.get(key)?.propagation}))
    }
  }
}
