// Compare elapsed time over N-1 intervals. Drawables and clock callbacks
// are independent streams; no one-to-one pairing is assumed.
import assert from "node:assert/strict"
import {phase} from "./phase.js"
const raw=await Bun.file(process.argv[2]).text()
assert(!/Trait evaluation failed|Resident rules unavailable/.test(raw))
const lines=raw.trim().split("\n").map(l=>l.split(" "))
const marks=k=>lines.filter(([kind,,code])=>kind==="mark"&&+code===k)
const starts=marks(2),ends=marks(10)
assert.deepEqual(starts.map(r=>+r[3]),[1,2,3,4,5])
assert.equal(ends.length,5)
assert.equal(marks(9).length,5)
assert.equal(marks(11).length,1)
// Intro is queued before AppKit makes the window visible.
const start=+marks(1)[0][1],end=+marks(11)[0][1]
assert(end-start>180)
const visible=lines.filter(([kind])=>kind==="visible")
assert.equal(visible.filter(r=>+r[1]<=start).at(-1)?.[2],"1","window hidden at start")
assert(!visible.some(r=>+r[1]>start&&+r[1]<end&&r[2]==="0"),"window occluded")
const display=lines.filter(([kind])=>kind==="present")
const shown=display.map(r=>+r[2]).filter(t=>t>=start&&t<end).sort((a,b)=>a-b)
const ticks=marks(80).filter(r=>+r[1]>=start&&+r[1]<end)
const due=ticks.map(r=>Number(BigInt(r[3])-BigInt(ticks[0][3])))
const hz=59.9227,ns=Math.floor(1e9/hz)
const ms=s=>+(s*1000).toFixed(4)
function compare(times){
  assert(times.length>10000)
  const elapsed=times.at(-1)-times[0],n=times.length-1
  let gaps=0,peak=0
  for(let i=1;i<=n;i++){
    assert(times[i]>times[i-1])
    if(times[i]-times[i-1]>.025)gaps++
    peak=Math.max(peak,Math.abs(times[i]-times[0]-i/hz))
  }
  return {intervals:n,elapsed:+elapsed.toFixed(6),hz:+(n/elapsed).toFixed(6),
    driftMs:ms(elapsed-n/hz),maxAbsDriftMs:ms(peak),gaps}
}
const extra=due.slice(1).map((v,i)=>v-due[i]-ns)
assert(extra.every(x=>x>=0))
if(marks(81).length)phase(lines,process.argv.includes("--legacy-clock"))
const unpresented=display.filter(r=>+r[1]>=start&&+r[1]<end&&+r[2]===0).length
console.log({referenceHz:hz,unpresented,metal:compare(shown),callbacks:compare(ticks.map(r=>+r[1])),
  deadlines:compare(due.map(n=>n/1e9)),extraIntervals:extra.filter(n=>n>0).length,
  extraMs:extra.reduce((a,b)=>a+b,0)/1e6,roundingMs:ms(extra.length*(ns/1e9-1/hz))})
const firstRows=marks(1).slice(0,321).map(r=>r[3])
for(const [i,row] of starts.entries()){
  const until=+(starts[i+1]?.[1]??end)
  assert(+ends[i][1]>+row[1]&&+ends[i][1]<until)
  const samples=marks(1).filter(r=>+r[1]>=+row[1]&&+r[1]<until)
  assert.equal(samples.length,321)
  assert.deepEqual(samples.map(r=>r[3]),firstRows)
  const mean=(i)=>ms((samples[i+20][1]-samples[i][1])/20)
  const misses=marks(6).filter(m=>+m[1]>=+row[1]&&+m[1]<+marks(9)[i][1])
  assert.equal(misses.length,40)
  const miss=misses.map(m=>{
    const j=samples.findIndex(s=>+s[1]>+m[1])
    assert(j>0)
    return samples[j][1]-samples[j-1][1]
  })
  const last=shown.findLastIndex(t=>t<until)
  console.log({game:i+1,inputs:samples.length,seconds:until-Number(row[1]),
    neutralMs:mean(0),movingMs:mean(21),missMs:ms(miss.reduce((a,b)=>a+b)/miss.length),
    cumulativeMetalMs:ms(shown[last]-shown[0]-last/hz)})
}
