// Coverage of the manual inventory, plus a lexical index for further review.
import assert from "node:assert/strict"
const doc=await Bun.file("TYPE-AUDIT.md").text()
const listed=[...doc.matchAll(/`((?:src|typed)\/[a-z_]+)`/g)].map(m=>m[1]+".blood").sort()
const files=[...new Bun.Glob("{src,typed}/**/*.blood").scanSync(".")].sort()
const active=files.filter(f=>!f.endsWith("_tests.blood")&&!f.endsWith("/package.blood"))
assert.deepEqual(listed,active,"Update TYPE-AUDIT.md for added, removed or duplicate files")
// Categories describe responsibility. The second column records whether
// the branch selects a typed row or implements host mechanics.
const groups=[
  ["game","InputRule / ResponseRule","requests"],
  ["game","Navigate / joystick composition","joystick navigation"],
  ["game","TickRule / WorkerRule","poll"],
  ["presentation","generated FilmSignals / Rasterize / Settlement","signal_program"],
  ["presentation","typed stage dispatch","beam_program return_program palette_program wave_program"],
  ["presentation","SceneRule / CellRule / SoundRule / FailureRule","presentation"],
  ["presentation","HudBranch / LayerOrder","panel_layout panel_widgets typed_view"],
  ["presentation","optional HUD board projection","panel_text"],
  ["presentation","ReelPlan / ReelShape","expansion"],
  ["presentation","GridRule / RasterWitness / wire parsing","pixels"],
  ["presentation","sprite or card dispatch","art_scene wave_art"],
  ["presentation","SfxPreset","sfx"],
  ["device","PCM or OpenAL","sfx_pokey audio"],
  ["device","compiler transport, parser or solver","bridge clauses direct inference"],
  ["device","ground derivation checker","derivation"],
  ["device","worker or OS","play"],
  ["presentation","ReelShape / wire parsing","film"],
  ["presentation","FieldRule / TextRule","award_art"],
  ["game","Gate / WorkerRule","scheduler"],
]
const scope=new Map(groups.flatMap(([kind,role,files])=>files.split(" ").map(f=>[f,[kind,role]])))
function classify(file,fn,code){
  const id=file.slice(4,-6)
  if(id==="play"){
    if(fn==="submit")return ["game","Submission"]
    if(fn==="drive" || fn==="begin_typed"){
      if(/try_recv|\.Closed|\.Empty|match move result/.test(code))return ["device","channel"]
      return ["game","TickRule / WorkerRule / instruction dispatch"]
    }
    if(fn==="update_typed" && /event is/.test(code))return ["presentation","EventRule"]
    if(fn==="update_typed" && /Mute|output is/.test(code))return ["presentation","SoundRule"]
  }
  if(id==="timing" && fn==="play_span")return ["presentation","RowScale / CueRule"]
  if(id==="scheduler" && /^(sample_row|sample_op)$/.test(fn))return ["game","SampleRule / SampleAction"]
  if(id==="scheduler" && fn==="clock_mode")return ["presentation","EngineClock"]
  if(id==="scheduler" && fn==="cue_policy")return ["presentation","CueRule"]
  if(id==="film" && fn==="exposure_cue")return ["presentation","ExposureRule / ExposureBoundary"]
  if(id==="scheduler" && fn==="corrected")return ["presentation","ClockOrigin / ClockRule"]
  if(id==="scheduler" && /^(reply_time|credit_due)$/.test(fn))return ["presentation","CreditRule / ClockRule / CueRule"]
  if(id==="scheduler" && fn==="sample_delay")return ["presentation","DeadlineRule / TargetTime / Cadence"]
  if(id==="film" && fn==="read")return ["presentation","ReadPayload / ReadEnding / WireArity"]
  if(id==="scheduler" && fn==="event_op")return ["presentation","EventRule"]
  if(id==="scheduler" && /^(sample_ready|sample_delay)$/.test(fn))return ["presentation","TickRule / EventRule / Cadence"]
  if(id==="scheduler" && /^(base|refresh_wait)$/.test(fn))return ["presentation","ClockOrigin / PaceRule"]
  if(id==="film" && /^(film_row|film_op|project_film)$/.test(fn))return ["presentation","FilmRule / Delivery"]
  if(id==="wave_art" && /^(wave_span|merge_run)$/.test(fn))return ["presentation","SpanRule / MergeRule"]
  if(id==="wave_art" && fn==="probe_cell")return ["presentation","RunRule / RunDecision"]
  if(id==="wave_art" && fn==="digit_step")return ["presentation","NumberRule / DigitRule"]
  if(id==="wave_art" && fn==="triangle_slot")return ["presentation","CapacityRule / TriangleAction"]
  if(id==="audio" && fn==="sfx_amplitude")return ["presentation","EnvelopeRule"]
  if(id==="audio" && /^(advance_phase|square_level|hz)$/.test(fn))return ["presentation","PhaseRule / DutyRule"]
  if(id==="sfx_pokey" && /^(divider_due|clock_pokey|pokey_level)$/.test(fn))return ["presentation","DividerRule / VoiceRule"]
  if(id==="award_art" && fn==="award_digits" || id==="wave_art" && fn!=="paint_wave_card")
    return ["device","glyph conversion / canvas"]
  if(id==="signal_program" && fn==="running_event")return ["game","Save / Visible"]
  if(id==="bridge" && /^(choose|compile_frame|decode_predictions|query_state)$/.test(fn))
    return ["game","InputRule / forecast identity"]
  if(id==="inference" && /^(infer_turn|verify_response|verified_frame)$/.test(fn))return ["game","Evaluate / Verify"]
  if(id==="audio" && /^(samples|source_command)$/.test(fn))return ["presentation","cue dispatch"]
  assert(scope.has(id),`Classify ${file}:${fn}`)
  return scope.get(id)
}
const rows=["file:line:column\tfunction\tcategory\tresponsibility\ttoken\tsource"]
const totals={game:0,presentation:0,device:0}
for(const file of active){
  const text=await Bun.file(file).text()
  const lines=text.split("\n")
  const masked=text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"/g,
    s=>s.replace(/[^\n]/g," "))
  let fn="",count=0
  for(const [i,code] of masked.split("\n").entries()){
    const name=code.match(/\bfn\s+([\w.]+)/)
    if(name)fn=name[1]
    // A trait implementation's "for" does not introduce a loop.
    for(const site of code.matchAll(/\b(?:if|else|match|while|loop|catch|for(?=\s+(?:\([^)]*\)|\w+)\s+in\b))\b|=>|\?\??|&&|\|\|/g)){
      assert(fn,`Unscoped ${file}:${i+1}`)
      const [kind,role]=classify(file,fn,code)
      const source=lines[i].trim().replaceAll("\t"," ").slice(0,150)
      const row=[`${file}:${i+1}:${site.index+1}`,fn,kind,role,site[0],source].join("\t")
      rows.push(row)
      if(process.argv.includes("--lines"))console.log(row)
      count++
      totals[kind]++
    }
  }
  console.log(file,count,"control-flow tokens")
}
const report=rows.join("\n")+"\n"
const path="tools/runtime-branches.tsv"
if(process.argv.includes("--write"))await Bun.write(path,report)
if(process.argv.includes("--check"))assert(report===await Bun.file(path).text(),"Review runtime branches and regenerate with --write")
console.log(totals,rows.length-1,"control-flow tokens")
console.log(`${active.length}/${active.length} source files listed; ${files.length-active.length} tests/manifests excluded`)
