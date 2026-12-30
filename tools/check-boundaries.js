import assert from "node:assert/strict"
import {cpSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {tmpdir,homedir} from "node:os"
import {receipts} from "./semantics/stock.js"
import {checkTags} from "./semantics/tags.js"
import {instrument} from "./semantics/service-ir.js"
import * as adapter from "./semantics/boundary-ir.js"

const ir=resolve(process.argv[2]),blood=join(homedir(),".blood/bin/blood")
function run(cmd,cwd){
  const r=Bun.spawnSync(cmd,{cwd,timeout:240000,maxBuffer:16<<20})
  assert.equal(r.exitCode,0,r.stderr.toString().slice(0,1600))
  return r.stdout.toString()
}
const rows=run([process.execPath,"tools/ast/host-paths.js",ir,"--gaps"],process.cwd())
  .trim().split("\n").map(l=>l.split("\t")).filter(r=>r[4]==="boundary-link")
const sites=new Map(rows.map(([key,,,op],i)=>[key,{key,op,id:i+1,records:[]}]))
assert.equal(rows.length,51)
assert.equal(sites.size,51)
const cwd=mkdtempSync(join(tmpdir(),"stellar-boundary-"))
const path=f=>join(cwd,f)
try{
  for(const f of ["src","package.blood","package.lock","typed"])cpSync(f,path(f),{recursive:true})
  const play=path("src/play.blood")
  writeFileSync(play,readFileSync(play,"utf8").split("pub fn main()")[0])
  cpSync("tools/semantics/boundary-driver.blood",path("src/driver.blood"))
  const dir=path("llvm")
  run([blood,"build","--emit","ir","--db","db","-o","llvm"],cwd)
  rmSync(path("db"),{recursive:true,force:true})
  assert.match(readFileSync(path("llvm/MANIFEST.txt"),"utf8"),/^target: aarch64-apple-darwin$/m)
  instrument(dir,ir,sites,adapter)
  for(const f of ["service.c","boundary.c"])cpSync("tools/semantics/"+f,join(dir,f))
  const script=readFileSync(join(dir,"bootstrap.sh"),"utf8").replace(".obj/*.o -lm",
    ".obj/*.o boundary.c -lm -framework AppKit -framework Carbon -framework Metal -framework QuartzCore -framework CoreVideo -framework CoreText -framework CoreGraphics -framework IOSurface -framework ImageIO -framework UniformTypeIdentifiers")
  assert(script.includes("boundary.c"))
  writeFileSync(join(dir,"build.sh"),script)
  run(["sh","build.sh"],dir)
  renameSync(join(dir,"blood0"),path("game"))
  rmSync(dir,{recursive:true})
  const oracle=await receipts(cwd,blood,true)
  rmSync(path("oracle-db"),{recursive:true,force:true})
  renameSync(path("mock-driver"),path("peer"))
  mkdirSync(path("work"))
  exercise(oracle)
  if(process.argv.includes("--tags")){
    rmSync(path("game"))
    const {evidence,containers,paths,pipe}=checkTags(cwd,blood,oracle)
    if(process.argv.includes("--list")){
      for(const [key,typedTag] of evidence)console.log(JSON.stringify({key,typedTag}))
      for(const [key,container] of containers)console.log(JSON.stringify({key,container,companion:true}))
      for(const [key,ownedPath] of paths)console.log(JSON.stringify({key,ownedPath,companion:true}))
      console.log(JSON.stringify({key:"stellar.launch_driver:15",pipe,companion:true}))
    }
  }
}finally{rmSync(cwd,{recursive:true,force:true})}

function expected(mode,{queries,types}){
  const events=[]
  const fn=name=>(id,value=0,text="",other=0)=>events.push([`stellar.${name}:${id}`,value,text,other])
  const sample=fn("sample_delay"),event=fn("event_op")
  if(mode==="clock"){
    for(let i=0;i<14;i++)event(3+2*i,[0,1,3][i]??2)
    for(let start=0;start<3;start++){
      // For each due time: at the target, one tick late, and MAX.
      for(let i=0;i<18;i++)fn("refresh_wait")(19,1)
      for(const direct of [true,false])for(let cue=0;cue<11;cue++)
        for(const d of [0,1,1668815,1668816,1668817,16688166]){
          const delay=Math.max(1668816,d)
          for(const r of [0,1,delay-1,delay,delay+1,20000000]){
            sample(1,cue===0?0x010101:0)
            if(cue!==0)continue
            sample(5,+direct)
            if(!direct||!r)continue
            sample(17,1668816)
            sample(d>1668816?33:37,delay)
            sample(r>delay?47:r===delay?52:54,+(r>delay))
          }
        }
    }
    return events
  }
  const launch=fn("launch_driver"),turn=fn("direct_turns"),pipe=fn("request_type")
  launch(2,1,"work/main.blood")
  launch(7,1,"namespace arcade;\npub fn main() {\n    let t0 = infer(Tag<Start<Origin>> {})\n    let result = output(t0)\n    let _state = result\n}\n")
  launch(9,1,"./peer")
  launch(12,1,"work",1)
  launch(14,1,"--headers",2)
  launch(15,1)
  launch(17)
  turn(5)
  const receipt=i=>`Receipt<${queries[i]},${types[i]}>`
  for(const [n,i] of (mode==="recover"?[0,0,3,2]:[0]).entries()){
    turn(10)
    turn(20,+(mode!=="key"))
    if(mode==="key")break
    if(mode==="state"){turn(30);break}
    const q=queries[i],source=`namespace arcade;\npub fn main() {\n    let result = receipt(${q} {})\n    let _state = result\n}\n`
    turn(30,1,q)
    turn(38,1,source)
    if(n===1)turn(42,1,receipt(0))
    else{
      turn(42)
      turn(45,2)
      pipe(2,1,"work/main.blood")
      pipe(4,1,source)
      pipe(7)
      pipe(9,16384)
      pipe(16)
      pipe(40)
      if(mode==="eof"){turn(45);break}
      if(mode==="invalid"){turn(45);break}
      const line=mode==="bad"?"Receipt<broken>":i===3?receipt(2):"  arcade."+receipt(i).replaceAll(",",", ")+"  "
      pipe(86,1,line+"\n")
      pipe(96,1)
      pipe(98,1,line.trim())
      pipe(101,1,line.trim().replaceAll("arcade.",""))
      pipe(104,1,line.trim().replaceAll("arcade.","").replaceAll(" ",""))
      turn(45)
    }
    turn(64,+(mode!=="bad"&&i!==3))
    turn(68,+(mode==="full"))
    turn(69,+(mode!=="full"))
  }
  if(["recover","bad"].includes(mode))turn(10,1)
  return events
}

function execute(mode,site){
  writeFileSync(path("work/scenario"),mode==="bad"?"malformed":mode)
  const r=Bun.spawnSync([path("game")],{cwd,timeout:15000,maxBuffer:8<<20,
    env:{...process.env,MODE:mode,SERVICE_FAULT:String(site?.id??0)}})
  const text=r.stderr.toString()
  assert.equal(r.exitCode,0,mode+text.slice(-480))
  return text.trimEnd().split("\n").filter(Boolean).map(l=>{
    const [,id,v,hextra,hex]=l.match(/^service:(\d+):(\d+):(\d+):((?:[a-f0-9]{2})*)$/)
    return [rows[id-1][0],+v,Buffer.from(hex,"hex").toString(),+hextra]
  })
}
function exercise(oracle){
  let count=0
  for(const mode of ["clock","recover","bad","full","key","state","invalid","eof"]){
    const want=expected(mode,oracle),actual=execute(mode)
    for(const [i,row] of want.entries()){
      assert.deepEqual(actual[i],row,`${mode} ${i} ${row[0]} got ${actual[i]?.slice(0,2)}`)
      const [key,value,text,other]=actual[i]
      sites.get(key).records.push({mode,i,value,text,other,phase:key==="stellar.direct_turns:45"&&value===2?"dispatch":"completed"})
    }
    assert.equal(actual.length,want.length)
    console.error(mode,actual.length)
    count+=actual.length
  }
  const controls={}
  for(const site of sites.values()){
    assert(site.records.some(r=>r.phase==="completed"),site.key)
    const {mode,i}=site.records.find(r=>r.phase==="completed"&&(site.fault!=="truncate-result"||r.text))
    const want=expected(mode,oracle),actual=execute(mode,site)
    assert.equal(want[i][0],site.key)
    assert.notDeepEqual(actual[i],want[i],site.key)
    if(site.fault==="truncate-result")want[i][2]=want[i][2].slice(0,-1)
    else if(want[i][2])want[i][3]^=1
    else want[i][1]^=1
    assert.deepEqual(actual,want,site.key)
    site.normalExit=true
    site.detected=true
    controls[site.fault]=(controls[site.fault]??0)+1
  }
  const policy=sites.get("stellar.sample_delay:1")
  const enabled=[[1,0x010101],[5,1],[17,1668816],[37,1668816],[47,1]]
  const events=values=>values.map(([i,v])=>[`stellar.sample_delay:${i}`,v,"",0])
  assert.deepEqual(execute("policy"),events([...enabled,...enabled]))
  assert.deepEqual(execute("disabled",policy),events([[1,0x010001],...enabled]))
  policy.propagation={field:"sample",delays:[null,1668816]}
  console.error({sites:sites.size,count,controls,propagated:1})
  if(process.argv.includes("--list"))for(const site of sites.values())console.log(JSON.stringify(site))
}
