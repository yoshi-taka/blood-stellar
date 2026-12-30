import assert from "node:assert/strict"
import {mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,symlinkSync} from "node:fs"
import {join,resolve} from "node:path"
import {tmpdir} from "node:os"
import {build} from "./semantics/output-fixture.js"
import {instrument} from "./semantics/output-ir.js"
import {bits,expected} from "./semantics/output-expected.js"

const ir=resolve(process.argv[2])
function run(cmd,cwd,site,variant=0,loader){
  const r=Bun.spawnSync(cmd,{cwd,env:{...process.env,OUTPUT_FAULT:String(site?.id??0),OUTPUT_VARIANT:String(variant)},timeout:180000,maxBuffer:16<<20})
  const status=0
  assert.equal(r.exitCode,status,(site?.key??cmd[0])+": "+r.stderr.toString().slice(0,1200))
  if(loader)assert.deepEqual(r.stderr.toString().trimEnd().split("\n"),loader,site?.key??"loader baseline")
  return r.stdout.toString().replace(/\n$/,"").split("\n")
}
const rows=run([process.execPath,"tools/ast/host-paths.js",ir,"--gaps"],process.cwd())
  .map(l=>l.split("\t")).filter(r=>r[4]==="output-link")
const sites=new Map(rows.map(([key,location,,op,,,,,group],i)=>[key,{key,location,group,op,id:i+1,records:[]}]))
assert.equal(rows.length,176)
assert.equal(sites.size,176)
expected(sites)
const cwd=mkdtempSync(join(tmpdir(),"stellar-outputs-"))
try{
  build(cwd)
  const dir=join(cwd,"llvm")
  assert.match(readFileSync(join(dir,"MANIFEST.txt"),"utf8"),/^target: aarch64-apple-darwin$/m)
  instrument(dir,ir,sites)
  const recorder=readFileSync("tools/semantics/output.c","utf8")
    .replace("PHASE_MASKS",[...sites.values()].map(s=>s.mask).join(","))
  writeFileSync(join(dir,"output.c"),recorder)
  const script=readFileSync(join(dir,"bootstrap.sh"),"utf8").replace(".obj/*.o -lm",
    ".obj/*.o output.c -lm -framework AppKit -framework Carbon -framework Metal -framework QuartzCore -framework CoreVideo -framework CoreText -framework CoreGraphics -framework IOSurface -framework ImageIO -framework UniformTypeIdentifiers")
  assert(script.includes("output.c"))
  writeFileSync(join(dir,"build.sh"),script)
  run(["sh","build.sh"],dir)
  renameSync(join(dir,"blood0"),join(cwd,"game"))
  rmSync(dir,{recursive:true})
  exercise()
}finally{rmSync(cwd,{recursive:true,force:true})}

function exercise(){
  const cmd=[join(cwd,"game")]
  const baseline=run(cmd,cwd),stack=[]
  for(const [i,line] of baseline.entries()){
    const [,id,p,v]=line.match(/^(\d+):(\d+):(.+)$/)
    const site=sites.get(rows[id-1][0])
    if(v==="begin"){
      site.start??=i
      stack.push(id)
    }else{
      assert.equal(stack.pop(),id,site.key)
      site.end??=i
      site.records.push(`${p}:${v}`)
    }
  }
  assert.equal(stack.length,0)
  const mismatches=[]
  for(const site of sites.values()){
    const {key,records,expected:want}=site
    const i=want.findIndex((v,i)=>records[i]!==v)
    if(i>=0||records.length!==want.length)mismatches.push({key,actual:records.length,expected:want.length,i,got:records[i],want:want[i]})
  }
  assert.equal(mismatches.length,0,JSON.stringify(mismatches))
  assert.equal(baseline.length,2*14566)
  console.error({sites:sites.size,completed:baseline.length/2})
  const controls={}
  for(const site of sites.values()){
    const {key,fault,end,id}=site
    const actual=run(cmd,cwd,site)
    const cut=end
    const [p,v]=site.expected[0].split(":")
    // Only the first occurrence may differ from the independent table.
    const observed=actual.filter(line=>line.startsWith(id+":")&&!line.endsWith(":begin"))
    assert.notEqual(observed[0],`${id}:${p}:${v}`,key)
    assert.equal(observed.length,site.expected.length,key)
    const value=fault==="truncate"?v.slice(0,-1):fault==="shift-x"?
      bits(new Float32Array(new Uint32Array([+v]).buffer)[0]+1):String(Number(v)^1)
    assert.equal(actual.length,baseline.length,key)
    for(let i=0;i<actual.length;i++)assert.equal(actual[i],i===cut?`${id}:${p}:${value}`:baseline[i],key)
    assert.equal(baseline[cut],`${id}:${p}:${v}`,key)
    site.normalExit=true
    site.detected=true
    controls[fault]=(controls[fault]??0)+1
  }
  assert(!controls.pending)
  console.error({controls})
  propagate(cmd,baseline)
  strings(cmd,baseline)
  if(process.argv.includes("--list"))for(const site of sites.values()){
    const {expected,...record}=site
    console.log(JSON.stringify(record))
  }
}

