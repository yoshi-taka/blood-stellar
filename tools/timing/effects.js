// Compare actual post-statement shadow bytes and POKEY writes to a native run.
// bun tools/timing/effects.js <Atari trace directory> <window log>
import assert from "node:assert/strict"
import {join} from "node:path"
import {capture} from "./return.js"
import baseline from "./return.json"
import shots from "./shots.json"
import {captureImpact} from "./impact.js"
import impact from "./impact.json"
import {captureLoss} from "./loss.js"
import loss from "./loss.json"
const [, ,dir,log]=process.argv
if(process.argv.includes("--all-games")){
  const flags=process.argv.slice(4).filter(f=>f!=="--all-games")
  for(let i=1;i<=5;i++){
    const run=Bun.spawnSync([process.execPath,import.meta.path,dir,log,...flags,`--game=${i}`])
    if(run.exitCode!==0)console.error(run.stderr.toString())
    assert.equal(run.exitCode,0,`game ${i}`)
    console.log(`game ${i}:`,run.stdout.toString().split("\n").filter(s=>
      /due inputs|impact deadlines|beam deadlines|OpenAL play calls/.test(s)).join("; "))
  }
  process.exit(0)
}
async function read(name) {
  const lines=(await Bun.file(join(dir,name+".csv")).text()).split("\n")
  return lines.filter(s=>/^\d+,/.test(s)).map(s=>s.split(",").map(Number))
}
const aim=await read("aim"), idle=await read("idle")
assert.deepEqual(captureImpact(await Bun.file(join(dir,"aim.csv")).text()),impact)
const first=(rows,line,offset=5)=>rows.findIndex(r=>r[3]===line && r[4]===offset)
const effect=aim.slice(first(aim,404),first(aim,406))
const retreat=idle.slice(first(idle,450),first(idle,501))
const observed=capture(await Bun.file(join(dir,"idle.csv")).text())
assert.deepEqual(captureLoss(await Bun.file(join(dir,"idle.csv")).text()),loss)
const ns=c=>Number(BigInt(c)*10000000000000n/599227n/29868n)
const deadlines=[...baseline.rows.flatMap(r=>r.slice(1)),baseline.end].map(ns)
const samples=[...baseline.rows.map(r=>r[5]),baseline.end].map(c=>Math.floor(ns(c)*22050/1e9))
const actualCycles=[...observed.rows.flatMap(r=>r.slice(1)),observed.end]
console.log("Maximum trace deviation from pinned cycle offsets (ns):",Math.max(...actualCycles.map((c,i)=>Math.abs(ns(c)-deadlines[i]))))
const score=effect[0].slice(12,15)
const value=Number(score.map(s=>s-16).join(""))
assert.equal(value,300-10*effect[0][8])
const colors=[],noise=[],drop=[],sweep=[],movement=[]
const clock=r=>r[0]+(r[1]+r[2]/114)/262
for(const r of effect) {
  assert.deepEqual(r.slice(12,15),score)
  if(r[3]===404 && [45,65,85,111].includes(r[4])) colors.push(r.slice(16,19))
  if(r[3]===405 && r[4]===134) {
    colors.push(r.slice(16,19))
    noise.push(r.slice(19,23))
  }
}
assert.equal(colors.length,113)
assert.equal(noise.length,13)
for(const r of retreat) {
  if(r[4]!==5) continue
  if(r[3]===480) { assert.equal(r[13],80); movement.push(r[8]) }
  if(r[3]===490) { assert.equal(r[13],0); movement.push(0) }
  if(r[3]===496) { assert.equal(r[15],0); movement.push(0) }
  if(r[3]===500) drop.push(r.slice(19,21))
}
assert.equal(drop.length,21)
assert.equal(movement.length,63)
// Screen at each dispatch: the first row was already occupied at 450.
const screens=[21]
for(let i=0;i<21;i++) screens.push(i===0?21:0,...movement.slice(i*3,i*3+3),0)
for(const r of idle.slice(first(idle,508),first(idle,510))) {
  if(r[3]===508 && r[4]===53) sweep.push(r.slice(19,21))
}
assert.equal(sweep.length,201)
const trace=(await Bun.file(log).text()).split("\n").filter(s=>/^(mark|present) /.test(s))
  .map(s=>{const [kind,t,k,n]=s.split(" ");return {kind,t:+t,k:+k,n:+n}})
