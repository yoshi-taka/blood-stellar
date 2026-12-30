import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const signal="src/signal_program.blood"
const film="src/film.blood"
const quote=JSON.stringify
const terms=xs=>`[${xs.map(quote)}]`

// Build canonical terms and their expected fields from the sample coordinates.
// The source under audit supplies only the function bodies and call locations.
function nat(n){
  if(n===0)return "Z"
  return `${n%2?"Odd":"Even"}<${nat(Math.floor(n/2))}>`
}
function trail(row){
  return row>20?"Stop":`At<${nat(row)},${trail(row+1)}>`
}
function cell(col,row,ink){
  return `Cell { col:${col},row:${row},ink:.${ink} }`
}
function fixture(kind,gun,enemy,row,points=0,completed=0,bonus=0){
  const retreat=kind==="Loss"||kind==="Last"
  const scored=kind==="Hit"||kind==="Clear"
  const gunRows=`RowCons<Row<GunRow,Px<${nat(gun)},InkGun>>,NoRows>`
  const raster=(col,ink)=>`Raster<RowCons<Row<${nat(row)},Px<${nat(col)},${ink}>>,${gunRows}>>`
  const ending=kind==="Clear"?`Celebrate<Explosion13,${nat(completed)},${nat(bonus)}>`:"Explosion13"
  const flash=[`Award<${nat(points)},SetColor25,${ending}>`,raster(gun,"InkScore")]
  const fixed=retreat?[]:[cell(enemy,row,"Enemy")]
  const ink=retreat?"Retreat":"Beam"
  const moving=retreat?enemy:gun
  const path=trail(scored?row:1)
  const args=[
    retreat?(kind==="Last"?"FinalAlarm":"Alarm"):"Laser",
    retreat?`Raster<${gunRows}>`:raster(enemy,"InkEnemy"),
    `Px<${nat(moving)},Ink${ink}>`,
    retreat?`TurnBack<${nat(21)},${path}>`:path,
    scored?`Flash<${flash.join(",")}>`:retreat?`ErasePair<${gun===enemy?"ClearGun":"KeepGun"}>`:"Stop"
  ]
  const score=[cell(gun,row,"Score"),cell(gun,22,"Gun")]
  const start=`ReelData { args:${terms(args)},fixed:[${[...fixed,cell(gun,22,"Gun")]}],moving:${cell(moving,0,ink)}`
  return {kind,gun,enemy,row,points,completed,bonus,path,args,flash,score,
    raw:quote(`Reel<${args.join(",")}>`),start:`${start} }`,
    shapeData:`${start},score:[${scored?score:[]}],points:${points},completed:${completed},bonus:${bonus} }`}
}

const helpers=`
@derive(Eq) priv enum VreelValue {
    Text(Option<str>), Fields(Option<Vec<str>>), Empty(bool), Reel(Option<(str,u64)>)
}

priv fn vreel_optional_text(mut log:Vec<(u64,VreelValue)>,fault:u64,site:u64,move value:Option<str>) -> Option<str> {
    log.push((site,.Text(value.clone())))
    if fault == site { .Some("Invalid") } else { move value }
}

priv fn vreel_text(mut log:Vec<(u64,VreelValue)>,fault:u64,site:u64,move value:str) -> str {
    log.push((site,.Text(.Some(value.clone()))))
    if fault == site { "Invalid" } else { move value }
}

priv fn vreel_fields(mut log:Vec<(u64,VreelValue)>,fault:u64,site:u64,move value:Option<Vec<str>>) -> Option<Vec<str>> {
    log.push((site,.Fields(value.clone())))
    if fault == site { .None } else { move value }
}

priv fn vreel_summary(value:Option<DecodedReel>) -> Option<(str,u64)> {
    if value is .Some(reel) { .Some((reel.mode.clone(),reel.frames.len())) } else { .None }
}

priv fn vreel_same(actual:Option<DecodedReel>,expected:Option<DecodedReel>) -> bool {
    if actual is .Some(a) && expected is .Some(b) { a.mode == b.mode && a.frames == b.frames }
    else { actual is .None && expected is .None }
}

priv fn vreel_result(mut log:Vec<(u64,VreelValue)>,fault:u64,site:u64,move value:Option<DecodedReel>) -> Option<DecodedReel> {
    log.push((site,.Reel(vreel_summary(value))))
    if fault == site { .None } else { move value }
}

priv fn vreel_empty(mut log:Vec<(u64,VreelValue)>,fault:u64,site:u64,move value:bool) -> bool {
    log.push((site,.Empty(value)))
    if fault == site { !value } else { value }
}
`

function spec(call,code,wrapper){
  return {call,code,wrapper}
}
const column=arg=>spec("stellar.reel_column",`reel_column(${arg})`,"optional_text")
const row=spec("stellar.reel_row","reel_row(data.fixed[0].row)","optional_text")
const path=spec("stellar.reel_trail","reel_trail(data.fixed[0].row)","optional_text")
const number=arg=>spec("stellar.wire_nat",`wire_nat(data.${arg})`,"text")