function strings(cmd,baseline){
  run(["clang","-dynamiclib","-std=c17","-Wall","-Wextra","-Werror",
    resolve("tools/semantics/output-library.c"),"-o","fixture.dylib"],cwd)
  symlinkSync("fixture.dylib",join(cwd,"alias.dylib"))
  const paths=["libopenal.so.1","/System/Library/Frameworks/OpenAL.framework/OpenAL","OpenAL32.dll"]
  const names=["alcOpenDevice","alcCreateContext","alcCloseDevice","alcMakeContextCurrent",
    "alcDestroyContext","alGenBuffers","alGenSources","alBufferData","alSourcei","alGetError","alSourcePlay","alSourceStop"]
  const symbols=[12,17,22,28,34,40,45,50,55,60,65,71],libraries=[18,13,4]
  const site=k=>sites.get("stellar."+k)
  function probe(target,index,alias){
    const path=index===-1,phase=target+4
    const s=target<0?undefined:site(path?"library:"+libraries[target]:"init:"+symbols[index])
    const variant=s?(alias?50:40)+phase:40
    const events=[],failed=[]
    const pair=(k,v)=>{
      const prefix=`${site(k).id}:${phase}:`
      failed.push(prefix+"begin",prefix+v)
    }
    for(const [i,name] of paths.entries()){
      const p=i+4,change=i===target,missing=change&&!alias,opened=!(missing&&path)
      const file=change&&path?(alias?"./alias.dylib":"./missing.dylib"):name
      events.push(`${p}:open:${file}:${+opened}`)
      if(missing){
        pair("library:"+libraries[i],0)
        pair("library:"+(libraries[i]+(i===2?3:2)),opened?100:0)
      }
      if(opened){
        for(const [j,symbol] of names.entries()){
          const prefix=change&&j===index?(alias?"alias_":"missing_"):""
          const result=missing&&j===index?0:j+1
          events.push(`${p}:lookup:${prefix}${symbol}:${result}`)
          if(missing){
            pair("init:"+symbols[j],0)
            pair(i===2?"lookup:5":"lookup:9",result)
          }
        }
        events.push(`${p}:unloaded`)
        if(missing)pair(i===2?"Audio.close:29":"Audio.close:34",+(i===2))
      }
      events.push(`${p}:finished:${missing?0:10}`)
    }
    const actual=run(cmd,cwd,s,variant,events)
    if(!failed.length)assert.deepEqual(actual,baseline)
    else{
      const inPhase=l=>l.split(":",3)[1]===String(phase)
      const start=baseline.findIndex(inPhase)
      const end=baseline.findLastIndex(inPhase)
      assert(start>=0&&end>=start)
      assert.deepEqual(actual.slice(start,start+failed.length),failed,s.key)
      assert.deepEqual(actual.slice(0,start),baseline.slice(0,start))
      assert.deepEqual(actual.slice(start+failed.length),baseline.slice(end+1))
    }
    if(s){
      assert.equal(s.op,"std.ffi.cstr_static")
      s.cstr??=[]
      s.cstr.push({phase,alias,opened:alias||!path,initialized:alias})
    }
  }
  probe(-1,-1,false)
  for(let target=0;target<3;target++)for(let i=-1;i<12;i++)for(const alias of [true,false])probe(target,i,alias)
  const tested=[...sites.values()].filter(s=>s.cstr)
  assert.equal(tested.length,15)
  console.error("C strings: 15 sites, 39 aliases, 39 missing names")
}

