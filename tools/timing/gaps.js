// UI and worker timestamps are mach_absolute_time converted to ns.
// CAMetalLayer acquisition timestamps are Core Animation seconds.
import assert from "node:assert/strict"
const rows=(await Bun.file(process.argv[2]).text()).trim().split("\n").map(l=>l.split(" "))
const marks=k=>rows.filter(r=>r[0]==="mark"&&+r[2]===k)
const start=+marks(1)[0][1],end=+marks(11)[0][1]
const entries=marks(81),requests=marks(82)
assert(entries.length>1000&&entries.length===requests.length)
const drawable=rows.filter(r=>r[0]==="drawable"&&r[3]==="1").map(r=>[+r[1],+r[2]])
const infer=rows.filter(r=>r[0]==="infer").map(r=>[r[1]/1e9,r[2]/1e9])
assert(drawable.length>1000&&infer.length>=marks(1).length)
const ms=x=>+(x*1000).toFixed(3)
const peak=spans=>ms(Math.max(...spans.filter(([a,b])=>a>=start&&b<end).map(([a,b])=>b-a)))
const overlap=(spans,a,b)=>spans.reduce((v,[s,e])=>v+Math.max(0,Math.min(e,b)-Math.max(s,a)),0)
const gaps=[]
for(let i=1;i<entries.length;i++){
  const a=entries[i-1][3]/1e9,b=entries[i][3]/1e9
  if(a<start||b>=end)continue
  const requested=requests[i-1][3]/1e9
  const submitted=+requests[i-1][1]
  assert(submitted>=a-.0001&&submitted<=b+.0001,"incompatible clocks")
  if(b-a<=.025)continue
  const late=Math.max(requested,submitted)
  const blocked=overlap(drawable,late,b)
  gaps.push({at:ms(a-start),gap:ms(b-a),update:ms(submitted-a),requested:ms(requested-a),
    late:ms(b-requested),drawable:ms(overlap(drawable,a,b)),worker:ms(overlap(infer,a,b)),
    unexplainedLate:ms(Math.max(0,b-late-blocked))})
}
console.log({callbacks:entries.length,drawables:drawable.length,inferences:infer.length,
  maxDrawableMs:peak(drawable),maxInferenceMs:peak(infer),gaps:gaps.length})
console.table(gaps.sort((a,b)=>b.gap-a.gap).slice(0,8))
