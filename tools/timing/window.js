// bun tools/timing/window.js [trace.log] from the project root, macOS only.
import {mkdtempSync,rmSync} from "node:fs"
import {join} from "node:path"
import {tmpdir,homedir} from "node:os"
const blood=process.env.BLOOD_BIN || join(homedir(),".blood/bin/blood")
const cwd=mkdtempSync(join(tmpdir(),"stellar-metal-"))
const log=process.argv.slice(2).find(x=>!x.startsWith("--")) || cwd+".log"
const long=process.argv.includes("--long")
const stall=process.argv.includes("--stall")
const legacy=process.argv.includes("--legacy-clock")
const pace=process.argv.find(a=>a.startsWith("--pace="))?.slice(7)
if(pace&&(!["50","75","95"].includes(pace)||legacy||!(long||stall)))throw Error("Use --pace=50, 75 or 95 with --long or --stall")
if(legacy&&!long&&!stall)throw Error("--legacy-clock requires --long or --stall")
console.log({log})
try {
  for(const file of ["package.blood","package.lock",...new Bun.Glob("{src,typed}/*.blood").scanSync(".")]){
    if(file.endsWith("_tests.blood")) continue
    let src=await Bun.file(file).text()
    if(pace&&file==="src/scheduler.blood"){
      const policy=/impl PaceRule<Dec<D\d,D\d>,D1> for DisplayClock/g
      if(src.match(policy)?.length!==1)throw Error("Missing display pacing rule")
      src=src.replace(policy,`impl PaceRule<Dec<D${pace[0]},D${pace[1]}>,D1> for DisplayClock`)
    }
    if(file==="package.blood") src=src.replace("symbols: [",`macos: Link { c_sources: ["present.m"], c_flags: ["-fobjc-arc"] }
        symbols: ["stellar_mark", `)
    if(file==="src/audio.blood") src=src.replace("service AudioHost {",`service AudioHost {
    fn mark(code:u64,row:u64) = "stellar_mark"`)
      .replace("AudioHost.control(a.play,a.sources[i])","AudioHost.control(a.play,a.sources[i]); AudioHost.mark(70,i)")
    if(file==="src/play.blood") src=src.replace("let audio = Audio.open()",`AudioHost.mark(0,0)
    for signal in [Cue.Explosion,Cue.Lost,Cue.LastDrop] {
        if sfx_description(signal) is .Pokey(stages) {
            let id = if signal is .Explosion { 40u64 } else if signal is .Lost { 41u64 } else { 42u64 }
            for item in stages {
                AudioHost.mark(id,item.a.divider*16777216+(item.a.distortion*16+item.a.volume)*65536+item.b.divider*256+item.b.distortion*16+item.b.volume)
                AudioHost.mark(id+10,item.end_sample)
            }
        }
    }
    let audio = Audio.open()`).replace("if event is .Audio {","if !(msg is .Clock) { return }\n    if event is .Audio {")
      .replace("let now = std.perf.now_ns()",`if s.board is .Some(last) && last.card is .Blank { AudioHost.mark(68,0) }
    let now = std.perf.now_ns()`)
      .replace("let cue = drive(mut s,msg,now,jobs,results)",`let pending = !(s.flight is .Idle)
    if msg is .Clock && s.page is .Playing && !pending && s.release is .None && now >= s.deadline && s.board is .Some(b) {
        if b.wave > 1 && b.event == "Clear" { AudioHost.mark(9,0) }
        if b.wave == 1 && b.humans == 9 && b.shots == 0 { s.pending = if b.y%2 == 0 { .Left } else { .Right } }
        if b.wave == 1 && b.humans <= 8 {
            s.pending = if b.shots == 0 || b.x == b.gun { .Fire }
                else if b.x+1 == b.gun { .LeftFire } else if b.x == b.gun+1 { .RightFire }
                else if b.x < b.gun { .Left } else { .Right }
        }
        AudioHost.mark(1,b.y)
    }
    let before = if s.board is .Some(old) { old.palette.stage } else { 0u64 }
    let intro = s.page is .Intro
    let ready = s.page is .Playing && !pending && s.release is .None && now >= s.deadline
    let card = if s.board is .Some(old) { old.card } else { WaveCard.None }
    let dropping = s.release is .Some(prior) && prior.animation.len() == 106
    let cue = if s.page is .Title { drive(mut s,.Start,now,jobs,results) }
        else { drive(mut s,msg,now,jobs,results) }
    if cue is .Intro { AudioHost.mark(2,0) }
    if intro && pending && s.flight is .Idle && s.board is .Some(_) { AudioHost.mark(71,0) }
    if intro && s.page is .Playing { AudioHost.mark(72,0) }
    if !pending && s.flight is .Waiting && !(cue is .Intro) {
        AudioHost.mark(73,if ready { 1u64 } else { 0u64 })
    }
    if !intro && pending && s.flight is .Idle { AudioHost.mark(74,0) }
    if s.board is .Some(view) {
        if card is .None && !(view.card is .None) { AudioHost.mark(4,view.completed) }
        if s.release is .Some(movie) && s.exposure > 0 {
            let active = movie.animation[s.exposure-1]
            if active.beam > 0 {
                let row = 0u64
                for px in view.pixels { if px.ink is .Beam { row = px.row } }
                AudioHost.mark(62,active.beam*256+row)
            }
            if active.wave_step > 0 {
                let id = match view.card {
                    .None => 0u64
                    .Blank => 1u64
                    .Title => 2u64
                    .Reward => 3u64
                    .Human => 4u64
                    .Reset => 5u64
                }
                AudioHost.mark(64,active.wave_step*256+id)
            }
        }
        let reg = view.palette
        if before == 0 && reg.stage > 0 { AudioHost.mark(3,reg.points) }
        if reg.stage > 0 {
            AudioHost.mark(20,reg.stage*16777216+reg.text*65536+reg.field*256+reg.border)
        } else if s.release is .Some(movie) && movie.animation.len() == 106 {
            let row = 0u64
            for px in view.pixels { if px.ink is .Retreat { row = px.row } }
            AudioHost.mark(21,s.exposure*256+row)
        }
    }
    if dropping && s.release is .None { AudioHost.mark(23,0) }
    if cue is .Explosion { AudioHost.mark(22,0) }
    if cue is .Fire { AudioHost.mark(65,0) }
    if cue is .Human { AudioHost.mark(66,0) }
    if cue is .Bonus { AudioHost.mark(67,0) }
    if pending && s.flight is .Idle && s.page is .Playing {
        if s.release is .Some(f) {
            let code = if f.event == "Lost" { 5u64 } else if f.event == "Miss" { 6u64 } else { 7u64 }
            AudioHost.mark(code,f.animation.len())
            let elapsed = 0u64
            let impact = 0u64
            if f.animation[0].beam > 0 {
                let count = 0u64
                for step in f.animation { if step.beam > 0 { count += 1 } }
                AudioHost.mark(60,if f.event == "Miss" { 0u64 } else { 22-count })
            }
            for frame in f.animation {
                elapsed += frame.span
                if frame.beam > 0 { AudioHost.mark(61,elapsed) }
                if frame.beam > 0 { impact = elapsed }
                if frame.wave_step > 0 { AudioHost.mark(63,frame.span) }
                let reg = frame.palette
                if reg.stage > 0 {
                    AudioHost.mark(33,elapsed-impact)
                    AudioHost.mark(30,reg.stage*16777216+reg.text*65536+reg.field*256+reg.border)
                } else if f.animation.len() == 106 {
                    let row = 0u64
                    for px in frame.pixels { if px.ink is .Retreat { row = px.row } }
                    AudioHost.mark(31,row)
                    AudioHost.mark(32,elapsed)
                }
            }
        } else if s.board is .Some(b) { AudioHost.mark(8,b.y) }
    }
    if cue is .End { AudioHost.mark(10,0) }
    if s.page is .Over && now >= s.deadline { AudioHost.mark(11,0); cmd.quit(); return }
    if s.failed { cmd.quit(); return }`)
    if((long||stall)&&file==="src/play.blood"){
      src=src.replace("let .Some(frame) = infer_turn",`let solving = std.perf.now_ns()
            let .Some(frame) = infer_turn`)
        .replace("session.checkpoint = frame.state",`let solved = std.perf.now_ns()
            std.sys.Stdio.eprintln("infer \${solving} \${solved}")
            session.checkpoint = frame.state`)
        .replace("cmd.after(std.time.nanos(refresh_wait(DisplayClock {},s.refresh,now,clock)),timer_message(DisplayClock {},s.refresh))",
          `let wait_ns = refresh_wait(DisplayClock {},s.refresh,now,clock)
        cmd.after(std.time.nanos(wait_ns),.Clock)
        AudioHost.mark(82,clock+wait_ns)`)
      if(!src.includes("mark(82,")||!src.includes("let solved ="))throw Error("Missing timing probes")
      if(legacy){
        // Disposable A/B control: the previous one-period grace and reset.
        src=src.replace("s.refresh = corrected(DisplayClock {},s.refresh,now)",`let period = ntsc(100)
        s.refresh = if s.refresh == 0 || now > s.refresh+period { now+period } else { s.refresh+period }`)
          .replace("refresh_wait(DisplayClock {},s.refresh,now,clock)","if s.refresh > clock { s.refresh-clock } else { 1u64 }")
        if(!src.includes("now > s.refresh+period")||src.includes("refresh_wait("))throw Error("Missing legacy control")
      }
      src=src.replace("let clock = std.perf.now_ns()",`AudioHost.mark(80,s.refresh)
        AudioHost.mark(81,now)
        let clock = std.perf.now_ns()`)
    }
    if(long&&file==="src/play.blood"){
      src=src.replace("refresh: u64 = 0","refresh: u64 = 0\n    games:u64 = 0")
        .replace("let cue = if s.page is .Title", "let cue = if s.page is .Title || (s.page is .Over && now >= s.deadline && s.games < 5)")
        .replace("if cue is .Intro { AudioHost.mark(2,0) }","if cue is .Intro { s.games += 1; AudioHost.mark(2,s.games) }")
      if(!src.includes("s.games < 5")||!src.includes("mark(80,"))throw Error("Missing replay trace hooks")
    }
    await Bun.write(join(cwd,file),src)
  }
  await Bun.write(join(cwd,"present.m"),Bun.file("tools/timing/present.m"))
  const build=Bun.spawnSync([blood,"build","--db",join(cwd,"db"),"--release","--opt","3","--lto","full","-o","stellar"],{cwd,stdout:"inherit",stderr:"inherit"})
  if(build.exitCode!==0) throw Error("build failed")
  const env={...process.env,BLOOD_BIN:"/no-compiler"}
  if(process.argv.includes("--corner")) env.STELLAR_CORNER="1"
  if(stall) env.STELLAR_STALL="1"
  const run=Bun.spawnSync([join(cwd,"stellar"),"--altirra"],{cwd,timeout:long?300000:90000,maxBuffer:32<<20,env})
  await Bun.write(log,run.stderr)
  if(run.exitCode!==0 || !run.stderr.toString().includes("present ")) throw Error(run.stderr.toString().slice(-500))
  if(long||stall){
    const gaps=Bun.spawnSync(["bun","tools/timing/gaps.js",log],{stdout:"inherit",stderr:"inherit"})
    if(gaps.exitCode!==0)throw Error("Missing delay measurements")
  }
  if(stall&&!long){
    const check=Bun.spawnSync(["bun","tools/timing/phase.js",log,...(legacy?["--legacy-clock"]:[])],{stdout:"inherit",stderr:"inherit"})
    if(check.exitCode!==0)throw Error("Clock verification failed")
  }
  const report=Bun.spawnSync(["bun",long?"tools/timing/drift.js":"tools/timing/presentation.js",log,...(legacy?["--legacy-clock"]:[])],{stdout:"inherit",stderr:"inherit"})
  if(report.exitCode!==0) throw Error("incomplete trace")
} finally {rmSync(cwd,{recursive:true,force:true})}
