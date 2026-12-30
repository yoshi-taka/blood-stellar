// Correlate surface spans with checked CFGs. Keep unresolved sites explicit.
import assert from "node:assert/strict"
import {basename} from "node:path"
import {graph,walk,checkProbe} from "./dependencies.js"
import {boundary,classify} from "./boundaries.js"
const [parser,ir,inventory="tools/ast/expressions.tsv",output="tools/ast/flow.tsv"]=process.argv.slice(2)
const rows=(await Bun.file(inventory).text()).trimEnd().split("\n").slice(1)
  .map(line=>line.split("\t")).filter(r=>r[4].startsWith("host:"))
const files=[...new Set(rows.map(r=>r[0].split(":")[0]))]
const data=new Map()
for(const file of files){
  const bytes=Buffer.from(await Bun.file(file).arrayBuffer())
  const starts=[0]
  for(let i=0;i<bytes.length;i++)if(bytes[i]===10)starts.push(i+1)
  data.set(file,{bytes,starts,spans:new Map(),ops:[]})
}
const parsed=Bun.spawnSync([parser,...files],{maxBuffer:64<<20,stderr:"inherit"})
assert.equal(parsed.exitCode,0)
let f
for(const line of parsed.stdout.toString().trimEnd().split("\n")){
  const [a,b,k]=line.split("\t")
  if(a==="file"){f=data.get(b);continue}
  if(k.startsWith("item:")||k.startsWith("trait:"))continue
  const hash=new Bun.CryptoHasher("sha256").update(f.bytes.subarray(+a,+b)).digest("hex")
  f.spans.set(`${a}:${k}:${hash}`,+b)
}
const bodies=graph(await Bun.file(ir).text(),data,basename)
checkProbe(bodies)
const instances=bodies.instances.filter(b=>!/(?:_tests|flow_probe)\.blood$/.test(b.path))
const field=instances.find(b=>b.name==="stellar.field_shade")
assert(field?.calls.has("stellar.SfxNumber_for_D8#0")&&field.calls.has("stellar.Shade_for_NightInk#0"))
console.log("Proof instances of non-test definitions:",instances.length)
const concrete=[...bodies.values()].filter(b=>!/(?:_tests|flow_probe)\.blood$/.test(b.path))
  .flatMap(b=>b.ops).filter(o=>o.dispatch.startsWith("stellar."))
assert(concrete.length>0&&concrete.every(o=>o.target),"Missing local implementation body")
console.log("Concrete local trait calls matched to checked bodies:",concrete.length)
assert(bodies.size>0)
assert(bodies.get("stellar.infer_turn")?.calls.has("stellar.verify_response"),"Missing checked call to verify_response")
assert(bodies.get("stellar.award_digits")?.calls.has("stellar.digit_masks")||
  bodies.get("stellar.stamp_award")?.calls.has("stellar.digit_masks"),"Missing digit table call")
