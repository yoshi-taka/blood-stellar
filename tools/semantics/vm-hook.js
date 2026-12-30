// Apply only to a fresh temporary checkout of Blood 0.0.26.
import {readFileSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import assert from "node:assert/strict"
export function hook(root){
  function edit(file,anchor,change){
    const path=join(root,"compiler",file+".blood")
    const src=readFileSync(path,"utf8")
    assert.equal(src.split(anchor).length,2,anchor)
    writeFileSync(path,src.replace(anchor,()=>change))
  }
  edit("bir/types","pub struct BirInst {","pub struct BirInst { stellar_op: u64 = 0,")
  // Retain the provenance tag when the optimizer reconstructs a call,
  // e.g. after simplifying a projected argument.
  for(const [file,value] of [["prove/domain/check","inst"],["link/own_sink","old_i[ii]"],
    ["emit/inline_opt/rewrite","ci_inst"]]){
    const key=`body_start: ${value}.body_start,`
    edit(file,key,`stellar_op: ${value}.stellar_op, ${key}`)
  }
  edit("cfg/emit_bir/blocks","                write_view_read_in_place(env, reg_types, mut out.insts[m])",
    `                out.insts[m].stellar_op = i+1
                write_view_read_in_place(env, reg_types, mut out.insts[m])`)
  edit("eval/trace","pub struct TraceRing {",`pub struct TraceRing {
    pub stellar: Vec<(u32,str)> = [],
    pub stellar_calls: Vec<(u32,u32,u64,u64,u64)> = [],
    pub stellar_seen: Map<u64,u64> = Map.new(),`)
  edit("eval/interp_frame","pub struct EvalFrame {",`pub struct EvalFrame {
    priv stellar_before: Option<str> = .None,`)
  edit("eval/vm_exec","\n        let origin = fn_.blocks[bb].insts[ip].origin\n        if clk.trace.on {",`
        let origin = fn_.blocks[bb].insts[ip].origin
        if clk.trace.on {
            f.stellar_before = .None
            if op is .StrPush { place, .. } && place.projections.len() == 0 {
                f.stellar_before = stellar_snapshot(f.slots[place.root.to_u64()],h)
            } else if op is .Call { args, .. } && args.len() == 2 && args[1] is .ByPlace { place, .. } && place.projections.len() == 0 {
                f.stellar_before = stellar_snapshot(f.slots[place.root.to_u64()],h)
            }
        }
        if clk.trace.on {`)
  edit("eval/vm_exec","            if next is .Call { dst, func } {",`            if clk.trace.on && op is .StrPush { place, .. } && place.projections.len() == 0 {
                stellar_done(f, h, mut clk.trace, fn_.blocks[bb].insts[ip].stellar_op, bb, ip, place.root, "push")
            }
            if next is .Call { dst, func } {
                if clk.trace.on { clk.trace.stellar_calls.push((f.func,func,fn_.blocks[bb].insts[ip].stellar_op,bb,ip)) }`)
  const anchor="            eval_outputs(args, ret_fn, mut child, mut caller, mut ret_val, mut stack, mut fib, mut h, mut clk)?"
  edit("eval/interp",anchor,anchor+`
            if clk.trace.on && args.len() == 2 && args[1] is .ByPlace { place, .. } && place.projections.len() == 0 {
                stellar_done(caller, h, mut clk.trace, cfn.blocks[bb].insts[pc.ip-1].stellar_op, bb, pc.ip-1, place.root, "call:\${child.func}")
            }`)
  writeFileSync(join(root,"compiler/eval/stellar.blood"),`namespace blood.eval;
priv fn stellar_snapshot(v:Val,h:Heap) -> Option<str> {
    if !val_is_str(v) { return .None }
    let text = heap_str_to_owned(h,v) ?? return .None
    .Some(move text)
}
priv fn stellar_quote(s:str) -> str {
    s.replace("%","%25").replace("\\n","%0A").replace("\\t","%09").replace("|","%7C")
}
priv fn stellar_done(f:EvalFrame,h:Heap,mut ring:TraceRing,op:u64,bb:u64,ip:u64,slot:u32,kind:str) {
    let .Some(before) = f.stellar_before else { return }
    let key = (f.func.to_u64()<<32) + op
    let n = ring.stellar_seen.get_cloned(key) ?? 0u64
    if n >= 64 { return }
    let after = stellar_snapshot(f.slots[slot.to_u64()],h) ?? return
    ring.stellar_seen.insert(key,n+1)
    ring.stellar.push((f.func,"$op|$bb|$ip|$slot|$kind|\${stellar_quote(before)}|\${stellar_quote(after)}"))
}
`)
  const hist="    for ev in blood.eval.trace_history(cap.ring) {"
  edit("runner/selected_test_exec",hist,`    let owners: Map<u32,str> = Map.new()
    for (func,callee,tag,bb,ip) in cap.ring.stellar_calls {
        if owners.lookup(func) is .None { owners.insert(func,sim_fn_name_in(m,func,names)) }
        let owner = owners.get_cloned(func) ?? ""
        if owner.contains("Json_for_CheckReport") {
            let target = sim_fn_name_in(m,callee,names)
            out.history.push(ws.TraceStep { step:0,kind:.Step,symbol:"CODEC|$owner|$tag|$bb|$ip|$target" })
        }
    }
    for (func,data) in cap.ring.stellar {
        let owner = sim_fn_name_in(m,func,names)
        out.history.push(ws.TraceStep { step:0,kind:.Step,symbol:"STELLAR|$owner|$data" })
    }
${hist}`)
}
