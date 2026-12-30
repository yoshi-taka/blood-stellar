// Project the checked CFG onto acquisition, dispatch and cleanup events.
// Operation numbers identify the reviewed export, never execution order.
import assert from "node:assert/strict"

const main="stellar.main",fork=main+"/closure0",window="stellar.desktop",pipe="stellar.direct_turns"
export const routes={
  [main]:{
    tempFailure:[1],
    copyFailure:[1,13,30,364,363,365],
    conflict:[1,13,30,47,368,367,369],
    missing:[1,13,30,63,372,371,373],
    // The CFG forgets consistency between the engine and argument checks.
    // Validate cleanup even on those two infeasible combinations.
    cfgConflict:[1,13,28,47,368,367,369],
    cfgMissing:[1,13,28,63,372,371,373],
    resident:[1,13,28],compiler:[1,13,30]
  },
  [fork]:{worker:[7,15,66,65,67]},
  [window]:{sendFailure:[0,2,28,53,52,54,61,60,62],normal:[0,2,28,39,57,56,58,65,64,66]},
  [pipe]:{
    spawnFailure:[2],closed:[2,10,87,86,88],key:[2,10,20,91,90,92],
    state:[2,10,20,30,95,94,96],io:[2,10,20,30,45,99,98,100],
    eof:[2,10,20,30,45,103,102,104],full:[2,10,20,30,68,107,106,108]
  }
}
for(const n of ["resident","compiler"])routes[main][n].push(77,80,83,85,88,92,103,95,322,325,327,
  348,347,349,352,351,353,356,355,357,360,359,361,376,375,377)
const tracked=/^(?:UnwindBegin|UnwindEnd|std\.tasks\.Tasks#\d+|std\.tasks\.Task\.join_ok|std\.test\.TempDir\.(with_prefix|close_quiet)|std\.os\.args|std\.sys\.(Stdio#4|IoChild\.abort)|std\.sync\.Channel\.(new|release|close|recv|try_send)|stellar\.(prepare_game|rule_dir|desktop|worker|Audio\.open|Audio\.close|launch_driver|request_for|resident_query|request_type)|ui\.app\.Runner\.(open|close|send|next))$/
const release=/^(?:std\.test\.TempDir\.close_quiet|std\.sync\.Channel\.release|std\.sys\.IoChild\.abort|ui\.app\.Runner\.close|stellar\.Audio\.close)$/
const name=o=>o.decl||o.primitive
const resources={
  "std.test.TempDir.close_quiet":"l0","std.sys.IoChild.abort":"l5",
  "ui.app.Runner.close":"l5","stellar.Audio.close":"l4"
}
// Pin the actual sink at each terminal, including exceptional exits
// without a return. The returned value alone cannot distinguish the
// three early `return false` paths in direct_turns.
const terminal={
  [main]:{2:"tempFailure",24:"copyFailure",32:"conflict cfgConflict",42:"missing cfgMissing",78:"resident compiler"},
  [fork]:{12:"worker"},
  [window]:{7:"sendFailure",17:"normal"},
  [pipe]:{2:"spawnFailure",10:"closed",15:"key",20:"state",28:"io",32:"eof",39:"full"}
}
function check(body){
  const n=body.name,expected=routes[n],seen=new Set(),ends=new Set()
  const todo=[[0,[]]]
  while(todo.length){
    const [i,prior]=todo.pop(),block=body.blocks[i]
    const state=i+"|"+prior.join(",")
    if(seen.has(state))continue
    seen.add(state)
    const trace=prior.slice()
    for(const o of block.members){
      const op=name(o)
      if(!tracked.test(op))continue
      if(release.test(op)){
        const slot=resources[op]??(o.index===355?"l13":"l12")
        const prev=body.ops[o.index-1]
        if(op==="ui.app.Runner.close"||op==="stellar.Audio.close")assert.equal(o.args[0],slot)
        else {
          assert.deepEqual(prev.reads,[slot],`${n}:${o.index} resource`)
          assert.deepEqual(prev.writes,o.args)
          assert(block.members.indexOf(prev)===block.members.indexOf(o)-1&&block.members.includes(prev))
        }
      }
      if(op==="UnwindEnd"){
        const begin=body.ops[trace.at(-2)]
        assert.equal(name(begin),"UnwindBegin")
        assert.deepEqual(begin.writes,o.args,"unwind token")
      }
      if(n===window&&o.index===39&&trace.at(-1)===39)continue
      // A successful delivery returns to the same live child. The next
      // receive may end the loop or begin a new iteration.
      if(n===pipe&&o.index===10&&trace.length>1){
        assert.deepEqual(trace,[2,10,20,30,68])
        trace.length=1
      }
      if(n===pipe&&o.index===68&&trace.at(-1)===45)trace.pop()
      trace.push(o.index)
    }
    assert(trace.length<=40,`unbounded cleanup ${n}`)
    if(!block.succ.length){
      const key=Object.keys(expected).find(k=>String(expected[k])===String(trace))
      assert(key,`unexpected exit ${n} ${trace}`)
      assert(terminal[n][i]?.split(" ").includes(key),`wrong terminal ${n}:${i} for ${key}`)
      ends.add(key)
    }
    for(const j of block.succ)todo.push([j,trace])
  }
  assert.deepEqual(ends,new Set(Object.keys(expected)),n)
}
export function lifecycle(bodies){
  const linked=new Map()
  let controls=0
  for(const [owner,paths] of Object.entries(routes)){
    const b=bodies.get(owner)
    check(b)
    for(const [exit,ops] of Object.entries(paths))for(const i of ops){
      const k=owner+":"+i
      if(!linked.has(k))linked.set(k,[])
      linked.get(k).push(exit)
    }
    // Mutate the graph itself after parsing. Neither a manifest mismatch
    // nor a source digest failure counts as detecting broken ownership.
    for(const block of b.blocks)for(const o of block.members){
      if(!release.test(name(o))&&!/^std\.tasks\.Tasks#/.test(name(o))&&!/^Unwind/.test(name(o)))continue
      const change=members=>({...b,blocks:b.blocks.map(x=>x===block?{...x,members}:x)})
      assert.throws(()=>check(change(block.members.filter(x=>x!==o))))
      assert.throws(()=>check(change(block.members.flatMap(x=>x===o?[o,o]:[x]))))
      controls+=2
    }
  }
  const b=bodies.get(main)
  const redirect=(from,to)=>({...b,blocks:b.blocks.map(x=>({...x,succ:x.succ.map(i=>i===from?to:i)}))})
  assert.throws(()=>check(redirect(83,85)),"skipped results release")
  assert.throws(()=>check(redirect(85,83)),"repeated results release")
  const reorder={...b,blocks:b.blocks.map(x=>({...x,succ:x.succ.map(i=>({83:85,85:83})[i]??i)}))}
  assert.throws(()=>check(reorder),"reversed channel releases")
  const d=bodies.get(pipe)
  const swap={...d,blocks:d.blocks.map(x=>({...x,succ:x.succ.map(i=>({43:45,45:43})[i]??i)}))}
  assert.throws(()=>check(swap),"swapped child abort paths")
  linked.controls=controls+4
  return linked
}
