// Disable each write separately in a disposable copy. Require the matching
// assertion from an actual compiler forecast, never a build error or timeout.
import assert from "node:assert/strict"
import {cpSync,mkdtempSync,rmSync} from "node:fs"
import {join} from "node:path"
import {homedir,tmpdir} from "node:os"
const cwd=mkdtempSync(join(tmpdir(),"stellar-writes-"))
const blood=join(homedir(),".blood/bin/blood")
const test="decoded writes survive forecast selection"
const mutants=[
  ["pixels","p.snap.pixels = decode_pixels(pair[1]) ?? return .None","let _ = decode_pixels(pair[1]) ?? return .None","assert hit.pixels.len() == 2"],
  ["pixels","if !decode_signal(mode,pair[2],mut p.snap)","let copy = p.snap.clone()\n    if !decode_signal(mode,pair[2],mut copy)","assert hit.cue is .Quiet"],
  ["pixels","frame.snap.animation = reel.frames","let _ = reel.frames","assert hit.animation.len() == 136"],
  ["bridge","p.forecast_from = state.clone()","let _ = state.clone()","assert frames[4].forecast_from"],
  ["bridge","p.forecast_key = keys[frames.len()]","let _ = keys[frames.len()]","assert frames[4].forecast_key"]
]
try{
  for(const f of ["package.blood","package.lock","src","typed"])cpSync(f,join(cwd,f),{recursive:true})
  const run=()=>Bun.spawnSync([blood,"test","--db",join(cwd,"db"),"-k",test,"--timeout","120"],{cwd,env:{...process.env,BLOOD_NO_VERDICT_CACHE:"1",BLOOD_BIN:blood}})
  const ok=run()
  assert.equal(ok.exitCode,0,ok.stderr.toString())
  assert.match(ok.stdout.toString()+ok.stderr.toString(),/executed=1 passed=1/)
  const lines=(await Bun.file("src/replay_tests.blood").text()).split("\n")
  for(const [name,from,to,expected] of mutants){
    const path=join(cwd,"src",name+".blood")
    const src=await Bun.file(path).text()
    assert.equal(src.split(from).length,2)
    const line=lines.findIndex(s=>s.includes(expected))+1
    assert(line>0)
    await Bun.write(path,src.replace(from,to))
    const r=run(),msg=r.stdout.toString()+r.stderr.toString()
    await Bun.write(path,src)
    assert(r.exitCode===1&&msg.includes("failed=1")&&msg.includes("assert failed")&&msg.includes(`replay_tests.blood:${line})`),msg)
    console.log("Detected missing write:",from,"at assertion",line)
  }
}finally{rmSync(cwd,{recursive:true,force:true})}
