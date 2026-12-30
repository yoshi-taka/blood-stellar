// Only report evidence after the original, trace, independent expected
// result and one-site negative control have all passed.
import assert from "node:assert/strict"
import {cpSync,mkdtempSync,rmSync,readFileSync} from "node:fs"
import {join} from "node:path"
import {homedir,tmpdir} from "node:os"
import {impactTest} from "./semantics/impact.js"
import {failures} from "./semantics/failures.js"
import {declarations} from "./semantics/declarations.js"
import {decisions} from "./semantics/decisions.js"

const ir=process.argv[2]
assert(ir,"usage: bun tools/check-units.js <checked.ir> [--list] [--vm <blood.tar.gz>]")
const audit=Bun.spawnSync([process.execPath,"tools/ast/host-paths.js",ir,"--semantics","--units"])
assert.equal(audit.exitCode,0,audit.stderr.toString())
const units=JSON.parse(audit.stdout)
assert.equal(new Set(units.map(x=>x.site)).size,624)
const probes=new Map(),models=new Map()
const inventory=new Map(units.map(u=>[u.site,u]))
function register(map,site,suite){
  assert(inventory.has(site)&&!probes.has(site)&&!models.has(site),`Unknown or duplicate site ${site}`)
  map.set(site,suite)
}
async function extraTests(){
  const suites=["reels","grammar","drive","raster","cache","solve","format","stages",
    "vboard","vdrive","vrequest","vclock","vreel","vproof","vpixels","vworker","vfilm","vsolve"]
  const generated=[]
  for(const suite of suites){
    const {generate}=await import(`./semantics/unit-${suite}.js`)
    const claims=new Map()
    const code=await generate(units,claims)
    assert(code.includes('test "write evidence ')&&claims.size>0,suite)
    for(const [key,label] of claims){
      const u=inventory.get(key)
      // A reconstructed interpolation is evidence about its source-level
      // result. Its individual compiler instructions are not traced.
      const lowered=u.call==="std.Show#0"||u.call==="StrPush"&&!u.code.includes(".push(")
      register(lowered?models:probes,key,label)
    }
    generated.push(code)
  }
  return generated.join("\n")
}
function instrument(name,file,rewrite){
  const data=readFileSync(file)
  const start=data.indexOf(`priv fn ${name}(`)
  const end=data.indexOf("\n}",start)
  assert(start>=0&&end>start)
  let src=data.subarray(start,end+2).toString()
  for(const u of units.filter(x=>x.site.startsWith(`stellar.${name}:`)).sort((a,b)=>b.offset-a.offset)){
    if(u.role!=="write")continue
    const at=u.offset-start
    assert(at>=0&&u.offset<end&&u.file===file)
    const line=data.subarray(u.offset,data.indexOf("\n",u.offset)).toString()
    const result=rewrite(u,line)
    if(!result)continue
    assert.equal(Buffer.byteLength(src),src.length)
    assert.equal(src.slice(at,at+line.length),line)
    src=src.slice(0,at)+result+src.slice(at+line.length)
    probes.set(u.site,name)
  }
  const type={award_stages:"Exposure",query_state:"str",decode_signal:"u64",tv_bind:"u64",reveal:"str"}[name]
  return src.replace(`fn ${name}(`,`fn trace_${name}(mut log:Vec<${type}>,fault:u64,`)
}
const stages=instrument("award_stages","src/palette_program.blood",(u,line)=>{
  const i=(Number(u.site.split(":")[1])-28)/7
  assert(Number.isInteger(i)&&i>=0&&i<114)
  assert.equal(u.call,i?"stellar.write_palette":"stellar.hold_impact")
  assert.equal(u.guards.length+u.failures.length,0)
  const arg=`if fault == ${i} { points+1 } else { points }`
  const altered=i?line.replace(",points,",`,${arg},`):line.replace("{ points }",`{ points:${arg} }`)
  assert.notEqual(altered,line)
  return `${altered}
    assert tape.frames.len() == ${i+2}
    log.push(tape.frames[${i+1}].clone())`
})
assert.equal(probes.size,114)
// The untouched function is checked by impactTest against the independent
// timing and palette model in this same test process.
const stageTest=impactTest.replace("semantic matrix impact writes","write evidence stages")
  .replace("let elapsed = 0u64",`let log:Vec<Exposure> = []
        let copy:Vec<Exposure> = [prior.clone()]
        trace_award_stages(mut log,999,mut copy,[tally],points)
        assert log.len() == 114 && copy == frames
        for j in 0u64..114u64 { assert log[j] == frames[j+2] }
        if height == 0 {
            for fault in 0u64..114u64 {
                let changed:Vec<Exposure> = []
                let out:Vec<Exposure> = [prior.clone()]
                trace_award_stages(mut changed,fault,mut out,[tally],points)
                assert changed.len() == 114 && out.len() == 116
                for j in 0u64..114u64 {
                    assert (changed[j] != log[j]) == (j == fault)
                    assert changed[j] == out[j+2]
                }
            }
        }
        let elapsed = 0u64`)
