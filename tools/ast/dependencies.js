import assert from "node:assert/strict"
import {contract} from "./contracts.js"

const csv=s=>s.split(",").filter(Boolean)
function add(map,key,value){
  if(!map.has(key))map.set(key,new Set())
  map.get(key).add(value)
}
// Local roots of a Bind are views. A write through either root can
// contribute to a read of the other. Keep separate CFGs in separate sets.
function aliases(body){
  const parent=new Map()
  function root(v){
    while(parent.has(v))v=parent.get(v)
    return v
  }
  for(const op of body.ops)if(op.tag==="alias"){
    assert(op.reads.length===1&&op.writes.length===1)
    const a=root(op.reads[0]),b=root(op.writes[0])
    if(a!==b)parent.set(b,a)
  }
  body.root=root
  for(let i=0;i<body.arity;i++)add(body.formals,root(body.params?.[i]??`l${i}`),i)
}

// Postdominators with a shared virtual exit. For each successor, blocks
// postdominating it but not the branch depend on that branch's predicate.
function controls({blocks}){
  const exit=blocks.length
  const all=new Set([...blocks.keys(),exit])
  const post=blocks.map(()=>new Set(all))
  post.push(new Set([exit]))
  for(let changed=true;changed;){
    changed=false
    for(let i=exit-1;i>=0;i--){
      const next=blocks[i].succ.length?blocks[i].succ:[exit]
      for(const j of post[i])if(j!==i&&!next.every(k=>post[k].has(j))){
        post[i].delete(j)
        changed=true
      }
    }
  }
  for(const [i,block] of blocks.entries()){
    if(block.succ.length<2||!block.term)continue
    for(const k of block.succ)for(const j of post[k]){
      if(j===exit||post[i].has(j))continue
      for(const op of blocks[j].members)(op.controls??=new Set()).add(block.term)
    }
  }
}
// Use checked evidence, in Sig.generics order, not names inferred from
// source spelling. Cache by proof tree so two calls cannot mix bindings.
function specialize(bodies){
  const instances=new Map()
  const queue=[...bodies.values()]
  function instantiate(template,bindings){
    const key=template.name+JSON.stringify(bindings)
    if(instances.has(key))return instances.get(key)
    assert(instances.size<10000,"Unbounded proof expansion")
    const copy={...template,bindings,defs:new Map(),formals:new Map(),outputs:new Map(),calls:new Set()}
    copy.ops=template.ops.map(o=>({...o,body:copy,instance:undefined}))
    const mapped=new Map(template.ops.map((o,i)=>[o,copy.ops[i]]))
    copy.returns=template.returns.map(o=>mapped.get(o))
    copy.blocks=template.blocks.map(b=>({...b,term:mapped.get(b.term),members:b.members.map(o=>mapped.get(o))}))
    instances.set(key,copy)
    queue.push(copy)
    // Closure CFGs share their enclosing definition's generic environment.
    for(let i=0;bodies.has(`${template.name}/closure${i}`);i++){
      instantiate(bodies.get(`${template.name}/closure${i}`),bindings).parent=copy
    }
    return copy
  }
  for(const body of queue){
    const proofs=body.proofs.map(p=>p)
    for(const [i,p] of proofs.entries()){
      if(p.name.startsWith("bound:")){
        const [,param,bound]=p.name.split(":")
        proofs[i]=body.bindings?.[param]?.[bound]
      }else if(p.name==="path"||p.name.startsWith("slot:"))proofs[i]=undefined
      else proofs[i]={name:p.name,inner:p.ids.map(id=>proofs[id])}
    }
    for(const op of body.ops){
      if(!op.call||!op.ids.length)continue
      let actual=op.ids.map(i=>proofs[i])
      if(op.decl.includes("#")){
        if(!actual[0])continue
        op.call=actual[0].name+"#"+op.decl.split("#")[1]
        op.dispatch=op.call
        actual=actual[0].inner
      }
      const template=bodies.get(op.call)
      if(!template||!template.bounds.some(Boolean))continue
      const n=template.bounds.reduce((a,b)=>a+b,0)
      if(actual.length<n||actual.slice(0,n).some(p=>!p))continue
      let at=0
      const bindings=template.bounds.map(count=>{
        const row=actual.slice(at,at+count)
        at+=count
        return row
      })
      op.instance=instantiate(template,bindings)
    }
    body.calls=new Set(body.ops.map(o=>o.call).filter(Boolean))
  }
  return queue
}
export function graph(text,data,basename){
  const bodies=new Map()
  let body,file
  for(const line of text.trimEnd().split("\n")){
    const [tag,a,b,r="",w="",args="",mut="",dispatch="",ids="",paths="",origin="",primitive=""]=line.split("\t")
    if(tag==="body"){
      assert(Number.isInteger(+r)&&r!=="","Rebuild the checked CFG export")
      file=data.get("src/"+basename(a))
      body={name:b,path:a,arity:+r,bounds:csv(w).map(Number),proofs:[],defs:new Map(),formals:new Map(),calls:new Set(),ops:[],blocks:[],returns:[],outputs:new Map(),closures:new Map()}
      const owner=b.match(/^(.*)\/closure(\d+)$/)
      if(owner){
        body.parent=bodies.get(owner[1])
        const meta=body.parent.closures.get(owner[2])
        if(meta){
          assert.equal(meta.params.length,body.arity,b)
          assert(meta.creations.length,`No creation site for ${b}`)
          for(const creation of meta.creations)assert.equal(creation.paths.length,meta.caps.length,b)
          body.params=meta.params
          body.captures=meta.caps
          body.creations=meta.creations
        }
      }
      assert(!bodies.has(b),`Duplicate CFG: ${b}`)
      bodies.set(b,body)
      continue
    }
    if(tag==="closure"){
      body.closures.set(a,{params:csv(b),caps:csv(r),creations:[]})
      continue
    }
    if(tag==="capture"){
      body.closures.get(a).creations.push({index:+b,paths:csv(r)})
      continue
    }
    if(tag==="failure"){
      const block=body.blocks.at(-1)
      assert(block.succ.includes(+b))
      const cause=block.members.at(-1)
      assert(cause,`Empty fallible block in ${body.name}`)
      cause.failures??=[]
      cause.failures.push({temp:a,to:+b})
      continue
    }
    if(tag==="proof"){
      body.proofs.push({name:a,ids:csv(b)})
      continue
    }
    if(tag==="block"){
      body.blocks.push({members:csv(a).map(id=>body.ops[+id]),succ:csv(b).map(Number)})
      continue
    }
    assert(["op","alias","join","term","return"].includes(tag))
    const [lo,n]=a.split(":").map(Number)
    const concrete=/#\d+$/.test(dispatch)
    const op={body,tag,lo,hi:lo+n,call:concrete?dispatch:b,decl:b,dispatch,ids:csv(ids),reads:csv(r),writes:csv(w),args:csv(args),mut:csv(mut).map(Number)}
    op.index=body.ops.length
    op.paths=csv(paths)
    op.origin=origin
    op.primitive=primitive
    if(primitive)op.args=op.paths.map(p=>p.split(/[.[]/)[0])
    const block=body.blocks.at(-1)
    if(block){
      block.members.push(op)
      if(tag==="term")block.term=op
    }
    body.ops.push(op)
    if(tag==="return")body.returns.push(op)
    if(file&&n>0)file.ops.push(op)
    if(b)body.calls.add(op.call)
  }
  const queue=specialize(bodies)
  for(const body of queue){
    controls(body)
    // Checked graphs can already have lowered edge arguments into
    // several assignments to a single temporary. Count candidate joins
    // before alias merging, never multiple writes to an ordinary local.
    const temps=new Map()
    for(const op of body.ops)for(const v of op.writes)if(v.startsWith("t"))add(temps,v,op)
    for(const defs of temps.values())if(defs.size>1)for(const op of defs)op.multi=true
    aliases(body)
    for(const op of body.ops){
      // A catch temp is defined on the failure edge, not by the normal
      // result. Conservatively include every operand of the failing op.
      for(const {temp,to} of op.failures??[]){
        add(body.defs,body.root(temp),{body,tag:"failure",reads:op.reads,writes:[temp],
          controls:op.controls,cause:op,to})
      }
      for(const v of op.writes)add(body.defs,body.root(v),op)
      if(!op.call&&!op.primitive)continue
      const target=op.instance??bodies.get(op.call)
      if(target?.arity===op.args.length&&target.returns.length)op.target=target
      else op.contract=contract(op)
      for(const i of op.mut){
        assert(op.args[i]!==undefined)
        // A mutable formal has a separate output from the return value.
        const effect={...op,effect:i,writes:[op.args[i]]}
        add(body.defs,body.root(op.args[i]),effect)
        if(op.target&&!target.outputs.has(i))target.outputs.set(i,new Set())
      }
    }
    body.outputs.set(-1,new Set())
    body.ambient=new Map()
  }
  // Monotone summaries for direct calls, including recursive SCCs.
  // A summary is substituted at each call site, never shared across callers.
  let changed=true
  while(changed){
    changed=false
    for(const body of queue)for(const [i,summary] of body.outputs){
      const seeds=i===-1?body.returns:[{body,reads:[body.params?.[i]??`l${i}`]}]
      const {inputs,ambient}=walk(seeds)
      if(!body.ambient.has(i))body.ambient.set(i,new Set())
      for(const name of ambient)if(!body.ambient.get(i).has(name)){body.ambient.get(i).add(name);changed=true}
      for(const j of inputs)if(!summary.has(j)){summary.add(j);changed=true}
    }
  }
  bodies.instances=queue.slice(bodies.size)
  return bodies
}

export function walk(seeds,stop){
  const seen=new Set(seeds),sources=new Set(),calls=new Set(),inputs=new Set(),edges=new Set(),ambient=new Set()
  for(const op of seen){
    for(const term of op.controls??[])seen.add(term)
    if(stop?.(op))continue
    if(op.call)calls.add(op.call)
    if(op.call&&!op.target&&!op.contract)ambient.add("open:"+op.call)
    let reads=op.reads
    if(op.target||op.contract){
      const i=op.effect??-1
      for(const source of op.target?op.target.ambient.get(i)??[]:op.contract.ambient)ambient.add(source)
      const summary=(op.target??op.contract).outputs.get(i)
      reads=[...summary].map(i=>op.args[i])
      edges.add(`${op.call}:${op.effect===undefined?"return":"mut"+op.effect}<-${[...summary].sort().join("+")}`)
    }
    for(const v of reads){
      const key=op.body.root(v)
      for(const i of op.body.formals.get(key)??[])inputs.add(i)
      const producers=op.body.defs.get(key)
      if(!producers)sources.add(v)
      else for(const p of producers)seen.add(p)
    }
  }
  return {seen,sources,calls,inputs,edges,ambient}
}

// Follow a single value through copies and tuple projections only. Stop
// at joins, mutable roots, control edges and the first producing call.
export function singleProducer(body,value){
  const seen=new Set()
  while(!seen.has(value)){
    seen.add(value)
    const defs=body.defs.get(body.root(value))
    if(defs?.size!==1)return
    const [op]=defs
    if(op.effect!==undefined)return
    if(op.call||op.primitive||!op.reads.length)return op
    if(op.reads.length!==1)return
    value=op.reads[0]
  }
}

// Keep parent and child local numbers in separate scopes. Closure
// parameters are supplied by the caller; captures come from Op.Closure.
export function argumentSources(body,arg,mark){
  const {seen,inputs,ambient,sources}=walk([{body,reads:[arg]}])
  for(const k of inputs){
    if(body.parent)mark("callback",`${body.params[k]}#${k}`)
    else mark("formal",String(k))
  }
  for(const k of ambient)mark("ambient",k)
  for(const p of seen)if(p.tag==="failure"){
    mark("catch",`${p.writes[0]}<-${p.cause.call||p.cause.primitive||p.cause.index}@${p.cause.index}`)
  }
  for(const root of sources){
    if(body.formals.has(body.root(root)))continue
    const i=body.captures?.findIndex(c=>body.root(c)===body.root(root))??-1
    if(i<0||!body.creations.length){mark("unresolved",root);continue}
    for(const creation of body.creations){
      const path=creation.paths[i]
      assert(path&&body.parent.ops[creation.index],`${body.name} capture ${i}`)
      const parentRoot=path.split(/[.[]/)[0]
      mark("capture",`${root}<-${body.parent.name}.${path}@${creation.index}`)
      const upstream=argumentSources(body.parent,parentRoot,(kind,value)=>mark(kind==="unresolved"?kind:"outer-"+kind,value))
      for(const p of upstream)if(p.call||p.primitive)mark("outer-call",p.call||p.primitive)
    }
  }
  return seen
}

export function checkProbe(bodies){
  const get=name=>bodies.get("stellar.probe_"+name)
  const choose=get("choose"),flow=get("flow"),bind=get("bind")
  assert(choose&&flow&&bind,"Missing checked flow fixture")
  assert.deepEqual([...choose.outputs.get(-1)].sort(),[0,1,3])
  assert.deepEqual([...flow.outputs.get(-1)].sort(),[0,1,3])
  assert.deepEqual([...get("dispatch").outputs.get(-1)],[0])
  assert.deepEqual([...get("left").outputs.get(-1)],[0])
  assert.deepEqual([...get("right").outputs.get(-1)],[1])
  const projected=get("project").ops
  assert(projected.some(o=>o.call==="stellar.probe_write"&&o.paths[o.mut[0]]==="l0.f0"))
  assert(projected.some(o=>o.origin==="l0.f1"&&o.tag==="op"))
  assert(get("dispatch").ops.some(o=>o.target&&o.dispatch.includes("ProbeSwitch")))
  assert.deepEqual([...get("merge").outputs.get(-1)],[1])
  assert.deepEqual([...bind.outputs.get(-1)],[0])
  assert([...walk(bind.returns).seen].some(o=>o.tag==="alias"))
  assert([...walk(flow.returns).seen].some(o=>o.effect===0))
  assert([...walk(choose.returns).seen].some(o=>o.multi||o.tag==="join"))
  const raw=graph("body\tprobe\tjoin\t3\njoin\t-\t\tl0\tt0\njoin\t-\t\tl2\tt0\nreturn\t-\t\tt0",new Map(),x=>x)
  assert.deepEqual([...raw.get("join").outputs.get(-1)].sort(),[0,2])
  console.log("Checked branches, mutable outputs, pattern bindings and two generic implementations selecting opposite inputs")
}
