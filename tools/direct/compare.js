// Same rules, fresh process and private store per run. Compare complete
// receipts before reporting worker latency (no UI, boot or CLI checks).
import assert from "node:assert/strict"
import {join,resolve} from "node:path"

const [old,current="./stellar"]=process.argv.slice(2)
assert(old,"bun tools/direct/compare.js ./old-stellar [./stellar]")
const players=[old,current].map(p=>resolve(p))
for(const mode of ["idle","moving"]){
  const groups=[[],[]]
  let expected
  for(const i of [0,1,1,0,1,0,0,1]){
    const result=Bun.spawnSync([process.execPath,join(import.meta.dir,"smoke.js"),players[i],mode,"--samples"])
    assert.equal(result.exitCode,0,result.stderr.toString())
    const {times,receipts}=JSON.parse(result.stdout.toString().split("\n")[0])
    assert.equal(times.length,20)
    assert.equal(receipts.length,21)
    expected??=receipts
    assert.deepEqual(receipts,expected)
    groups[i].push(...times)
  }
  for(const [i,values] of groups.entries()){
    values.sort((a,b)=>a-b)
    const n=values.length
    console.log(mode,players[i],{n,meanMs:values.reduce((s,v)=>s+v,0)/n,
      medianMs:(values[n/2-1]+values[n/2])/2,p95Ms:values[Math.ceil(n*.95)-1]})
  }
}