function trace(seeds){
  const {seen,sources,calls,inputs,edges,ambient}=walk(seeds)
  const indirect=new Set(calls)
  for(const name of indirect){
    for(const target of bodies.get(name)?.calls??[])if(target.startsWith("stellar."))indirect.add(target)
  }
  return {seen,sources,calls,indirect,inputs,edges,ambient}
}
const list=s=>[...s].sort().join(",")||"-"
const policies={
  corrected:"ClockOrigin",duration:"Cadence",at_time:"Gate",after_failure:"FailureRule",
  dispatch:"Policy",combine_keys:"JoystickRow",destination:"Navigate",
  dimensions:"GridRule",digit_masks:"DigitOrder",line_metrics:"LineFit",
  field_shade:"FieldRule",text_shade:"TextRule",infer_turn:"Evaluate",
  request_for:"InputRule",encode_request:"InputRule",read_response:"ResponseRule",
  verify_response:"Evaluate",decode_signal:"Settlement",expected_raster:"RasterWitness",
  film_op:"FilmRule",sound_step:"SoundRule",submitted:"Submission",scene_for:"SceneRule"
}
const result=["location\tkind\tclassification\tmatch\tbody\toperations\tupstream operations\topen operands\tupstream calls\tfurther stellar callees\tpolicy inputs\tspan digest\tformal inputs\tcall summaries\tjoin edges\tbindings\tmulti-definition temp writes\tunsummarized calls"]
result[0]+="\tboundaries\tcontrol predicates\ttrait evidence\tcontracted calls\tambient inputs"
const stats={}
for(const [loc,fn,k,,ref,hash] of rows){
  const [path,line,col]=loc.split(":")
  const file=data.get(path)
  const lo=file.starts[line-1]+Number(col)-1,hi=file.spans.get(`${lo}:${k}:${hash}`)
  assert(hi!==undefined,`AST mismatch: ${loc}`)
  let match="exact",seeds=file.ops.filter(o=>o.lo===lo&&o.hi===hi)
  if(!seeds.length){
    match="children"
    seeds=file.ops.filter(o=>o.lo>=lo&&o.hi<=hi)
  }
  if(!seeds.length){
    const enclosing=file.ops.filter(o=>o.lo<=lo&&o.hi>=hi).sort((a,b)=>a.hi-a.lo-(b.hi-b.lo))
    match=enclosing.length?"enclosing":"unmapped"
    seeds=enclosing.filter(o=>o.lo===enclosing[0].lo&&o.hi===enclosing[0].hi)
  }
  // The wire decoder's indexing also depends on generic arity checks.
  // Follow every observed binding at the same CFG operation index.
  if(path==="src/pixels.blood"&&["decode_cell","decode_rows"].includes(fn)){
    seeds=seeds.flatMap(op=>{
      const copies=instances.filter(b=>b.name===op.body.name&&b.bindings)
      assert(copies.length,`Missing codec specialization: ${loc}`)
      return copies.map(b=>b.ops[op.index])
    })
  }
  const {seen,sources,calls,indirect,inputs,edges,ambient}=trace(seeds)
  for(const source of ambient)assert(!source.startsWith("open:"),`${loc}: ${source}`)
  for(const name of calls)indirect.delete(name)
  const policy=new Set([...calls].map(c=>policies[c.replace(/^stellar\./,"")]).filter(Boolean))
  if(match==="unmapped"&&k==="table"&&file.bytes.subarray(lo,hi).toString()==="[]")match="empty-default"
  stats[match]=(stats[match]??0)+1
  const external=new Set([...seen].filter(o=>o.call&&!o.target).map(o=>o.call))
  result.push([loc,k,ref,match,list(new Set(seeds.map(o=>o.body.name))),seeds.length,seen.size,
    list(sources),list(calls),list(indirect),list(policy),hash,list(inputs),list(edges),
    [...seen].filter(o=>o.tag==="join").length,[...seen].filter(o=>o.tag==="alias").length,
    [...seen].filter(o=>o.multi).length,list(new Set([...seen].filter(o=>o.call&&!o.target&&!o.contract).map(o=>o.call))),list(new Set([...external].map(boundary))),
    list(new Set([...seen].flatMap(o=>[...o.controls??[]].map(t=>Number.isFinite(t.lo)?`${t.lo}:${t.hi-t.lo}`:"unknown")))),
    list(new Set([...seen].filter(o=>o.dispatch).map(o=>`${o.decl}=>${o.dispatch}`))),
    list(new Set([...seen].filter(o=>o.contract).map(o=>o.call))),list(ambient)].join("\t"))
}
const missing=classify(result.join("\n"))
console.log("Uncontracted calls in local slices:",missing)
assert.equal(missing.sites,0)
console.log({sites:rows.length,bodies:bodies.size,stats})
assert(!stats.unmapped,"Review unmapped expressions")
await Bun.write(output,result.join("\n")+"\n")