const query=instrument("query_state","src/bridge.blood",(u,line)=>{
  if(!/^(src|packed)\.push/.test(line))return
  const target=line.split(".")[0],id=u.site.split(":")[1]
  assert.equal(u.call,"StrPush")
  return line.replace(/^(.*\))/,`$1; if fault == ${id} { ${target}.push("!") }; log.push("${id}:$${target}")`)
})
const ids=new Set()
const quote=s=>JSON.stringify(s).replaceAll("$","\\$")
const cases=[]
for(const saved of [false,true])for(const batch of [false,true])for(const n of [0,1,2]){
  const log=[],keys=[".Left",".RightFire"].slice(0,n)
  let text="namespace arcade;\npub fn main() {\n",packed=""
  function push(id,part,pack=false){
    ids.add(id)
    if(pack)packed+=part
    else text+=`    let ${part}\n`
    log.push(`${id}:${pack?packed:text}`)
  }
  const args=i=>`Tag<${["Stay","Left","Right"][i%3]}> {},Tag<${i>=3?"Fire":"Wait"}> {}`
  push(saved?17:32,saved?"t0 = Saved {}":"t0 = infer(Tag<Start<Origin>> {})")
  for(let i=0;i<(batch?n:n-1);i++)push(98,`t${i+1} = advance(t${i},${args([1,5][i])})`)
  if(batch){
    push(116,`draw = prepare(t${n})`)
    for(let i=0;i<6;i++){
      push(173,`b${i} = film(draw,${args(i)})`)
      if(i)push(178,",",true)
      push(187,`b${i}`,true)
    }
    push(203,"result = pack(b0,b1,b2,b3,b4,b5)")
  }else if(n)push(232,`result = film(prepare(t${n-1}),${args(n===1?1:5)})`)
  else push(244,"result = output(t0)")
  push(246,"_state = result\n}")
  cases.push(`    check_query_log(${saved?'.Some("Saved")':".None"},[${keys}],${batch},${quote(text)},[${log.map(quote)}],[${log.map(x=>x.split(":")[0])}])`)
}
assert.deepEqual(new Set([...probes.keys()].filter(k=>k.includes("query_state"))),new Set([...ids].map(i=>"stellar.query_state:"+i)))
const signal=instrument("decode_signal","src/signal_program.blood",(u,line)=>{
  if(u.call!=="stellar.settle")return
  const id=Number(u.site.split(":")[1])
  assert.equal(u.guards.length,1)
  assert(line.startsWith("settle("))
  return `{ ${line}; log.push(${id}); if fault == ${id} { snap.predict = !snap.predict } }`
})
assert.equal(probes.size,141)
const spec=readFileSync("tools/semantics/semantic_tests.blood","utf8")
const fixture=spec.slice(spec.indexOf("priv fn specimen"),spec.indexOf("priv fn same_app"))
const settlement=spec.slice(spec.indexOf('test "semantic matrix settlement"'),spec.indexOf("priv fn expected_key"))
  .replace("semantic matrix settlement","write evidence signal")
  .replace("assert decode_signal",`let input = b.clone()
                        let copy = b.clone()
                        let log:Vec<u64> = []
                        assert trace_decode_signal(mut log,999,modes[m],"Effects<$page,$sound,$time>",mut copy) == valid
                        assert copy == want
                        if valid {
                            let id = 22+(accepted-1)*3
                            assert log.len() == 1 && log[0] == id
                            let altered:Vec<u64> = []
                            assert trace_decode_signal(mut altered,id,modes[m],"Effects<$page,$sound,$time>",mut input)
                            assert altered == log && input != want
                        } else { assert log.is_empty() }
                        assert decode_signal`)
