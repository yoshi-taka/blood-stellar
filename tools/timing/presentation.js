// Each mark is timestamped on the same Core Animation clock as presentedTime.
const text=await Bun.file(process.argv[2]).text()
if (/Trait evaluation failed|Resident rules unavailable/.test(text)) throw Error("compiler fallback")
const marks=[],frames=[]
for(const line of text.split("\n")){
  const [kind,...nums]=line.split(" ")
  const [t,k,n]=nums.map(Number)
  if(kind==="mark") marks.push({t,k,n})
  if(kind==="present") frames.push({request:t,t:k})
}
frames.sort((a,b)=>a.t-b.t)
const inputs=marks.slice(0,marks.findIndex(m=>m.k===9)+1).filter(m=>m.k===1 || m.k===9)
if(inputs.at(-1)?.k!==9) throw Error("No second wave")
const start=inputs[0].t,end=inputs.at(-1).t
const changes=text.split("\n").filter(l=>l.startsWith("visible "))
if(changes.length) console.log("Window visibility:",changes)
const visible=frames.filter(f=>f.t>=start && f.t<end)
if(visible.length<2) throw Error("Missing presentation timestamps")
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
const ms=x=>(x*1000).toFixed(2)
function report(label,a){
  if(!a.length) throw Error("Missing "+label)
  a.sort((a,b)=>a-b)
  console.log(`${label}: n=${a.length} mean=${ms(mean(a))}ms median=${ms(a[Math.floor(a.length/2)])}ms range=${ms(a[0])}–${ms(a.at(-1))}ms`)
}
function intervals(a){return a.slice(1).map((v,i)=>v.t-a[i].t)}
const gaps=intervals(visible)
const unshown=frames.filter(f=>f.request>=start && f.request<end && !f.t)
console.log(`Metal ${(visible.length/(end-start)).toFixed(2)} FPS over ${(end-start).toFixed(3)}s, ${visible.length} frames, ${gaps.filter(d=>d>.025).length} gaps >25ms; ${unshown.length} unpresented`)
const second=marks.find(m=>m.k===11)
if(second) {
  const total=frames.filter(f=>f.t>=start && f.t<second.t).length
  console.log(`Through replay: ${(total/(second.t-start)).toFixed(2)} FPS, ${total} frames over ${(second.t-start).toFixed(3)}s`)
}
report("presentation",gaps)
report("start → input",[start-marks.find(m=>m.k===2).t])
for(const [name,i] of [["neutral",0],["moving",21]]){
  report(name,intervals(inputs.slice(i,i+21)))
  const rows=marks.filter(m=>m.k===8 && m.t>=inputs[i].t && m.t<inputs[i+20].t)
  const shown=rows.map((m,j)=>frames.find(f=>f.request>=m.t && f.request<(rows[j+1]?.t??inputs[i+20].t) && f.t>0)).filter(Boolean)
  if(shown.length===20) report(name+" → first subsequent Metal frame (row intervals)",intervals(shown))
  else console.log(`${name}: only ${shown.length}/20 visible rows`)
}
for(const [k,name] of [[5,"breach"],[6,"miss"],[3,"first flash"],[4,"wave clear"]]){
  const values=[],shown=[]
  for(const m of marks.filter(m=>m.k===k)){
    const next=inputs.find(x=>x.t>m.t)
    if(!next || (k===3 && next.k===9)) continue
    const origin=k>=5?inputs.findLast(x=>x.t<m.t):m
    values.push(next.t-origin.t)
    const from=frames.find(f=>f.request>=m.t && f.request<m.t+.05 && f.t>0)
    const result=marks.find(x=>x.t>next.t && [5,6,7,8].includes(x.k))
    if(!result) continue
    const to=frames.find(f=>f.request>=result.t && f.request<result.t+.05 && f.t>0)
    if(from && to) shown.push(to.t-from.t)
  }
  report(name+" → input",values)
  if(shown.length) report(name+" → next result (Metal)",shown)
}
// Contact lies between refreshes. Estimate its scheduled time from the
// joystick sample and the last recorded beam deadline, excluding celebrations.
const postContact=[]
for(const shot of marks.filter(m=>m.k===60 && m.n>0)){
  const start=inputs.findLast(x=>x.t<shot.t)
  const next=inputs.find(x=>x.t>shot.t)
  if(!start || !next || next.k===9) continue
  const beam=marks.findLast(x=>x.k===61 && x.t>shot.t && x.t<next.t)
  if(!beam) throw Error("Missing contact deadline")
  postContact.push(next.t-start.t-beam.n/1e9)
}
if(postContact.length) report("estimated contact → input",postContact)
const over=marks.find(m=>m.k===10)
if(over) report("game over → replay enabled",[marks.find(m=>m.k===11).t-over.t])
