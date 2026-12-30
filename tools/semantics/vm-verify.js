import assert from "node:assert/strict"
import {boot} from "./unit-cache.js"
import {samples,fixture} from "./unit-reels.js"
import {codec} from "./vm-codec.js"

function expected(units){
  const targets=units.filter(u=>u.role==="write"&&(u.call==="std.Show#0"||u.call==="StrPush"&&!u.code.includes(".push(")))
  const wanted=new Map()
  // Each group starts with a literal. Arguments and literal suffixes
  // alternate. Some suffix operations are outside the 624-site inventory.
  function group(owner,first,...chunks){
    const prefix="stellar."+owner+":"
    const rows=targets.filter(u=>u.site.startsWith(prefix))
    let at=rows.findIndex(u=>u.site===prefix+first)
    assert(at>=0,owner)
    let before=chunks[0]
    for(let i=1;i<chunks.length;i++){
      const row=rows[at],show=i%2===1
      const after=before+chunks[i]
      if(show||row?.call==="StrPush"){
        assert.equal(row.call,show?"std.Show#0":"StrPush")
        const list=wanted.get(row.site)??[]
        list.push({before,after})
        wanted.set(row.site,list)
        at++
      }
      before=after
    }
  }
  const start="Boot<Start<Origin>>",input=`Verify<${start},${boot.output}>`
  group("resident_query",10,"Boot<","Start<Origin>",">")
  group("resident_query",30,"Input<","Prior",",","Left",",","Wait",">")
  for(const [d,t] of [["Left","Wait"],["Left","Wait"],["Stay","Fire"],
    ["Stay","Wait"],["Left","Wait"],["Right","Wait"],["Stay","Fire"],["Left","Fire"],["Right","Fire"]])
    group("key_types",14,"Tag<",d,"> {},Tag<",t,"> {}")
  const nat=n=>n===0?"Z":`${n%2?"Odd":"Even"}<${nat(n>>1)}>`
  // The tag is rendered on descent, the recursive value on return.
  for(const input of [2,100,400,400,3,900]){
    const levels=[]
    for(let n=input;n>0;n>>=1)levels.push(n)
    for(const n of levels)group("wire_nat",17,"",n%2?"Odd":"Even")
    for(const n of levels.reverse())group("wire_nat",25,n%2?"Odd<":"Even<",nat(n>>1))
  }
  group("turn_source",4,"namespace arcade;\npub fn main() {\n    let result = receipt(",start," {})\n    let _state = result\n}\n")
  group("confirmation_source",63,"let _state: ","Output<X>"," = result")
  group("compile_rules",145,"","Evaluate",":","Sample")
  for(const name of ["Sample",input]){
    group("derive_goal",8,"impl Evaluate<V,O> for ",name," {}\n")
    group("solve",59,"","Evaluate",":",name==="Sample"?"Sample":"Verify")
  }
  group("verified_frame",11,"Verify<",start,",",boot.output,">")
  const gun="Even<Odd<Odd<Z>>>",enemy="Even<Even<Odd<Z>>>"
  const tail=`RowCons<Row<GunRow,Px<${gun},InkGun>>,NoRows>`
  group("gun_tail",13,"RowCons<Row<GunRow,Px<",gun,",","InkGun",">>,NoRows>")
  group("ProjectRows_for_FieldRows#0",27,"RowCons<Row<","Z",",Px<",enemy,",","InkSpawn",">>,",tail,">")
  group("project_raster",11,"Tag<Raster<",`RowCons<Row<Z,Px<${enemy},InkSpawn>>,${tail}>`,">>")
  group("decode_signal",4,"","Base",":","Walk",":","Effects<Continue,StepSound,Pulse>")
  const q=(first,...args)=>group("query_state",first,...args)
  q(12,"    let t0 = ","Saved"," {}\n")
  q(12,"    let t0 = ","Saved"," {}\n")
  q(27,"    let t0 = infer(Tag<","Start<Origin>","> {})\n")
  q(83,"    let t","1"," = advance(t","0",",","Tag<Left> {},Tag<Wait> {}",")\n")
  q(111,"    let draw = prepare(t","0",")\n")
  for(let i=0;i<6;i++){
    q(163,"    let b",String(i)," = film(draw,",`Tag<${["Stay","Left","Right"][i%3]}> {},Tag<${i<3?"Wait":"Fire"}> {}`,")\n")
    q(184,"b",String(i))
  }
  q(198,"    let result = pack(","b0,b1,b2,b3,b4,b5",")\n")
  q(222,"    let result = film(prepare(t","1","),","Tag<Stay> {},Tag<Fire> {}",")\n")
  q(239,"    let result = output(t","0",")\n")
  for(const sample of samples){
    const {parts}=fixture(sample)
    const name=`ReelShape_for_WirePlays${sample.kind}#0`
    const first=targets.find(u=>u.site.startsWith("stellar."+name+":"))
    group(name,Number(first.site.split(":")[1]),...parts)
    // A clear first tries and rejects the shorter hit-only envelope.
    if(sample.kind==="Clear")group("ReelShape_for_WirePlaysHit#0",39,...fixture({...sample,kind:"Hit"}).parts)
    const raw=parts.join("")
    const fixed=raw.slice(raw.indexOf("Raster<"),raw.indexOf(">>,Px<",raw.indexOf("NoRows"))+2)
    group("decode_motion",12,"Tag<",fixed,">")
    if(sample.height){
      group("beam_program",8,"",sample.kind==="Miss"?"miss":"hit",":",parts[9])
      if(sample.points)for(let i=0;i<(sample.kind==="Clear"?2:1);i++)
        group("ReadPayload_for_ScoredPayload#0",29,"Tag<",raw.slice(raw.lastIndexOf("Raster<"),-2),">")
    }
  }
  assert.equal(wanted.size,133)
  return wanted
}
export function verify(units,stock,traced){
  const wanted=expected(units)
  for(const report of [stock,traced]){
    assert(report.ok&&report.trace&&report.executed===1&&report.passed===1&&report.cached===0)
    assert.equal(report.choices[0].name,"stellar.vm append evidence")
    assert.equal(report.requested_engine,"vm")
  }
  const baseline=stock.choices[0].observation,actual=traced.choices[0].observation
  for(const k of ["steps","events","ran","stop"])assert.deepEqual(actual[k],baseline[k],k)
  const rows=actual.history.filter(r=>r.symbol.startsWith("STELLAR|"))
  assert(rows.length,"missing VM trace")
  const metadata=new Map(units.map(u=>[u.site,u]))
  const {first,records}=compare(rows,wanted,metadata)
  // Replay through the same parser and inventory checks. Each control
  // changes only one record and must fail for the intended reason.
  for(const [site,index] of first){
    const parts=rows[index].symbol.split("|")
    const copy=rows.slice()
    const original=decodeURIComponent(parts[8])
    for(const after of [original+"!",original.slice(0,-1)]){
      copy[index]={symbol:[...parts.slice(0,8),encodeURIComponent(after)].join("|")}
      assert.throws(()=>compare(copy,wanted,metadata),e=>e.message.startsWith(`${site} `)&&e.message.includes(" unexpected "))
    }
  }
  const diagnostics=codec(actual.history)
  if(!process.argv.includes("--sites"))
    console.log({steps:actual.steps,sites:first.size,records,traceFaults:2*first.size,...diagnostics})
  return new Set(first.keys())
}
function compare(rows,wanted,metadata){
  const observed=new Map(),first=new Map(),positions=new Map()
  for(const [index,{symbol}] of rows.entries()){
    const parts=symbol.split("|")
    assert.equal(parts.length,9)
    const [,raw,tag,bb,ip,slot,kind,left,right]=parts
    const base=raw.replace(/^stellar:/,"").replace(/#[0-9a-f]{32,}.*$/,"")
    // These are single-method trait implementations. The checked export
    // numbers the method; the VM uses the specialization hash instead.
    const owner=/^stellar\.(ProjectRows_for_FieldRows|ReadPayload_for_ScoredPayload|ReelShape_for_WirePlays\w+)$/.test(base)?base+"#0":base
    const site=`${owner}:${Number(tag)-1}`
    if(!wanted.has(site))continue
    const u=metadata.get(site)
    assert(u.call==="StrPush"?kind==="push":/^call:\d+$/.test(kind),site)
    assert(/^\d+$/.test(bb)&&/^\d+$/.test(ip),site)
    assert.equal(u.writes[0].split(":")[1],"l"+slot,site)
    const before=decodeURIComponent(left),after=decodeURIComponent(right)
    const occurrence=observed.get(site)??0
    const pair=wanted.get(site)[occurrence]
    assert(pair&&pair.before===before&&pair.after===after,
      `${site} ${bb}/${ip} unexpected ${JSON.stringify([before,after]).slice(0,200)}`)
    if(!first.has(site))first.set(site,index)
    const pos=`${raw}:${bb}:${ip}`
    assert.equal(positions.get(pos)??site,site)
    positions.set(pos,site)
    observed.set(site,(observed.get(site)??0)+1)
  }
  for(const [site,list] of wanted){
    assert(list.length<64,`VM recording limit reached at ${site}`)
    assert.equal(observed.get(site),list.length,site)
  }
  return {first,records:[...observed.values()].reduce((a,b)=>a+b,0)}
}