const games=trace.filter(e=>e.kind==="mark"&&e.k===2)
const game=Number(process.argv.find(x=>x.startsWith("--game="))?.slice(7)??1)
assert(games[game-1] && (games.length===1 || process.argv.includes(`--game=${game}`)))
// Sound programs are recorded once at startup, before the first Intro.
const events=trace.filter(e=>e.t<games[0].t || (e.t>=games[game-1].t && e.t<(games[game]?.t??Infinity)))
const marks=events.filter(e=>e.kind==="mark")
const seq=k=>marks.filter(m=>m.k===k).map(m=>m.n)
if(process.argv.includes("--poll")){
  const actual=marks.filter(m=>m.k>=71 && m.k<=74)
  const sends=seq(1).length
  assert(sends>0 && seq(73).every(n=>n===1))
  assert.deepEqual(actual.map(m=>m.k),[71,72,...Array.from({length:sends},()=>[73,74]).flat()])
  console.log(`Initial board installed before play; ${sends} due inputs and replies alternated`)
}
const bytes=n=>[n>>>24,n>>>16&255,n>>>8&255,n&255]
const packed=colors.map(([a,b,c],i)=>(i+1)*16777216+a*65536+b*256+c)
for(const [k,expected,name] of [[30,packed,"palette states"],[31,screens,"screen states"],[32,deadlines,"absolute deadlines"]]) {
  const actual=seq(k)
  assert(actual.length && actual.length%expected.length===0)
  for(let i=0;i<actual.length;i+=expected.length) assert.deepEqual(actual.slice(i,i+expected.length),expected)
  console.log(`${actual.length/expected.length} × ${expected.length} ${name} matched`)
}
assert.equal(seq(31).length,seq(32).length)
const registers=seq(40).map(bytes)
const blast=registers.filter((_,i)=>i>0 && i%2===0)
assert.deepEqual(registers[0],[0,0,0,0])
assert.equal(registers.length,27)
const soundEnds=[...impact.pairs.flatMap(p=>p.slice(1)),impact.end]
assert.deepEqual(seq(50),soundEnds.map(c=>Math.floor(ns(c-impact.blast)*22050/1e9)))
const impactEnds=[...impact.colors.slice(1),impact.blast,...impact.pairs.slice(1).map(p=>p[0]),impact.end].map(ns)
assert.deepEqual(seq(33),Array.from({length:seq(30).length/113},()=>impactEnds).flat())
console.log("Matched",seq(33).length,"impact deadlines and 27 POKEY sample boundaries")
assert.equal(blast.length,13)
for(const [i,b] of blast.entries()) {
  assert.deepEqual(registers[2*i+1],[...b.slice(0,2),...registers[2*i].slice(2)])
  assert.deepEqual(b.slice(0,3),noise[i].slice(0,3))
  for(const control of [b[3],noise[i][3]]) assert(control>=136 && control<=143)
}
assert.deepEqual(seq(42).map(n=>bytes(n).slice(0,2)),[[0,0],...drop])
assert.deepEqual(seq(41).map(n=>bytes(n).slice(0,2)),[[0,0],...drop,[0,0],...sweep])
assert.deepEqual(seq(52),samples)
const lossSamples=[...loss.writes,loss.end].map(c=>Math.floor(ns(c)*22050/1e9))
assert.deepEqual(seq(51),[...samples,...lossSamples])
console.log("201 loss writes and mute matched at sample offsets",lossSamples[0],"through",lossSamples.at(-1))
console.log("450 → 501:",baseline.end,"cycles,",deadlines.at(-1),"ns,",samples.at(-1),"samples")
console.log("POKEY: 21 drop, 201 loss, 13 explosion stages matched (random volume range only)")
const frames=events.filter(e=>e.kind==="present" && e.k>0)
const counts=[0,0,0,0]
let i=0,last
for(const f of frames) {
  while(i<marks.length && marks[i].t<=f.t) {
    const m=marks[i++]
    if([20,21].includes(m.k)) last=m
    if([1,4,10,23].includes(m.k)) last=undefined
  }
  if(!last || f.t-last.t>.025) continue
  const n=last.n
  if(last.k===20) {
    const step=n>>>24
    assert.equal(n,packed[step-1])
    counts[step<=100?0:1]++
  } else {
    assert.equal(n%256,screens[Math.floor(n/256)-1])
    counts[n%256?2:3]++
  }
  last=undefined
}
assert(counts.every(n=>n>0))
console.log("Metal presented frames associated with matching flash / explosion / retreat / erase:",counts)
const durations=[],visual=[]
for(const end of marks.filter(m=>m.k===23)){
  const input=marks.findLast(m=>m.k===1 && m.t<end.t)
  const from=frames.find(f=>f.t>=input.t)
  const to=frames.find(f=>f.t>=end.t)
  durations.push((end.t-input.t)*1000)
  if(from && to) visual.push((to.k-from.k)*1000)
}
assert.equal(durations.length*106,seq(31).length)
for(const [label,values] of [["sample → settled",durations],["Metal following sample → following settlement",visual]]){
  console.log(label,"ms: n",values.length,"mean",values.reduce((a,b)=>a+b,0)/values.length,"range",Math.min(...values),Math.max(...values))
}
const times=[404,405,406].map(n=>clock(aim[first(aim,n)]))
console.log("BASIC first flash, explosion, retreat (frames):",times[1]-times[0],times[2]-times[1],clock(idle[first(idle,501)])-clock(retreat[0]))
const hits=marks.filter(m=>m.k===3)
const span=hits.map(h=>marks.find(m=>m.k===22 && m.t>h.t).t-h.t)
assert.equal(hits.length,seq(22).length)
console.log("Native flash → explosion (ms):",1000*span.reduce((s,x)=>s+x,0)/span.length)

