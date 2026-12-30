import assert from "node:assert/strict"
import retreat from "./return.json"

// Each token-53 observation is immediately AFTER SOUND, before NEXT.
export function captureLoss(text) {
  const rows=text.split("\n").filter(l=>/^\d+,/.test(l)).map(l=>l.split(",").map(Number))
  const start=rows.findIndex(r=>r[3]===450 && r[4]===5)
  assert(start>=0)
  const time=r=>(r[0]*262+r[1])*114+r[2]
  const origin=rows[start]
  let i=start
  while(i<rows.length && rows[i][3]!==501) i++
  const dropEnd=time(rows[i])-time(origin)
  assert.equal(dropEnd,retreat.end)
  assert.deepEqual(origin.slice(0,3),retreat.origin)
  while(i<rows.length && rows[i][3]!==508){
    assert(rows[i][3]>=501 && rows[i][3]<=507)
    i++
  }
  function take(line,offset){
    const r=rows[i++]
    assert.deepEqual(r.slice(3,5),[line,offset])
    return r
  }
  assert.deepEqual(take(508,5).slice(19,23),[0,0,0,0])
  const writes=[]
  for(let divider=10;divider<=210;divider++){
    take(508,25)
    const r=take(508,53)
    assert.deepEqual(r.slice(19,23),[divider,232,0,0])
    writes.push(time(r)-time(origin))
  }
  take(510,5)
  const mute=take(510,39)
  assert.deepEqual(mute.slice(19,23),[0,0,0,0])
  const end=time(mute)-time(origin)
  const times=[dropEnd,...writes,end]
  assert(times.every((t,j)=>!j || t>times[j-1]))
  return {writes,end}
}
if(import.meta.main){
  const loss=captureLoss(await Bun.file(process.argv[2]).text())
  const file=new URL("loss.json",import.meta.url)
  if(process.argv.includes("--check")) assert.deepEqual(await Bun.file(file).json(),loss)
  else await Bun.write(file,JSON.stringify(loss,null,2)+"\n")
  const samples=[...loss.writes,loss.end].map(c=>Number(BigInt(c)*10000000000000n/599227n/29868n*22050n/1000000000n))
  console.log("writes",loss.writes.length,"first/last/mute cycles",loss.writes[0],loss.writes.at(-1),loss.end,
    "samples",samples.slice(0,4),samples.slice(-3))
}
