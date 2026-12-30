// Extract the first complete loop from an Atari800 trace. No interpolation.
import assert from "node:assert/strict"
export function capture(text) {
  const all=text.split("\n").filter(s=>/^\d+,/.test(s)).map(s=>s.split(",").map(Number)).filter(r=>r[4]===5)
  const start=all.findIndex(r=>r[3]===450)
  assert(start>=0)
  const events=all.slice(start,start+107)
  const time=r=>(r[0]*262+r[1])*114+r[2]
  const rows=[]
  for(let i=0;i<21;i++){
    const block=events.slice(1+i*5,6+i*5)
    assert.deepEqual(block.map(r=>r[3]),[460,480,490,496,500])
    for(const r of block) assert.equal(r[8],21-i)
    rows.push([21-i,...block.map(r=>time(r)-time(events[0]))])
  }
  assert.equal(events[106][3],501)
  return {origin:events[0].slice(0,3),rows,end:time(events[106])-time(events[0])}
}
if(import.meta.main){
  const fixture=capture(await Bun.file(process.argv[2]).text())
  console.log(`{\n  "origin": ${JSON.stringify(fixture.origin)},\n  "rows": [\n    ${fixture.rows.map(x=>JSON.stringify(x)).join(",\n    ")}\n  ],\n  "end": ${fixture.end}\n}`)
}