assert(settlement.includes("assert altered == log"))
const test=`${stageTest}
${fixture}
${settlement}
${signal}
${declarations(instrument)}
${decisions(units,probes)}
${stages}
${query}
priv fn check_query_log(start:Option<str>,keys:Vec<TypedMsg>,batch:bool,want:str,expected:Vec<str>,sites:Vec<u64>) {
    assert query_state(start,keys,batch) == want
    let log:Vec<str> = []
    assert trace_query_state(mut log,999,start,keys,batch) == want
    assert log == expected
    for i in 0..sites.len() {
        let changed:Vec<str> = []
        assert trace_query_state(mut changed,sites[i],start,keys,batch) != want
        assert changed.len() == expected.len() && changed[i] != expected[i]
    }
}
test "write evidence query" {
${cases.join("\n")}
}`
const root=mkdtempSync(join(tmpdir(),"stellar-units-"))
const cwd=join(root,"game")
try{
  for(const f of ["src","typed","package.blood","package.lock"])cpSync(f,join(cwd,f),{recursive:true})
  await Bun.write(join(root,"numbers.blood"),new Uint8Array([255]))
  const blood=process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood")
  const code=[test,failures(units,probes).replace("INVALID_RULE_DIR",root).replaceAll("STOCK_CLI",blood),await extraTests()].join("\n")
  const count=code.match(/^test "write evidence /gm).length
  assert.equal(count,43)
  assert.equal(models.size,133)
  for(const u of units){
    assert(probes.has(u.site)||models.has(u.site),u.site)
    if(models.has(u.site))assert.equal(u.role,"write")
  }
  await Bun.write(join(cwd,"src/write_tests.blood"),code)
  const r=Bun.spawnSync([blood,"test","--db",join(cwd,"db"),"-k","write evidence"],
    {cwd,env:{...process.env,BLOOD_NO_VERDICT_CACHE:"1"},timeout:180000})
  const output=r.stdout.toString()+r.stderr.toString()
  assert.equal(r.exitCode,0,output)
  assert(output.includes(`executed=${count} passed=${count} failed=0 skipped=0 refused=0`),output)
  const vmIndex=process.argv.indexOf("--vm")
  if(vmIndex!==-1){
    const archive=process.argv[vmIndex+1]
    assert(archive&&!archive.startsWith("--"),"Expected a Blood source archive")
    // Keep the two compiler builds and databases out of each other's
    // peak disk usage. A failed VM run must leave no partial credit.
    rmSync(cwd,{recursive:true,force:true})
    const vm=Bun.spawnSync([process.execPath,"tools/check-vm.js",archive,ir,"--sites"],{maxBuffer:8<<20})
    assert.equal(vm.exitCode,0,vm.stderr.toString())
    const observed=JSON.parse(vm.stdout.toString())
    assert.deepEqual(new Set(observed),new Set(models.keys()))
    for(const k of observed){
      const label=models.get(k)
      models.delete(k)
      register(probes,k,`vm:${label}`)
    }
  }
  if(process.argv.includes("--list")){
    for(const u of units)console.log(JSON.stringify({...u,writeEvidence:u.role==="write"?probes.get(u.site)??null:null,
      evidence:probes.get(u.site)??null,modelOnly:models.get(u.site)??null}))
  }else{
    console.log(output.trim())
    for(const [role,rows] of Object.entries(Object.groupBy(units,u=>u.role))){
      const checked=rows.filter(u=>probes.has(u.site)).length
      console.log(role,{sites:rows.length,checked,pending:rows.length-checked})
    }
    console.log({guarded:units.filter(u=>u.guards.length).length,feedsPredicate:units.filter(u=>u.feeds.length).length,
      checked:probes.size,pending:units.length-probes.size,modelOnlyWithinPending:models.size})
  }
}finally{rmSync(root,{recursive:true,force:true})}
