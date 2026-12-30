import assert from "node:assert/strict"

// Check the actual timer entry against the preceding deadline. Use a
// remainder-based oracle independent of the scheduler's quotient.
export function phase(lines,legacy=false){
  const marks=k=>lines.filter(r=>r[0]==="mark" && +r[2]===k)
  const step=10000000000000n/599227n
  const due=marks(80),now=marks(81)
  assert(due.length>1000 && due.length===now.length)
  // Replay both recurrences with the same measured entry times. This
  // isolates deadline arithmetic; it cannot predict drawable delivery.
  const start=+marks(1)[0][1],end=+marks(11)[0][1]
  const entries=now.filter(r=>+r[1]>=start&&+r[1]<end).map(r=>BigInt(r[3]))
  assert(entries.length>1000)
  const initial=BigInt(due[now.findIndex(r=>+r[1]>=start)][3])
  let reset=initial,keep=initial
  for(const t of entries.slice(1)){
    reset=(t>reset+step?t:reset)+step
    keep=t>=keep+2n*step?t-(t-keep)%step:keep+step
  }
  const ideal=initial+BigInt(entries.length-1)*step
  console.log({fixedEntryReplayMs:{reset:Number(reset-ideal)/1e6,keep:Number(keep-ideal)/1e6}})
  let skipped=0,late=0,offGrid=0
  const lag=[]
  for(let i=1;i<due.length;i++){
    const prev=BigInt(due[i-1][3]),actual=BigInt(due[i][3])
    const t=BigInt(now[i][3]),delta=t-prev
    const expected=legacy && delta>step?t+step:delta>=2n*step?t-delta%step:prev+step
    assert.equal(actual,expected,`callback ${i}`)
    if(delta>step)late++
    if((actual-prev)%step!==0n)offGrid++
    else skipped+=Number((actual-prev)/step-1n)
    lag[i]=Number(delta)/1e6
  }
  const stop=marks(69)[0]
  const at=stop?due.findIndex(r=>+r[1]>=+stop[1]):-1
  if(stop)assert(at>0 && lag[at]>=200 && lag.length>at+60)
  console.log({late,skipped,offGrid,finalLagMs:lag.at(-1),
    stallLagMs:stop?[0,1,5,60].map(i=>lag[at+i]):undefined})
  if(!legacy){
    assert.equal(offGrid,0)
    if(stop)assert(lag[at+5]<2*Number(step)/1e6,"stall still exceeds two periods")
  }
}
if(import.meta.main)phase((await Bun.file(process.argv[2]).text()).split("\n").map(l=>l.split(" ")),process.argv.includes("--legacy-clock"))
