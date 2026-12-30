// Exercise the actual release worker with no external compiler or driver.
import assert from "node:assert/strict"
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {tmpdir,homedir} from "node:os"
const dir=mkdtempSync(join(tmpdir(),"stellar-smoke-"))
const exe=resolve(process.argv[2]??"stellar")
const nat=n=>n===0?"Z":`${n%2?"Odd":"Even"}<${nat(n>>1)}>`
const baseline=process.argv.includes("--driver")
const samples=process.argv.includes("--samples")
const receipts=[]
try {
  for(const f of new Bun.Glob("*.blood").scanSync("typed"))
    if(f!=="main.blood")copyFileSync(join("typed",f),join(dir,f))
  if(baseline)copyFileSync("typed/main.blood",join(dir,"main.blood"))
  const child=Bun.spawn(baseline?[exe,dir,"--headers"]:[exe,"--library-worker",dir],{
    cwd:dir,stdin:"pipe",stdout:"pipe",stderr:"inherit",timeout:60000,
    env:{...process.env,BLOOD_BIN:join(dir,"missing"),PATH:dir}
  })
  try {
    const reader=child.stdout.getReader()
    let saved=""
    async function turn(code){
      if(baseline){
        const axis=["Stay","Left","Right","Stay","Left","Right"][code]
        const input=code==="6"?"Boot<Start<Origin>>":`Input<${saved},${axis},${+code>=3?"Fire":"Wait"}>`
        writeFileSync(join(dir,"main.blood"),`namespace arcade;\npub fn main() {\n    let result = receipt(${input} {})\n    let _state = result\n}\n`)
      }
      child.stdin.write(baseline?"check\n":code)
      await child.stdin.flush()
      let text=""
      while(!text.endsWith("\n")){
        const {done,value}=await reader.read()
        assert(!done,`compiler exited: ${child.exitCode}`)
        text+=Buffer.from(value).toString()
        assert(text.length<=65536)
      }
      if(baseline){
        text=text.replaceAll("arcade.","").replaceAll(" ","")
        saved=text.split("Output<")[1].split(",Tag<Raster<")[0]
      }
      assert.match(text,/^Receipt<[A-Za-z0-9_,<>]+>\n$/)
      if(samples)receipts.push(text)
      return text
    }
    const boot=await turn("6")
    const state=boot.split("Output<")[1].split(",Tag<Raster<")[0]
    const checks=[`let b = output(infer(Tag<Start<Origin>> {}))\n    let _boot: ${boot.trim().slice("Receipt<Boot<Start<Origin>>,".length,-1)} = b`]
    const mode=process.argv[3]==="--verify"?undefined:process.argv[3]
    if(mode){
      assert(["idle","moving"].includes(mode))
      let previous=state
      const times=[]
      for(let i=1;i<=20;i++){
        const code=mode==="idle"?0:i%2?1:2
        const axis=["Stay","Left","Right"][code]
        const start=performance.now()
        const answer=await turn(String(code))
        times.push(performance.now()-start)
        const prefix=`Receipt<Input<${previous},${axis},Wait>,`
        assert(answer.startsWith(prefix+"Film<"))
        checks.push(`let f${i} = film(prepare(${previous} {}),Tag<${axis}> {},Tag<Wait> {})\n    let _r${i}: ${answer.trim().slice(prefix.length,-1)} = f${i}`)
        previous=answer.split("Output<")[1].split(",Tag<Raster<")[0]
        assert(previous.includes(`Board<${nat(code===1?14:15)},`))
        assert(previous.includes(`,${nat(i)},Z,Z,`))
      }
      if(samples)console.log(JSON.stringify({times,receipts}))
      else console.log(mode,"20 distinct worker queries, mean ms:",times.reduce((a,b)=>a+b)/20)
      assert.equal(await turn("6"),boot)
    }
    const hit=await turn("4")
    assert(hit.startsWith(`Receipt<Input<${state},Left,Fire>,Film<`))
    assert(hit.includes(`,${nat(290)}>,Hit>`))
    assert.equal(await turn("6"),boot)
    assert.equal(await turn("4"),hit)
    child.stdin.end()
    assert.equal(await child.exited,0)
    console.log(baseline?"External driver:":"Linked Blood:","boot, Left+Fire = 290, restart, exact replay")
    if(process.argv.includes("--verify")){
      writeFileSync(join(dir,"main.blood"),`namespace arcade;\npub fn main() {\n    ${checks.join("\n    ")}\n}\n`)
      const blood=process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood")
      const r=Bun.spawnSync([blood,"check","main.blood","--db",join(dir,"oracle")],{cwd:dir})
      assert.equal(r.exitCode,0,r.stderr.toString().slice(0,600))
      console.log(`Stock CLI confirmed ${checks.length} complete output types`)
    }
  } finally { child.kill() }
} finally { rmSync(dir,{recursive:true,force:true}) }
