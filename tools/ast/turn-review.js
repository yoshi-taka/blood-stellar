// Rejoin every host span to its checked slice. Inspect both directions:
// dependencies in the slice and host operations called by each policy.
import assert from "node:assert/strict"
const table=async name=>(await Bun.file(`${import.meta.dir}/${name}.tsv`).text()).trimEnd().split("\n").slice(1).map(r=>r.split("\t"))
const [flow,hosts,calls]=await Promise.all(["flow","host-current","calls"].map(table))
const key=(loc,kind,hash)=>[loc,kind,hash].join("|")
const index=new Map(hosts.map(r=>[key(r[0],r[2],r[3]),r]))
assert.equal(index.size,hosts.length)
const graph=new Map()
for(const row of calls){
  const targets=graph.get(row[1])??new Set()
  for(const target of [row[5],...row[7].split(",")])if(target.startsWith("stellar."))targets.add(target)
  graph.set(row[1],targets)
}
const policies=["drive","sample_delay","reply_time","credit_due","play_span","project_film","decode_motion","expand_payload","decode_signal"]
const reachable=policies.map(fn=>{
  const names=new Set(["stellar."+fn])
  assert(graph.has("stellar."+fn),fn)
  for(const name of names)for(const target of graph.get(name)??[])names.add(target)
  return names
})
const summary={}
// Runner.send/next receive update callbacks. Treat this as a possible
// route, separately from direct data dependencies in the local slices.
const callbacks=new Set([...graph.keys()].filter(n=>n.startsWith("stellar.desktop/closure")&&graph.get(n).has("stellar.update_typed")))
assert.equal(callbacks.size,2)
for(const name of callbacks)for(const target of graph.get(name)??[])callbacks.add(target)
for(const r of flow){
  const id=key(r[0],r[1],r[11])
  const host=index.get(id)
  assert(host&&index.delete(id),r[0])
  assert.equal(r[17],"-",r[0])
  const callers=r[4].split(",")
  const dependencies=new Set([...r[8].split(","),...r[9].split(",")])
  for(const [i,fn] of policies.entries()){
    const counts=summary[fn]??={upstream:0,downstream:0,viaRunner:0}
    if(callers.includes("stellar.desktop")&&[...dependencies].some(n=>/^ui\.app\.Runner\.(next|send)$/.test(n))&&callbacks.has("stellar."+fn))counts.viaRunner++
    if(dependencies.has("stellar."+fn))counts.downstream++
    if(callers.some(c=>reachable[i].has(c)))counts.upstream++
  }
}
assert.equal(index.size,0)
console.log({joined:flow.length,summary})