const records=marks.filter(m=>m.k===60)
const expected=records.flatMap(({n})=>{
  const path=shots.paths[n]
  return [...path.checks,path.end].map(ns)
})
assert(records.length>0)
assert.deepEqual(seq(61),expected)
const steps=shots.wave.steps.slice(0,-1)
assert.deepEqual(seq(63),steps.map((r,i)=>ns(r[2])-(i?ns(steps[i-1][2]):0)))
assert.equal(seq(65).length,records.length)
assert.equal(seq(67).length,1)
assert.equal(seq(66).length,1)
console.log(`${records.length} shots, ${expected.length} beam deadlines, ${steps.length} wave intervals matched`)
console.log(`Fire cues dispatched: ${seq(65).length}; bonus and free human once each`)
const cards=[0,0,0,0,0,0]
let beams=0,previous=0
for(const [j,m] of marks.entries()){
  if(m.k!==62 && m.k!==64)continue
  const stage=Math.floor(m.n/256), value=m.n%256
  const next=marks.slice(j+1).find(x=>[1,3,20,62,64].includes(x.k))
  if(!frames.some(f=>f.t>=m.t && f.t<Math.min(m.t+.025,next?.t??Infinity)))continue
  if(m.k===62){
    assert.equal(value,stage===1?0:22-stage)
    if(value>0)beams++
  }else{
    const line=stage===1?600:steps[stage-2][0]
    const id=line===600||line===610?1:line===620?2:line===2010||line===100||line===120?5:
      line===637||line===638?4:3
    assert.equal(value,id)
    assert(stage>=previous)
    previous=stage
    cards[value]++
  }
}
assert(beams>0 && cards.slice(1).every(n=>n>0))
console.log("Metal associated beam frames:",beams,"wave blank/title/bonus/human/reset:",cards.slice(1))
if(process.argv.includes("--stall")){
  const start=marks.find(m=>m.k===68), end=marks.find(m=>m.k===69)
  assert(start && end && end.t-start.t>=.21666)
  const phases=marks.filter(m=>m.k===64)
  const shown=[]
  for(const [i,m] of phases.entries()){
    const id=m.n%256
    const f=frames.find(f=>f.t>=m.t && f.t<(phases[i+1]?.t??m.t+.025))
    if(f && shown.at(-1)?.id!==id) shown.push({id,time:f.k})
  }
  assert.deepEqual(shown.map(x=>x.id),[1,2,3,4,5])
  assert(shown[1].time>end.t && shown.slice(1).every((x,i)=>x.time>shown[i].time))
  console.log("Injected gap (ms):",(end.t-start.t)*1000,"distinct wave presentations:",shown.length)
}
if(process.argv.includes("--audio")){
  // Audio.cues() source indices. Derive order from the films, independently
  // of dispatch markers. The benchmark ends on its final human loss.
  let dropStage=0
  const order=[]
  for(const m of marks){
    if(m.k===2) order.push(0)
    if(m.k===60) order.push(2)
    if(m.k===3) order.push(7)
    if(m.k===4) order.push(5,9)
    if(m.k===31){
      if(dropStage%106===0) order.push(dropStage/106===durations.length-1?8:4)
      dropStage++
    }
    if(m.k===10) order.push(6)
  }
  const played=seq(70).filter(n=>n!==1)
  assert.deepEqual(played,order)
  console.log("OpenAL play calls matched in order:",played.length)
}
