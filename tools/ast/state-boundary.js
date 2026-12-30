// Check the complete rule-file set and the field writes on the path
// from solver output to the screen. No decision-path labels are used.
import assert from "node:assert/strict"
import {basename} from "node:path"
import {graph} from "./dependencies.js"
const root=new URL("../../",import.meta.url)
const files=[...new Bun.Glob("typed/*.blood").scanSync(root.pathname)]
  .filter(f=>!/(main|package)\.blood$/.test(f)).sort()
const play=await Bun.file(new URL("src/play.blood",root)).text()
const manifest=play.match(/fn rule_files\(\)[^{]*\{([^}]+)\}/)[1]
assert.deepEqual([...manifest.matchAll(/"(\w+\.blood)"/g)].map(m=>"typed/"+m[1]).sort(),files)
let impls=0,functions=0
function markerFile(text){
  const src=text.replace(/\/\/.*$/gm,"").replace(/\s+/g," ").trim()
  const leftovers=src.replace(/(?:@derive\(Copy\) )?pub (?:struct|trait) [\w ,<>:()+]+?\{ *\}/g,"")
    .replace(/\bimpl(?:<| )[\w ,<>:()+]+?\{ *\}/g,()=>{impls++;return ""})
    .replace(/pub fn \w+[\w ,<>:()+]+-> ([\w ,<>]+?) *\{ ([\w ,<>]+?) *\{ *\} *\}/g,(_,ret,value)=>{
      assert.equal(value.replaceAll(" ",""),ret.replaceAll(" ",""))
      functions++;return ""
    })
  assert.equal(leftovers.trim(),"namespace arcade;","Unexpected runtime rule: "+leftovers.trim().slice(0,140))
}
for(const f of files)markerFile(await Bun.file(new URL(f,root)).text())
assert.throws(()=>markerFile("namespace arcade; impl A for B { fn decide() {} }"))
assert.throws(()=>markerFile("namespace arcade; pub fn x() -> Z { if false { Z {} } }"))
console.log({ruleFiles:files.length,emptyImpls:impls,constructorOnlyFunctions:functions})

const ir=await Bun.file(process.argv[2]).text()
const bodies=graph(ir.split(/(?=^body\t)/m).filter(s=>!/^body\t[^\t]*(?:_tests|flow_probe)\.blood\t/.test(s)).join(""),new Map(),basename)
const sources=new Map()
for(const b of bodies.values())if(!sources.has(b.path))sources.set(b.path,Buffer.from(await Bun.file(new URL(b.path,root)).arrayBuffer()))
const spell=o=>sources.get(o.body.path).subarray(o.lo,o.hi).toString().replace(/\s+/g," ").trim()
const live=new Set([bodies.get("stellar.worker")])
for(const b of live)for(const op of b.ops){
  if(op.target)live.add(op.target)
  else if(op.call)assert(op.contract,`Unresolved worker call: ${op.call}`)
}
const reachable=new Set([...live].map(b=>b.name))
for(const name of ["compile_frame","check_frame","predictions","choose","direct_worker"])
  assert(!reachable.has("stellar."+name),name)
for(const name of ["infer_turn","verified_frame","accept_answer","parse_state_type","decode_output","settle"])
  assert(reachable.has("stellar."+name),name)
const allowed={
  worker:[],infer_turn:[],verify_response:[],verified_frame:[],read_receipt:[],stock_turn:[],direct_turns:[],
  accept_answer:["tape.answers = Map.new()","tape.state = frame.state"],
  parse_state_type:[],read_response:[],decode_signal:[],
  decode_output:["p.snap.pixels = decode_pixels(pair[1]) ?? return .None"],
  parse_output:["frame.snap.animation = reel.frames"],
  settle:["snap.banner = BannerText.text(Widget<W> {})","snap.page = SignalPage.page(Panel<P> {})",
    "snap.predict = ForecastMode.enabled(Panel<M> {})","snap.cue = SignalSound.cue(Panel<S> {})","snap.delay_ns = SignalClock.delay(Panel<C> {})"],
  project_film:["s.failed = true","view.pixels = frame.pixels.clone()","view.palette = frame.palette",
    "view.card = frame.card","view.completed = frame.completed","view.bonus = frame.bonus",
    "s.board = .Some(move view)","s.deadline += play_span(s.film_speed,next.cue,frame.span)","s.exposure += 1","s.page = next.page",
    "s.deadline += play_span(s.film_speed,next.cue,next.delay_ns)","settled.animation = []","s.board = .Some(move settled)","s.release = .None"]
}
function writes(name,ops){
  assert.deepEqual(ops.filter(o=>o.tag==="op"&&o.origin?.includes(".")).map(spell).sort(),[...allowed[name]].sort(),name)
}
const effects={
  worker:["l9:stellar.stock_turn"],
  stock_turn:["l2:stellar.accept_answer"],
  direct_turns:["l5:stellar.request_type","l6:stellar.accept_answer"],
  accept_answer:["l0.f2:std.Map.insert"],
  verified_frame:[...Array(2).fill("l6:StrPush"),...Array(2).fill("l6:std.Show_for_str#0")],
  decode_output:["l4.f0:stellar.decode_signal"],
  decode_signal:[...Array(16).fill("l2:stellar.settle"),...Array(2).fill("l3:StrPush"),...Array(3).fill("l3:std.Show_for_str#0")]
}
for(const name of Object.keys(allowed)){
  const {ops}=bodies.get("stellar."+name)
  writes(name,ops)
  const args=ops.flatMap(o=>o.mut.map(i=>`${o.paths[i]}:${o.call||o.primitive}`))
  assert.deepEqual(args.sort(),(effects[name]??[]).sort(),name)
}
const commit=bodies.get("stellar.accept_answer").ops
assert.throws(()=>writes("accept_answer",commit.filter(o=>spell(o)!=="tape.state = frame.state")))
assert.throws(()=>writes("verified_frame",commit))
const setters=[]
for(const b of bodies.values())for(const o of b.ops){
  if(o.tag!=="op"||!o.origin?.includes("."))continue
  const s=spell(o)
  if(/\.(board|release|checkpoint|state|gun|x|y|shots|hits|quota|humans|wave|score)\s*[-+*/]?=/.test(s))
    setters.push(`${b.name}:${s}`)
}
assert.deepEqual(setters.sort(),[
  "stellar.accept_answer:tape.state = frame.state",
  "stellar.begin_typed:s.board = .None","stellar.begin_typed:s.release = .None",
  "stellar.drive:s.board = next.clone()","stellar.drive:s.release = next.clone()",
  "stellar.project_film:s.board = .Some(move view)","stellar.project_film:s.board = .Some(move settled)",
  "stellar.project_film:s.release = .None","stellar.ReadPayload_for_ScoredPayload#0:data.score = decode_pixels(\"Tag<${flash[1]}>\") ?? return false",
  "stellar.choose:session.checkpoint = frames[i].state.clone()","stellar.compile_frame:session.checkpoint = frame.state"
].sort())
console.log({checkedBodies:bodies.size,workerTargets:reachable.size,fieldWriteAllowLists:Object.keys(allowed).length,
  mutableArguments:Object.values(effects).flat().length,selectedWrites:setters.length})
