import {join} from "node:path"
import {readFileSync,writeFileSync,cpSync,rmSync} from "node:fs"
import {homedir} from "node:os"
import assert from "node:assert/strict"
export function build(cwd){
  for(const f of ["src","package.blood","package.lock"])cpSync(f,join(cwd,f),{recursive:true})
  const read=f=>readFileSync(f,"utf8")
  const play=join(cwd,"src/play.blood")
  writeFileSync(play,read(play).split("pub fn main()")[0])
  const test=read("tools/semantics/output.blood").split("priv struct SoundLog")[0]
    .replace(/^test "semantic matrix [^"]+" \{\n[^}]+\}\n/gm,"")
    .replace("fn canvas_cases(variant:u64)","fn canvas_cases(variant:u64) needs { AudioHost }")
    .replace("    for card in","    AudioHost.phase(7)\n    for card in")
    .replace("    for used in","    AudioHost.phase(8)\n    for used in")
  const specimen=read("tools/semantics/semantic_tests.blood").match(/priv fn specimen[\s\S]*?\n}/)[0]
  writeFileSync(join(cwd,"src/driver.blood"),test+specimen+"\n"+read("tools/semantics/output-driver.blood").replace("namespace stellar;",""))
  const audio=join(cwd,"src/audio.blood")
  assert.equal(read(audio).split("a.sources.push(source)").length,2)
  const src=read(audio).replace(/^    @(target\([^\n]*?\)|indirect) fn (\w+)(.+?)(?: = "\w+")?$/gm,
    '    fn $2$3 = "mock_$2"').replace("\n}\n",'\n    fn platform() -> u8 = "mock_platform"\n    fn phase(n:u64) = "mock_phase"\n}\n')
    .replaceAll("std.os.target_os()","AudioHost.platform()")
    .replace("a.sources.push(source)","a.sources.push(source)\n        alternate_bank(mut a)")
    .replace("    fn platform()", '    fn finished() = "mock_finished"\n    fn variant() -> u64 = "mock_variant"\n    fn platform()')
  writeFileSync(audio,src)
  const pkg=join(cwd,"package.blood")
  writeFileSync(pkg,read(pkg).replace(/symbols: \[.*\]/,"symbols: ["+src.match(/"mock_\w+"/g).join(", ")+"]"))
  const r=Bun.spawnSync([join(homedir(),".blood/bin/blood"),"build","--emit","ir","--db","db","-o","llvm"],{cwd,timeout:180000})
  rmSync(join(cwd,"db"),{recursive:true,force:true})
  assert.equal(r.exitCode,0,r.stderr.toString().slice(0,1200))
}
