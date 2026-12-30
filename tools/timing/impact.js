import assert from "node:assert/strict"
import {join} from "node:path"

// The CSV samples the machine on entry to the next BASIC statement.
export function captureImpact(text){
  const rows=text.split("\n").filter(l=>/^\d+,/.test(l)).map(l=>l.split(",").map(Number))
  const start=rows.findIndex(r=>r[3]===400 && r[4]===5)
  assert(start>=0)
  const cycles=r=>(r[0]*262+r[1])*114+r[2]
  const origin=cycles(rows[start])
  let cursor=start
  function take(line,offset){
    const r=rows[cursor++]
    assert.deepEqual(r.slice(3,5),[line,offset])
    return cycles(r)-origin
  }
  for(const [line,offsets] of [[400,[5,17,29]],[401,[5,19,37,41]],[403,[5,19]]])
    for(const off of offsets) take(line,off)
  const score=take(404,5),colors=[]
  for(let i=0;i<25;i++){
    take(404,25)
    for(const off of [45,65,85,111]) colors.push(take(404,off))
  }
  take(404,115)
  const blast=take(405,5),pairs=[]
  for(let i=0;i<13;i++) pairs.push([33,71,134].map(off=>take(405,off)))
  take(405,138)
  const end=take(406,5)
  const next=cycles(rows.slice(cursor).find(r=>r[3]===183 && r[4]===5))-origin
  const times=[0,score,...colors,blast,...pairs.flat(),end,next]
  assert(times.every((n,i)=>!i || n>times[i-1]))
  return {score,colors,blast,pairs,end,next}
}
if(import.meta.main){
  const result=captureImpact(await Bun.file(join(process.argv[2],"aim.csv")).text())
  const file=new URL("impact.json",import.meta.url)
  if(process.argv.includes("--check")) assert.deepEqual(await Bun.file(file).json(),result)
  else await Bun.write(file,JSON.stringify(result,null,2)+"\n")
  console.log(result.colors.length,"color writes,",result.pairs.length,"sound pairs;",result.end,result.next)
}
