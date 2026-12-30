// Closed inventory of the checked host. No lexical domain filter. Run at
// repository root; --list streams the detailed rows without storing a copy.
import assert from "node:assert/strict"
import {basename,join} from "node:path"
import {graph} from "./dependencies.js"
const [ir,...flags]=process.argv.slice(2)
assert(ir,"Expected checked IR path")
const table=async name=>(await Bun.file(join(import.meta.dir,name+".tsv")).text()).trimEnd().split("\n").slice(1).map(l=>l.split("\t"))
const [calls,labels,raw]=await Promise.all([table("calls"),table("decision-paths"),Bun.file(ir).text()])
const prod=raw.split(/(?=^body\t)/m).filter(s=>!/^body\t[^\t]*(?:_tests|flow_probe)\.blood\t/.test(s))
const bodies=graph(prod.join(""),new Map(),basename)
const key=o=>o.body.name+":"+o.index
const paths=new Map(labels.map(r=>[r[0]+":"+r[1],r]))
const indexed=new Map(calls.map(r=>[r[1]+":"+r[2],r]))
assert.equal(indexed.size,calls.length)
assert.equal(paths.size,calls.length)
const copies=new Map(),src=new Map(),review={}
const hash=x=>new Bun.CryptoHasher("sha256").update(x).digest("hex")
const files=[...new Bun.Glob("{src,typed}/**/*.blood").scanSync(".")].filter(f=>!f.endsWith("_tests.blood")).sort()
for(const path of [...files,"package.blood","package.lock","tools/ast/contracts.js","tools/ast/dependencies.js","tools/ast/checked.blood"]){
  const data=Buffer.from(await Bun.file(path).arrayBuffer())
  src.set(path,data)
  review[path]=hash(data)
}
for(const b of bodies.instances){
  if(!copies.has(b.name))copies.set(b.name,[])
  copies.get(b.name).push(b)
}
const variants=b=>copies.get(b.name)??[b]
const edges=new Map(),roots=new Map(),uses=new Map(),sinks=new Map(),ports=new Map(),forks=new Map()
// Independent owner inventory: each normal or exceptional branch has a
// specified responsibility, even if its value reaches no selected sink.
const policy=new Map()
for(const [role,names] of Object.entries({
  grammar:"clause_comment clause_ident_part clause_ident_start clause_impl clause_keyword clause_line_end clause_name clause_pattern clause_skip clause_take parse_clauses",
  resolution:"compile_rules contains_slot derive_goal evaluate_type fits install_nodes load_rules lower_pattern root_slot slot_for solve unify write_type",
  certificate:"ground_node equal_ground bind_ground instance_of consume_ground check_derivation",
  acceptance:"infer_turn verified_frame verify_response accept_answer read_receipt read_response",
  transport:"launch_driver request_type append_reply stock_receipt stock_turn direct_turns worker compiler_check confirmation_source query_state reported_type run_check Json_for_CheckReport#1 Json_for_CheckReport#2 Json_for_CheckReport#3",
  decoding:"arguments number parse_bit parse_board parse_nat parse_seed parse_state_type decode_cell decode_output decode_rows gun_tail parse_output read_ink wire_fields wire_nat board_column decode_signal expand_payload expected_raster reel_column reel_row reel_trail running_event ReelShape_for_WirePlaysClear#0 ReelShape_for_WirePlaysHit#0 ReelShape_for_WirePlaysLast#0 ReelShape_for_WirePlaysLoss#0 ReelShape_for_WirePlaysMiss#0 ReadEnding_for_ShowWave#0 ReadPayload_for_ScoredPayload#0 decode_motion",
  joystick:"key_types request_for resident_query combine_joystick combine_keys dispatch interpret_key start_panel",
  dispatch:"begin_typed drive submit update_typed event_op reset_op gated observe_tick after_failure",
  timing:"at_deadline play_span OriginTime_for_KeepSlots_RefreshPeriod_F#0 at_time clock_mode corrected credit_due cue_policy refresh_wait reply_time sample_delay sample_op sample_ready sample_row",
  animation:"wave_program decode_return Expand_for_BeamRun#0 expand_as exposure_cue film_op film_row project_film beam_program award_stages",
  drawing:"card_digit digit_step line_metrics merge_run paint_wave_card probe_cell triangle_slot wave_line wave_span field_shade stamp_award text_shade stamp_cell scene_for scene_row ArenaLayer_for_AwardLayer#0 ArenaLayer_for_CardLayer#0 ArenaLayer_for_CellLayer#0 tv_arena typed_draw ProjectColumn_for_ClipAt#0 ProjectRows_for_FieldRows#0 project_raster",
  panel:"PanelCaption_for_FrameTypeText#0 PanelCaption_for_RowTypeText#0 PanelWords_for_BoardCounters#0 PanelWords_for_BoardStats#0 PanelWords_for_RecordedTally#0 HudFlag_for_HasBoard#0 branch_text branch_widget failure_overlay",
  audio:"sfx_description sound_row sound_step blast_pair clock_pokey divider_due pokey_level render_pokey Audio.close Audio.open Audio.sound Interpolate_for_LinearHz#0 advance_phase init library lookup render_sfx samples sfx_amplitude source_command square_level",
  lifecycle:"compiler_path desktop main main/closure0 prepare_game rule_dir sibling",
  replay:"check_frame choose compile_frame decode_predictions predictions stock_answer",
  equality:"Eq_for_WaveCard#0 Eq_for_Registers#0 Eq_for_TypedMsg#0 Eq_for_Scene#0 Eq_for_PokeyRegisters#0 Eq_for_Exposure#0 Eq_for_FilmOp#0 Eq_for_Playback#0 Eq_for_Cue#0 Eq_for_SourceCommand#0 Eq_for_Cell#0 Eq_for_Ink#0 Eq_for_Snapshot#0 Eq_for_EventOp#0 Eq_for_Flight#0 Eq_for_Page#0"
}))for(const owner of names.split(" ")){
  const n="stellar."+owner
  assert(!policy.has(n)&&bodies.has(n),n)
  policy.set(n,role)
}
const local=(b,v)=>b.name+":"+b.root(v)
const node=o=>key(o.cause??o)
const reference=(id,b,v)=>{
  const k=local(b,v)
  add(edges,id,k)
  if(uses.has(k))return
  uses.set(k,true)
  for(const d of b.defs.get(b.root(v))??[])add(edges,k,node(d))
}
const name=o=>o.call||o.primitive
const list=s=>[...s].sort().join(",")||"-"
const add=(m,k,v)=>{if(!m.has(k))m.set(k,new Set());m.get(k).add(v)}
const next=new Map(),pred=new Map(),seeds=new Map(),sites=[],counts={}
const inc=k=>counts[k]=(counts[k]??0)+1
const route=(a,b)=>{assert(bodies.has(b),b);add(next,a,b)}
const reg=new Set("AlignOf AtomicFetchAddAt AtomicIntoInner AtomicLoadAt AtomicStoreAt BufGet BufGrowU8 BufLen BufNew BufPush BufSet BufSlice Cast CellLoadAt CellStoreAt Lend LoadU64Le NowNs RtAlloc RtFree RtTlsAddr RtTrap SizeOf SliceLen StrByte StrLen StrPush StrSlice StrSliceCopy TargetOs TargetOsEnum TrailingZeros UnwindBegin UnwindEnd".split(" "))
const owners={
  state:"worker direct_turns stock_turn infer_turn verified_frame accept_answer read_receipt verify_response",
  input:"submit combine_keys request_for dispatch sample_op begin_typed",
  clock:"corrected reply_time sample_delay refresh_wait at_deadline play_span",
  film:"project_film decode_output decode_signal decode_motion settle typed_draw sound_step",
  control:"desktop drive update_typed"
}
for(const [area,names] of Object.entries(owners))for(const n of names.split(" ")){
  assert(bodies.has("stellar."+n),n)
  add(seeds,"stellar."+n,area)
}
// Include callbacks even when the runner is an external service. All JSON
// methods are conservative targets of the external generic decoder.
for(const b of bodies.values()){
  assert(src.has(b.path),b.path)
  if(b.parent){
    route(b.parent.name,b.name)
    assert(b.creations?.length,b.name)
    for(const creation of b.creations){
      for(const [i,cap] of b.captures.entries())
        reference(local(b,cap),b.parent,creation.paths[i].split(/[.[]/)[0])
    }
  }
  for(const op of b.ops){
    const id=key(op),targets=new Set(),contracts=new Set()
    // All reads, including the previous value of a mutable argument.
    // Merge observed copies at the template operation. This is a may slice.
    for(const v of new Set([...op.reads,...op.args]))reference(id,b,v)
    // A checked field read may retain only the container root in `reads`.
    // Include the producers of subscript temporaries in its expression.
    if(op.tag==="op"&&op.hi>op.lo&&src.get(b.path).subarray(op.lo,op.hi).includes(91))
      for(const sub of b.ops)if(sub!==op&&sub.lo>=op.lo&&sub.hi<=op.hi&&sub.hi>sub.lo&&
        (sub.lo>op.lo||sub.hi<op.hi)&&sub.writes.length)add(edges,id,key(sub))
    for(const guard of op.controls??[])add(edges,id,key(guard))
    for(const f of op.failures??[])add(edges,local(b,f.temp),id)
    const sink=k=>add(sinks,k,id)
    const text=()=>src.get(b.path).subarray(op.lo,op.hi).toString().trim()
    if(op.origin&&op.tag==="op"){
      const s=text()
      if(/^(?:tape\.state|checkpoint|session\.checkpoint)\s*=/.test(s))sink("state")
      if(/^s\.(?:pending|sampling|page|flight|failed)\s*=/.test(s))sink("input")
      if(/^s\.(?:refresh|deadline|pause_at)\s*\+?=/.test(s))sink("clock")
      if(/^(?:s\.(?:board|exposure|release|muted)|view\.\w+|snap\.\w+|settled\.\w+|frame\.snap\.animation|p\.snap\.pixels|data\.\w+)\s*\+?=/.test(s))sink("film")
    }
    if(op.decl==="std.sync.Channel.try_send"){
      const job=b.name==="stellar.submit"
      sink(job?"input":"state")
      add(ports,job?"jobs":"results",id)
    }
    if(op.decl==="std.sync.Channel.recv")add(edges,id,"jobs")
    if(op.decl==="std.sync.Channel.try_recv")add(edges,id,"results")
    if(/^ui\.(Cmds\.after|View\.(key|button)|app\.Runner\.send)$/.test(op.decl))add(ports,"events",id)
    if(/^ui\.app\.Runner\.(send|next)$/.test(op.decl)){
      assert.equal(b.name,"stellar.desktop")
      assert.deepEqual(op.mut,[0,1])
      reference("app",b,op.args[1])
      add(edges,"app",id)
    }
    if(op.decl==="ui.Cmds.after")sink("clock")
    if(b.name==="stellar.request_type"&&op.decl==="std.sys.io")sink("lifecycle")
    if(op.decl==="stellar.Audio.sound")sink("film")
    if(/^(?:ui\.Cmds\.quit|std\.sync\.Channel\.close|std\.sys\.IoChild\.abort|stellar\.(?:worker|desktop|direct_turns))$/.test(op.decl))sink("lifecycle")
    if(/^ui\.View\.(key|button)$/.test(op.decl))sink("input")
    if(/^(ui\.(canvas\.Ctx|View)\.|stellar.AudioHost#)/.test(op.decl))sink("film")
    let status="-",prior="-"
    if(name(op)){
      const row=indexed.get(id),label=paths.get(id)
      assert(row&&label&&indexed.delete(id)&&paths.delete(id),id)
      assert.equal(row[5],op.decl||op.primitive,id)
      assert.equal(label[2],row[5],id)
      status=row[6]
      assert(["contract","observed","registry","body"].includes(status),id)
      if(label[4]==="-"&&label[5]==="-"&&label[11]==="-")prior="unlabelled"
      if(label[6]!=="-")prior="review"
      if(op.primitive)assert(reg.has(op.primitive),op.primitive)
      for(const copy of variants(b)){
        const c=copy.ops[op.index]
        if(c.target){
          route(b.name,c.target.name)
          targets.add(c.target.name)
          for(const r of c.target.returns)add(edges,id,key(r))
          for(const [i,v] of c.args.entries()){
            const formal=c.target.params?.[i]??`l${i}`
            reference(local(c.target,formal),b,v)
            if(c.mut.includes(i))reference(id,c.target,formal)
          }
        }else if(c.contract){
          assert(c.contract.outputs.has(-1)&&c.mut.every(i=>c.contract.outputs.has(i)),id)
          contracts.add(`${c.call}(${c.args.length};mut=${c.mut};ambient=${c.contract.ambient})`)
          if(c.call==="std.json.decode")for(const n of bodies.keys())
            if(n.startsWith("stellar.Json_for_CheckReport#")){
              route(b.name,n)
              for(const methodOp of bodies.get(n).ops)add(edges,id,key(methodOp))
            }
        }else assert(c.primitive,`Open dispatch ${id}: ${c.call}`)
      }
      if(status==="contract")assert(contracts.size,id)
      inc(status)
    }
    const tags=[]
    if(op.tag==="term")tags.push("predicate")
    if(op.tag==="return")tags.push("return")
    if(op.tag==="alias")tags.push("alias")
    if(op.tag==="join")tags.push("join")
    if(op.origin&&op.tag!=="alias")tags.push("fill")
    if(op.mut.length){tags.push("mutable");counts.mutableSlots=(counts.mutableSlots??0)+op.mut.length}
    if(op.failures){tags.push("fallible");counts.failureEdges=(counts.failureEdges??0)+op.failures.length}
    if(op.tag==="term"||op.failures)assert(policy.has(b.name),`Unclassified branch ${id}`)
    if(name(op))tags.push("call")
    if(!tags.length)continue
    for(const t of tags)inc(t)
    const parents=new Set([...op.controls??[]].map(o=>o.index))
    for(const v of op.reads)for(const d of b.defs.get(b.root(v))??[])
      parents.add(d.index??d.cause.index)
    sites.push({b,op,tags,targets,contracts,status,prior,parents})
  }
  for(const block of b.blocks)if(block.succ.length>1){
    inc("fork")
    assert(block.term||block.members.some(o=>o.failures),`Unmodelled fork ${b.name}`)
    const gate=block.term??block.members.find(o=>o.failures)
    assert(!forks.has(key(gate)),key(gate))
    forks.set(key(gate),block.succ.join(","))
    if(!block.term){
      // The exporter gives failure edges separately from predicates.
      // Include the fallible producer up to each reachable successor.
      const cause=block.members.find(o=>o.failures)
      const pending=new Set(block.succ)
      for(const index of pending){
        const dst=b.blocks[index]
        if(dst===block)continue
        for(const op of dst.members)add(edges,key(op),key(cause))
        for(const j of dst.succ)pending.add(j)
      }
    }
  }
}
assert(!indexed.size&&!paths.size)
for(const [port,count] of [["jobs",1],["results",4],["events",16]]){
  assert.equal(ports.get(port)?.size,count,port)
  for(const source of ports.get(port))add(edges,port,source)
}
for(const index of [0,1,2,3]){
  const b=bodies.get("stellar.desktop/closure"+index)
  const update=b.calls.has("stellar.update_typed")
  const arg=local(b,b.params[update||index===2?0:1])
  add(edges,arg,"app")
  if(update){
    add(edges,"app",arg)
    add(edges,local(b,b.params[1]),"events")
  }
}
// Whole-body may reachability, including every observed generic dispatch.
// Propagate a domain both to its callees and to callers that can select it.
// Keep the two directions separate so an unrelated sibling gets no label.
for(const [a,targets] of next)for(const t of targets)add(pred,t,a)
function closure(edges,roots){
  const seen=new Set(roots)
  for(const a of seen)for(const b of edges.get(a)??[])seen.add(b)
  return seen
}
const live=closure(next,["stellar.main"]),areas=new Map()
add(areas,"stellar.main","control")
for(const group of ["input","state","clock","film","lifecycle"]){
  assert(sinks.get(group)?.size,group)
  for(const id of closure(edges,sinks.get(group)))add(roots,id,group)
}
for(const [n,kinds] of seeds)for(const kind of kinds){
  for(const v of closure(next,[n]))add(areas,v,kind)
  if(kind!=="control")for(const v of closure(pred,[n]))add(areas,v,kind)
}
const dormant=/^stellar\.(?:check_frame|choose|compile_frame|decode_predictions|impact_end|predictions|stock_answer|Present_for_TitleCard#0|Eq_for_\w+#0)$/
const residual={},lines=[]
const outside={}
function remainingCall(b,o){
  const owner=b.name.slice(8),callee=o.decl||o.primitive
  if(/^(main|main\/closure0)$/.test(owner)&&/^(AlignOf|SizeOf|Atomic\w+|Cell\w+|Rt\w+|std\.tasks\..+)$/.test(callee))return "task-runtime"
  if(/^(main|main\/closure0|desktop|direct_turns)$/.test(owner)&&/^Unwind(Begin|End)$/.test(callee))return "unwind"
  if(owner==="main"&&["std.sync.Channel.release","std.test.TempDir.close_quiet"].includes(callee))return "release"
  if(["main","worker"].includes(owner)&&callee==="std.sys.Stdio#4")return "diagnostics"
  if(["Audio.open","desktop"].includes(owner)&&callee==="stellar.Audio.close")return "release"
  assert.fail(`Unreviewed call outside slices: ${key(o)} ${callee}`)
}
const title="site\tfile:byte\tkind\tcall context\tprior\tplace\tupstream ops\tcallee\ttargets\tcontracts\tcode\tbackward slice\tbranch role\toutside call role\tsuccessor blocks"
for(const {b,op,tags,targets,contracts,status,prior,parents} of sites){
  const active=live.has(b.name)
  if(!active)assert(dormant.test(b.name),`Unreviewed disconnected site ${key(op)}`)
  if(active&&b.name!=="stellar.Eq_for_Cue#0")assert(!["replay","equality"].includes(policy.get(b.name)),`Unexpected live helper ${b.name}`)
  let other="-"
  if(active&&!roots.has(key(op))){
    if(name(op)){
      other=remainingCall(b,op)
      outside[other]=(outside[other]??0)+1
    }
    if(op.tag==="term"||op.failures)assert(["audio","lifecycle"].includes(policy.get(b.name)),key(op))
    if(op.tag==="op"&&op.origin?.includes("."))assert.fail(`Field write outside slices: ${key(op)}`)
  }
  const domain=active?list(areas.get(b.name)??["lifecycle"]):"outside-main"
  assert.notEqual(domain,"-",b.name)
  if(prior!=="-"||status==="contract")for(const group of [prior,status==="contract"?"external":"-"]){
    if(group==="-")continue
    const r=residual[group]??={live:0,disconnected:0,inLiveSlice:0}
    r[active?"live":"disconnected"]++
    if(active&&roots.has(key(op)))r.inLiveSlice++
  }
  const code=Number.isFinite(op.lo)?src.get(b.path).subarray(op.lo,op.hi).toString().replace(/\s+/g," ").trim().slice(0,125):"-"
  lines.push([key(op),b.path+":"+(op.lo??"-"),tags.join(","),domain,prior,
    [op.origin,...op.mut.map(i=>op.paths[i])].filter(Boolean).join(",")||"-",list(parents),op.decl||op.primitive||"-",list(targets),list(contracts),code,list(roots.get(key(op))??[]),
    op.tag==="term"||op.failures?policy.get(b.name):"-",other,forks.get(key(op))??"-"].join("\t"))
}
assert.equal(lines.filter(l=>!l.endsWith("\t-")).length,counts.fork)
const digest={files:review,cfg:hash(prod.slice().sort().join("")),inventory:hash(lines.sort().join("\n")),
  edges:hash([...edges].map(([id,src])=>id+"="+list(src)).sort().join("\n"))}
const lock=join(import.meta.dir,"host-paths.json")
const stats={bodies:bodies.size,live:live.size,sites:sites.length,counts,residual,outside,sinks:Object.fromEntries([...sinks].map(([k,v])=>[k,v.size]))}
// Never refresh the reviewed set during an ordinary audit or inventory dump.
if(flags.includes("--candidate")){console.error(stats);console.log(JSON.stringify(digest,null,2))}
else {
  const approved=await Bun.file(lock).json()
  for(const [k,v] of Object.entries(digest.files))assert.equal(v,approved.files[k],`Unreviewed source: ${k}`)
  assert.deepEqual(digest,approved,"Unreviewed CFG, call, branch, write or contract")
  if(flags.includes("--semantics")||flags.includes("--gaps")){
    const {semanticMap}=await import("./semantic-map.js")
    const {lifecycle}=await import("./lifecycle.js")
    semanticMap({sites,src,edges,paths:labels,live,flags,cleanup:lifecycle(bodies)})
  }else if(flags.includes("--list"))console.log([title,...lines].join("\n"))
  else console.log(stats)
}