function instrument(units,{owner,file,head,tail,name,sites}){
  const source=readFileSync(new URL(`../../${file}`,import.meta.url))
  const start=source.indexOf(head)
  const stop=source.indexOf(tail,start)
  assert(start>=0&&stop>start,owner)
  assert.equal(source.indexOf(head,start+1),-1,owner)
  const rows=units.filter(u=>u.role==="value"&&u.site.startsWith(`stellar.${owner}:`))
    .sort((a,b)=>a.offset-b.offset)
  assert.equal(rows.length,sites.length,owner)
  const ids=[]
  let cursor=start+Buffer.byteLength(head)
  let trace=head.replace(/^\s*(?:priv )?fn \w+/,`priv fn ${name}`)
  trace=trace.replace("(","(mut vreel_log:Vec<(u64,VreelValue)>,vreel_fault:u64,")
  for(const [i,u] of rows.entries()){
    const {call,code,wrapper}=sites[i]
    const id=Number(u.site.split(":").at(-1))
    const end=u.offset+Buffer.byteLength(code)
    assert(Number.isSafeInteger(id)&&id>0&&!ids.includes(id),u.site)
    assert.equal(u.file,file)
    assert.equal(u.call,call)
    assert.equal(u.code,code)
    assert.deepEqual(u.writes,[],u.site)
    assert(u.offset>=cursor&&end<=stop,u.site)
    assert.equal(source.subarray(u.offset,end).toString(),code,u.site)
    trace+=source.subarray(cursor,u.offset).toString()
    trace+=`{ let vreel_value = ${code}
        vreel_${wrapper}(mut vreel_log,vreel_fault,${id},move vreel_value) }`
    cursor=end
    ids.push(id)
  }
  trace+=source.subarray(cursor,stop).toString()+tail
  return {rows,ids,trace}
}

function shapeCase(f,ids,values){
  const mode=`WirePlays${f.kind}`
  return `    {
        let raw = ${f.raw}
        let data = ${f.shapeData}
        let key = Panel<${mode}> {}
        assert ReelShape.accepts(key,raw,data)
        let expected:Vec<(u64,VreelValue)> = [${values.map((v,i)=>`(${ids[i]},.Text(.Some(${quote(v)})))`)}]
        for fault in [0u64,${ids}] {
            let log:Vec<(u64,VreelValue)> = []
            assert vreel_shape_${f.kind}(mut log,fault,key,raw,data) == (fault == 0)
            assert log == expected
        }
    }`
}

function expandCases(hit,clear,[hitId,clearId]){
  // The chosen row-20 shot has 117 frames through the award. The wave adds
  // its recovery hold and 44 frames, from blank to reset.
  return [hit,clear].map(f=>{
    const isHit=f.kind==="Hit"
    const faultId=isHit?hitId:clearId
    const summary=`.Some(("Plays${f.kind}",${isHit?117:162}))`
    const first=`(${hitId},.Reel(${isHit?summary:".None"}))`
    return `    {
        let raw = ${f.raw}
        let data = ${f.start}
        let baseline = expand_payload(raw,data)
        let expected:Option<(str,u64)> = ${summary}
        assert vreel_summary(baseline) == expected
        for fault in [0u64,${faultId}] {
            let log:Vec<(u64,VreelValue)> = []
            let actual = vreel_expand_payload(mut log,fault,raw,data)
            if fault == 0 { assert vreel_same(actual,baseline) }
            else { assert actual is .None }
            ${isHit
              ?`if fault == 0 { assert log == [${first}] }
            else { assert log == [${first},(${clearId},.Reel(.None))] }`
              :`assert log == [${first},(${clearId},.Reel(expected.clone()))]`}
        }
    }`
  }).join("\n")
}

function decodeCase(hit,[fieldsId,emptyId,reelId]){
  return `    {
        let raw = ${hit.raw}
        let baseline = decode_motion(raw)
        let expected:Option<(str,u64)> = .Some(("PlaysHit",117))
        assert vreel_summary(baseline) == expected
        let fields:Vec<str> = ${terms(hit.args)}
        for fault in [0u64,${fieldsId},${emptyId},${reelId}] {
            let log:Vec<(u64,VreelValue)> = []
            let actual = vreel_decode_motion(mut log,fault,raw)
            if fault == 0 { assert vreel_same(actual,baseline) }
            else { assert actual is .None }
            let first:(u64,VreelValue) = (${fieldsId},.Fields(.Some(fields.clone())))
            let second:(u64,VreelValue) = (${emptyId},.Empty(false))
            if fault == ${fieldsId} { assert log == [first] }
            else if fault == ${emptyId} { assert log == [first,second] }
            else { assert log == [first,second,(${reelId},.Reel(expected.clone()))] }
        }
    }`
}

