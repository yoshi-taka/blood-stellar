// Build an isolated compiler and std store. Only a small pure test enters
// the tracing VM. Never mix its databases with the installed compiler.
import {mkdtempSync,rmSync,cpSync,writeFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {homedir,tmpdir} from "node:os"
import assert from "node:assert/strict"
import {hook} from "./semantics/vm-hook.js"
import {sampleCode} from "./semantics/vm-fixture.js"
import {verify} from "./semantics/vm-verify.js"
const [archive,ir]=process.argv.slice(2)
assert(archive&&ir,"bun tools/check-vm.js <blood.tar.gz> <checked.ir>")
const root=mkdtempSync(join(tmpdir(),"stellar-vm-"))
const bin=join(root,"tracked"),store=join(root,"own-std"),cwd=join(root,"game")
const blood=join(homedir(),".blood/toolchains/v0.0.26/blood")
function run(cmd,dir,env={}){
  const r=Bun.spawnSync(cmd,{cwd:dir,env:{...process.env,BLOOD_NO_VERDICT_CACHE:"1",...env},maxBuffer:32<<20,timeout:600000})
  assert.equal(r.exitCode,0,r.stderr.toString().slice(0,1200)+r.stdout.toString().slice(-900))
  return r.stdout.toString()
}
try{
  const units=JSON.parse(run([process.execPath,"tools/ast/host-paths.js",resolve(ir),"--semantics","--units"],process.cwd()))
  run(["tar","-xzf",resolve(archive),"--strip-components=1"],root)
  hook(root)
  run([blood,"build","blood.drive.main","--db",join(root,"bootstrap-db"),"-o",bin],root)
  rmSync(join(root,"bootstrap-db"),{recursive:true,force:true})
  run([bin,"build","--std-store",store,"--db",join(root,"std-db")],root,{BLOOD_STD_STORE:"0"})
  rmSync(join(root,"std-db"),{recursive:true,force:true})
  for(const f of ["src","package.blood","package.lock"])cpSync(f,join(cwd,f),{recursive:true})
  writeFileSync(join(cwd,"src/vm_tests.blood"),sampleCode)
  const test=(compiler,env)=>JSON.parse(run([compiler,"test","--trace","vm append evidence","--json","--db",join(root,compiler===bin?"vm-db":"stock-db")],cwd,env))
  const stock=test(blood,{})
  rmSync(join(root,"stock-db"),{recursive:true,force:true})
  const traced=test(bin,{BLOOD_STD_STORE:store})
  const seen=verify(units,stock,traced)
  if(process.argv.includes("--sites"))console.log(JSON.stringify([...seen]))
}finally{rmSync(root,{recursive:true,force:true})}
