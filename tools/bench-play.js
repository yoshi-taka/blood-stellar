// Measure the real UI clock, worker and compiler, in a disposable package.
// Usage: bun tools/bench-play.js [other checkout] [this checkout] ...
import { mkdtempSync, rmSync, copyFileSync, existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { tmpdir, homedir } from "node:os"
const blood = process.env.BLOOD_BIN || join(homedir(),".blood/bin/blood")
const active = process.argv.includes("--input")
const uncapped = process.argv.includes("--uncapped")
const stock = process.argv.includes("--stock")
const replay = process.argv.includes("--replay")
const latency = process.argv.includes("--latency")
const sampling=process.argv.includes("--sample-ab")
const verify=process.argv.includes("--verify")
if(verify&&!latency)throw Error("--verify requires --latency")
if(sampling && (!latency || process.argv.includes("--ab")))throw Error("Use --sample-ab with --latency and without --ab")
if(latency && (stock || replay || uncapped))
  throw Error("--latency requires normal, unreplayed timing")
const oldRules = process.argv.find(s=>s.startsWith("--rules="))?.slice(8)
if(process.argv.some(s=>/^--(compare|prefetch)=/.test(s)))throw Error("Linked builds use the embedded compiler")
const dirs = process.argv.slice(2).filter(s=>!s.startsWith("--"))
const roots = dirs.length ? dirs : ["."]
for (const dir of roots) {
  const root = resolve(dir)
  const cwd = mkdtempSync(join(tmpdir(),"stellar-play-"))
  try {
    for (const f of ["package.blood","package.lock",...new Bun.Glob("tools/direct/*.{blood,sh}").scanSync(root),...new Bun.Glob("src/*.blood").scanSync(root),
      ...new Bun.Glob("typed/*.blood").scanSync(root)]) {
      await Bun.write(join(cwd,f),Bun.file(join(root,f)))
    }
    const play = join(cwd,"src/play.blood")
    let src = (await Bun.file(play).text())
      .replace("let period = ntsc(100)",uncapped?"let period = 1000000u64":"let period = ntsc(100)")
      .replace("needs { ui.WindowHost, AudioHost }","needs { ui.WindowHost, AudioHost, std.sys.Stdio, std.sys.Env }")
      .replace("Runner.open<u64,TypedMsg>()","Runner.open_headless<u64,TypedMsg>(.Scale1x)")
      .replace("duration(TitleLoop {})","750_000_000")
      .replace("    while r.next",`    let active = std.sys.Env.var_non_empty("BENCH_INPUT") is .Some(_)
    let previous = 99u64
    let repeat = ${replay}
    let refresh = 0u64
    let clocks = 0u64
    let before = std.perf.now_ns()
    while r.next`)
      .replace("    }) {}\n    0",`    }) {
        if s.failed { return 7 }
        if s.page is .Playing && s.refresh != refresh {
            refresh = s.refresh
            clocks += 1
        }
        if s.page is .Playing && s.board is .Some(b) && previous != b.y {
            let now = std.perf.now_ns()
            if previous != 99 { std.sys.Stdio.eprintln("tick=\${(now-before)/1000}") }
            if b.shots != 0 || (previous != 99 && previous+1 != b.y) { return 8 }
            before = now
            previous = b.y
            if b.y == 20 {
                std.sys.Stdio.eprintln("clocks=\${clocks-1}")
                if !repeat { return 0 }
                repeat = false
                previous = 99
                clocks = 0
                let _ = r.send(mut s,1,TypedMsg.New,|mut app,move msg,mut cmds| {
                    update_typed(mut app,move msg,mut cmds,jobs,results,audio)
                })
                continue
            }
            if active {
            let key = if b.y%2 == 0 { TypedMsg.Left } else { TypedMsg.Right }
            if b.gun != (if b.y%2 == 0 { 15u64 } else { 14u64 }) { return 6 }
            let _ = r.send(mut s,1,key,|mut app,move msg,mut cmds| {
                update_typed(mut app,move msg,mut cmds,jobs,results,audio)
            })
            }
        }
    }
    9`)
    if (!src.includes("if b.y == 20")) throw Error("Cannot instrument desktop loop")
    if(latency){
      // Trace only the disposable build. One in-flight job, no restarts.
      src=src.replace("speed: Speed",`disable_sample:bool = false
    accepted:u64 = 0
    sent:u64 = 0
    received:u64 = 0
    due_at_send:u64 = 0
    speed: Speed`)
        .replace("TypedApp { speed,direct }",`TypedApp { speed,direct:direct && std.sys.Env.var_non_empty("OLD_WAIT") is .None,disable_sample:std.sys.Env.var_non_empty("OLD_SAMPLE") is .Some(_) }`)
        .replace("if sample_delay(","if !s.disable_sample && sample_delay(")
        .replace("s.pending = combine_keys", "s.accepted = now\n        s.pending = combine_keys")
        .replace("s.pending = pending_after(SendKeys {})\n            submit(mut s,jobs,key)",`s.pending = pending_after(SendKeys {})
            s.sent = std.perf.now_ns()
            s.due_at_send = s.deadline
            submit(mut s,jobs,key)`)
        .replace(".Ok(next) => {",".Ok(next) => {\n                s.received = std.perf.now_ns()")
        .replace("typed_shell,typed_draw,",`typed_shell,|id,app,mut v| {
        typed_draw(id,app,mut v)
        if app.page is .Playing && app.board is .Some(board) {
            std.sys.Stdio.eprintln("draw \${board.y} \${std.perf.now_ns()}")
        }
    },`)
        .replace("before = now\n            previous",`std.sys.Stdio.eprintln("row \${b.y} \${s.accepted} \${s.sent} \${b.query_start} \${b.query_end} \${b.ready} \${s.received} \${now} \${s.due_at_send} \${s.deadline}")
            before = now
            previous`)
      const bridge=join(cwd,"src/bridge.blood"),directFile=join(cwd,"tools/direct/embedded.blood")
      await Bun.write(bridge,(await Bun.file(bridge).text()).replace("pub struct Snapshot {",`pub struct Snapshot {
    query_start:u64 = 0
    query_end:u64 = 0
    ready:u64 = 0`))
      await Bun.write(directFile,(await Bun.file(directFile).text())
        .replace("-> bool needs { std.sys.Process }",`-> bool needs { std.sys.Process${verify?",std.sys.Stdio":""} }`)
        .replace("if !(try child.write_all", "let start = std.perf.now_ns()\n        if !(try child.write_all")
        .replace("let frame = read_receipt(checkpoint,request,line) ?? return false",`let end = std.perf.now_ns()
        ${verify?'std.sys.Stdio.eprintln("answer $line")':""}
        let frame = read_receipt(checkpoint,request,line) ?? return false`)
        .replace("checkpoint = frame.state\n        if !results",`checkpoint = frame.state
        frame.snap.query_start = start
        frame.snap.query_end = end
        frame.snap.ready = std.perf.now_ns()
        if !results`))
    }
    await Bun.write(play,src)
    if (uncapped) {
      const film = join(cwd,"src/film.blood")
      await Bun.write(film,(await Bun.file(film).text()).replace("s.deadline += play_span(s.film_speed,next.cue,next.delay_ns)","s.deadline += 1"))
    }
    const version = Bun.spawnSync([blood,"--version"],{cwd}).stdout.toString().trim()
    const exe = join(cwd,process.platform==="win32"?"stellar.exe":"stellar")
    const build = Bun.spawnSync(["bash","tools/direct/build.sh",exe],{cwd})
    if (build.exitCode!==0) throw Error(build.stderr.toString() || `build failed: ${build.signalCode ?? build.exitCode}`)
    {
      for(const prior of oldRules?[true,false,false,true]:[false]){
      if(oldRules)copyFileSync(prior?resolve(oldRules):join(root,"typed/random.blood"),join(cwd,"typed/random.blood"))
      for(const old of latency && (sampling||process.argv.includes("--ab"))?[true,false,false,true]:[false])
      for(const moving of process.argv.includes("--both")?[false,true]:[active]) {
      const env = {...process.env,BENCH_INPUT:moving?"1":"",OLD_WAIT:old&&!sampling?"1":"",OLD_SAMPLE:old&&sampling?"1":""}
      if (!stock) env.BLOOD_BIN=join(cwd,"no-fallback")
      const r = Bun.spawnSync([exe,...(stock?["--stock"]:[]),
        ...(process.argv.includes("--altirra")?["--altirra"]:[])],{cwd:tmpdir(),timeout:90000,env})
      const output = r.stdout.toString()+r.stderr.toString()
      const times = [...output.matchAll(/tick=(\d+)/g)].map(m=>Number(m[1])/1000)
      if (r.exitCode!==0 || times.length!==(replay?40:20)) throw Error(output)
      if(latency){
        const records=label=>output.split("\n").filter(l=>l.startsWith(label+" ")).map(l=>l.split(" ").slice(1).map(Number))
        const rows=records("row"),draws=records("draw")
        if(rows.length!==21)throw Error(output)
        if(verify){
          const answers=output.split("\n").filter(l=>l.startsWith("answer ")).map(l=>l.slice(7))
          if(answers.length!==21)throw Error("Missing uncached answers")
          const dir=join(cwd,"typed"),main=join(dir,"main.blood")
          const original=await Bun.file(main).text()
          let state=""
          try{
            for(const [i,answer] of answers.entries()){
              const dirType=moving?(i%2?"Left":"Right"):"Stay"
              const expr=i?`film(prepare(${state} {}),Tag<${dirType}> {},Tag<Wait> {})`:"output(infer(Tag<Start<Origin>> {}))"
              const input=i?`Input<${state},${dirType},Wait>`:"Boot<Start<Origin>>"
              const prefix=`Receipt<${input},`
              if(!answer.startsWith(prefix)||!answer.endsWith(">"))throw Error(`row ${i}: wrong input`)
              const outputType=answer.slice(prefix.length,-1)
              await Bun.write(main,`namespace arcade;\npub fn main() {\n    let result = ${expr}\n    let _same: ${outputType} = result\n}\n`)
              const checked=Bun.spawnSync([blood,"check","main.blood","--all-errors","--db",join(cwd,"oracle-db")],{cwd:dir})
              if(checked.exitCode!==0)throw Error(`row ${i}: ${checked.stderr.toString().slice(0,500)}`)
              const start=answer.indexOf("Output<Tag<")
              if(start<0)throw Error(answer)
              state=answer.slice(start+7).split(",Tag<Raster<")[0]
              if(!state.startsWith("Tag<Running<")||state.includes("Raster"))throw Error(state)
            }
            console.log("Stock CLI confirmed opening and 20 uncached UI answers")
          }finally{await Bun.write(main,original)}
        }
        const samples=rows.slice(1).map(([y,key,sent,start,end,ready,received,done,due,next],i)=>{
          const prev=rows[i][7],draw=draws.find(d=>d[0]===y)?.[1]
          const stamps=[prev,moving?key:prev,sent,start,end,ready,received,draw,done]
          if(y!==i+1||stamps.some((n,j)=>!Number.isSafeInteger(n)||(j&&n<stamps[j-1])))throw Error(output.slice(-1600))
          return {beforeSend:sent-prev,queue:start-sent,query:end-start,decode:ready-end,poll:received-ready,
            draw:draw-received,finish:done-draw,total:done-prev,late:received-due,remaining:next-done,
            ...(moving?{keyToDraw:draw-key}:{})}
        })
        const mean=a=>Object.fromEntries(Object.keys(samples[0]).map(k=>[k,+(a.reduce((s,r)=>s+r[k],0)/a.length/1e6).toFixed(3)]))
        console.log({prior,old,moving,ms:mean(samples),late100:samples.filter(s=>s.late>100e6).length,
          waitsOver40:samples.filter(s=>s.beforeSend>40e6).length})
        continue
      }
      if(replay){
        const mean=a=>a.reduce((x,y)=>x+y)/a.length
        console.log({stock,moving,firstMs:mean(times.slice(0,20)),repeatMs:mean(times.slice(20))})
        continue
      }
      const meanMs=times.reduce((a,b)=>a+b)/times.length
      const clockHz=Number(output.match(/clocks=(\d+)/)?.[1])*1000/(20*meanMs)
      console.log({root,version,active:moving,prior,uncapped,stock,ms:times,meanMs,steadyMs:(meanMs*20-times[0])/19,clockHz})
      }
      }
    }
  } finally { rmSync(cwd,{recursive:true,force:true}) }
}
