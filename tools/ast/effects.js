// Independent of host-paths.json. Check effect bounds on the entire checked
// call graph, including generic bodies and closures. The decision inventory
// is used only to report intersections, never to exempt operations.
import assert from "node:assert/strict"
import {basename,join} from "node:path"
import {graph} from "./dependencies.js"
const raw=await Bun.file(process.argv[2]).text()
const bodies=graph(raw.split(/(?=^body\t)/m).filter(s=>!/^body\t[^\t]*(?:_tests|flow_probe)\.blood\t/.test(s)).join(""),new Map(),basename)
const rows=(await Bun.file(join(import.meta.dir,"decision-paths.tsv")).text()).trimEnd().split("\n").slice(1)
const index=new Map(rows.map(r=>{const f=r.split("\t");return [f[0]+":"+f[1],f]}))
const variants=new Map()
for(const b of bodies.instances){
  if(!variants.has(b.name))variants.set(b.name,[])
  variants.get(b.name).push(b)
}
// A lower bound on ambient dependencies, derived from API responsibilities.
// Local library operations must not be treated as external service calls.
function service(n){
  if(/^std\.sync\.Channel\./.test(n))return ["channel"]
  if(/^stellar\.AudioHost#/.test(n))return [+n.split("#")[1]<6?"loader":"audio"]
  if(/^std\.tasks\./.test(n))return /PoolTasks#[04]$/.test(n)?["worker","callback"]:["worker"]
  if(/^ui\.app\.Runner\.(send|next)$/.test(n))return ["window","clock","callback"]
  if(n==="std.time.nanos"||n==="ui.Cmds.after")return ["clock"]
  if(/^ui\.(View\.|app\.|Cmds\.quit|canvas\.Ctx\.line)/.test(n))return ["window"]
  if(n==="std.sys.spawn_io")return ["process","filesystem","environment"]
  if(n==="std.sys.IoChild.read_stdout_within")return ["process","clock"]
  if(n==="std.sys.io")return [] // constructs an IoError without performing I/O
  if(/^std\.sys\.(IoChild\.|Process#|Stdio#)/.test(n))return ["process"]
  if(n==="std.test.TempDir.with_prefix")return ["filesystem","random"]
  if(/^std\.(sys\.(Fs|write_text)|test\.TempDir\.close_quiet)/.test(n))return ["filesystem"]
  if(/^std\.(os\.args|sys\.(Env\.|command))/.test(n))return ["environment"]
  assert(/^(std\.(Map\.|Result\.|Vec\.|Eq_for_|Show_for_|Json_for_|json[._]|text\.|path\.|bytes\.|ffi\.cstr_static|sys\.(arg|timeout|in_dir|SpawnOptions\.piped)|test\.TempDir\.(path|join))|ui\.(Color\.|Font\.|StyleId\.|Insets\.|Rect\.|canvas\.(Pt\.|Ctx\.(len|tri_len|tri_solid|set_clip))))/.test(n),`Missing service semantics: ${n}`)
  return []
}
function checkContract(o){
  const label=o.body.name+":"+o.call
  const expected=service(o.call)
  assert.deepEqual(new Set(o.contract.ambient),new Set(expected),label+" ambient")
  const args=o.args.map((_,i)=>i)
  // No input can be omitted from a mutable result. Only Unit returns
  // with separately modelled mutable effects may drop all arguments.
  assert.deepEqual(new Set(o.contract.outputs.keys()),new Set([-1,...o.mut]),label)
  for(const [slot,deps] of o.contract.outputs){
    if(slot===-1&&!deps.length&&o.mut.length&&/^(std\.Show_for_|std\.Vec\.truncate|std\.bytes\.Bytes\.(clear|push_bytes)|ui\.canvas\.Ctx\.(set_clip|tri_solid))/.test(o.call))continue
    assert.deepEqual(deps,args,label+" operand omission")
  }
  return expected
}
function effects(o){
  if(o.contract)return checkContract(o)
  if(o.target)return []
  if(o.primitive==="NowNs")return ["clock"]
  if(/^TargetOs/.test(o.primitive))return ["platform"]
  if(/^(Atomic|Cell|Rt)/.test(o.primitive))return ["task-memory"]
  assert(/^(AlignOf|SizeOf|Buf(Get|GrowU8|Len|New|Push|Set|Slice)|Cast|Lend|LoadU64Le|SliceLen|Str(Byte|Len|Push|Slice|SliceCopy)|TrailingZeros|Unwind(Begin|End))$/.test(o.primitive),`Unknown effect ${o.call||o.primitive}`)
  return []
}
const summaries=new Map([...bodies.keys()].map(n=>[n,new Set()]))
const edges=new Map([...bodies.keys()].map(n=>[n,new Set()]))
const calls=[]
// Bind aliases share a root with their source. A fill or mutable argument
// through any of them counts as a write to the original formal/capture.
const writes=new Map(),formalWrites=new Set()
function written(b){
  if(writes.has(b))return writes.get(b)
  const slots=new Set(),captures=new Set((b.captures??[]).map(v=>b.root(v)))
  for(const o of b.ops){
    const roots=o.mut.map(i=>o.args[i])
    if(o.tag==="op"&&o.origin)roots.push(o.origin.split(/[.[]/)[0])
    for(const v of roots){
      const root=b.root(v)
      assert(!captures.has(root),`Callback writes a capture: ${b.name}:${o.index}`)
      for(const slot of b.formals.get(root)??[]){
        slots.add(slot)
        formalWrites.add(`${b.name}:${slot}`)
      }
    }
  }
  writes.set(b,slots)
  return slots
}
function checkBoundary(o){
  if(!o.target)return
  for(const slot of written(o.target))assert(o.mut.includes(slot),`Undeclared write through ${o.target.name} argument ${slot}`)
}
const callbacks=new Map([
  ["stellar.desktop/closure0",[0,2]],["stellar.desktop/closure3",[0,2]],
  ["stellar.desktop/closure1",[2]],["stellar.desktop/closure2",[1]],
  ["stellar.main/closure0",[]],
  ...["Column","Row","Canvas"].map(n=>[`stellar.DrawWidget_for_${n}#0/closure0`,[0]])
])
for(const b of bodies.values())if(b.parent){
  assert(callbacks.has(b.name),b.name)
  for(const copy of variants.get(b.name)??[b])
    assert.deepEqual(written(copy),new Set(callbacks.get(b.name)),b.name)
  callbacks.delete(b.name)
}
assert.equal(callbacks.size,0)
const merge=(to,from)=>{for(const v of from)to.add(v)}
function separate(o){
  const mut=o.mut.map(i=>o.body.root(o.args[i]))
  assert.equal(new Set(mut).size,mut.length,`Shared mutable roots: ${o.body.name}:${o.index}`)
  for(const [i,arg] of o.args.entries())if(!o.mut.includes(i))
    assert(!mut.includes(o.body.root(arg)),`Read through mutable alias: ${o.body.name}:${o.index}`)
}
for(const [name,b] of bodies){
  if(b.parent)edges.get(b.parent.name).add(name)
  for(const op of b.ops){
    if(!op.call&&!op.primitive)continue
    const id=name+":"+op.index,row=index.get(id)
    assert(row&&index.delete(id),id)
    assert.equal(row[2],op.decl||op.primitive,id)
    const local=new Set(),targets=new Set()
    let external=false
    for(const copy of variants.get(name)??[b]){
      const o=copy.ops[op.index]
      separate(o)
      checkBoundary(o)
      if(o.contract)external=true
      merge(local,effects(o))
      if(o.target)targets.add(o.target.name)
      if(o.call==="std.json.decode")for(const n of bodies.keys())if(n.startsWith("stellar.Json_for_CheckReport#"))targets.add(n)
    }
    merge(summaries.get(name),local)
    merge(edges.get(name),targets)
    assert.equal(external,row[3]==="contract",id)
    calls.push({op,local,targets,review:row[6]!=="-",external})
  }
}
assert.equal(index.size,0)
function propagate(){
  for(let changed=true;changed;){
    changed=false
    for(const [n,children] of edges){
      const result=summaries.get(n),before=result.size
      for(const child of children)merge(result,summaries.get(child))
      if(result.size!==before)changed=true
    }
  }
}
// Default deny: a new helper, in any file, may only perform local
// computation. Effects of its descendants count against the same budget.
const allow=new Map()
function allowFor(names,services){
  for(const n of names.split(" ")){
    const k="stellar."+n
    assert(bodies.has(k)&&!allow.has(k),n)
    allow.set(k,new Set(services.split(" ")))
  }
}
allowFor("main","clock channel process filesystem environment random worker callback task-memory platform window loader audio")
allowFor("main/closure0","worker task-memory channel process clock filesystem environment platform")
allowFor("compiler_path","environment filesystem")
allowFor("sibling rule_dir prepare_game","process filesystem")
allowFor("load_rules","filesystem")
allowFor("direct_turns","channel clock process filesystem environment")
allowFor("launch_driver compiler_check run_check","process filesystem environment")
// The generated JSON reader chooses byte order via TargetOsEnum.
allowFor("reported_type","platform")
allowFor("worker","channel clock process filesystem environment platform")
allowFor("stock_turn stock_receipt stock_answer check_frame predictions compile_frame","process filesystem environment platform")
allowFor("request_type","process filesystem clock")
allowFor("submit begin_typed drive","channel")
allowFor("update_typed desktop/closure0 desktop/closure3","clock audio channel window")
allowFor("desktop","window audio clock loader callback channel platform")
allowFor("Audio.open Audio.close init","audio loader platform")
allowFor("lookup library","platform loader")
allowFor("Audio.sound","audio")
function validate(){
  for(const [n,all] of summaries){
    for(const effect of all){
      if(effect==="window"&&/^src\/(panel_\w+|typed_view|art|art_scene|award_art|wave_art|window)\.blood$/.test(bodies.get(n).path))continue
      if(effect==="window"&&["stellar.typed_shell","stellar.desktop/closure1","stellar.desktop/closure2"].includes(n))continue
      if(effect==="platform"&&n.startsWith("stellar.Json_for_CheckReport#"))continue
      assert(allow.get(n)?.has(effect),`Forbidden transitive effect: ${n} -> ${effect}`)
    }
  }
}
propagate()
validate()
const groups={review:[0,0],external:[0,0],both:[0,0]}
for(const {local,targets,review,external} of calls){
  for(const n of targets)merge(local,summaries.get(n))
  for(const [k,v] of Object.entries({review,external,both:review&&external}))if(v)groups[k][+!!local.size]++
}
// Negative controls alter the graph and contract objects in memory, with
// no edits to the files or the approved manifest.
const recv=calls.find(c=>c.op.call==="std.sync.Channel.try_recv").op
assert.throws(()=>checkContract({...recv,contract:{...recv.contract,ambient:[]}}),/ambient/)
const insert=calls.find(c=>c.op.call==="std.Map.insert").op
const outputs=new Map(insert.contract.outputs)
outputs.set(0,[0,1])
assert.throws(()=>checkContract({...insert,contract:{...insert.contract,outputs}}),/operand omission/)
const runner=calls.find(c=>c.op.call==="ui.app.Runner.next").op
assert.throws(()=>separate({...runner,args:[runner.args[0],runner.args[0],...runner.args.slice(2)]}),/mutable roots/)
const commit=calls.find(c=>c.op.call==="stellar.accept_answer").op
assert.throws(()=>checkBoundary({...commit,mut:[]}),/Undeclared write/)
edges.get("stellar.verify_response").add("stellar.update_typed")
propagate()
assert.throws(validate,/Forbidden transitive effect/)
console.log("Sites [local only, may use external service]",groups,"checked",calls.length,
  "written formal slots",formalWrites.size,"negative controls",5)
