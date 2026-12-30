// From the game root: bun tools/direct/measure.js ./blood-direct
// No resident game solver, CompilerTape, or precomputed turn results.
import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createInterface} from "node:readline"
import {mkdtempSync,rmSync,copyFileSync,writeFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {homedir,tmpdir} from "node:os"
const driver=resolve(process.argv[2]??"./blood-direct")
const baseline=process.argv.includes("--baseline")
const prefetch=process.argv.includes("--prefetch")
const alternate=process.argv.find(s=>s.startsWith("--rules="))?.slice(8)
const blood=process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood")
const temp=()=> {
  const dir=mkdtempSync(join(tmpdir(),"stellar-query-"))
  for(const f of new Bun.Glob("*.blood").scanSync("typed"))copyFileSync(join("typed",f),join(dir,f))
  return dir
}
function args(s,head){
  assert(s.startsWith(head+"<")&&s.endsWith(">"))
  const out=[]
  let start=head.length+1,depth=0
  for(let i=start;i<s.length-1;i++){
    if(s[i]==="<")depth++
    if(s[i]===">")depth--
    if(s[i]===","&&!depth){out.push(s.slice(start,i));start=i+1}
  }
  assert.equal(depth,0)
  return [...out,s.slice(start,-1)]
}
const sources=[],answers=[]
async function run(mode,rules){
  const full=mode==="full"
  const reference=!sources.length
  const dir=temp(),file=join(dir,"main.blood")
  if(rules)copyFileSync(rules,join(dir,"random.blood"))
  const child=spawn(driver,baseline?[dir]:[dir,"--profile",`--${mode}`])
  const exit=new Promise((resolve,reject)=>{child.on("error",reject);child.on("close",resolve)})
  const replies=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  let stderr=""
  child.stderr.on("data",s=>stderr+=s)
  const query=async text=>{
    writeFileSync(file,text)
    child.stdin.write("check\n")
    const {value}=await replies.next()
    assert(value,stderr)
    return value.replaceAll("arcade.","").replaceAll(" ","")
  }
  const elapsed=[]
  try{
    let state=""
    for(let i=0;i<=20;i++){
      const direction=process.argv.includes("--moving")?(i%2?"Left":"Right"):"Stay"
      const trigger=process.argv.includes("--fire")||(process.argv.includes("--mixed")&&i%3===2)?"Fire":"Wait"
      const body=i===0?"let t0 = infer(Tag<Start<Origin>> {})\n    let result = output(t0)":
        `let t0 = ${state} {}\n    let result = film(prepare(t0),Tag<${direction}> {},Tag<${trigger}> {})`
      const source=`namespace arcade;\npub fn main() {\n    ${body}\n    let _state = result\n}\n`
      const t=performance.now()
      const answer=await query(source)
      if(i)elapsed.push(performance.now()-t)
      assert(!answer.startsWith("ERROR"),`turn ${i}: ${answer} ${stderr.slice(-500)}`)
      if(reference){sources.push(source);answers.push(answer)}
      else {assert.equal(source,sources[i]);assert.equal(answer,answers[i])}
      state=args(i?args(answer,"Film")[1]:answer,"Output")[0]
    }
    assert.equal(new Set(sources).size,21)
    if(!full&&!baseline){
      const mismatch=sources[20].replace("let _state = result",`let _state: ${answers[19]} = result`)
      assert.match(await query(mismatch),/^ERROR/)
      assert.equal(await query(sources[1]),answers[1])
      assert.match(await query("namespace arcade;\npub fn main( {\n"),/^ERROR/)
      assert.equal(await query(sources[2]),answers[2])
      const multi=sources[3].replace("pub fn main", "pub struct Fixture {}\npub fn main")
      assert.equal(await query(multi),answers[3])
      assert.equal(await query(sources[4]),answers[4])
      assert.equal(await query(sources[5]),answers[5])
    }
    child.stdin.end()
    assert.equal(await exit,0)
    if(baseline){
      console.log({baseline,turns:elapsed.length,meanMs:elapsed.reduce((a,b)=>a+b)/elapsed.length})
      return
    }
    const timing=stderr.trim().split("\n").filter(s=>s.startsWith("profile ")).map(s=>s.split(" ").slice(1).map(Number))
    assert(timing.length>=21,stderr.slice(-500))
    const rows=timing.slice(1,21)
    assert(rows.every(r=>r[0]===(full?8:1)),JSON.stringify(rows.map(r=>r[0])))
    const mean=a=>+(a.reduce((a,b)=>a+b)/a.length).toFixed(3)
    const summary=Object.fromEntries(["session","source","ingest","check","answer"].map((name,i)=>[name,mean(rows.map(r=>r[i+1]/1e6))]))
    const phases=stderr.split("\n").filter(s=>s.startsWith("phases ")).slice(1,21).map(s=>s.split(" ").slice(1).map(Number))
    assert.equal(phases.length,20)
    assert(phases.every(r=>r.length===13&&r.every(Number.isFinite)))
    // Blood counts Access, Link and Test as verdict roots, not Check.
    const roots=["selected","headers","prefetch"].includes(mode)?1:mode==="check-only"?0:null
    // Incremental workspace checks can already prune all but main.
    assert(phases.every(r=>roots===null?r[0]>=1:r[0]===roots),`${mode}: ${phases.map(r=>r[0])}`)
    const breakdown=Object.fromEntries(["roots","root","frontier","accept","replay","reader","proof","expand","members","contract","type","access","typePasses"].map((name,i)=>[name,mean(phases.map(r=>r[i]/(i===0||i===12?1:1e6)))]))
    const values=label=>stderr.split("\n").filter(s=>s.startsWith(label+" ")).slice(1,21).map(s=>s.split(" ").slice(1))
    const retry=values("retry"),deps=values("deps")
    if(prefetch){
      const counts=values("prefetched").map(r=>+r[0])
      assert.equal(counts.length,20,"Rebuild blood-direct with --prefetch support")
      assert.equal(counts[0],0)
      assert(counts.slice(1).every(n=>n===counts[1]))
      assert(mode==="selected"?counts[1]===0:counts[1]>0)
      assert.equal(retry.length,20)
      assert.equal(deps.length,20)
      console.log({mode,requested:counts[1],warmRetries:mean(retry.slice(1).map(r=>+r[0])),
        warmRetryMs:mean(retry.slice(1).map(r=>r[1]/1e6)),warmCheckMs:mean(rows.slice(1).map(r=>r[4]/1e6))})
    }
    if(alternate)assert.equal(retry.length,20,"Rebuild blood-direct with dependency profiling")
    if(retry.length){
      assert.equal(retry.length,20)
      console.log({retries:mean(retry.map(r=>+r[0])),retryMs:mean(retry.map(r=>r[1]/1e6)),dependencySamples:deps.length})
      if(deps.length||alternate){
        assert.equal(deps.length,20)
        const names=deps.map(r=>new Set(r.slice(1)))
        const all=new Set(names.flatMap(s=>[...s]))
        console.log({reads:mean(deps.map(r=>+r[0])),members:all.size,shared:[...all].filter(n=>names.every(s=>s.has(n))).length,
          afterFirst:[...all].filter(n=>!names[0].has(n)).length,
          random:[...all].filter(n=>/Roll|ByteScale|RFromBits|RShift|Times|RTake8/.test(n)).length})
        if(process.argv.includes("--names"))console.log([...all].sort())
      }
    }
    console.log({mode,rules,turns:rows.length,files:rows[0][0],meanMs:mean(elapsed),
      firstMs:+elapsed[0].toFixed(3),steadyMs:mean(elapsed.slice(1)),
      maxMs:+Math.max(...elapsed).toFixed(3),...summary,...breakdown})
  }finally{
    if(child.exitCode===null)child.kill()
    await exit
    rmSync(dir,{recursive:true,force:true})
  }
}
if(prefetch){
  assert(!alternate&&!baseline)
  for(const mode of ["selected","headers","prefetch","prefetch","headers","selected"])await run(mode)
}else if(alternate){
  for(const rules of [null,alternate,alternate,null])await run("selected",rules)
}else if(baseline)await run("full")
else {
  if(process.argv.includes("--full"))await run("full")
  const modes=["workspace","selected","check-only"]
  if(process.argv.includes("--reverse"))modes.reverse()
  for(const mode of modes)await run(mode)
}
const dir=temp()
try{
  // Use the CLI adapter's constructor names so diagnostics can spell the
  // whole type without supplying any expected game state to inference.
  const bridge=await Bun.file("src/bridge.blood").text()
  const reveal=bridge.slice(bridge.indexOf("priv fn reveal("),bridge.indexOf("priv fn number("))
  const header=[...reveal.matchAll(/(?:let header = |header\.push\()(".*?")/g)].map(m=>JSON.parse(m[1])).join("")
  assert(header.includes("struct StateReveal"))
  for(const [i,src] of sources.entries()){
    const probe=src.replace("pub fn main() {\n",header).replace("let _state = result","let _state: StateReveal = result")
    writeFileSync(join(dir,"main.blood"),probe)
    const report=Bun.spawnSync([blood,"check","main.blood","--json","--all-errors","--db",join(dir,"db")],{cwd:dir})
    assert.equal(report.exitCode,1,report.stderr.toString())
    const {diagnostics}=JSON.parse(report.stdout.toString())
    assert.equal(diagnostics.length,1)
    const found=diagnostics[0].match(/type_mismatch: expected `arcade.StateReveal`, found `([^`]+)`/)
    assert(found,diagnostics[0])
    assert.equal(found[1].replaceAll("arcade.","").replaceAll(" ",""),answers[i])
    const check=answer=>{
      writeFileSync(join(dir,"main.blood"),src.replace("let _state = result",`let _state: ${answer} = result`))
      return Bun.spawnSync([blood,"check","main.blood","--all-errors","--db",join(dir,"db")],{cwd:dir})
    }
    const ok=check(answers[i])
    assert.equal(ok.exitCode,0,ok.stderr.toString().slice(0,500))
    if(i===20){
      const bad=check(answers[19])
      assert.equal(bad.exitCode,1)
      assert.match(bad.stderr.toString()+bad.stdout.toString(),/type_mismatch/)
    }
  }
  console.log("Stock CLI confirmed opening and 20 unique complete outputs; rejected stale turn 19 at turn 20")
  if(!baseline){
    writeFileSync(join(dir,"fixture.blood"),"namespace arcade;\npub struct Fixture {}\n")
    const file=join(dir,"main.blood")
    const bad=`namespace arcade;\npub fn main() {\n    let result = Fixture {}\n    let _first = move result\n    let _again = move result\n}\n`
    writeFileSync(file,bad)
    const stock=Bun.spawnSync([blood,"check","main.blood","--all-errors","--db",join(dir,"db")],{cwd:dir})
    assert.equal(stock.exitCode,1)
    assert.match(stock.stderr.toString()+stock.stdout.toString(),/use_after_move/)
    const child=spawn(driver,[dir])
    const exit=new Promise(resolve=>child.on("close",resolve))
    const replies=createInterface({input:child.stdout})[Symbol.asyncIterator]()
    let diagnostics=""
    child.stderr.on("data",s=>diagnostics+=s)
    try{
      for(const [text,expected] of [[sources[0],answers[0]],[bad,null],[sources[1],answers[1]]]){
        writeFileSync(file,text)
        child.stdin.write("check\n")
        const {value}=await replies.next()
        if(expected===null)assert.match(value,/^ERROR check failed/)
        else assert.equal(value.replaceAll("arcade.","").replaceAll(" ",""),expected)
      }
    }finally{child.stdin.end();await exit}
    assert.match(diagnostics,/use_after_move/)
    console.log("Default driver and stock CLI rejected use_after_move; next turn recovered")
  }
}finally{rmSync(dir,{recursive:true,force:true})}
