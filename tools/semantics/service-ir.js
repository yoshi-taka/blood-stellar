import assert from "node:assert/strict"
import {readFileSync,readdirSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {pulse} from "./continuation.js"

// Bind service calls to their checked operation numbers, including the
// two separate instances of each deferred close. The driver substitutes
// device types only; insist on the same basic blocks and callee order.
const aliases={
  "std.sys.Process#1":"std.sys.SystemProcess","std.sys.Fs#14":"std.sys.SystemFs",
  "std.sys.Stdio#4":"std.sys.SystemStdio","std.Show#0":"std.Show_for_str",
  NowNs:"std.rt.monotonic_ns"
}
function target(name){
  return aliases[name]??name.replace("ui.app.Runner.","stellar.ServiceRunner.")
    .replace("ui.app.Shell.","stellar.ServiceShell.").replace("ui.Cmds.","stellar.ServiceCommands.")
}
export function fixture(cwd){
  const path=join(cwd,"src/play.blood")
  let play=readFileSync(path,"utf8")
  for(const [old,value] of [["ui.Cmds<TypedMsg>","ServiceCommands"],["ui.app.Shell<u64,TypedMsg>","ServiceShell"],
    ["ui.app.Runner.open<u64,TypedMsg>()","ServiceRunner.open()"],["Audio.open()","service_audio()"]]){
    assert.equal(play.split(old).length,2)
    play=play.replace(old,value)
  }
  writeFileSync(path,play)
  const driver=readFileSync(new URL("service-driver.blood",import.meta.url),"utf8")
  writeFileSync(join(cwd,"src/driver.blood"),driver.replaceAll("priv ","pub "))
}

function trace(line,site,allocas){
  const {id,op,key}=site
  const out=line.match(/^\s*(%\w+) = call fastcc (i1|i8|i64|\{ [^}]+ \}) /)
  const reg=out?.[1],ty=out?.[2]
  let value="0",other="0",str="null",post=""
  const args=line.slice(line.indexOf("(")+1,-1)
  const pointers=[...args.matchAll(/ptr (%\w+)/g)].map(m=>m[1])
  if(op==="NowNs"){
    // Execute both real reads, but feed the game a deterministic clock.
    assert.equal(ty,"i64")
    line=line.replace(reg,`%wall_${id}`)+`\n  ${reg} = call i64 @service_clock(i64 %wall_${id}, i64 ${key.endsWith(":41")?100000000:100000001})`
  }
  const pair=["stellar.timer_message","stellar.sample_delay","stellar.sound_step"].includes(op)
  const scalar=ty==="i1"||op==="NowNs"||["stellar.drive","stellar.event_op","stellar.corrected","stellar.refresh_wait","std.time.nanos"].includes(op)
  const skip=["std.sys.Stdio#4","stellar.Audio.sound","stellar.Audio.close","ui.app.Runner.close","std.sync.Channel.release","std.sync.Channel.close"].includes(op)&&key!=="stellar.main:325"
  if(pair){
    line=line.replace(`  ${reg} =`,`  %original_${id} =`)
    post+=`\n  %mask_${id} = call i64 @service_mask(i32 ${id})
  %prior_${id} = extractvalue ${ty} %original_${id}, 0
  %changed_${id} = xor i64 %prior_${id}, %mask_${id}
  ${reg} = insertvalue ${ty} %original_${id}, i64 %changed_${id}, 0`
    site.fault="flip-result"
  }else if(scalar){
    assert(["i1","i8","i64"].includes(ty))
    line=line.replace(`  ${reg} =`,`  %original_${id} =`)
    post+=`\n  %mask_${id} = call i64 @service_mask(i32 ${id})`
    let mask=`%mask_${id}`
    if(ty!=="i64"){
      post+=`\n  %bit_${id} = trunc i64 ${mask} to ${ty}`
      mask=`%bit_${id}`
    }
    post+=`\n  ${reg} = xor ${ty} %original_${id}, ${mask}`
    value=reg
    if(ty!=="i64"){
      post+=`\n  %wide_${id} = zext ${ty} ${reg} to i64`
      value=`%wide_${id}`
    }
    site.fault="flip-result"
  }else if(skip){
    assert.equal(ty,"i8")
    site.fault="skip-call"
    line=`  %mask_${id} = call i64 @service_mask(i32 ${id})
  %omit_${id} = icmp ne i64 %mask_${id}, 0
  br i1 %omit_${id}, label %resume_${id}, label %do_${id}
do_${id}:
${line}`
  }else{
    const dest=line.match(/sret\(\S+\) align 8 (%\w+)/)?.[1]
    const mask=`%mask_${id}`
    const prefix=`  ${mask} = call i64 @service_mask(i32 ${id})\n`
    if(op==="std.sync.Channel.new"){
      const capacity=args.match(/i64 (%\w+)/)[1]
      value=`%capacity_${id}`
      line=prefix+`  ${value} = add i64 ${capacity}, ${mask}\n`+line.replace(capacity,value)
      site.fault="change-capacity"
    }else{
      const spec={
        "std.sys.Env.var_non_empty":{field:"environment option present",offset:16,width:64,option:true},
        "std.Show#0":{field:"formatted HOME length",ptr:pointers[1],offset:8,width:64},
        "std.path.parent":{field:"parent length",offset:8,width:64},
        "std.path.join":{field:"joined length",offset:8,width:64},
        "std.test.TempDir.path":{field:"temporary path length",offset:8,width:64},
        "ui.app.Runner.open":{field:"initial call count",width:64},
        "stellar.typed_shell":{field:"shell opened",ptr:pointers[1]},
        "ui.app.Shell.window":{field:"window opened",ptr:pointers[0]},
        "ui.app.Runner.reconcile_windows":{field:"open window argument",ptr:pointers[0],offset:8,before:true},
        "stellar.update_typed":{field:"timer count",ptr:"%arg_2",width:64},
        "ui.Cmds.quit":{field:"quit flag",ptr:pointers[0],offset:8},
        "ui.Cmds.after":{field:"timer count",ptr:pointers[0],width:64},
        "std.sync.Channel.close":{field:"channel handle present",ptr:pointers[0],width:64,before:true,nonzero:true},
        "std.tasks.Task.join_ok":{field:"task id present",ptr:pointers[0],offset:8,width:64,before:true,nonzero:true}
      }[op]??{field:"result tag"}
      assert(spec.ptr||dest||ty?.startsWith("{"),op)
      const live=["timer count","initial call count","quit flag","window opened","shell opened"].includes(spec.field)?
        {fn:"service_live",op:"xor",amount:spec.width===64?2:1}:undefined
      const changed=pulse(line,site,allocas,{ptr:dest,mask,...spec,live})
      line=prefix+changed.line
      if(op==="ui.Cmds.after")other=changed.value
      else value=changed.value
    }
  }
  if(op==="ui.Cmds.after")value=args.match(/i64 (%\w+)/)[1]
  if(op==="stellar.Audio.sound"){
    post+=`\n  %cue_${id} = zext i8 ${args.match(/i8 (%\w+)/)[1]} to i64`
    value=`%cue_${id}`
  }
  if(pair){
    post+=`\n  %tag_${id} = extractvalue ${ty} ${reg}, 0\n  %low_${id} = and i64 %tag_${id}, ${op==="stellar.sound_step"?65535:255}`
    value=`%low_${id}`
    if(op==="stellar.sample_delay"||key.endsWith(":102")){
      post+=`\n  %payload_${id} = extractvalue ${ty} ${reg}, 1`
      other=`%payload_${id}`
    }
  }
  if(["std.sys.Env.var_non_empty","std.sys.Stdio#4","std.test.TempDir.with_prefix"].includes(op))str=pointers.at(-1)
  if(["std.Vec.contains","std.sys.Fs#14","std.Show#0","std.test.TempDir.join"].includes(op))str=pointers.at(-1)
  if(op==="std.sys.Fs.copy_file"){
    assert.equal(pointers.length,2)
    post+=`\n  call void @service_copy(ptr ${pointers[0]}, ptr ${pointers[1]})`
    str=pointers[1]
  }
  if(["std.path.join","std.test.TempDir.path"].includes(op)){
    assert.equal(ty,"{ ptr, i64, i64 }")
    post+=`\n  store ${ty} ${reg}, ptr %text_${id}, align 8`
    str=`%text_${id}`
  }
  // Retain separate markers around nested shell and update calls.
  if(["stellar.typed_shell","stellar.update_typed"].includes(op)){
    line=`  call void @service_done(i32 ${id}, i64 0, i64 0, ptr null)\n`+line
    other="1"
  }
  assert(str&&value&&other,key)
  let result=`${line}${post}\n  call void @service_done(i32 ${id}, i64 ${value}, i64 ${other}, ptr ${str})`
  if(pair||scalar){
    result=result.replace(new RegExp(reg+"\\b","g"),`%tested_${id}`)
    result+=`\n  ${reg} = select i1 true, ${ty} %original_${id}, ${ty} %tested_${id}`
  }
  return result+
    (skip?`\n  br label %resume_${id}\nresume_${id}:`:"")
}