function propagate(cmd,baseline){
  const get=k=>sites.get("stellar."+k)
  const cell="ArenaLayer_for_CellLayer#0:25",award="ArenaLayer_for_AwardLayer#0:6"
  const card="ArenaLayer_for_CardLayer#0:8",first="WaveLayer_for_WaveField#0:36",last="WaveLayer_for_WaveField#0:42"
  const paint=i=>"paint_wave_card:"+(24+4*i)
  function test(k,variant,changes){
    const site=get(k),want=baseline.slice()
    assert(["write-pulse","result-pulse"].includes(site.fault))
    for(const [name,ordinal,value] of changes){
      const s=get(name),[p,v]=s.expected[ordinal].split(":")
      const indices=baseline.flatMap((l,i)=>l.startsWith(s.id+":")&&!l.endsWith(":begin")?[i]:[])
      const i=indices[ordinal]
      assert.equal(want[i],`${s.id}:${p}:${v}`)
      want[i]=`${s.id}:${p}:${value}`
    }
    const actual=run(cmd,cwd,site,variant)
    assert.notEqual(actual[site.end],baseline[site.end],k)
    assert.equal(actual.length,want.length,k)
    for(const [i,v] of want.entries())assert.equal(actual[i],v,`${k} event ${i}`)
    site.propagation={variant,changes}
  }
  for(const [i,n] of [51,55,57].entries()){
    const k="tv_arena:"+[5,18,22][i]
    test(k,i+1,[[k,0,n-1]])
  }
  test(cell,4,[[cell,0,51],[cell,1,54],["tv_arena:18",0,54]])
  test(award,5,[[award,0,52],[cell,42,53],[cell,43,56],["tv_arena:22",0,56]])
  const tail=i=>[[card,i,1],["tv_arena:14",i,1]]
  test("tv_arena:14",10,[["tv_arena:14",0,1]])
  test(card,10,tail(0))
  for(let i=0;i<5;i++)test(paint(i),10+i,[[paint(i),0,1],...tail(i)])
  const background=[[last,0,1],[paint(0),0,1],...tail(0)]
  test(first,15,[[first,0,0],...background])
  test(last,16,background)
  const clip="TriangleAction_for_ClipSpan#0:11"
  test(clip,17,[[clip,0,bits(11)]])
  for(const [key,variant] of [["bar:19",18],["TriangleAction_for_ClipSpan#0:18",19],["init:246",36],["init:246",37]]){
    const site=get(key),table=new Map([...sites].map(([k,s])=>[k,{id:s.id,records:[]}]))
    const bank=key==="init:246"
    expected(table,variant)
    const stack=[]
    for(const line of run(cmd,cwd,bank?undefined:site,variant)){
      const [,id,p,v]=line.match(/^(\d+):(\d+):(.+)$/)
      if(v==="begin")stack.push(id)
      else{
        assert.equal(stack.pop(),id)
        table.get(rows[id-1][0]).records.push(`${p}:${v}`)
      }
    }
    assert.equal(stack.length,0)
    for(const [k,s] of table)assert.deepEqual(s.records,s.expected,k)
    if(bank){
      for(const k of ["source_command:9","Audio.sound:34","Audio.sound:39"])
        assert.notDeepEqual(table.get("stellar."+k).records,get(k).records)
      site.container??=[]
      site.container.push({variant,slots:variant===36?9:0,platforms:3})
      continue
    }
    const downstream=variant===18?"wave_span:2":"triangle_slot:1"
    for(const k of [key,downstream])assert.notDeepEqual(table.get("stellar."+k).records,get(k).records)
    site.propagation={variant,downstream}
  }
  test("init:200",20,[200,220,223].map(i=>["init:"+i,0,632]))
  test("init:204",21,["init:204","init:226",...[33,34,38,39].map(i=>"Audio.sound:"+i)].map(k=>[k,0,732]))
  const font="DrawWidget_for_Label#0:9"
  test(font,30,[[font,0,bits(17)]])
  for(const [i,name] of ["Main","Card","Menu","Controls","Session"].entries()){
    const k=`PanelBox_for_${name}Box#0:${i===1?15:13}`
    test(k,31+i,[[k,0,1]])
  }
  console.error("output propagated",[...sites.values()].filter(s=>s.propagation).length)
}
