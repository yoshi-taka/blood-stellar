import assert from "node:assert/strict"
import {resolve} from "node:path"
const files=[...new Bun.Glob("{src,typed}/**/*.blood").scanSync(".")]
  .filter(f=>!f.endsWith("_tests.blood")&&!f.endsWith("/package.blood")).sort()
const probe="tools/ast/probe.blood"
const parser=process.argv[2]
assert(parser,"usage: bun tools/ast/audit.js <parser> [--inventory]")
const result=Bun.spawnSync([resolve(parser),probe,...files],{stderr:"inherit",maxBuffer:64<<20})
assert.equal(result.exitCode,0)
const trees=new Map()
const traits=new Set()
let tree
for(const line of result.stdout.toString().trimEnd().split("\n")){
  const [lo,hi,kind]=line.split("\t")
  if(lo==="file"){
    tree={count:Number(kind),items:[],nodes:[],holes:[]}
    trees.set(hi,tree)
    continue
  }
  const node={lo:Number(lo),hi:Number(hi),kind}
  if(kind.startsWith("trait:"))traits.add(kind.slice(6))
  else if(kind.startsWith("item:"))tree.items.push(node)
  else {
    tree.nodes.push(node)
    if(kind==="hole")tree.holes.push(node)
  }
}
assert.deepEqual([...trees.keys()],[probe,...files])
const inside=(a,b)=>a.lo>=b.lo&&a.hi<=b.hi
const rows=[]
let expressions=0
for(const [file,{count,items,nodes,holes}] of trees){
  const src=Buffer.from(await Bun.file(file).arrayBuffer())
  const text=n=>src.subarray(n.lo,n.hi).toString()
  if(file===probe){
    const relevant=nodes.filter(n=>["binary","index","if"].includes(n.kind))
    assert.deepEqual(relevant.map(text).sort(),["i < 2","i+1","i*3","values[i+1]","if i < 2 { values[i+1] } else { i*3 }"].sort())
    assert(relevant.every(n=>holes.some(h=>inside(n,h))))
    continue
  }
  expressions+=count
  items.sort((a,b)=>(a.hi-a.lo)-(b.hi-b.lo))
  const starts=[0]
  for(let i=0;i<src.length;i++)if(src[i]===10)starts.push(i+1)
  for(const node of nodes.sort((a,b)=>a.lo-b.lo||a.hi-b.hi)){
    const hole=holes.some(h=>inside(node,h))
    const expr=text(node)
    if(node.kind==="call"&&!hole&&!/\.(get|get_cloned|at|lookup|first|last)\s*\(/.test(expr))continue
    const owner=items.find(i=>inside(node,i))
    assert(owner,`${file}: ${expr.slice(0,80)}`)
    const fn=owner.kind.slice(5)
    const line=starts.findLastIndex(pos=>pos<=node.lo)
    rows.push({file,fn,kind:node.kind,hole,expr,loc:`${file}:${line+1}:${node.lo-starts[line]+1}`})
  }
}
if(process.argv.includes("--inventory")){
  for(const [file,sites] of Object.entries(Object.groupBy(rows,r=>r.file)))
    console.log(file,sites.length,[...new Set(sites.map(s=>s.fn))].join(" "))
}
const report=["location\towner\tkind\tinterpolation\ttrait or host operation\tsha256\texpression"]
const tally={}
for(const row of rows){
  const {loc,fn,kind,hole,expr}=row
  const ref=link(row)
  assert(ref,`Unassigned ${loc} ${fn} ${kind}: ${expr.slice(0,70)}`)
  if(!ref.startsWith("host:"))for(const trait of ref.split("+"))assert(traits.has(trait),`${loc}: missing ${trait}`)
  const hash=new Bun.CryptoHasher("sha256").update(expr).digest("hex")
  report.push([loc,fn,kind,hole?"yes":"-",ref,hash,expr.replace(/\s+/g," ").slice(0,110)].join("\t").trimEnd())
  tally[kind]=(tally[kind]??0)+1
}
const output=report.join("\n")+"\n"
const path="tools/ast/expressions.tsv"
if(process.argv.includes("--write"))await Bun.write(path,output)
else assert(output===await Bun.file(path).text(),"AST inventory changed: review the affected expressions before --write")
console.log({files:files.length,expressions,sites:rows.length,tally})

// Each row is pinned by its exact AST span, kind, expression digest and
// responsibility in expressions.tsv. A changed expression requires review.
function link({file,fn,kind,expr,hole}){
  const unit=file.split("/")[1].split(".")[0]
  const inFn=names=>names.split(" ").includes(fn)
  switch(unit){
    case "clauses":return "host:parse marker impls"
    case "derivation":return "host:ground derivation checker"
    case "inference":
      if(inFn("infer_turn verify_response verified_frame"))return "Evaluate+ResponseRule"
      if(inFn("write_type load_rules"))return "host:serialize or load type terms"
      return "host:unification and work queue"
    case "bridge":
      if(fn==="query_state"&&/query_term|origin|saved/.test(expr))return "QuerySource+SourceTerm"
      if(/complete_batch|pack\(\$packed\)|keys\.len\(\)/.test(expr))return "ForecastLayout+InputRule"
      if(inFn("parse_board parse_state_type")&&/slots\.|^row_type = s\[|^s\[pos\.\.p.next\]/.test(expr))return "BoardLayout"
      if(fn==="parse_seed"&&/^(if )?bits (>|!=) width/.test(expr))return "SeedWidth"
      if(fn==="check_frame"&&/request_for|encode_request|read_response/.test(expr))return "InputRule+ResponseRule"
      if(inFn("choose decode_predictions"))return "InputRule+ResponseRule"
      if(inFn("query_state compile_frame")&&/key|inputs|Boot|forecast|request/.test(expr))return "InputRule"
      if(fn==="parse_state_type"&&/running_event|terminal_event/.test(expr))return "Save+Visible"
      if(fn.startsWith("parse_")||inFn("number arguments"))return "host:wire grammar and integer bounds"
      return "host:compiler request and diagnostic transport"
    case "direct":
      if(fn==="read_receipt")return /fields\[0\]/.test(expr)?"host:compiler process and channel":"WireArity+ResponseRule+InputRule"
      if(/resident_query|read_receipt/.test(expr))return "Evaluate+ResponseRule+InputRule"
      if(/complete_batch/.test(expr))return "ForecastLayout"
      if(fn==="turn_source"||/request_for|read_response/.test(expr))return "InputRule+ResponseRule"
      return "host:compiler process and channel"
    case "timing":return {play_span:"RowScale+CueRule",row_span:"RowScale",frame_time:"VideoStandard",cycle_time:"VideoStandard",recovery_span:"Recovery+CycleAt",after_escape:"Cadence+SfxNumber"}[fn]
    case "scheduler":
      if(inFn("sample_row sample_op"))return "SampleRule+SampleAction"
      if(fn==="clock_mode")return "EngineClock+RowFlag"
      if(fn==="cue_policy")return "CueRule+RowFlag"
      return {sample_ready:"Policy+TickRule",sample_delay:"DeadlineRule+TargetTime+Cadence+EventRule+CueRule",credit_due:"CreditRule+RowFlag",reply_time:"ClockRule+ClockOrigin+RowScale+CueRule+CreditRule",event_op:"EventRule+EventAction",scheduled:"Offset+Cadence",corrected:"ClockRule+ClockOrigin",base:"ClockOrigin+OriginTime+Cadence",refresh_wait:"PaceRule+VideoStandard",gated:"Gate",at_time:"Gate",reset_op:"WorkerRule"}[fn]
    case "play":
      if(expr.startsWith("s.pending = pending_after("))return "PendingRule+JoystickMessage+InputRule"
      if(expr.startsWith("input = timer_message("))return "TimerRule+TimerMessage"
      if(expr.startsWith("if reply is .Restart"))return "ReplyAction+LaunchRule"
      if(expr.startsWith("if action is .Freeze"))return "PauseRule+PendingRule"
      if(fn==="submit")return "Submission"
      if(fn==="begin_typed")return "WorkerRule"
      if(fn==="drive"){
        if(/\.Sample|\.Keep|\.Drop|sampling|input = .Clock/.test(expr))return "SampleRule+SampleAction"
        if(/\.Empty|\.Closed|move result/.test(expr))return "LinkRule+ReceiveAction+TickRule"
        if(/\.Freeze|\.Resume|pause_at/.test(expr))return "PauseRule"
        if(/\.Begin|\.Arm|\.Key|\.Help/.test(expr))return "Policy+Gate"
        return "TickRule+ReplyAction"
      }
      if(fn==="update_typed"&&/event is/.test(expr))return "EventRule+EventAction"
      if(fn==="update_typed"&&/sampling|sample_delay/.test(expr))return "Cadence+EventRule"
      if(fn==="update_typed"&&/Mute|output|s\.muted/.test(expr))return "SoundRule"
      if(fn==="update_typed"&&/s\.refresh/.test(expr))return "ClockOrigin+ClockRule"
      if(fn==="worker"&&/infer_turn|checkpoint = frame/.test(expr))return "Evaluate"
      if(fn==="worker"&&/predict/.test(expr))return "ForecastRule"
      return "host:OS timer, worker and file access"
    case "requests":return fn==="read_response"?"ResponseRule":fn==="complete_batch"?"ForecastLayout":fn==="resident_query"?"QuerySource+InputRule":"InputRule"
    case "joystick":return "JoystickRow"
    case "navigation":return fn==="start_panel"?"Navigate":"Policy"
    case "poll":return fn==="apply"?"LinkRule+ReceiveAction":"TickRule"
    case "pixels":
      if(inFn("column gun_tail rows project_raster"))return "RasterWitness+ProjectRows+ProjectColumn+WireName"
      if(inFn("decode_rows decode_cell")&&(["index","table","assign","let-else"].includes(kind)||
        /^(number\(|cells\.len\(\)-1$|cells\.len\(\) > 0$)/.test(expr)))return "host:decode raster syntax"
      if(fn==="read_ink")return "InkRule+WireName+PaintValue"
      if(fn==="wire_fields")return "WireArity+WireName"
      if(fn==="valid")return "AxisOrder"
      if(fn==="decode_cell")return /width/.test(expr)?"GridRule":"WireArity+InkRule"
      if(fn==="decode_rows")return /height|last/.test(expr)?"GridRule+RasterSyntax":"RasterOrder+RasterSyntax+WireArity"
      if(fn==="decode_output")return "RasterWitness+Settlement"
      if(fn==="parse_output")return "ResponseRule+ReelShape"
      return "host:decode raster syntax"
    case "signal_program":
      if(fn==="running_event")return "Save+Visible"
      if(fn==="expand_payload")return "PayloadRule"
      if(fn==="decode_signal")return "Settlement"
      if(inFn("expected expected_raster board_column clipped_column"))return "Rasterize+RasterWitness"
      return "FilmSignals+ReelShape"
    case "signals":return "Settlement"
    case "film":
      if(expr.includes("play_span"))return "RowScale+FilmRule"
      if(inFn("wire_nat ReelData"))return "host:wire encoding"
      if(fn==="decode_motion")return "WireArity+PayloadRule"
      if(fn==="read")return "ReadPayload+ReadEnding+WireArity"
      if(fn==="exposure_cue"||/\.play|\.Present/.test(expr))return "Delivery+ExposureRule+ExposureBoundary"
      return "FilmRule"
    case "expansion":return fn==="expand_as"?"PayloadLayout+ReadPayload+ReelShape":"ReelPlan+ReelShape"
    case "beam_program":return "BeamWrite"
    case "return_program":return "ReturnWrite"
    case "palette_program":return fn==="blast_program"?"BlastPair":"PaletteWrite"
    case "shot_stages":return fn==="write_wave"?"WaveWrite":"BeamWrite"
    case "stages":return {StageTape:"host:stage buffer",hold_impact:"LeadIn",write_palette:"PaletteWrite",image:"ReturnImage",write_return:"ReturnWrite"}[fn]
    case "wave_program":return fn==="wave_program"?"WaveWrite+Recovery":"DescribePokeySound"
    case "sfx":return fn==="value"?"SfxNumber":"SfxPreset+DescribeSfx"
    case "sfx_pokey":
      if(inFn("start_voice divider_due"))return "DividerRule"
      if(fn==="bit")return "VoiceRule+BitAction"
      if(fn==="clock_pokey")return expr.includes("divider_due")?"DividerRule":"VoiceRule+BitAction+PokeyMix"
      if(fn==="pokey_level")return "VoiceRule+SampleSign+PokeyMix"
      if(inFn("noise_state advance_noise"))return "NoisePair+NoiseRule"
      if(fn==="render_pokey"&&/\brate\b/.test(expr)&&kind!=="for")return "PcmRule"
      if(/\bmix\.(clock|gain|bypass|pure)/.test(expr)&&kind!=="for")return "PokeyMix"
      if(fn==="render_pokey")return "host:POKEY emulation and PCM"
      if(fn==="at")return "PokeyParameter"
      if(fn==="blast_pair")return "BlastPair"
      if(fn==="sweep_write")return "SweepWrite"
      if(fn==="drop_end_sample")return "VideoStandard+PcmRule"
      return "RetreatTail+DescribePokeySound"
    case "audio":
      if(inFn("advance_phase hz phase"))return "PhaseRule+PhaseAction+Interpolate"
      if(inFn("square_level sweep"))return "DutyRule+SampleSign"
      if(fn==="pokey")return "VoiceRule+SampleSign"
      if(fn==="render_sfx"&&kind==="assign"&&expr.includes("advance_phase"))return "PhaseRule"
      if(fn==="render_sfx"&&kind==="match")return "DutyRule+DescribeWave"
      if(inFn("sfx_amplitude level fade"))return "EnvelopeRule+AttackLevel+FadeLevel"
      if(fn==="pcm_parameters"||fn==="render_sfx"&&/\b(rate|duty)\b/.test(expr)&&kind!=="for")return "PcmRule"
      if(fn==="source_order")return "SourceOrder+StageCue"
      if(fn==="source_command"||fn==="Audio.sound"&&kind==="match")return "SourceRule+SourceAction"
      if(fn==="render_sfx")return "host:PCM oscillator"
      if(fn==="samples")return "DescribeSfx"
      return "host:OpenAL buffers and playback"
    case "panel_layout":return "HudBranch"
    case "panel_widgets":return "HudBranch"
    case "panel_text":
      if(expr.includes("ammo_limit"))return "AmmoRule"
      return fn==="caption"?"PanelCaption":"PanelWords"
    case "presentation":return {scene_row:"SceneRule",scene_for:"SceneRule",digit_ink:"CellRule",sound_row:"SoundRule",sound_step:"SoundRule",after_failure:"FailureRule"}[fn]
    case "typed_view":return {stamp:"ArtValue",render:"LayerOrder+CellRule",tv_arena:"SceneRule",typed_draw:"PanelLayout"}[fn]
    case "art":case "art_scene":
      if(fn==="cell_anchor")return "CellGeometry+SfxNumber"
      return fn==="stamp_cell"?"InkRule+CellRule+CellStamp+SpriteRule":"ArtValue"
    case "award_art":
      if(fn==="pack_rows")return "GlyphRows+SfxNumber"
      if(fn==="stamp_award"&&/\b(bit|col|row)\b/.test(expr)&&!expr.includes("px."))return "ScanRule+DigitGrid"
      if(fn==="award_field")return "FrameRule"
      if(inFn("hue_table rgb"))return "HueOrder+ArtPaint"
      if(fn==="digit_masks")return "DigitOrder+Glyph"
      if(fn==="stamp_award")return kind==="index"?"DigitOrder+AwardLayout":"CellGeometry+AwardLayout+DigitGrid"
      if(fn==="color_byte"||fn==="field_rgb"&&kind==="index")return "ColorByte"
      return {paint:"Shade",field_shade:"FieldRule",text_shade:"TextRule"}[fn]
    case "wave_art":
      if(fn==="probe_cell")return "RunRule+RunDecision+ScanRule"
      if(fn==="take")return "RunDecision+RunPlan+RunStep"
      if(inFn("scan measure_axis measure_runs"))return "RunDepth+RunPlan+RunStep+CardGrid"
      if(fn==="remaining"||fn==="wave_line"&&kind==="assign"&&expr.includes("consume_run"))return "ConsumeRule+RunAction"
      if(inFn("position mask_at glyph_bit"))return "ScanRule+CellOrder+BitOrder"
      if(inFn("wave_line card_digit")&&/\bglyph_bit\(|\bbit\b/.test(expr)&&kind!=="for")return "ScanRule+BitOrder"
      if(fn==="merge_run")return "MergeRule+RunAxis"
      if(fn==="vertices")return "TriangleRule"
      if(fn==="paint")return "FrameRule+WaveLayer"
      if(fn==="triangle_slot")return "CapacityRule+TriangleAction"
      if(fn==="submit")return "host:restore canvas clip"
      if(fn==="emit"||fn==="card_alignment"||/\b(center|trailing)\b/.test(expr)&&kind==="binary")return "CardAlignment"
      if(fn==="line_metrics")return "LineFit"
      if(fn==="card_digit")return "CardGrid"
      if(inFn("digit_step write"))return kind==="index"?"DigitOrder+DigitPlan":"NumberRule+DigitRule+DigitAdvance"
      if(fn==="wave_line")return /\b(cols|rows)\b/.test(expr)?"CardGrid":/stride|\bpx\b/.test(expr)?"LineFit":"host:merge glyph runs"
      if(fn==="wave_span")return "SpanRule+SpanPath"
      if(fn==="paint_wave_card")return "WaveLayer"
      if(fn.endsWith("_masks"))return "Glyph+Lettering"
      return undefined
    case "window":return "host:canvas coordinates"
  }
}