export function instrument(dir,ir,sites,adapter){
  let name,bb
  const byBlock=new Map(),seen=new Set()
  for(const l of readFileSync(ir,"utf8").split("\n")){
    const [kind,ids,owner]=l.split("\t")
    if(kind==="body"){name=owner;bb=0}
    if(kind!=="block")continue
    const rows=ids.split(",").map(i=>sites.get(`${name}:${i}`)).filter(Boolean)
    if(rows.length)byBlock.set(`${name}:${bb}`,rows)
    bb++
  }
  const files=new Map(),closures=new Map()
  for(const f of readdirSync(dir).filter(f=>f.endsWith(".ll"))){
    const path=join(dir,f),src=readFileSync(path,"utf8")
    if(!src.includes("@blood$stellar_stellar."))continue
    files.set(path,adapter?.prepare?.(src)??src)
    const desktop=src.match(/^define hidden fastcc .*@blood\$stellar_stellar\.desktop\$.*\n[\s\S]*?^}/m)?.[0]
    if(!desktop)continue
    // send and next take their update callbacks last. The last thunk
    // created in each call block carries the closure symbol's hash.
    for(const [block,method,index] of [[0,"send",3],[9,"next",0]]){
      const prefix=desktop.split(`\nbb_${block}:\n`)[1].split("\nbb_")[0].split(`ServiceRunner.${method}$`)
      assert.equal(prefix.length,2)
      const hash=[...prefix[0].matchAll(/ptr @qfnthunk_(\w+)/g)].at(-1)[1]
      closures.set(hash,`stellar.desktop/closure${index}`)
    }
  }
  assert.equal(closures.size,adapter?0:2)
  for(const [path,src] of files){
    const code=src.replace(/^define (?:hidden|internal) fastcc .*?@blood\$stellar_stellar\.(\w+)\$(\w+)\(.*\n[\s\S]*?^}/gm,(body,fn,hash)=>{
      if(fn.startsWith("main_")||fn.startsWith("desktop_")&&!closures.has(hash))return body
      const owner=closures.get(hash)??"stellar."+fn.replace(/_[0-9a-f]{20,}$/,"")
      const allocas=[]
      const result=body.replace(/^bb_(\d+):\n[\s\S]*?(?=^bb_\d+:|^})/gm,(block,b)=>{
        const rows=byBlock.get(`${owner}:${b}`)
        if(!rows)return block
        let i=0
        const patched=block.split("\n").map(line=>{
          const callee=line.match(/ call fastcc .*?@blood\$(?:stellar_)?([\w.]+)\$/)?.[1]?.replace(/_[0-9a-f]{20,}$/,"")
          if(!callee||i===rows.length||callee!==(adapter?adapter.target(rows[i]):target(rows[i].op)))return line
          const site=rows[i++]
          assert(!seen.has(site.key),site.key)
          seen.add(site.key)
          site.block=+b
          site.callee=callee
          if(adapter)return adapter.trace(line,site,allocas)
          if(["std.path.join","std.test.TempDir.path"].includes(site.op))
            allocas.push(`  %text_${site.id} = alloca { ptr, i64, i64 }, align 8`)
          return trace(line,site,allocas)
        }).join("\n")
        assert.equal(i,rows.length,`${owner}:${b} ${rows[i]?.op}`)
        return patched
      })
      return result.replace("entry_alloca:",()=>["entry_alloca:",...allocas].join("\n"))
    })
    if(code!==src||adapter?.prepare)writeFileSync(path,code+(adapter?.declarations??"")+`
declare i64 @service_clock(i64, i64)
declare void @service_copy(ptr, ptr)
declare i64 @service_mask(i32)
declare i64 @service_live(i64)
declare void @service_done(i32, i64, i64, ptr)
`)
  }
  assert.deepEqual(seen,new Set(sites.keys()))
}
