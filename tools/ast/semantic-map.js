// Local dependency witnesses, not a dynamic trace. Do not propagate test
// labels through shared caller arguments, the runner or the event loop.
import assert from "node:assert/strict"
export function semanticMap({sites,src,edges,paths,live,flags,cleanup}){
  const id=o=>`${o.body.name}:${o.index}`
  const text=o=>Number.isFinite(o.lo)?src.get(o.body.path).subarray(o.lo,o.hi).toString().replace(/\s+/g," ").trim():""
  const observations=new Map(),nodes=new Map(),via=new Map(),targets=new Map()
  for(const {op,targets:t} of sites){nodes.set(id(op),op);targets.set(id(op),t)}
  // Only operations whose result is compared by an oracle. Keep the
  // complete set of local controlling predicates and stores for each.
  for(const {b,op} of sites){
    const n=b.name.slice(8),code=text(op)
    const observe=(suite,what)=>{
      const k=id(op)
      if(!observations.has(k))observations.set(k,new Set())
      observations.get(k).add(`${suite}:${what}`)
    }
    const field=op.tag==="op"&&op.origin?.includes(".")?code.match(/^([\w.]+)\s*[-+]?=/)?.[1]:null
    if(["drive","submit","begin_typed","project_film"].includes(n)){
      const suite=n==="project_film"?"presentation":n==="begin_typed"?"navigation":n==="submit"?"channels":"drive"
      if(field?.startsWith("s."))observe(suite,field)
      if(op.tag==="return")observe(suite,"cue")
      if(["std.sync.Channel.try_send","std.sync.Channel.try_recv"].includes(op.decl))observe("channels","queue")
      if(op.mut.some(i=>op.paths[i]==="l0"))observe(suite,"app")
    }
    if(n==="tv_bind"&&op.decl==="ui.View.key")observe("key-bindings","message")
    if(n==="worker"&&op.decl==="std.sync.Channel.try_send")
      observe(code.includes("next")?"transport":"stock-worker","reply")
    if(n==="decode_signal"&&op.tag==="return")observe("settlement","verdict")
    if(n==="decode_signal"&&op.decl==="stellar.settle")observe("settlement","snapshot")
    if(n==="settle"&&field?.startsWith("snap."))observe("settlement",field)
    if(n==="award_stages"&&op.mut.length&&["stellar.write_palette","stellar.hold_impact","BufPush"].includes(op.decl||op.primitive))
      observe("impact","registers+time+pixels+cue")
    if(n==="accept_answer"){
      if(field?.startsWith("tape."))observe("stock",field)
      if(op.decl==="std.Map.insert")observe("stock","cache")
      if(op.tag==="return")observe("stock","result")
    }
    if(op.tag==="return"){
      if(["parse_state_type","reported_type","query_state"].includes(n))observe("wire",n)
      if(/^ReelShape_for_WirePlays\w+#0$/.test(n)||n==="expand_payload")observe("reels","verdict")
      if(["ground_node","equal_ground","consume_ground","instance_of"].includes(n))observe("ground-certificates","verdict")
      if(["request_for","resident_query","combine_keys"].includes(n))observe("navigation","encoding")
      if(["check_derivation","verified_frame","read_receipt"].includes(n))observe("stock","acceptance")
      if(["sample_op","sample_ready","sample_row"].includes(n))observe("sample","gate")
      if(["observe_tick","at_deadline","reply_time","submitted"].includes(n))observe("channels","poll")
      if(["film_op","play_span","exposure_cue"].includes(n))observe("presentation","frame")
    }
  }
  for(const [sink,checks] of observations){
    const owner=nodes.get(sink).body.name
    const pending=new Map([[sink,[]]])
    for(const [k,trail] of pending){
      const op=nodes.get(k)
      if(op?.call||op?.primitive){
        if(!via.has(k))via.set(k,new Map())
        for(const test of checks)if(!via.get(k).has(test))
          via.get(k).set(test,[...trail,sink.split(":").at(-1)].join(">"))
      }
      const branch=op?.tag==="term"||op?.failures
      for(const upstream of edges.get(k)??[]){
        if(!upstream.startsWith(owner+":")||pending.has(upstream))continue
        pending.set(upstream,branch?[op.index,...trail]:trail)
      }
    }
  }
  // Reverse from observed outputs into callees only. Never walk from a
  // formal to an arbitrary caller, or across synthetic queue/runner edges.
  function trace(graph){
    const witness=new Map()
    for(const [k,tests] of observations)witness.set(k,{test:[...tests][0],path:k})
    for(const [k,w] of witness){
      const owner=k.split(":")[0]
      for(const v of graph.get(k)??[]){
        if(witness.has(v)||!v.includes(":"))continue
        const callee=v.split(":")[0]
        if(owner!==callee&&!targets.get(k)?.has(callee))continue
        witness.set(v,{test:w.test,path:owner===callee?w.path:`${k}>${w.path}`})
      }
    }
    return witness
  }
  const witness=trace(edges)
  // Removing every caller's edge into compiler_check must sever its
  // transport witness, even with a spurious edge from a different body.
  const probe="stellar.compiler_check:2"
  assert.equal(witness.get(probe)?.test,"transport:reply")
  const cut=new Map(edges)
  for(const [k,vs] of edges)if(targets.get(k)?.has("stellar.compiler_check"))
    cut.set(k,new Set([...vs].filter(v=>!v.startsWith("stellar.compiler_check:"))))
  cut.set("stellar.worker:35",new Set([...cut.get("stellar.worker:35"),probe]))
  assert(!trace(cut).has(probe))
  // Keep instrumented service observations separate from the original
  // graph: a fake sound sink cannot justify the native audio implementation.
  const groups={
    "audio":["audio","sfx"],"rendering":["wave_art","award_art","presentation","typed_view","window"],
    "panels":["panel_layout","panel_text","panel_widgets"],"driver":["direct"],
    "scheduler":["scheduler"],"json":["bridge"],"play":["play"]
  }
  function service(op){
    const n=op.body.name.slice(8),callee=op.decl||op.primitive
    if(n==="update_typed")return "services:clock+commands+state"
    if(n==="compiler_path"||n==="sibling")return "launch:path"
    if(n==="worker")return "worker-errors:diagnostic+closed"
    if(n==="prepare_game"||n==="rule_dir")return "launch:files"
    if(n==="main"){
      if(callee==="std.test.TempDir.with_prefix"||callee==="std.test.TempDir.path")return "launch:directory"
      if(callee==="std.sys.Stdio#4")return "launch:diagnostic"
      if(callee==="std.sync.Channel.release")return "launch:release-order"
      if(callee==="std.sync.Channel.new")return "launch:requested-capacity"
      if(callee==="std.Vec.contains"||callee==="std.text.is_empty")return "launch:selection"
      if(callee==="std.sync.Channel.close"||callee==="std.tasks.Task.join_ok")return "launch:shutdown"
    }
    if(n==="typed_shell"||/^desktop\/closure[03]$/.test(n))return "window:dispatch"
    if(n==="desktop"&&!callee.startsWith("Unwind"))return "window:order"
    return "-"
  }
  // These are observations of host outputs, not proofs about an OS or GPU.
  // Pin the exact number of call sites per observed operation family.
  const outputs=[
    ["audio","audio-device:library+symbols",8,/^(library|lookup)$/],
    ["audio","audio-device:setup+uploads",32,/^init$/],
    ["audio","audio-device:teardown",5,/^Audio\.close$/],
    ["audio","audio-device:source-commands",8,/^(Audio\.sound|source_command)$/],
    ["audio","audio-device:pcm-lengths",15,/^(samples|sfx_description)$/],
    ["panels","panel-tree:layout",10,/^PanelBox_for_(Card|Controls|Main|Menu|Session)Box#0$/],
    ["panels","panel-tree:widgets",7,/^DrawWidget_for_(Button|Canvas|Column|Label|Row)#0$/],
    ["panels","panel-tree:captions",25,/^PanelCaption_for_(Ammo|FrameType|RowType)Text#0$/],
    ["panels","panel-tree:hud",22,/^PanelWords_for_(BoardCounters|BoardStats|JoinText|RecordedTally)#0$/],
    ["rendering","panel-tree:page",6,/^typed_draw$/],
    ["rendering","audio-device:mute",2,/^sound_row$/],
    ["rendering","canvas-writes:arena",12,/^(scene_for|tv_arena|ArenaLayer_for_(Award|Cell|Card)Layer#0)$/],
    ["rendering","canvas-writes:strokes",5,/^(bar|color|frame_rect)$/],
    ["rendering","canvas-writes:card",11,/^(paint_wave_card|WaveLayer_for_WaveField#0)$/],
    ["rendering","canvas-writes:overflow",8,/^(triangle_slot|vertices|wave_span|TriangleAction_for_ClipSpan#0)$/]
  ]
  const totals={},gaps=new Map(),baseline={},evidence={},units=[]
  const predicates=new Map()
  for(const {op} of sites)if(op.tag==="term"){
    for(const v of op.reads)for(const d of op.body.defs.get(op.body.root(v))??[]){
      const k=id(d.cause??d)
      if(!predicates.has(k))predicates.set(k,new Set())
      predicates.get(k).add(id(op))
    }
  }
  const lines=["site\tfile:byte\tgroup\tcallee\tstatus\toracle:field=branch>sink\tcall\tcallee-to-observation\tprior-gap-class\tservice-test"]
  for(const r of paths){
    const review=r[6]!=="-",external=r[3]==="contract"
    if(!review&&!external)continue
    const k=r[0]+":"+r[1],op=nodes.get(k)
    assert(op,k)
    const w=witness.get(k)
    if(via.has(k))assert(w,k)
    let status=!live.has(r[0])?"outside-main":via.has(k)?"local-link":w?"callee-link":"no-link"
    if(status==="local-link"||status==="callee-link"){
      // Calls can both branch and write. Keep individual control and
      // operand identities instead of inferring execution from a sink.
      const guards=[...(op.controls??[])].map(id)
      const failures=(op.failures??[]).map(f=>f.to)
      const writes=op.mut.map(i=>`${i}:${op.paths[i]??op.args[i]}`)
      if(op.origin)writes.push("fill:"+op.origin)
      if(!writes.length&&/^(StrPush|BufPush)$/.test(op.primitive))writes.push("buffer:"+op.reads[0])
      units.push({site:k,status,file:op.body.path,offset:op.lo,call:r[2],guards,feeds:[...(predicates.get(k)??[])],failures,writes,
        role:failures.length?"fallible":writes.length?"write":"value",code:text(op)})
    }
    let category="-",test="-"
    if(status==="no-link"){
      const file=op.body.path.slice(4,-6)
      category=Object.keys(groups).find(c=>groups[c].includes(file))
      assert(category,k)
      baseline[category]=(baseline[category]??0)+1
      const observed=outputs.filter(([group,,,re])=>category===group&&re.test(r[0].slice(8)))
      if(observed.length){
        assert.equal(observed.length,1,k)
        test=observed[0][1]
        status="output-link"
      }
      if(category==="play")test=service(op)
      if(category==="play"&&test!=="-")status="service-link"
      if(category==="scheduler"){
        const fn=r[0].slice(8)
        assert(["sample_delay","event_op","refresh_wait"].includes(fn),k)
        test="clock-boundaries:"+fn
        status="boundary-link"
      }
      if(category==="driver"){
        if(r[0]==="stellar.append_reply"||r[0]==="stellar.request_type"&&[13,20,21,30,53,60,67,76,80].includes(+r[1])){
          test="pipe:framing"
          status="framing-link"
        }
        else if(r[0]==="stellar.request_type")test="pipe:read"
        else if(r[0]==="stellar.launch_driver")test="pipe:startup"
        else {
          assert.equal(r[0],"stellar.direct_turns")
          // One deferred abort is observed per exit. It cannot by itself
          // identify individual compiler-generated cleanup operations.
          if(!["std.sys.IoChild.abort","UnwindBegin","UnwindEnd"].includes(r[2]))test="pipe:turn"
        }
        if(test!=="-"&&status==="no-link")status="boundary-link"
      }
      if(category==="json"){
        assert(/^stellar\.Json_for_CheckReport#[023]$/.test(r[0]))
        test="diagnostics:codec-io"
        status="codec-io"
      }
      if(status==="no-link"){
        assert(cleanup.has(k),`Unaccounted site ${k}`)
        test="lifecycle:"+cleanup.get(k).filter(x=>!x.startsWith("cfg")).join(",")
        status="cleanup-cfg"
      }
      evidence[test]=(evidence[test]??0)+1
    }
    for(const [group,include] of Object.entries({review,external,union:true}))if(include){
      const bin=totals[group]??={}
      bin[status]=(bin[status]??0)+1
    }
    if(status==="outside-main"||status==="no-link")gaps.set(op.body.path,(gaps.get(op.body.path)??0)+1)
    if(flags.includes("--gaps")&&(category==="-"&&status!=="outside-main"))continue
    const links=[...(via.get(k)??[])].map(([t,path])=>`${t}=${path}`).join(";")
    lines.push([k,op.body.path+":"+(Number.isFinite(op.lo)?op.lo:"-"),review&&external?"both":review?"review":"external",
      r[2],status,links||"-",text(op).slice(0,130),w?`${w.test}=${w.path}`:"-",category,test].join("\t"))
  }
  assert.deepEqual({...baseline},{rendering:44,audio:68,play:85,driver:56,panels:64,scheduler:23,json:15})
  assert.equal(totals.union["framing-link"],14)
  for(const [,test,count] of outputs)assert.equal(evidence[test],count,test)
  assert.equal(totals.union["cleanup-cfg"],37)
  assert.equal(units.length,624)
  if(flags.includes("--units"))console.log(JSON.stringify(units))
  else if(flags.includes("--list")||flags.includes("--gaps"))console.log(lines.join("\n"))
  else console.log({observations:observations.size,cleanupControls:cleanup.controls,totals,baseline,evidence,gaps:Object.fromEntries([...gaps].sort((a,b)=>b[1]-a[1]))})
}
