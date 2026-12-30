// Run an instrumented native entry point with real argv, temporary files,
// pool tasks, channels and pipes. Replace the interactive window boundary.
import assert from "node:assert/strict"
import {cpSync,mkdtempSync,rmSync,existsSync,readFileSync,writeFileSync,renameSync,realpathSync} from "node:fs"
import {tmpdir,homedir} from "node:os"
import {join,dirname} from "node:path"
import {routes} from "./ast/lifecycle.js"
const ir=process.argv[2]
assert(ir,"usage: bun tools/check-lifecycle.js <checked.ir>")
const checked=Bun.spawnSync([process.execPath,"tools/ast/host-paths.js",ir,"--gaps"])
assert.equal(checked.exitCode,0,checked.stderr.toString())
const pending=new Set(checked.stdout.toString().split("\n").filter(l=>l.split("\t")[4]==="cleanup-cfg").map(l=>l.split("\t")[0]))
assert.equal(pending.size,37)
const blood=process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood")
const cwd=mkdtempSync(join(tmpdir(),"stellar-lifecycle-"))
const file=n=>join(cwd,n)
const event=s=>`std.sys.Stdio.eprintln("trace:${s}")`
function edit(src,from,to){
  assert.equal(src.split(from).length,2,from)
  return src.replace(from,to)
}
function balanced(actual){
  const stack=[]
  for(const e of actual){
    if(e.startsWith("+"))stack.push(e.slice(1))
    if(e.startsWith("-"))assert.equal(stack.pop(),e.slice(1),"duplicate or out-of-order cleanup")
  }
  assert.deepEqual(stack,[],"leaked resources")
}
function verify(actual,expected){
  assert.deepEqual(actual,expected)
  balanced(actual)
}
// Associate the measured outcome with the checked path. Preserve the
// distinction between observed source events and inferred unwind blocks.
function correlate(owner,exit,events){
  const ids=routes["stellar."+owner][exit]
  assert(ids,owner+":"+exit)
  const selected=ids.filter(i=>pending.delete(`stellar.${owner}:${i}`))
  const markers={
    main:{13:"args",95:"+task",363:"-temp",367:"-temp",371:"-temp",375:"-temp"},
    desktop:{52:"-runner",56:"-runner",60:"-audio",64:"-audio"},
    "main/closure0":{15:"worker-end"},
    direct_turns:{86:"-child",90:"-child",94:"-child",98:"-child",102:"-child",106:"-child"}
  }[owner]
  const projected=ids.map(i=>markers[i]).filter(Boolean)
  const recorded=events.map(e=>e.split(":")[0]).filter(e=>Object.values(markers).includes(e))
  assert.deepEqual(recorded,projected,owner+":"+exit)
  return selected.length
}
try{
  for(const path of ["src","typed","package.blood","package.lock"])cpSync(path,file(path),{recursive:true})
  let play=readFileSync("src/play.blood","utf8")
  const desktop=play.slice(play.indexOf("priv fn desktop("),play.indexOf("priv fn compiler_path("))
  const head=desktop.slice(0,desktop.indexOf("needs {"))
  // Keep the production defer statements and early return. Substitute
  // recorders at the window and audio boundaries.
  const setup=desktop.slice(desktop.indexOf("let audio ="),desktop.indexOf("let s = TypedApp"))
    .replace("let audio = Audio.open()",event("+audio"))
    .replace("audio.close()",event("-audio"))
    .replace("let r = ui.app.Runner.open<u64,TypedMsg>()",event("+runner"))
    .replace("r.close()",event("-runner"))
  const stub=head+`needs { std.sys.Stdio, std.sys.Env } {
    ${setup}
    let ok = std.sys.Env.var_non_empty("SCENARIO") != .Some("sendFailure")
    ${desktop.slice(desktop.indexOf("if !ok"),desktop.indexOf("while r.next"))}
    0
}
`
  play=edit(play,desktop,stub)
  play=edit(play,"defer std.r#test.TempDir.close_quiet(move td)",`${event("+temp")}
        ${event("dir:${td.path()}")}
        defer { std.r#test.TempDir.close_quiet(move td); ${event("-temp")} }`)
  play=edit(play,"let args = std.os.args()",`let args = std.os.args()
        ${event("args:${args.len()}")}`)
  for(const channel of ["jobs","results"])
    play=edit(play,`defer std.sync.Channel.release(move ${channel})`,
      `${event("+"+channel)}
        defer { std.sync.Channel.release(move ${channel}); ${event("-"+channel)} }`)
  play=edit(play,"let task = fork { worker(engine,compiler,driver,dir,jobs,results) }",
    `${event("+task")}
            let task = fork { worker(engine,compiler,driver,dir,jobs,results) }`)
  play=edit(play,"jobs.close()",`let mode = std.sys.Env.var_non_empty("SCENARIO") ?? ""
            if mode == "full" { assert results.try_send(.None).is_ok() }
            if engine is .Direct && mode != "closed" {
                let key = if mode == "key" { TypedMsg.Quit } else if mode == "state" { TypedMsg.Left } else { TypedMsg.New }
                assert jobs.try_send(key).is_ok()
            }
            jobs.close()`)
  play=edit(play,"std.tasks.Task.join_ok(move task)",`std.tasks.Task.join_ok(move task)
            ${event("-task")}`)
  play=edit(play,'let .Some(rules) = load_rules(dir)',`defer ${event("worker-end")}
    let .Some(rules) = load_rules(dir)`)
  // A launch failure must never run an abort on an uninitialized handle.
  let direct=readFileSync("src/direct.blood","utf8")
  direct=edit(direct,"needs { std.sys.Fs, std.sys.Process } fails { std.sys.IoError } {\n    let child",
    "needs { std.sys.Fs, std.sys.Process, std.sys.Stdio } fails { std.sys.IoError } {\n    let child")
  direct=edit(direct,"defer std.sys.IoChild.abort(move child)",`${event("+child")}
    defer { std.sys.IoChild.abort(move child); ${event("-child")} }`)
  for(const [expr,why] of [["request_for(key)","key"],["resident_query(tape.state,request)","state"],
    ["request_type(mut child,dir,source)?","eof"]]){
    direct=edit(direct,expr+" ?? return false",expr+` ?? { ${event("exit:"+why)}; return false }`)
  }
  direct=edit(direct,"std.sync.ChannelClosed {} => return true",`std.sync.ChannelClosed {} => { ${event("exit:closed")}; return true }`)
  direct=edit(direct,"is_ok() { return true }",`is_ok() { ${event("exit:full")}; return true }`)
  direct=edit(direct,"request_type(mut child,dir,source)? ??",`(try { request_type(mut child,dir,source)? } catch {
            std.sys.IoError { kind, .. } => { assert kind is .TimedOut; ${event("exit:io")}; fail std.sys.io(kind,"timeout") }
        }) ??`)
  // The worker can be scheduled before the main thread creates the
  // window. Compare projections of the two threads and the join barrier.
  writeFileSync(file("src/play.blood"),play)
  writeFileSync(file("src/direct.blood"),direct)
  const exe=file("game")
  function compile(rejection){
    const build=Bun.spawnSync([blood,"build","--db",file("db"),"-o",exe],{cwd,timeout:180000})
    const text=build.stdout.toString()+build.stderr.toString()
    if(rejection){
      assert(build.exitCode===1&&text.includes(rejection),text)
      console.log("Compiler rejected:",rejection)
    }else assert.equal(build.exitCode,0,text)
  }
  compile()
  const driver=file("blood-direct")
  const peer=`#!${process.execPath}
import {writeFileSync} from "node:fs"
for await(const cmd of console){
  writeFileSync(${JSON.stringify(file("pid"))},String(process.pid))
  if(process.env.SCENARIO==="eof")process.exit(0)
  if(process.env.SCENARIO==="io")await Bun.sleep(7000)
  console.log("Receipt<invalid>")
}
`
  let rejected=0
  for(const mode of ["resident","sendFailure","copyFailure","conflict","missing","spawnFailure","closed","key","state","full","eof","io"]){
    const args=mode==="conflict"?["--stock","--direct"]:mode==="copyFailure"?["--stock"]:
      ["resident","sendFailure"].includes(mode)?[]:["--direct"]
    rmSync(file("pid"),{force:true})
    rmSync(driver,{force:true})
    if(mode!=="missing")writeFileSync(driver,mode==="spawnFailure"?"#!/nonexistent/interpreter\n":peer,{mode:0o700})
    if(mode==="copyFailure")renameSync(file("typed/game.blood"),file("hidden"))
    const result=Bun.spawnSync([exe,...args],{cwd,timeout:20000,env:{...process.env,TMPDIR:cwd,SCENARIO:mode}})
    if(mode==="copyFailure")renameSync(file("hidden"),file("typed/game.blood"))
    const text=result.stderr.toString()
    assert(result.exitCode!==null,mode+text)
    const events=text.split("\n").filter(s=>s.startsWith("trace:")).map(s=>s.slice(6))
    const dir=events.find(s=>s.startsWith("dir:"))?.slice(4)
    assert(dir&&!existsSync(dir),mode+text)
    const early=["conflict","missing","copyFailure"].includes(mode)
    if(mode==="copyFailure")assert.notEqual(result.exitCode,0,text)
    else assert.equal(result.exitCode,early||mode==="sendFailure"?2:0,mode+text)
    const worker=events.filter(e=>e.endsWith("child")||e==="worker-end")
    const observed=events.filter(e=>!e.startsWith("dir:")&&!e.startsWith("exit:")&&!worker.includes(e))
    const expected=["+temp",`args:${args.length}`]
    if(!early)expected.push("+jobs","+results","+task","+audio","+runner","-runner","-audio","-task","-results","-jobs")
    expected.push("-temp")
    verify(observed,expected)
    const spawned=!early&&args.length&&mode!=="spawnFailure"
    verify(worker,early?[]:spawned?["+child","-child","worker-end"]:["worker-end"])
    assert.deepEqual(events.filter(e=>e.startsWith("exit:")),spawned?["exit:"+mode]:[])
    let covered=correlate("main",early?mode:args.length?"compiler":"resident",observed)
    if(!early){
      covered+=correlate("desktop",mode==="sendFailure"?mode:"normal",observed)
      covered+=correlate("main/closure0","worker",worker)
      if(args.length)covered+=correlate("direct_turns",mode,worker)
      assert(events.indexOf("worker-end")<events.indexOf("-task"))
      if(spawned)assert(events.indexOf("+child")>events.indexOf("+task"))
    }
    if(["io","eof","full"].includes(mode)){
      const pid=Number(readFileSync(file("pid"),"utf8"))
      assert(pid>1)
      assert.throws(()=>process.kill(pid,0),{code:"ESRCH"})
    }
    for(const trace of [observed,worker]){
      for(const [i,e] of trace.entries())if(e.startsWith("-")){
        const miss=trace.toSpliced(i,1),duplicate=trace.toSpliced(i,0,e)
        for(const altered of [miss,duplicate]){
          assert.throws(()=>balanced(altered))
          rejected++
        }
      }
    }
    console.log(mode,observed.join(" "),"|",worker.join(" "),"new CFG sites",covered)
  }
  assert.equal(pending.size,0,[...pending].join(","))
  console.log("Rejected missing/duplicate releases:",rejected)
  // Leave the log intact but omit the real cleanup in a disposable
  // build. The filesystem oracle must catch the false success marker.
  if(process.argv.includes("--mutation")){
    writeFileSync(file("src/play.blood"),edit(play,"std.r#test.TempDir.close_quiet(move td); ",""))
    compile("linear_not_consumed")
    writeFileSync(file("src/play.blood"),edit(play,"std.r#test.TempDir.close_quiet(move td); ",
      "let _ = std.r#test.TempDir.keep(move td); "))
    compile()
    const r=Bun.spawnSync([exe,"--stock","--direct"],{cwd,timeout:20000,env:{...process.env,TMPDIR:cwd}})
    const text=r.stderr.toString()
    assert.equal(r.exitCode,2,text)
    const leaked=text.match(/trace:dir:([^\n]+)/)?.[1]
    assert(leaked&&text.includes("trace:-temp")&&existsSync(leaked),text)
    assert.equal(dirname(realpathSync(leaked)),realpathSync(cwd))
    console.log("Detected omitted directory cleanup despite matching trace")
  }
}finally{rmSync(cwd,{recursive:true,force:true})}
