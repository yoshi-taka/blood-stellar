import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const sourceFile="src/signal_program.blood"
const quote=JSON.stringify

// Wire grammar and sample numeric values, independent of the audited literals.
// Mark leaves supplied by the decoder; all other text is literal syntax.
const nat=n=>n===0?"Z":`${n%2?"Odd":"Even"}<${nat(Math.floor(n/2))}>`
const term=(name,...args)=>[name,"<",...args.flatMap((arg,i)=>i?[",",arg]:[arg]),">"]
const slot=text=>({text})
const path=(first)=>Array.from({length:21-first},(_,i)=>first+i)
  .reduceRight((rest,row)=>`At<${nat(row)},${rest}>`,"Stop")
const px=(x,ink)=>term("Px",x,ink)
const row=(y,pixel)=>term("Row",y,pixel)
const rows=(head,tail="NoRows")=>term("RowCons",head,tail)
const cell=(col,row,ink)=>`Cell { col:${col},row:${row},ink:.${ink} }`

export function fixture({kind,gun,enemy,height,points=0,completed=0,bonus=0}){
  const retreat=kind==="Loss"||kind==="Last"
  const scored=kind==="Hit"||kind==="Clear"
  const g=slot(nat(gun)), x=slot(nat(enemy)), y=slot(nat(height))
  const gunRow=rows(row("GunRow",px(g,"InkGun")))
  const raster=(col,ink)=>term("Raster",rows(row(y,px(col,ink)),gunRow))
  const awarded=kind==="Clear"
    ?term("Celebrate","Explosion13",slot(nat(completed)),slot(nat(bonus)))
    :"Explosion13"
  const tail=scored
    ?term("Flash",term("Award",slot(nat(points)),"SetColor25",awarded),raster(g,"InkScore"))
    :"Stop"
  const tokens=(retreat
    ?term("Reel",kind==="Last"?"FinalAlarm":"Alarm",term("Raster",gunRow),px(x,"InkRetreat"),
      term("TurnBack",nat(21),slot(path(1))),term("ErasePair",slot(gun===enemy?"ClearGun":"KeepGun")))
    :term("Reel","Laser",raster(kind==="Miss"?x:g,"InkEnemy"),px(g,"InkBeam"),
      slot(path(scored?height:1)),tail)).flat(Infinity)
  const parts=[""]
  for(const token of tokens){
    if(typeof token==="string")parts[parts.length-1]+=token
    else parts.push(token.text,"")
  }
  const fixed=retreat?[]:[cell(enemy,height,"Enemy")]
  const moving=retreat?cell(enemy,0,"Retreat"):cell(gun,0,"Beam")
  const score=scored?[cell(gun,height,"Score"),cell(gun,22,"Gun")]:[]
  const data=column=>`ReelData { args:[],fixed:[${[...fixed,cell(column,22,"Gun")]}],moving:${moving},
            score:[${score}],points:${points},completed:${completed},bonus:${bonus} }`
  return {parts,data:data(gun),blocked:data(21)}
}

export const samples=[
  {kind:"Miss",gun:0,enemy:20,height:1},
  {kind:"Hit",gun:5,enemy:5,height:20,points:100},
  {kind:"Clear",gun:20,enemy:20,height:17,points:400,completed:3,bonus:900},
  {kind:"Loss",gun:5,enemy:5,height:0},
  {kind:"Last",gun:5,enemy:6,height:0},
]

