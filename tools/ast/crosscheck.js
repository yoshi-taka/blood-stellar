// Join host slices to production calls in the same checked body. A call
// inside a span need not supply its result, and a callee may be elsewhere.
import assert from "node:assert/strict"
import {basename} from "node:path"
import {graph,argumentSources,singleProducer,walk} from "./dependencies.js"
const [parser,flow="tools/ast/flow.tsv",calls="tools/ast/calls.tsv"]=process.argv.slice(2)
const table=async path=>(await Bun.file(path).text()).trimEnd().split("\n").slice(1).map(s=>s.split("\t"))
const rows=await table(flow),sites=await table(calls)
const files=[...new Set(rows.map(r=>r[0].split(":")[0]))]
const parsed=Bun.spawnSync([parser,...files],{maxBuffer:64<<20})
assert.equal(parsed.exitCode,0)
const spans=new Map(),sources=new Map()
let file,src,starts
for(const line of parsed.stdout.toString().trimEnd().split("\n")){
  const [a,b,k]=line.split("\t")
  if(a==="file"){
    file=b
    src=Buffer.from(await Bun.file(file).arrayBuffer())
    sources.set(file,src)
    starts=[0]
    for(let i=0;i<src.length;i++)if(src[i]===10)starts.push(i+1)
    continue
  }
  const n=starts.findLastIndex(x=>x<=+a)
  const hash=new Bun.CryptoHasher("sha256").update(src.subarray(+a,+b)).digest("hex")
  spans.set(`${file}:${n+1}:${+a-starts[n]+1}:${k}:${hash}`,[+a,+b])
}
const covered=new Set(),matched=new Set()
for(const [i,r] of rows.entries()){
  const [lo,hi]=spans.get(`${r[0]}:${r[1]}:${r[11]}`)
  for(const [j,s] of sites.entries()){
    if(s[1]!==r[4]||!r[0].startsWith(s[0]+":"))continue
    const [start,len]=s[3].split(":").map(Number)
    if(start>=lo&&start+len<=hi){covered.add(j);matched.add(i)}
  }
}
let literalPoints=0
for(const s of sites){
  if(s[5]!=="ui.canvas.Pt.new"||s[0]!=="src/wave_art.blood")continue
  const [start,len]=s[3].split(":").map(Number)
  const code=sources.get(s[0]).subarray(start,start+len).toString()
  assert(code.includes("Pt.new"))
  if(/\d+\.\d+/.test(code))literalPoints++
}
console.log({host:rows.length,withCalls:matched.size,calls:sites.length,inside:covered.size,outside:sites.length-covered.size,literalPoints})
if(!process.argv[3]||process.argv[5])assert.equal(literalPoints,0)

