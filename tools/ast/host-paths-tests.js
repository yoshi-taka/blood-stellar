// Keep the reviewed manifest fixed. Require a successful control before
// testing rejection, and reject crashes/timeouts as test failures.
import assert from "node:assert/strict"
import {mkdtempSync,rmSync,cpSync} from "node:fs"
import {join,resolve} from "node:path"
import {tmpdir,homedir} from "node:os"
const ir=resolve(process.argv[2])
const cwd=mkdtempSync(join(tmpdir(),"stellar-paths-"))
try{
  for(const path of ["src","typed","package.blood","package.lock","tools/ast/contracts.js","tools/ast/dependencies.js","tools/ast/checked.blood"])
    cpSync(path,join(cwd,path),{recursive:true})
  function run(input,label,pattern){
    const r=Bun.spawnSync([process.execPath,join(import.meta.dir,"host-paths.js"),input],{cwd,timeout:60000})
    const msg=r.stderr.toString()
    if(pattern){
      assert.equal(r.exitCode,1,label)
      assert.match(msg,/AssertionError/,msg)
      assert.match(msg,pattern,label+": "+msg)
    }else assert.equal(r.exitCode,0,msg)
    console.log(pattern?"rejected":"accepted",label)
  }
  run(ir,"clean export")
  const cases=new Map([
    ["rewrite score","board layout projects nine distinct fields"],
    ["swap input","direct sample combines queued keys"],
    ["alter clock test","a direct sample cannot cross"],
    ["skip exposure","an inferred opening beam plays"]
  ])
  function regression(filter,mutated){
    const exe=process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood")
    // The compiler hook is a template, not a module of the game.
    const hook="tools/ast/checked.blood"
    rmSync(join(cwd,hook))
    const r=Bun.spawnSync([exe,"test","--db",join(cwd,"db"),"-k",filter,"--timeout","120"],
      {cwd,timeout:150000,env:{...process.env,BLOOD_NO_VERDICT_CACHE:"1"}})
    cpSync(hook,join(cwd,hook))
    const log=r.stdout.toString()+r.stderr.toString()
    assert.equal(r.exitCode,mutated?1:0,log)
    assert.match(log,mutated?/executed=1 passed=0 failed=1/:/executed=1 passed=1 failed=0/,log)
    if(mutated)assert(log.includes(filter),log)
  }
  for(const [label,file,a,b] of [
    ["bypass verifier","direct","verified_frame(rules,input,request,fields[1])","read_response(request,fields[1])"],
    ["rewrite score","bridge","score: board[slots.score]","score: board[slots.score]+1"],
    ["swap input","play","combine_keys(s.pending,msg)","combine_keys(s.pending,.Fire)"],
    ["alter clock test","scheduler","if delay < left","if delay <= left"],
    ["skip exposure","film","s.exposure += 1","s.exposure += 2"],
    ["new branch outside checkpoint audit","panel_text","namespace stellar;","namespace stellar;\npriv fn extra(n:u64) -> u64 { if n == 0 { 1 } else { n } }"]
  ]){
    const path=join(cwd,"src",file+".blood")
    const src=await Bun.file(path).text()
    assert(src.includes(a),label)
    const filter=process.argv.includes("--runtime")&&cases.get(label)
    if(filter)regression(filter,false)
    await Bun.write(path,src.replace(a,b))
    run(ir,label,new RegExp(`Unreviewed source: src/${file}\\.blood`))
    if(filter){
      regression(filter,true)
      console.log("Blood regression caught",label)
    }
    await Bun.write(path,src)
  }
  const original=await Bun.file(ir).text(),tmp=join(cwd,"changed.ir")
  const mutate=async (owner,label,change,pattern)=>{
    const parts=original.split(/(?=^body\t)/m)
    const n=parts.findIndex(x=>x.split("\t")[2]==="stellar."+owner)
    assert(n>=0)
    const altered=change(parts[n])
    assert.notEqual(altered,parts[n],label)
    parts[n]=altered
    await Bun.write(tmp,parts.join(""))
    run(tmp,label,pattern)
  }
  await mutate("read_receipt","IR verification bypass",s=>s.replace("stellar.verified_frame","stellar.read_response"),/stellar.read_response/)
  await mutate("drive","IR inverted successors",s=>s.replace(/^block\t([^\t]*)\t(\d+),(\d+),$/m,"block\t$1\t$3,$2,"),/Unreviewed CFG/)
  await mutate("accept_answer","IR wrong field",s=>s.replace(/\tl0\.f1\t$/m,"\tl0.f0\t"),/Unreviewed CFG/)
  await mutate("worker","IR unknown service",s=>s.replace("std.sync.Channel.try_send","std.sync.Channel.unreviewed"),/unreviewed/)
}finally{rmSync(cwd,{recursive:true,force:true})}
