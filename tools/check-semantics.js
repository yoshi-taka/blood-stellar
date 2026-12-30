// No dependence on recorded source or CFG hashes. Compile production
// functions and the independent model together in a disposable package.
import assert from "node:assert/strict"
import {cpSync,mkdtempSync,rmSync} from "node:fs"
import {tmpdir,homedir} from "node:os"
import {join} from "node:path"
import {receipts} from "./semantics/stock.js"
import {impactTest} from "./semantics/impact.js"
import {probes} from "./semantics/services.js"
import {timing,pipe} from "./semantics/boundaries.js"
import {audioProbe} from "./semantics/output.js"
const cwd=mkdtempSync(join(tmpdir(),"stellar-semantics-"))
const blood=process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood")
let detected=0
function run(name,expected,negative=false){
  const r=Bun.spawnSync([blood,"test","--db",join(cwd,"db"),"-k","semantic matrix"+name,"--timeout","180"],
    {cwd,env:{...process.env,BLOOD_NO_VERDICT_CACHE:"1"},timeout:210000})
  const text=r.stdout.toString()+r.stderr.toString()
  assert.equal(r.exitCode,negative?1:0,text)
  assert(text.includes(`executed=${expected} passed=${negative?0:expected} failed=${negative?1:0}`),text)
  if(negative){
    assert(text.includes("semantic matrix"+name)&&/assert failed|assertion_failed/.test(text),text)
    detected++
  }
  else console.log(text.trim())
}
try{
  for(const path of ["src","typed","package.blood","package.lock"])cpSync(path,join(cwd,path),{recursive:true})
  const tests="tools/semantics/semantic_tests.blood"
  cpSync(tests,join(cwd,"src/semantic_tests.blood"))
  await Bun.write(join(cwd,"src/impact_matrix_tests.blood"),impactTest)
  const spec=await Bun.file(tests).text()
  const services=await Bun.file("tools/semantics/services.blood").text()
  const instrument=async play=>Bun.write(join(cwd,"src/service_tests.blood"),services+"\n"+probes(play))
  const play=await Bun.file("src/play.blood").text()
  await instrument(play)
  const stock=process.argv.includes("--stock")
  const clockTest=await Bun.file("tools/semantics/clock.blood").text()
  const pipeTest=(await Bun.file("tools/semantics/pipe.blood").text()).replace("DRIVER_PATH",join(cwd,"mock-driver"))
  async function boundaries(file,src){
    const generated=file==="scheduler"?clockTest+"\n"+timing(src):pipeTest+"\n"+pipe(src)
    await Bun.write(join(cwd,`src/${file}_boundary_tests.blood`),generated)
  }
  await boundaries("scheduler",await Bun.file("src/scheduler.blood").text())
  if(stock){
    const source=await receipts(cwd,blood)
    rmSync(join(cwd,"oracle-db"),{recursive:true,force:true})
    await boundaries("direct",await Bun.file("src/direct.blood").text())
    cpSync("typed/main.blood",join(cwd,"typed/main.blood"))
    await Bun.write(join(cwd,"src/oracle_tests.blood"),source)
  }
  const output=await Bun.file("tools/semantics/output.blood").text()
  const audio=await Bun.file("src/audio.blood").text()
  const device=async src=>Bun.write(join(cwd,"src/output_tests.blood"),output+"\n"+audioProbe(src))
  await device(audio)
  run("",(spec+services+output).match(/^test "semantic matrix/gm).length+2+2*Number(stock))
  if(process.argv.includes("--mutation"))for(const [old,changed] of [
    ["0x1101","0x1100"],["a.play,a.sources[i]","a.stop,a.sources[i]"],
    ["a.close_device,a.dev","a.close_device,a.ctx"],["0x800","0x801"]
  ]){
    assert.equal(audio.split(old).length,2)
    await device(audio.replace(old,changed))
    run(" audio device",1,true)
    console.log("Audio rejection:",changed)
  }
  await device(audio)
  if(process.argv.includes("--mutation"))for(const [file,old,changed] of [
    ["scheduler",".RightFire => event_rule(JoyRightFire {})",".RightFire => event_rule(QuitGame {})"],
    ["scheduler","if delay < left","if delay <= left"],
    ["scheduler","due > window","due < window"],
    ["scheduler","target > clock","target >= clock"],
    ...stock?[
      ["direct","while bytes.len() < 65536","while bytes.len() <= 65536"],
      ["direct","tape.answers.get_cloned(source) ?? request_type","tape.answers.get_cloned(\"wrong\") ?? request_type"],
      ["direct","if !results.try_send(move next).is_ok() { return true }","if !results.try_send(move next).is_ok() { return false }"]
    ]:[]
  ]){
    const src=await Bun.file(`src/${file}.blood`).text()
    assert.equal(src.split(old).length,2,old)
    const path=join(cwd,"src",file+".blood")
    const mutant=src.replace(old,changed)
    await Bun.write(path,mutant)
    await boundaries(file,mutant)
    run(file==="scheduler"?" clock boundaries":" pipe boundaries",1,true)
    console.log("Boundary rejection:",changed)
    await Bun.write(path,src)
    await boundaries(file,src)
  }
  if(process.argv.includes("--mutation"))for(const [suite,old,changed] of [
    ["services","s.muted = muted","s.muted = !muted"],
    ["services","timer_message(InputWindow {},s.refresh)","timer_message(InputWindow {},now)"],
    ["services","s.sampling = true","s.sampling = false"],
    ["window","if !ok { return 2 }","if ok { return 2 }"],
    ["window","590.0,718.0","718.0,590.0"],
    ["launch","!args.contains(\"--altirra\")","args.contains(\"--altirra\")"],
    ["launch","Select one compiler: --stock or --direct","wrong diagnostic"],
    ["worker errors","Compiler library query failed","wrong failure"],
    ["launch","if engine is .Direct && driver.is_empty()","if engine is .Direct && !driver.is_empty()"],
    ["launch","$home/.blood/bin/blood","$home/bin/blood"]
  ]){
    assert.equal(play.split(old).length,2,old)
    await instrument(play.replace(old,changed))
    run(" "+suite,1,true)
    console.log("Service rejection:",changed)
  }
  await instrument(play)
  if(process.argv.includes("--mutation"))for(const [suite,file,old,changed] of [
    ["audio device","sfx",".Step => describe_sfx(SfxType<SfxStep> {})",".Step => describe_sfx(SfxType<SfxFire> {})"],
    ["audio device","audio","if cue == slot","if cue != slot"],
    ["audio device","presentation","if cue is .Quiet { AudioAction.output","if cue is .Step { AudioAction.output"],
    ["panel tree","panel_text","${b.hits}/${b.quota}","${b.quota}/${b.hits}"],
    ["panel tree","panel_text","${first}${second}","${second}${first}"],
    ["panel tree","panel_layout","impl BoxGap<D7> for SessionBox","impl BoxGap<D6> for SessionBox"],
    ["panel tree","panel_layout","\"Fire [Space]\",.Fire","\"Fire [Space]\",.Left"],
    ["panel tree","panel_widgets","ui.Font.sized(size,face)","ui.Font.sized(size+1.0,face)"],
    ["panel tree","typed_view",".Paused => draw_panel(Panel<Frozen>",".Paused => draw_panel(Panel<Arena>"],
    ["canvas writes","window","Pt.new(x+w,y)","Pt.new(x+w+1.0,y)"],
    ["canvas writes","typed_view","stamp_cell(px,mut c,b.palette)","stamp_cell(b.pixels[0],mut c,b.palette)"],
    ["canvas writes","wave_art","c.tri_solid(bl,tr,br,ink,0)","c.tri_solid(bl,tr,tl,ink,0)"],
    ["canvas writes","wave_art","ui.Rect.new(s.x,s.y,s.w,s.h)","ui.Rect.new(s.x,s.y,s.h,s.w)"],
    ["canvas writes","wave_art","if spare > reserved","if spare >= reserved"],
    ["canvas writes","wave_art",".Reward => WaveLayer.paint(reward,numbers",".Reward => WaveLayer.paint(title,numbers"],
    ["canvas writes","presentation","if points == 0 { SceneKind.scene","if points != 0 { SceneKind.scene"],
    ["input and navigation","play","combine_keys(s.pending,msg)","combine_keys(s.pending,.Fire)"],
    ["sample gate","scheduler","token == s.refresh","token != s.refresh"],
    ["worker channels","play","s.board = next.clone()","s.board = .None"],
    ["worker channels","poll","WaitForReply,LoseWorker","WaitForReply,WaitForReply"],
    ["presentation","film","view.bonus = frame.bonus","view.bonus = frame.completed"],
    ["presentation","film","s.exposure += 1","s.exposure += 2"],
    ["key bindings","typed_view","ch: 122","ch: 121"],
    ["settlement","signals","snap.predict = ForecastMode.enabled","snap.predict = !ForecastMode.enabled"],
    ["settlement","signal_program","PlaysLast:Over:Effects<Final,EndSound,Halt>","PlaysLast:Over:Effects<Final,EndSound,Pulse>"],
    ["impact writes","stages","border:SfxNumber.value(SfxType<R> {})","border:SfxNumber.value(SfxType<R> {})+1"],
    ["worker channels","play","jobs.try_send(msg)","jobs.try_send(.New)"],
    ["wire","bridge","if bits != width","if bits < width-1"],
    ["wire","bridge","report.diagnostics.len() != 1","report.diagnostics.len() < 1"],
    ["diagnostics","bridge","parts[3].replace(\"arcade.\",\"\")","parts[3].replace(\"arcade.\",\"bad\")"],
    ["worker errors","play","results.close()\n        return","return"],
    ["wire","bridge","let draw = prepare(t${inputs.len()})","let draw = prepare(t1)"],
    ["reels","signal_program","if gun == enemy { return false }","if gun != enemy { return false }"],
    ["reels","signal_program","let b = wire_nat(data.bonus)","let b = wire_nat(data.completed)"],
    ["reels","signal_program","\"FinalAlarm\" => {","\"WrongAlarm\" => {"],
    ["ground certificates","derivation","equal_ground(a,mut t,subst[slot],value)","true"],
    ["ground certificates","derivation","s.byte(pos) != sep","s.byte(pos) == sep"],
    ...stock?[
      ["pipe boundaries","direct","\"--headers\"","\"--wrong\""],
      ["receipts","play","checkpoint = frame.state","checkpoint = \"\""],
      ["receipts","direct","tape.answers.len() >= 1024","tape.answers.len() > 1024"],
      ["receipts","direct","tape.answers.insert(source.clone(),line.clone())","tape.answers.insert(line.clone(),source.clone())"],
      ["receipts","inference","if !check_derivation(rules.source,proof,input,text)","proof.proof[1].rule = 1000000\n    if !check_derivation(rules.source,proof,input,text)"],
      ["receipts","direct","verified_frame(rules,input,request,fields[1])","read_response(request,fields[1])"],
      ["receipts","bridge","score: board[slots.score]","score: board[slots.score]+1"]
    ]:[]
  ]){
    const path=join(cwd,"src",file+".blood"),src=await Bun.file(path).text()
    assert.equal(src.split(old).length,2,old)
    await Bun.write(path,src.replace(old,changed))
    run(" "+suite,1,true)
    console.log("Behavioral rejection:",changed)
    await Bun.write(path,src)
  }
  if(process.argv.includes("--mutation")){
    assert.equal(detected,stock?65:55)
    console.log(`Detected ${detected} single-edit controls`)
  }
}finally{rmSync(cwd,{recursive:true,force:true})}
