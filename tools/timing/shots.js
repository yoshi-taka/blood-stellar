// Capture absolute ANTIC cycle offsets. The musical block is one opaque delay.
import assert from "node:assert/strict"
import {join} from "node:path"
const dir=process.argv[2]
const paths={}
const waves=[]
const t=r=>(r[0]*262+r[1])*114+r[2]
for(const file of ["fire","aim","edge"]){
  const text=await Bun.file(join(dir,file+".csv")).text()
  let shot,wave,lastHit
  for(const line of text.split("\n")){
    if(!/^\d+,/.test(line))continue
    const r=line.split(",").map(Number), [, , ,n,o]=r
    if(n===250&&o===5) shot={file,origin:r.slice(0,3),checks:[]}
    if(shot){
      const at=t(r)-t(shot.origin)
      if(n===24&&o===5) shot.checks.push(at)
      if(n===400&&o===5){
        assert.equal(shot.checks.length,21-r[8])
        paths[r[8]]??={...shot,end:at}
        lastHit=t(r)
        shot=null
      }else if(n===283&&o===5)shot.end=at
      else if(n===183&&o===5&&shot.end){
        assert.equal(shot.checks.length,20)
        paths[0]??={...shot,next:at}
        shot=null
      }
    }
    if(file!=="aim") continue
    if(n===600&&o===5) wave={origin:r.slice(0,3),afterContact:t(r)-lastHit,steps:[]}
    if(!wave)continue
    if((o===5&&[610,620,622,625,630,910,635,636,637,638,2010,100,120,130,183].includes(n))||
       (n===637&&[71,129].includes(o)))wave.steps.push([n,o,t(r)-t(wave.origin)])
    if(n===183){waves.push(wave);wave=null}
  }
}
assert.equal(Object.keys(paths).length,21)
const wave=waves.sort((a,b)=>Math.abs(a.steps.at(-1)[2]-135*29868)-Math.abs(b.steps.at(-1)[2]-135*29868))[0]
assert.equal(wave.steps.filter(r=>r[0]===637&&r[1]===71).length,15)
console.log(`{\n  "paths": [\n    ${Object.values(paths).map(p=>JSON.stringify(p)).join(",\n    ")}\n  ],\n  "wave": ${JSON.stringify(wave)}\n}`)