// Optional checked export: trace each argument separately in the observed
// specializations. Root-level may-dependencies include control and writes.
if(process.argv[5]){
  const ir=await Bun.file(process.argv[5]).text()
  const bodies=graph(ir.split(/(?=^body\t)/m).filter(s=>!/^body\t[^\t]*(?:_tests|flow_probe)\.blood\t/.test(s)).join(""),new Map(),basename)
  const instances=new Map()
  for(const b of bodies.instances){
    if(!instances.has(b.name))instances.set(b.name,[])
    instances.get(b.name).push(b)
  }
  const result=["file\tbody\top\tresolution\tdeclaration\ttargets\torigins\targument dependencies\tcall expression"]
  if(bodies.has("stellar.stock_turn")){
    if(bodies.has("stellar.read_receipt")){
      for(const owner of ["direct_turns","stock_turn"]){
        const body=bodies.get("stellar."+owner)
        assert(body.calls.has("stellar.accept_answer")&&!body.calls.has("stellar.read_response"))
        const commits=body.ops.filter(o=>o.decl==="stellar.accept_answer")
        assert.equal(commits.length,1)
        const tape=commits[0].args[0]
        assert(!body.ops.some(o=>o.origin?.startsWith(tape+".")))
        assert.deepEqual(body.ops.filter(o=>o.mut.some(i=>o.args[i]===tape)).map(o=>o.decl),["stellar.accept_answer"])
      }
      const accept=bodies.get("stellar.accept_answer")
      const validation=accept.ops.filter(o=>o.decl==="stellar.read_receipt")
      assert.equal(validation.length,1)
      assert.deepEqual(validation[0].paths,["l0.f0","l0.f1","l1","l2"])
      const effects=accept.ops.filter(o=>o.origin?.startsWith("l0.")||o.mut.some(i=>o.args[i]==="l0"))
      assert.deepEqual(effects.map(o=>o.origin||o.decl).sort(),["l0.f1","l0.f2","std.Map.insert"])
      for(const op of effects)
        assert(walk([...op.controls??[]]).seen.has(validation[0]),"Unguarded compiler tape write")
      const read=bodies.get("stellar.read_receipt")
      const decode=read.ops.find(o=>o.decl==="stellar.verified_frame")
      assert(decode?.target&&!read.calls.has("stellar.read_response"),"Receipt bypasses closed verification")
      const guards=walk([...decode.controls??[]])
      for(const name of ["stellar.resident_query","stellar.wire_fields"])
        assert(guards.calls.has(name),`Missing receipt dependency: ${name}`)
      assert([...decode.controls].some(o=>Array.from(walk([o]).inputs).length===3))
      const spelling=o=>sources.get(o.body.path).subarray(o.lo,o.hi).toString().replace(/\s+/g," ").trim()
      // Enumerate all successful exits and every channel submission, even
      // when a new caller has no lexical domain label. Reject extra exits.
      const success=new Map()
      for(const [name,expected] of Object.entries({
        stock_turn:"accept_answer(mut tape,request,line)",
        accept_answer:".Some(frame.snap)",
        read_receipt:"verified_frame(rules,input,request,fields[1])",
        infer_turn:"verify_response(rules,state,key,text)",
        verify_response:"verified_frame(rules,input,request,text)",
        verified_frame:".Some(move frame)"
      })){
        const body=bodies.get("stellar."+name)
        const exits=body.returns.filter(o=>spelling(o)!=="return .None")
        assert.deepEqual(exits.map(spelling),[expected],name)
        success.set(name,exits[0])
      }
      const checked=success.get("verified_frame")
      const gates=walk([...checked.controls??[]]).seen
      for(const expected of ['derive_goal(rules,"Verify<$input,$text>")','check_derivation(rules.source,proof,input,text)','read_response(request,text)'])
        assert([...gates].some(o=>spelling(o)===expected),expected)
      const kernel=new Set(["stellar.check_derivation"])
      for(const n of kernel){
        const body=bodies.get(n)
        assert.equal(body.path,"src/derivation.blood",n)
        for(const callee of body.calls)if(callee.startsWith("stellar."))kernel.add(callee)
      }
      for(const n of ["ground_node","instance_of","bind_ground","equal_ground","consume_ground"])
        assert(kernel.has("stellar."+n),n)
      const senders=[]
      for(const body of bodies.values())for(const op of body.ops){
        if(op.decl!=="std.sync.Channel.try_send")continue
        const producer=singleProducer(body,op.args[1])
        senders.push([body.name,spelling(op),producer?.decl||"-"].join(":"))
        if(spelling(op).includes("frame.snap"))
          assert(walk([...op.controls??[]]).calls.has("stellar.infer_turn"))
      }
      assert.deepEqual(senders.sort(),[
        "stellar.submit:jobs.try_send(msg):-",
        "stellar.worker:results.try_send(move next):stellar.stock_turn",
        "stellar.worker:results.try_send(.None):-",
        "stellar.worker:results.try_send(.Some(frame.snap)):-",
        "stellar.direct_turns:results.try_send(move next):stellar.accept_answer"
      ].sort())
      const worker=bodies.get("stellar.worker")
      const infer=worker.ops.find(o=>o.decl==="stellar.infer_turn")
      const writes=worker.ops.filter(o=>o.origin===infer.args[1])
      assert.deepEqual(writes.map(spelling),['""','checkpoint = frame.state'])
      assert(walk([...writes.at(-1).controls??[]]).seen.has(infer))
      console.log("Checked 6 success exits, 5 channel sends, resident checkpoint and compiler tape writes")
    }
    for(const [entry,required] of [["stock_turn","compiler_check"],["direct_turns","request_type"]]){
      const seen=new Set([`stellar.${entry}`])
      for(const name of seen)for(const callee of bodies.get(name)?.calls??[]){
        if(callee.startsWith("stellar."))seen.add(callee)
      }
      assert(seen.has(`stellar.${required}`))
      for(const fn of ["infer_turn","evaluate_type","write_type","load_rules","compile_frame","choose","predictions"])assert(!seen.has(`stellar.${fn}`))
      for(const fn of ["verified_frame","derive_goal","check_derivation","solve"])assert(seen.has(`stellar.${fn}`))
      for(const name of seen)if(bodies.get(name)?.calls.has("stellar.derive_goal"))
        assert.equal(name,"stellar.verified_frame","Only closed verification may invoke the solver")
    }
    const slots=instances.get("stellar.board_slots")
    assert.equal(slots.length,1)
    assert.equal(slots[0].bindings[0][0].name,"stellar.BoardLayout_D9_D0_D1_D2_D3_D4_D5_D6_D7_D8_for_BoardWire")
    assert.equal(instances.get("stellar.batch_width")[0].bindings[0][0].name,"stellar.ForecastLayout_D6_for_ForecastBatch")
  }
  if(bodies.has("stellar.event_op")){
    const entry=bodies.get("stellar.update_typed").ops.find(o=>o.decl==="stellar.event_op").target
    const routes=entry.ops.filter(o=>o.decl==="stellar.event_rule").map(o=>{
      const tag=o.target.bindings[0][0].name.split("_for_")[1]
      const action=o.target.ops.find(x=>x.decl==="stellar.EventAction#0").target
      return [tag,action.name.split("_for_")[1].split("#")[0]]
    })
    const sample=bodies.has("stellar.sample_delay")?["InputWindow"]:[]
    assert.equal(routes.length,13+sample.length)
    assert.deepEqual(Object.fromEntries(routes),{
      DisplayClock:"Renew_DisplayClock",MuteSound:"ToggleAudio",QuitGame:"ExitWindow",
      ...Object.fromEntries(["Begin","Explain","Toggle","Restart","JoyLeft","JoyRight",
        "JoyWait","JoyFire","JoyLeftFire","JoyRightFire",...sample].map(k=>[k,"DispatchOnly"]))
    })
  }
  if(bodies.has("stellar.cue_policy")){
    const routes=(owner,callee,trait)=>bodies.get("stellar."+owner).ops
      .filter(o=>o.decl==="stellar."+callee)
      .map(o=>o.target.bindings.flat().find(b=>b.name.startsWith(`stellar.${trait}_`)).name.slice(trait.length+9)).sort()
    if(bodies.has("stellar.launch_turn")){
      assert.deepEqual(routes("begin_typed","launch_turn","LaunchRule"),["Restart_SfxIntro_for_Begin"])
      assert.deepEqual(routes("drive","launch_turn","LaunchRule"),["Restart_StageQuiet_for_IssueNew"])
      assert.deepEqual(routes("begin_typed","pending_after","PendingRule"),["JoyWait_for_Begin"])
      assert.deepEqual(routes("drive","pending_after","PendingRule"),
        ["JoyWait_for_SaveTime","JoyWait_for_SendKeys","JoyWait_for_ShiftTime"])
      for(const fn of ["drive","sample_ready"])
        assert.deepEqual(routes(fn,"timer_message","TimerRule"),["DisplayClock_for_SendSample"])
      assert.deepEqual(routes("update_typed","timer_message","TimerRule"),
        ["DisplayClock_for_DisplayClock","InputWindow_for_InputWindow"])
      // A bound alone does not guarantee that the caller consumes its result.
      for(const [owner,callee,producer,count] of [["begin_typed","stellar.submit","stellar.launch_turn",1],
        ["drive","stellar.submit","stellar.launch_turn",1],["update_typed","ui.Cmds.after","stellar.timer_message",2]]){
        const body=bodies.get("stellar."+owner)
        const uses=body.ops.filter(o=>o.decl===callee&&
          singleProducer(body,o.args[2])?.decl===producer)
        assert.equal(uses.length,count,owner+" -> "+callee)
      }
    }
    if(bodies.has("stellar.credit_due")){
      assert.deepEqual(routes("update_typed","sample_delay","DeadlineRule"),
        ["WindowEnd_RowDue_AllowRow_BlockRow_BlockRow_for_InputWindow"])
      assert.deepEqual(routes("reply_time","credit_due","CreditRule"),
        ["AllowRow_AllowRow_AllowRow_BlockRow_AllowRow_AllowRow_for_DirectStepClock"])
      assert.deepEqual(routes("expand_payload","expand_as","PayloadLayout"),[
        "PlainPayload_for_BeamRun_BeamMiss","PlainPayload_for_RetreatRun","PlainPayload_for_RetreatRun",
        "ScoredPayload_for_BeamRun_BeamAward","ScoredPayload_for_BeamRun_BeamAward"])
      const decode=bodies.get("stellar.decode_motion")
      assert(decode.calls.has("stellar.expand_payload"))
      assert(!decode.calls.has("std.text.starts_with"))
      const arms=bodies.get("stellar.expand_payload").ops.filter(o=>o.decl==="stellar.expand_as")
      const endings=[]
      for(const arm of arms){
        const reader=arm.target.ops.find(o=>o.decl==="stellar.ReadPayload#0")
        assert(reader?.target)
        for(const op of reader.target.ops)if(op.decl==="stellar.ReadEnding#0")endings.push(op.target.name)
        assert(arm.target.ops.some(o=>o.decl==="stellar.ReelShape#0"&&o.index>reader.index))
      }
      assert.deepEqual(endings.sort(),["stellar.ReadEnding_for_FinishAward#0","stellar.ReadEnding_for_ShowWave#0"])
    }
    assert.deepEqual(routes("cue_policy","cue_row","CueRule"),
      ["Quiet","Intro","Step","Fire","Hit","Lost","Bonus","End","Explosion","LastDrop","Human"]
        .map(c=>(c==="Step"?"AllowRow_AllowRow_AllowRow":"BlockRow_BlockRow_BlockRow")+`_BlockRow_for_Sfx${c}`).sort())
    assert.deepEqual(routes("clock_mode","overlap","EngineClock"),
      ["AllowRow_for_LibraryMode","BlockRow_for_CommandMode","BlockRow_for_ResidentMode"])
    assert.deepEqual(routes("sample_op","sample_row","SampleRule"),
      ["DropSample_DropSample_SendSample_for_CurrentSample","KeepSample_KeepSample_KeepSample_for_OldSample"])
    assert.deepEqual(routes("exposure_cue","exposure_row","ExposureRule"),
      ["ContinueReel_for_Fold_StageQuiet","YieldReel_for_HoldFrame"])
    for(const [owner,callee] of [["main","clock_mode"],["drive","sample_op"],["project_film","exposure_cue"],
      ["play_span","cue_policy"],["sample_delay","cue_policy"],["reply_time","cue_policy"]])
      assert(bodies.get("stellar."+owner).calls.has("stellar."+callee),`${owner} -> ${callee}`)
  }
  if(bodies.has("stellar.refresh_wait")){
    const clock=name=>bodies.get(`stellar.${name}`).ops.find(o=>o.decl==="stellar.corrected").target
    const bases=b=>b.ops.filter(o=>o.decl==="stellar.OriginTime#0").map(o=>o.target.name.split("_for_")[1])
    assert.deepEqual(bases(clock("update_typed")),["KeepSlots_RefreshPeriod_F#0","FromNow#0","FromDue#0"])
    if(bodies.has("stellar.reply_time")){
      assert(bodies.get("stellar.drive").calls.has("stellar.reply_time"))
      const clocks=bodies.get("stellar.reply_time").ops.filter(o=>o.decl==="stellar.corrected").map(o=>o.target)
      assert.equal(clocks.length,2)
      assert(clocks[1].bindings.flat().some(b=>b.name==="stellar.ClockRule_D0_D0_for_DirectStepClock"))
      for(const c of clocks)assert.deepEqual(bases(c),["FromNow#0","FromDue#0","FromDue#0"])
    }else assert.deepEqual(bases(clock("drive")),["FromNow#0","FromDue#0","FromDue#0"])
    const wait=bodies.get("stellar.update_typed").ops.find(o=>o.decl==="stellar.refresh_wait").target
    assert.equal(wait.bindings[0][0].name,"stellar.PaceRule_Dec_D5_D0_D1_for_DisplayClock")
  }
  if(bodies.has("stellar.cell_anchor")){
    const callers=sites.filter(s=>s[5]==="stellar.cell_anchor")
    assert.deepEqual(callers.map(s=>s[1]).sort(),["stellar.CellStamp_P_T_tuple2_C_S_for_SpriteCell#0","stellar.stamp_award"])
    const anchors=instances.get("stellar.cell_anchor")
    assert.equal(anchors.length,1)
    assert.equal(anchors[0].bindings[0][0].name,"stellar.CellGeometry_Dec_D1_D2_Dec_D1_D1_Dec_D2_D4_Dec_D2_D2_for_ArenaGrid")
  }
  if(bodies.has("stellar.stamp_ink")){
    const target=(b,d)=>b.ops.find(o=>o.decl===`stellar.${d}`).target
    const cell=target(bodies.get("stellar.ArenaLayer_for_CellLayer#0"),"stamp_cell")
    const paths=cell.ops.filter(o=>o.decl==="stellar.stamp_ink").map(o=>{
      const ink=o.target.bindings[0][0].name.split("_for_Ink")[1]
      const draw=target(o.target,"CellStamp#0")
      assert(draw.bindings.flat().some(p=>p.name==="stellar.ArtTarget_for_ui_canvas_Ctx"))
      if(ink==="Score")return [ink,target(draw,"award_digits").name]
      assert(draw.bindings[0][0].name.endsWith(`_for_${ink}Paint`))
      const layer=target(draw,"ArtScene#0")
      assert.equal(target(layer,"ArtPaint#0").name,"stellar.ArtPaint_for_Hue#0")
      const shape=target(layer,"ArtShape#0")
      if(ink==="Spawn")assert.deepEqual(shape.ops.filter(o=>o.decl==="stellar.ArtShape#0").map(o=>o.target.name),
        ["stellar.ArtShape_for_EnemyShape#0","stellar.ArtShape_for_ArtBar#0"])
      return [ink,shape.name.split("_for_")[1].split("#")[0]]
    })
    assert.equal(paths.length,6)
    assert.deepEqual(Object.fromEntries(paths),{Enemy:"EnemyShape",Retreat:"EnemyShape",Spawn:"ArtThen",
      Beam:"ArtBar",Gun:"GunShape",Score:"stellar.award_digits"})
  }
  if(bodies.has("stellar.measure_runs")){
    // Follow the actual compiled chain from each axis. An inventory of
    // possible methods alone cannot detect a shortened nested plan.
    const targets=(body,decl)=>body.ops.filter(o=>o.decl===`stellar.${decl}`).map(o=>o.target)
    const one=(body,decl)=>{
      const found=targets(body,decl)
      assert.equal(found.length,1,`${body.name} -> ${decl}`)
      assert(found[0],decl)
      return found[0]
    }
    if(bodies.has("stellar.card_number")){
      const number=one(bodies.get("stellar.wave_number"),"card_number")
      const base=one(number,"SfxNumber#0")
      assert.equal(base.name,"stellar.SfxNumber_for_Dec#0")
      assert.deepEqual(targets(base,"SfxNumber#0").map(b=>b.name),["stellar.SfxNumber_for_D1#0","stellar.SfxNumber_for_D0#0"])
      let slot=one(number,"DigitPlan#0")
      for(let j=0;j<19;j++){
        assert.equal(slot.name,"stellar.DigitPlan_for_DigitSlot#0")
        const step=one(slot,"digit_step")
        const actions=targets(step,"DigitAdvance#0")
        assert.deepEqual(actions.map(b=>b.name),["stellar.DigitAdvance_for_StopDigits#0","stellar.DigitAdvance_for_HigherFirst#0"])
        assert.equal(targets(actions[0],"DigitPlan#0").length,0)
        one(step,"card_digit")
        slot=one(actions[1],"DigitPlan#0")
      }
      assert.equal(slot.name,"stellar.DigitPlan_for_LastDigit#0")
      one(slot,"card_digit")
      assert.equal(targets(slot,"digit_step").length,0)
    }
    const run=one(bodies.get("stellar.wave_line"),"measure_runs")
    const axes=targets(run,"measure_axis")
    assert.equal(axes.length,2)
    for(const [i,axis] of axes.entries()){
      assert.deepEqual(targets(axis,"SfxNumber#0").map(b=>b.name),[1-i,i].map(d=>`stellar.SfxNumber_for_D${d}#0`))
      let plan=one(axis,"RunPlan#0")
      for(let j=0;j<5;j++){
        assert.equal(plan.name,"stellar.RunPlan_for_ProbeRun#0")
        const choices=targets(one(plan,"probe_cell"),"RunDecision#0")
        assert.deepEqual(choices.map(b=>b.name),["StopRun","StopRun","ExtendRun"].map(n=>`stellar.RunDecision_for_${n}#0`))
        plan=one(choices[2],"RunPlan#0")
      }
      assert.equal(plan.name,"stellar.RunPlan_for_StopRun#0")
    }
  }
  if(bodies.has("stellar.project_raster")){
    const paths=new Map()
    for(const op of bodies.get("stellar.expected_raster").ops.filter(o=>o.call==="stellar.project_raster")){
      const event=op.target.bindings[0][0].name.split("_for_Wire")[1]
      const rows=op.target.ops.find(o=>o.decl==="stellar.ProjectRows#0").target
      const gun=rows.ops.find(o=>o.call==="stellar.gun_tail").target
      assert(gun.calls.has("stellar.WireName_for_InkGun#0"))
      const choices=rows.ops.filter(o=>["stellar.ProjectColumn#0","stellar.WireName#0"].includes(o.decl))
      paths.set(event,[rows.name,...choices.map(o=>o.target.name)].map(s=>s.split("_for_")[1].split("#")[0]))
    }
    const walk=["FieldRows","ClipAt","InkSpawn","InkEnemy"]
    const hit=["FieldRows","ExactColumn","InkSpawn","InkEnemy"]
    assert.deepEqual(Object.fromEntries(paths),{Walk:walk,Hit:hit,Clear:hit,
      Lost:["FieldRows","ClipAt","InkSpawn","InkRetreat"],
      Miss:["FieldRows","ClipAt","InkEnemy","InkEnemy"],Over:["GunOnly"]})
  }
  if(bodies.has("stellar.decode_rows")){
    const pairs=name=>instances.get("stellar."+name).filter(b=>b.bindings)
      .map(b=>b.ops.filter(o=>o.decl.endsWith("#0")).map(o=>o.call).join(":")).sort()
    assert.deepEqual(pairs("read_ink"),["Beam","Enemy","Gun","Retreat","Score","Spawn"].map(i=>
      `stellar.WireName_for_Ink${i}#0:stellar.PaintValue_for_${i}Paint#0`))
    const widths={WireTag:1,WireRaster:1,WireCons:2,WireRow:2,WirePair:2,WirePixel:2}
    if(bodies.has("stellar.ReadEnding_for_ShowWave#0"))
      Object.assign(widths,{FlashFields:2,AwardFields:3,WaveFields:3,ReelFields:5})
    if(bodies.has("stellar.read_receipt"))widths.ReceiptFields=2
    assert.deepEqual(pairs("wire_fields"),Object.entries(widths).map(([n,w])=>
      `stellar.SfxNumber_for_D${w}#0:stellar.WireName_for_${n}#0`).sort())
    assert.deepEqual(sites.filter(s=>s[1]==="stellar.decode_rows"&&s[5]==="stellar.AxisOrder#0")
      .map(s=>s[7]),Array(2).fill("stellar.AxisOrder_for_Increasing#0"))
  }
  if(bodies.has("stellar.link_depth")){
    for(const [fn,action] of [["empty_reply","WaitForReply"],["closed_reply","LoseWorker"]]){
      const matches=sites.filter(s=>s[1]===`stellar.${fn}`&&s[5]==="stellar.ReceiveAction#0")
      assert.deepEqual(matches.map(s=>s[7]),[`stellar.ReceiveAction_for_${action}#0`])
    }
  }
  if(bodies.has("stellar.pack_rows")){
    const masks=sites.filter(s=>s[5]==="stellar.pack_rows")
    assert.equal(masks.length,30)
    const names=[...Array.from({length:10},(_,i)=>`D${i}`),
      ...[..."ABCDEFHKLMNOPRSTUVW"].map(c=>`Wave${c}`),"WaveSpace"]
    assert.deepEqual(new Set(masks.map(s=>s[1])),new Set(names.map(n=>`stellar.Glyph_for_${n}#0`)))
    assert.deepEqual(sites.filter(s=>s[1]==="stellar.consume_run"&&s[5]==="stellar.RunAction#0")
      .map(s=>s[7]),["stellar.RunAction_for_ClearRun#0"])
    assert(sites.some(s=>s[1]==="stellar.wave_line"&&s[5]==="stellar.consume_run"))
  }
  if(bodies.has("stellar.glyph_cell")){
    for(const [body,trait,types] of [
      ["glyph_cell","CellOrder",["RowFirst"]],
      ["glyph_bit","BitOrder",["HighBitFirst"]],
      ["DrawWidget_for_Label#0","LabelStyle",["BodyInk","FailedInk","HeadingInk","HudInk","PausedInk","PromptInk","TypeInk"]]
    ]){
      const matches=sites.filter(s=>s[1]===`stellar.${body}`&&s[5]===`stellar.${trait}#0`)
      assert.equal(matches.length,1)
      assert.equal(matches[0][6],"observed")
      assert.deepEqual(matches[0][7].split(","),types.map(t=>`stellar.${trait}_for_${t}#0`))
    }
  }
  if(bodies.has("stellar.advance_phase")){
    for(const [fn,trait,expected] of [
      ["advance_phase","Interpolate#0",["LinearHz"]],
      ["advance_phase","PhaseAction#0",["KeepPhase","WrapPhase","WrapPhase"]],
      ["square_level","SampleSign#0",["PositiveSample","NegativeSample","NegativeSample"]],
      ["clock_pokey","BitAction#0",["ToggleBit","NoiseBit","HoldBit"]],
      ["pokey_level","SampleSign#1",["PositiveSample","NegativeSample"]]
    ]){
      const [name,index]=trait.split("#")
      const matches=sites.filter(s=>s[1]===`stellar.${fn}`&&s[5]===`stellar.${trait}`)
      assert.deepEqual(matches.map(s=>s[7]),expected.map(t=>`stellar.${name}_for_${t}#${index}`))
    }
  }
  const skip=bodies.get("stellar.TriangleAction_for_SkipSpan#0")
  if(skip){
    assert(!skip.ops.some(o=>o.call||o.primitive||o.origin),"SkipSpan must not submit or write")
    const slots=sites.filter(s=>s[1]==="stellar.triangle_slot"&&s[5]==="stellar.TriangleAction#0")
    assert.deepEqual(slots.map(s=>s[7]),["stellar.TriangleAction_for_ClipSpan#0","stellar.TriangleAction_for_SkipSpan#0"])
  }
  const counts={},origins={},list=set=>[...set].sort().join(",")||"-"
  for(const [j,s] of sites.entries()){
    if(covered.has(j))continue
    const [path,name,index,,,decl,status,targets]=s
    const body=bodies.get(name),op=body.ops[+index]
    assert.equal(op.decl||op.primitive,decl)
    assert.equal(op.paths.length,op.args.length)
    assert.equal(body.path,path)
    if(!sources.has(path))sources.set(path,Buffer.from(await Bun.file(path).arrayBuffer()))
    const text=o=>sources.get(path).subarray(o.lo,o.hi).toString().replace(/\s+/g," ").trim()
    const category=targets==="-"&&status==="contract"?"external":status
    counts[category]=(counts[category]??0)+1
    const flags=new Set(),copies=instances.get(name)??[body]
    const args=op.args.map((_,i)=>{
      const labels=new Set()
      function mark(k,v){flags.add(k);labels.add(v?`${k}:${v}`:k)}
      for(const b of copies){
        const arg=b.ops[+index].args[i]
        const seen=argumentSources(b,arg,mark)
        for(const p of seen){
          if(p.call)mark(p.contract?"contract":p.target?"local":"open",p.call)
          else if(p.primitive)mark("intrinsic",p.primitive)
          else if(p.writes?.length&&!p.reads.length){
            const code=text(p)
            if(/^(?:-?\d[\d_]*(?:\.\d+)?(?:[iuf]\d+)?|true|false|c?"(?:[^"\\]|\\.)*")$/.test(code))mark("literal",code.slice(0,50))
            else mark("other-leaf")
          }
        }
      }
      if(!labels.size)mark("unknown")
      return `${i}=${list(labels)}`
    })
    if(!args.length)flags.add("no-args")
    for(const key of flags)origins[key]=(origins[key]??0)+1
    result.push([path,name,index,category,decl,targets,list(flags),args.join(";")||"-",text(op).slice(0,130)||"-"].join("\t"))
  }
  assert.equal(result.length-1,sites.length-covered.size)
  if(bodies.get("stellar.desktop/closure0")?.params){
    assert.equal(origins.unresolved??0,0,"Trace each operand back to its checked definition")
    const entries=result.slice(1).map(line=>line.split("\t"))
    for(const name of ["stellar.desktop/closure0","stellar.desktop/closure3"]){
      const args=entries.find(r=>r[1]===name&&r[4]==="stellar.update_typed")[7].split(";")
      assert.equal(args[1],`1=callback:${bodies.get(name).params[1]}#1`)
      assert(args[3].includes("outer-formal:0")&&args[4].includes("outer-formal:1"))
      assert(args[5].includes("outer-call:stellar.Audio.open"))
    }
    const worker=entries.find(r=>r[1]==="stellar.main/closure0"&&r[4]==="stellar.worker")[7].split(";")
    const engine=bodies.has("stellar.stock_turn")?["std.os.args"]:[]
    for(const [i,target] of [...engine,"stellar.compiler_path","stellar.sibling","std.test.TempDir.path","std.sync.Channel.new","std.sync.Channel.new"].entries()){
      assert(worker[i].includes("outer-call:"+target),worker[i])
    }
    const errors=entries.filter(r=>r[1]==="stellar.Json_for_CheckReport#2"&&r[6].includes("catch"))
    assert.equal(errors.length,2)
    for(const row of errors){
      const producers=[...row[7].matchAll(/catch:t\d+<-([^@]+)@/g)].map(m=>m[1])
      assert.deepEqual(new Set(producers),new Set(["std.Json_for_Vec#2","std.json_derive_next_field","std.json.skip_value_at"]))
    }
  }
  console.log({counts,origins})
  const output=result.join("\n")+"\n",dest=process.argv[6]
  assert(dest&&!dest.startsWith("--"),"Pass the destination .tsv before --write")
  if(process.argv.includes("--write"))await Bun.write(dest,output)
  else assert(output===await Bun.file(dest).text(),"Stale outside call review")
}
