// Backward slices at every checked call, including intrinsics and calls
// inside host spans. Domain seeds are review hints, never a proof of purity.
import assert from "node:assert/strict"
import {basename,join} from "node:path"
import {graph,walk,singleProducer} from "./dependencies.js"
const [ir,dir=import.meta.dir,mode]=process.argv.slice(2)
const text=await Bun.file(ir).text()
const bodies=graph(text.split(/(?=^body\t)/m).filter(s=>!/^body\t[^\t]*(?:_tests|flow_probe)\.blood\t/.test(s)).join(""),new Map(),basename)
const rows=(await Bun.file(join(dir,"calls.tsv")).text()).trimEnd().split("\n").slice(1)
const files=new Map(),copies=new Map()
for(const b of bodies.instances){
  if(!copies.has(b.name))copies.set(b.name,[])
  copies.get(b.name).push(b)
}
for(const b of bodies.values())if(!files.has(b.path))files.set(b.path,Buffer.from(await Bun.file(b.path).arrayBuffer()))
const source=o=>Number.isFinite(o.lo)?files.get(o.body.path).subarray(o.lo,o.hi).toString().replace(/\s+/g," ").trim():""
const anchors={
  state:/\b(board|snap|checkpoint|gun|quota|humans|wave|shots|hits|seed|score|flight|page|failed|state)\b/,
  input:/\b(pending|msg|key|keys|sampling|token|joystick|Left|Right|Wait|New|Fire|LeftFire|RightFire|Sample|Pause)\b/,
  clock:/\b(deadline|pause_at|refresh|now|now_ns|due|span|delay_ns|elapsed|Clock|ntsc)\b/,
  film:/\b(release|exposure|animation|palette|pixels|card|cue|play|reel|effects|Quiet|Intro|Reel|Raster)\b/
}
const formals={drive:["state","input","clock"],update_typed:["state","input"],begin_typed:["state",null,"clock","input"],
  submit:["state",null,"input"],combine_keys:["input","input"],dispatch:["state","input"],infer_turn:[null,"state","input"],
  parse_output:["state"],decode_motion:["film"],decode_signal:["film","film","state"],project_film:["state","clock"],
  reply_time:["state","film","clock"],sample_delay:[null,"state","film","clock"],at_deadline:[null,"clock","clock"]}
const list=s=>[...s].sort().join(",")||"-"
const cache=new WeakMap()
function domains(o){
  if(cache.has(o))return cache.get(o)
  // Long spans include unrelated arms. Only use short operand spellings.
  const code=source(o)
  const result=code.length<=90?Object.keys(anchors).filter(k=>anchors[k].test(code)):[]
  cache.set(o,result)
  return result
}
// Propagate caller operands to the corresponding formal in each observed
// specialization. Merge callers only at a shared body, and keep this
// approximation separate from the local slice and its proof cut.
const origins=new Map(),edges=new Map()
function slot(b,i){
  if(!origins.has(b))origins.set(b,new Map())
  const slots=origins.get(b)
  if(!slots.has(i)){
    const seed=formals[b.name.slice(8)]?.[i]
    slots.set(i,new Set(seed?[seed]:[]))
  }
  return slots.get(i)
}
function connect(b,v,target){
  const {seen,inputs}=walk([{body:b,reads:[v]}])
  for(const p of seen)for(const d of domains(p))target.add(d)
  for(const i of inputs){
    const from=slot(b,i)
    if(!edges.has(from))edges.set(from,new Set())
    edges.get(from).add(target)
  }
}
for(const b of [...bodies.values(),...bodies.instances]){
  if(b.bounds.some(Boolean)&&!b.bindings&&copies.has(b.name))continue
  for(const o of b.ops)if(o.target){
    for(const [i,arg] of o.args.entries())connect(b,arg,slot(o.target,i))
  }
  for(const [i,c] of (b.captures??[]).entries())for(const creation of b.creations)
    connect(b.parent,creation.paths[i].split(/[.[]/)[0],slot(b,"capture:"+b.root(c)))
}
for(let changed=true;changed;){
  changed=false
  for(const [from,targets] of edges)for(const target of targets)for(const d of from)
    if(!target.has(d)){target.add(d);changed=true}
}
const out=["body\top\tcallee\tstatus\targuments\tcontrols\twithout direct proof\tproof frontier\tboundaries\targument producers\tcode\tcaller labels"]
const ids=new Set(),counts={}
const count=k=>counts[k]=(counts[k]??0)+1
for(const row of rows){
  const [file,name,index,,kind,callee,status]=row.split("\t")
  const body=bodies.get(name),site=body.ops[+index]
  assert.equal(body.path,file)
  assert.equal(site.decl||site.primitive,callee)
  assert.equal(kind,site.primitive?"intrinsic":"call")
  assert(!ids.has(name+":"+index));ids.add(name+":"+index)
  const args=new Set(),control=new Set(),open=new Set(),proof=new Set(),boundary=new Set(),producers=new Set(),outer=new Set()
  for(const b of copies.get(name)??[body]){
    const op=b.ops[+index]
    const stop=o=>{
      if(!o.target||!o.decl?.startsWith("stellar.")||!(o.ids.length||o.decl.includes("#")))return false
      proof.add(o.decl);return true
    }
    function trace(seeds,set,cut){
      const slice=walk(seeds,cut?stop:undefined)
      for(const i of slice.inputs){
        const label=formals[name.slice(8)]?.[i]
        if(label)set.add(label)
        if(!cut)for(const d of slot(b,i))outer.add(d)
        boundary.add((b.parent?"callback":"formal")+i)
      }
      for(const x of slice.ambient)boundary.add(x)
      for(const x of slice.sources)if(!b.formals.has(b.root(x))){
        boundary.add("local:"+x)
        if(!cut)for(const d of slot(b,"capture:"+b.root(x)))outer.add(d)
      }
      for(const p of slice.seen){
        if(p.contract)boundary.add(p.call||p.primitive)
        if(!p.tag||cut&&stop(p))continue
        for(const d of domains(p))set.add(d)
      }
    }
    const operands=[{body:b,reads:op.args}],terms=[...op.controls??[]]
    trace(operands,args,false);trace(terms,control,false)
    trace([...operands,...terms],open,true)
    for(const [i,v] of op.args.entries()){
      const unique=singleProducer(b,v)
      for(const p of unique?[unique]:b.defs.get(b.root(v))??[]){
        if(p.call||p.primitive)producers.add(`${i}:${p.decl||p.primitive}`)
        else if(!p.reads.length&&/^\.\w+$/.test(source(p)))producers.add(`${i}:${source(p)}`)
      }
    }
  }
  for(const d of new Set([...args,...control]))count(d)
  if(open.size)count("review")
  if(proof.size)count("frontier")
  if(!args.size&&!control.size)count("unlabelled")
  if(!args.size&&!control.size&&outer.size)count("callerOnly")
  out.push([name,index,callee,status,...[args,control,open,proof,boundary,producers].map(list),source(site).slice(0,105)||"-",list(outer)].join("\t"))
}
assert.equal(ids.size,[...bodies.values()].flatMap(b=>b.ops.filter(o=>o.call||o.primitive)).length)
const path=join(dir,"decision-paths.tsv"),result=out.join("\n")+"\n"
if(mode==="--write")await Bun.write(path,result)
else assert.equal(await Bun.file(path).text(),result,"Stale decision paths")
console.log({sites:ids.size,...counts})