function instrument(source,kind,sites,parts){
  const marker=`    fn accepts(_key:Panel<WirePlays${kind}>,raw:str,data:ReelData) -> bool {`
  const start=source.indexOf(marker)
  const bodyStart=start+marker.length
  const compare=source.indexOf('\n        raw == "',bodyStart)
  const stop=source.indexOf("\n    }",bodyStart)
  assert(start>=0&&compare>bodyStart&&stop>compare,kind)
  const prefix=source.subarray(bodyStart,compare).toString()
  const offset=compare+'\n        raw == '.length
  const literal=source.subarray(offset,stop).toString()
  const matches=[...literal.matchAll(/\$\{([a-z]+)\}/g)]
  const chunks=literal.slice(1,-1).split(/\$\{([a-z]+)\}/g)
  assert.match(literal,/^"[^"\\]*"$/)
  assert.equal(chunks.length,parts.length)
  assert.equal(sites.length,chunks.length-1)

  const actions=[],variants=[],ids=[]
  for(let i=0;i<matches.length;i++){
    const match=matches[i]
    const [show,push]=sites.slice(i*2,i*2+2)
    const id=unit=>Number(unit.site.split(":").at(-1))
    assert(show.file===sourceFile&&push.file===sourceFile)
    assert.deepEqual([show.call,show.offset,show.code],["std.Show#0",offset+match.index+2,match[1]])
    assert.deepEqual([push.call,push.offset,push.code],["StrPush",offset,literal])
    assert.equal(id(push),id(show)+2)
    if(i)assert.equal(id(show),ids.at(-1)+3)
    const [destination]=show.writes
    assert.deepEqual(show.writes,[destination])
    assert.match(destination,/^1:l\d+$/)
    assert.deepEqual(push.writes,[`0:${destination.slice(2)}`])
    assert.equal(show.guards.length,1)
    assert.deepEqual(show.guards,push.guards)
    assert.deepEqual([...show.failures,...push.failures],[])

    const arg=match[1],suffix=chunks[i*2+2]
    const holeEnd=match.index+match[0].length
    const suffixEnd=holeEnd+suffix.length
    assert(suffix.length>0)
    // Fault the original interpolation form as well: one Show argument, or
    // one literal suffix feeding a generated StrPush. Keep every other part.
    variants.push(`        ${id(show)} => ${literal.slice(0,match.index)}\${reel_write_damage(${arg})}${literal.slice(holeEnd)}`)
    variants.push(`        ${id(push)} => ${literal.slice(0,suffixEnd)}!${literal.slice(suffixEnd)}`)

    // Explicit equivalents expose the result of each lowering step. Neither
    // these calls nor the additional writes to the log are production sites.
    actions.push(`    std.Show.show(if fault == ${id(show)} { reel_write_damage(${arg}) } else { ${arg} }, mut built)
    log.push(ReelWrite { site:${id(show)}, text:built.clone() })
    built.push(if fault == ${id(push)} { ${quote(suffix+"!")} } else { ${quote(suffix)} })
    log.push(ReelWrite { site:${id(push)}, text:built.clone() })`)
    ids.push(id(show),id(push))
  }
  assert(!ids.includes(0))
  const trace=`priv fn trace_reel_${kind}(mut log:Vec<ReelWrite>,fault:u64,raw:str,data:ReelData) -> bool {${prefix}
    let built = ${quote(chunks[0])}
${actions.join("\n")}
    let interpolated = match fault {
${variants.join("\n")}
        _ => ${literal}
    }
    assert built == interpolated
    raw == interpolated
}`
  return {trace,ids}
}

const helpers=`
priv struct ReelWrite { site:u64, text:str }

priv fn reel_write_damage(text:str) -> str {
    let damaged = text.clone()
    damaged.push("!")
    damaged
}

priv fn check_reel_writes(log:Vec<ReelWrite>,ids:Vec<u64>,parts:Vec<str>,fault:u64) {
    assert log.len() == ids.len() && parts.len() == ids.len()+1
    let expected = parts[0].clone()
    for i in 0..ids.len() {
        expected.push(parts[i+1])
        assert log[i].site == ids[i]
        if ids[i] == fault { expected.push("!") }
        assert log[i].text == expected
    }
}
`

export function generate(units,probes){
  const source=readFileSync(sourceFile)
  const writes=units.filter(u=>u.role==="write"&&u.site.startsWith("stellar.ReelShape_for_WirePlays"))
  const traces=[],tests=[],covered=[]
  for(const sample of samples){
    const {kind}=sample
    const {parts,data,blocked}=fixture(sample)
    const sites=writes.filter(u=>u.site.startsWith(`stellar.ReelShape_for_WirePlays${kind}#0:`))
      .sort((a,b)=>Number(a.site.split(":").at(-1))-Number(b.site.split(":").at(-1)))
    const {trace,ids}=instrument(source,kind,sites,parts)
    const raw=parts.join("")
    const invalid=raw.replace(kind==="Last"||kind==="Loss"?"InkRetreat":"InkBeam","InkEnemy")
    assert.notEqual(invalid,raw)
    traces.push(trace)
    covered.push(...sites)
    tests.push(`    {
        let tag = Panel<WirePlays${kind}> {}
        let raw = ${quote(raw)}
        let invalid = ${quote(invalid)}
        let data = ${data}
        let blocked = ${blocked}
        let ids:Vec<u64> = [${ids}]
        let parts:Vec<str> = [${parts.map(quote)}]
        let log:Vec<ReelWrite> = []
        assert ReelShape.accepts(tag,raw,data)
        assert decode_motion(raw) is .Some(reel) && reel.mode == "Plays${kind}"
        assert trace_reel_${kind}(mut log,0,raw,data)
        check_reel_writes(log,ids,parts,0)
        assert !ReelShape.accepts(tag,invalid,data) && decode_motion(invalid) is .None
        let rejected:Vec<ReelWrite> = []
        assert !trace_reel_${kind}(mut rejected,0,invalid,data)
        check_reel_writes(rejected,ids,parts,0)
        let early:Vec<ReelWrite> = []
        assert !ReelShape.accepts(tag,raw,blocked)
        assert !trace_reel_${kind}(mut early,0,raw,blocked) && early.is_empty()
        for fault in ids {
            let changed:Vec<ReelWrite> = []
            assert !trace_reel_${kind}(mut changed,fault,raw,data)
            check_reel_writes(changed,ids,parts,fault)
        }
    }`)
  }
  assert.equal(covered.length,writes.length)
  for(const u of covered)probes.set(u.site,"reels")
  return `${helpers}\n${traces.join("\n")}\ntest "write evidence reels interpolation" {\n${tests.join("\n")}\n}`
}
