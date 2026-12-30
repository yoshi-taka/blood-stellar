// Build a development-only parser in a private, disposable compiler tree.
import {mkdtempSync,rmSync,copyFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {homedir,tmpdir} from "node:os"
import assert from "node:assert/strict"
const [, ,archive,output]=process.argv
assert(archive && output,"usage: bun tools/ast/build.js <Blood 5e39bf1df33b tar.gz> <output>")
const cwd=mkdtempSync(join(tmpdir(),"stellar-parser-"))
function run(args){
  const r=Bun.spawnSync(args,{cwd,stderr:"inherit",maxBuffer:32<<20})
  assert.equal(r.exitCode,0,args.join(" "))
  return r.stdout.toString()
}
try {
  const file=resolve(archive)
  assert.match(run(["tar","-tzf",file]),/^anomalyco-blood-5e39bf1(?:df33b\w*)?\//)
  run(["tar","-xzf",file,"--strip-components=1"])
  copyFileSync(join(import.meta.dir,"main.blood"),join(cwd,"compiler/stellar_ast.blood"))
  run([join(homedir(),".blood/toolchains/v0.0.26/blood"),"build","blood.stellar_ast.main","--db",join(cwd,"db"),"-o",resolve(output)])
} finally { rmSync(cwd,{recursive:true,force:true}) }
