import assert from "node:assert/strict"
import {cpSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,renameSync,rmSync,writeFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {tmpdir,homedir} from "node:os"
import {fixture,instrument} from "./semantics/service-ir.js"

const ir=resolve(process.argv[2])
const listing=process.argv.includes("--list"),log=listing?console.error:console.log
function run(cmd,cwd){
  const r=Bun.spawnSync(cmd,{cwd,timeout:240000,maxBuffer:16<<20})
  assert.equal(r.exitCode,0,r.stderr.toString().slice(0,1600)+r.stdout.toString().slice(-180))
  return r.stdout.toString()
}
const rows=run([process.execPath,"tools/ast/host-paths.js",ir,"--gaps"],process.cwd())
  .trim().split("\n").map(l=>l.split("\t")).filter(r=>r[4]==="service-link")
const sites=new Map(rows.map(([key,,,op],i)=>[key,{key,op,id:i+1,records:[]}]))
assert.equal(rows.length,62)
assert.equal(sites.size,62)
const cwd=realpathSync(mkdtempSync(join(tmpdir(),"stellar-service-ir-")))
try{
  for(const f of ["src","package.blood","package.lock","typed"])cpSync(f,join(cwd,f),{recursive:true})
  fixture(cwd)
  const dir=join(cwd,"llvm"),db=join(cwd,"db")
  run([join(homedir(),".blood/bin/blood"),"build","--emit","ir","--db",db,"-o",dir],cwd)
  rmSync(db,{recursive:true,force:true})
  assert.match(readFileSync(join(dir,"MANIFEST.txt"),"utf8"),/^target: aarch64-apple-darwin$/m)
  instrument(dir,ir,sites)
  cpSync("tools/semantics/service.c",join(dir,"service.c"))
  const script=readFileSync(join(dir,"bootstrap.sh"),"utf8")
    .replace(" -o blood0 .obj/*.o -lm"," -o blood0 .obj/*.o service.c -lm -framework AppKit -framework Carbon -framework Metal -framework QuartzCore -framework CoreVideo -framework CoreText -framework CoreGraphics -framework IOSurface -framework ImageIO -framework UniformTypeIdentifiers")
  assert(script.includes("service.c"))
  writeFileSync(join(dir,"build.sh"),script)
  log(run(["sh","build.sh"],dir).trim())
  renameSync(join(dir,"blood0"),join(cwd,"game"))
  rmSync(dir,{recursive:true,force:true})
  exercise()
}finally{rmSync(cwd,{recursive:true,force:true})}

// Per-thread call completions. No trace, emitted block order or service
// grouping contributes to the expected sequence.
function expected(mode,change=""){
  const events=[]
  const add=(owner,id,a=0,b=0,s="")=>events.push([`stellar.${owner}:${id}`,a,b,s])
  const main=(i,a=0,s="")=>add("main",i,a,0,s)
  const stock=["stock","conflict"].includes(mode)
  const direct=["missing","conflict","spawn"].includes(mode)
  const fail=mode==="sendFailure"
  main(1,0,"stellar-turns-")
  add("compiler_path",1,+fail,0,"BLOOD_BIN")
  if(!fail){
    add("compiler_path",9,1,0,"HOME")
    add("compiler_path",17,Buffer.byteLength(cwd),0,cwd)
    add("compiler_path",24,0,0,join(cwd,".blood/bin/blood"))
  }
  const sibling=name=>{
    add("sibling",0)
    add("sibling",5,Buffer.byteLength(cwd))
    for(const i of [12,15])add("sibling",i,i===12?Buffer.byteLength(join(cwd,name)):0,0,join(cwd,name))
  }
  sibling("blood-direct")
  main(17,+stock,"--stock")
  if(!stock)main(21,+direct,"--direct")
  sibling("typed")
  add("rule_dir",4,0)
  if(stock||direct){
    for(const name of ["numbers","random","game","engine","forecast","raster","film","package"]){
      const f=name+".blood"
      add("prepare_game",28,Buffer.byteLength(join(cwd,"typed",f)),0,join(cwd,"typed",f))
      add("prepare_game",31,0,0,f)
      add("prepare_game",35,0,0,"$temp/"+f)
    }
    main(37,0,"$temp")
  }
  main(42,+stock,"--stock")
  if(stock)main(45,+direct,"--direct")
  if(mode==="conflict"){
    main(47,0,"Select one compiler: --stock or --direct")
    return events
  }
  if(direct)main(60,+(mode==="missing"))
  if(mode==="missing"){
    main(63,0,"--direct requires blood-direct beside stellar")
    return events
  }
  main(77,1)
  main(80,1)
  main(316,+fail,"--altirra")
  const desktop=(id,a)=>add("desktop",id,a)
  desktop(2,change==="desktop:2"?2:0)
  desktop(22)
  add("typed_shell",4,+(change!=="typed_shell:4"))
  add("desktop",22,+!["typed_shell:4","desktop:22"].includes(change),1)
  desktop(24,+!["typed_shell:4","desktop:22"].includes(change))
  if(fail||["desktop:2","typed_shell:4","desktop:22"].includes(change)){
    desktop(28,0)
    desktop(52)
    desktop(60)
  }else{
    const update=(id,a,b)=>add("update_typed",id,a,b)
    // Step cue = 2; the sound pair is (muted, cue) in two bytes.
    // Display cadence is 16,688,166 ns, sample window 1,668,816 ns.
    const now=100000000,finish=now+1,refresh=now+16688166,delay=1668816
    add("desktop/closure3",5)
    update(1,3)
    update(41,now)
    update(47,2)
    update(52,2<<8)
    update(60,2)
    update(72,refresh)
    update(75,finish)
    update(81,refresh-finish)
    update(82,refresh-finish)
    update(85,12)
    update(86,refresh-finish,change==="update_typed:86"?3:1)
    update(91,1,delay)
    update(99,delay)
    update(102,13,refresh)
    const timers=change==="update_typed:86"?4:change==="update_typed:103"?0:2
    update(103,delay,timers)
    const delivered=change==="desktop/closure3:5"?0:timers
    add("desktop/closure3",5,delivered,1)
    desktop(28,+(delivered===2))
    if(delivered!==2){
      desktop(52)
      desktop(60)
    }else{
      add("desktop/closure0",5)
      update(1,1)
      update(18,1)
      update(29,0)
      const extra=change==="desktop/closure0:5"
      add("desktop/closure0",5,extra?2:0,1)
      desktop(39,+!extra)
      if(!extra)for(const quit of change==="update_typed:7"?[0,1]:[1]){
        add("desktop/closure0",5)
        update(1,0)
        update(7,quit)
        add("desktop/closure0",5,0,1)
        desktop(39,1-quit)
      }
      desktop(56)
      desktop(64)
    }
  }
  for(const i of [325,327,355,359])main(i,+(i<350))
  if(mode==="rules"){
    add("worker",4,0,0,"Cannot verify turns: rules unavailable")
    add("worker",6)
  }
  if(mode==="spawn"){
    add("worker",63,0,0,"Compiler library query failed")
    add("worker",65)
  }
  return events
}
function worker(key){return key.startsWith("stellar.worker:")}
function compare(mode,records,thread){
  for(const side of thread===undefined?[false,true]:[thread]){
    const select=([key])=>worker(key)===side
    const want=expected(mode).filter(select),actual=records.filter(select)
    for(const [i,row] of want.entries())assert.deepEqual(actual[i],row,`${row[0]} ${mode}: expected ${row} got ${actual[i]}`)
    assert.equal(actual.length,want.length,mode)
  }
  if(thread===undefined){
    const joinIndex=records.findIndex(([key])=>key==="stellar.main:327")
    for(const [i,[key]] of records.entries())if(worker(key))assert(i<joinIndex)
  }
}
function exercise(){
  const driver=join(cwd,"blood-direct"),temp=join(cwd,"temp")
  mkdirSync(temp)
  function execute(mode,fault=0,live=false,exit){
    const args={resident:[],sendFailure:["--altirra"],rules:[],stock:["--stock"],
      conflict:["--stock","--direct"],missing:["--direct"],spawn:["--direct"]}[mode]
    rmSync(driver,{force:true})
    if(mode==="spawn")writeFileSync(driver,"#!/nonexistent/interpreter\n",{mode:0o700})
    const rule=join(cwd,"typed/game.blood"),hidden=join(cwd,"absent")
    if(mode==="rules")renameSync(rule,hidden)
    const env={...process.env,TMPDIR:temp,HOME:cwd,SERVICE_FAULT:String(fault),SERVICE_LIVE:String(+live)}
    delete env.BLOOD_BIN
    if(mode==="sendFailure")env.BLOOD_BIN="override"
    const result=Bun.spawnSync([join(cwd,"game"),...args],{cwd,env,timeout:12000})
    if(mode==="rules")renameSync(hidden,rule)
    const text=result.stderr.toString()
    const files=readdirSync(temp)
    for(const f of files)rmSync(join(temp,f),{recursive:true})
    assert.equal(result.exitCode,exit??(["sendFailure","missing","conflict"].includes(mode)?2:0),mode+text.slice(-1300))
    assert.deepEqual(files,[])
    let generated
    return [...text.matchAll(/^service:(\d+):(\d+):(\d+):(.*)$/gm)].map(([,id,a,b,s])=>{
      const key=rows[id-1][0]
      if(key==="stellar.main:37"||key==="stellar.prepare_game:35"){
        assert(s.startsWith(temp+"/.stellar-turns-.blood-tmp-"),s)
        const component=s.slice(temp.length+1).split("/")[0]
        generated??=component
        assert.equal(generated,component)
        if(key==="stellar.main:37")a=Number(a)^Buffer.byteLength(s)
        s="$temp"+s.slice(temp.length+1+generated.length)
      }
      return [key,+a,+b,s]
    })
  }
  let count=0
  for(const mode of ["resident","sendFailure","stock","conflict","missing","rules","spawn"]){
    const records=execute(mode)
    compare(mode,records)
    for(const [key,value,payload,text] of records){
      const site=sites.get(key)
      const nested=["stellar.typed_shell","stellar.update_typed"].includes(site.op)
      if(nested&&payload===0)site.records.push({mode,phase:"dispatch"})
      else site.records.push({mode,phase:"completed",value,payload:nested?0:payload,text})
    }
    count+=records.length
    log(mode,records.length,"events")
  }
  const controls={}
  for(const site of sites.values()){
    assert(site.records.some(r=>r.phase==="completed"),site.key)
    const {mode}=site.records[0],faulty=execute(mode,site.id)
    assert.throws(()=>compare(mode,faulty,worker(site.key)),e=>e.code==="ERR_ASSERTION"&&e.message.startsWith(site.key+" "),site.key)
    const want=expected(mode)
    const i=want.findIndex(([k,,b])=>k===site.key&&(!["stellar.typed_shell","stellar.update_typed"].includes(site.op)||b===1))
    assert(i>=0)
    if(site.fault==="skip-call")want.splice(i,1)
    else if(site.fault==="change-capacity")want[i][1]++
    else want[i][site.op==="ui.Cmds.after"?2:1]^=1
    for(const side of [true,false]){
      const select=([k])=>worker(k)===side
      assert.deepEqual(faulty.filter(select),want.filter(select),site.key)
    }
    site.normalExit=true
    controls[site.fault]=(controls[site.fault]??0)+1
    site.detected=true
  }
  for(const key of ["desktop:2","typed_shell:4","desktop:22","update_typed:86","update_typed:103",
    "desktop/closure3:5","desktop/closure0:5","update_typed:7"]){
    const site=sites.get("stellar."+key)
    const exit=["desktop/closure0:5","update_typed:7"].includes(key)?0:2
    const actual=execute("resident",site.id,true,exit)
    assert.throws(()=>compare("resident",actual),e=>e.code==="ERR_ASSERTION"&&e.message.startsWith(site.key+" "),key)
    assert.deepEqual(actual,expected("resident",key),key)
    site.propagation={exit,events:actual.length}
  }
  const completed=[...sites.values()].flatMap(s=>s.records).filter(r=>r.phase==="completed").length
  assert.equal(completed,394)
  assert.equal(count,411)
  log({sites:sites.size,records:count,completed,controls})
  if(listing)for(const site of sites.values())console.log(JSON.stringify(site))
}