function payloadCase(f,[fieldsId]){
  return `    {
        let tag = Panel<ScoredPayload<ShowWave>> {}
        let seed = ${f.start}
        let expected_score:Vec<Cell> = [${f.score}]
        let production = seed.clone()
        assert ReadPayload.read(tag,mut production)
        assert production.points == ${f.points} && production.score == expected_score
        assert production.completed == ${f.completed} && production.bonus == ${f.bonus}
        for fault in [0u64,${fieldsId}] {
            let log:Vec<(u64,VreelValue)> = []
            let data = seed.clone()
            assert vreel_read_scored(mut log,fault,tag,mut data) == (fault == 0)
            let fields:Vec<str> = ${terms(f.flash)}
            assert log == [(${fieldsId},.Fields(.Some(fields)))]
            assert data.args == seed.args && data.fixed == seed.fixed && data.moving == seed.moving
            if fault == 0 {
                assert data.points == ${f.points} && data.score == expected_score
                assert data.completed == ${f.completed} && data.bonus == ${f.bonus}
            } else {
                assert data.points == 0 && data.score.is_empty() && data.completed == 0 && data.bonus == 0
            }
        }
    }`
}

export function generate(units,probes){
  const miss=fixture("Miss",0,20,1)
  const hit=fixture("Hit",5,5,20,100)
  const clear=fixture("Clear",20,20,20,400,3,900)
  const loss=fixture("Loss",5,5,0)
  const last=fixture("Last",5,6,0)
  const shapes=[
    [miss,[column("gun"),column("enemy"),row],[nat(miss.gun),nat(miss.enemy),nat(miss.row)]],
    [hit,[column("gun"),row,path,number("points")],[nat(hit.gun),nat(hit.row),hit.path,nat(hit.points)]],
    [clear,[column("gun"),row,path,number("points"),number("completed"),number("bonus")],
      [nat(clear.gun),nat(clear.row),clear.path,nat(clear.points),nat(clear.completed),nat(clear.bonus)]],
    [loss,[column("gun"),column("enemy")],[nat(loss.gun),nat(loss.enemy)]],
    [last,[column("gun"),column("enemy")],[nat(last.gun),nat(last.enemy)]]
  ]
  const traces=[],checks=[],covered=[]
  function add(config,check){
    const {rows,ids,trace}=instrument(units,config)
    traces.push(trace)
    checks.push(check(ids))
    covered.push(...rows)
  }
  for(const [f,sites,values] of shapes){
    const mode=`WirePlays${f.kind}`
    add({owner:`ReelShape_for_${mode}#0`,file:signal,
      head:`    fn accepts(_key:Panel<${mode}>,raw:str,data:ReelData) -> bool {`,
      tail:"\n    }",name:`vreel_shape_${f.kind}`,sites},
    ids=>shapeCase(f,ids,values))
  }
  add({owner:"expand_payload",file:signal,head:"priv fn expand_payload(raw:str,data:ReelData) -> Option<DecodedReel> {",
    tail:"\n}",name:"vreel_expand_payload",sites:[
      spec("stellar.expand_as","expand_as(PayloadKey<WireLaser,WireFlash<WireSetColor25,WireExplosion13>> {},raw,data)","result"),
      spec("stellar.expand_as","expand_as(PayloadKey<WireLaser,WireFlash<WireSetColor25,WireCelebrate<WireExplosion13>>> {},raw,data)","result")
    ]},ids=>expandCases(hit,clear,ids))
  add({owner:"decode_motion",file:film,head:"priv fn decode_motion(text: str) -> Option<DecodedReel> {",
    tail:"\n}",name:"vreel_decode_motion",sites:[
      spec("stellar.wire_fields","wire_fields(Panel<ReelFields> {},text)","fields"),
      spec("std.Vec.is_empty","fixed.is_empty()","empty"),
      spec("stellar.expand_payload","expand_payload(text,data)","result")
    ]},ids=>decodeCase(hit,ids))
  add({owner:"ReadPayload_for_ScoredPayload#0",file:film,
    head:"    fn read(_p:Panel<ScoredPayload<E>>,mut data:ReelData) -> bool {",
    tail:"\n    }",name:"vreel_read_scored<E:ReadEnding>",sites:[
      spec("stellar.wire_fields","wire_fields(Panel<FlashFields> {},data.args[4])","fields")
    ]},ids=>payloadCase(clear,ids))
  const target=units.filter(u=>u.role==="value"&&(u.file===signal||
    /^stellar\.(decode_motion|ReadPayload_for_ScoredPayload#0):/.test(u.site)))
  assert.deepEqual(new Set(covered.map(u=>u.site)),new Set(target.map(u=>u.site)))
  for(const u of covered)assert(!probes.has(u.site),u.site)
  for(const u of covered)probes.set(u.site,"vreel")
  return `${helpers}\n${traces.join("\n\n")}\n\ntest "write evidence vreel value flow" {\n${checks.join("\n")}\n}`
}
