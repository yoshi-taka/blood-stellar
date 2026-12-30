// Only edit the private compiler copy unpacked here. The hook observes the
// stock lint session after checking and leaves its decisions unchanged.
import {mkdtempSync,rmSync,cpSync,copyFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {homedir,tmpdir} from "node:os"
import assert from "node:assert/strict"
const [archive,report,baseline]=process.argv.slice(2)
assert(archive&&report,"bun tools/ast/checked.js <compiler.tar.gz> <new report path>")
const path=resolve(report)
assert(!await Bun.file(path).exists() && !/["$\\\n]/.test(path))
const cwd=mkdtempSync(join(tmpdir(),"stellar-checked-"))
function run(args,dir=cwd){
  const env={...process.env}
  if(args[1]==="lint")env.BLOOD_STD_STORE=join(cwd,"own-std")
  if(args.includes("--std-store"))env.BLOOD_STD_STORE="0"
  const r=Bun.spawnSync(args,{cwd:dir,env,maxBuffer:8<<20})
  if(r.exitCode)console.error(r.stderr.toString().slice(0,1200))
  assert.equal(r.exitCode,0)
}
try {
  run(["tar","-xzf",resolve(archive),"--strip-components=1"])
  const file=join(cwd,"compiler/drive/lint/run.blood")
  const src=await Bun.file(file).text()
  const anchor="    let decl_at = Map.new<blood_core.DefName, u64>()"
  assert.equal(src.split(anchor).length,2)
  await Bun.write(file,src.replace(anchor,`    try { stellar_checked(mut read.cs,read.sites,read.entries.view_of(),entry_at,read.mounted_std)? } catch {
        fault => return qv2_b2b_qfault(fault, fmt)
    }
${anchor}`))
  const hook=await Bun.file(join(import.meta.dir,"checked.blood")).text()
  const registry=await Bun.file(join(cwd,"compiler/ir/intrinsics.blood")).text()
  const variants=registry.replace(/\/\/.*$/gm,"").match(/pub enum IntrinsicId \{([^}]+)\}/)[1].split(",").map(x=>x.trim()).filter(Boolean)
  assert(variants.every(v=>/^\w+$/.test(v)))
  const arms=variants.map(v=>`.${v} => "${v}"`).join("\n")
  await Bun.write(join(cwd,"compiler/drive/lint/stellar.blood"),hook.replace("STELLAR_REPORT",path).replace("// INTRINSICS",arms))
  const bin=join(cwd,"checked")
  run([join(homedir(),".blood/toolchains/v0.0.26/blood"),"build","blood.drive.main","--db",join(cwd,"bootstrap-db"),"-o",bin])
  run([bin,"build","--std-store",join(cwd,"own-std"),"--db",join(cwd,"std-db")])
  const project=mkdtempSync(join(tmpdir(),"stellar-probe-"))
  try{
    for(const root of baseline?[baseline,process.cwd()]:[process.cwd()]){
      rmSync(join(project,"src"),{force:true,recursive:true})
      for(const file of ["src","package.blood","package.lock"])cpSync(join(root,file),join(project,file),{recursive:true})
      copyFileSync(join(import.meta.dir,"flow_probe.blood"),join(project,"src/flow_probe.blood"))
      run([bin,"lint","--db",join(cwd,"db")],project)
      if(root===baseline)copyFileSync(path,path+".baseline",1)
    }
  }finally{rmSync(project,{recursive:true,force:true})}
  assert(await Bun.file(path).exists())
}finally{rmSync(cwd,{recursive:true,force:true})}
