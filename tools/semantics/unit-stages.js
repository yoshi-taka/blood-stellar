import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import impact from "../timing/impact.json"
import retreat from "../timing/return.json"
import shots from "../timing/shots.json"

// Convert observed CPU deadlines independently of drop_ns and the type tables.
const ns=cycles=>BigInt(cycles)*10000000000000n/(29868n*599227n)
const register=(text,field,border,points,stage)=>`Registers { text:${text},field:${field},border:${border},points:${points},stage:${stage} }`
const blank=register(14,0,6,0,0)

function record(u,frames){
  return `log.push(StageBufferWrite { site:"${u.site}",frames:${frames}.clone() })`
}

function instrument(units,name,fn,file,edits,indent=""){
  const source=readFileSync(file)
  const start=source.indexOf(fn)
  const end=source.indexOf(`\n${indent}}`,start)
  assert(start>=0&&end>start,fn)
  let tail=end+indent.length+2
  let trace=""
  const sites=units.filter(u=>u.site.startsWith(`stellar.${name}:`)&&u.role==="write")
    .sort((a,b)=>b.offset-a.offset)
  assert.deepEqual(sites.map(u=>u.call).reverse(),Object.keys(edits),fn)
  for(const u of sites){
    assert.equal(u.file,file)
    assert(u.offset>=start&&u.offset<tail&&u.guards.length===0&&u.failures.length===0&&u.writes.length===1,u.site)
    const {stop,replace}=edits[u.call]
    const stopAt=source.indexOf(stop,u.offset)
    assert(stopAt>u.offset&&stopAt<=tail,u.site)
    const call=source.subarray(u.offset,stopAt).toString()
    assert.equal(call.replace(/\s+/g," "),u.code,u.site)
    trace=replace(u,call)+source.subarray(stopAt,tail).toString()+trace
    tail=u.offset
  }
  trace=source.subarray(start,tail).toString()+trace
  return {trace,sites}
}

const priorEnd=2000n
const buffers=[
  {
    name:"write_beam",file:"shot_stages",
    args:"SfxType<BeamOp<D1,D1>> {},mut TAPE,fixed,beam,ShotPosition<D1,D1> {}",
    end:shots.paths[1].checks[1],
    frame:"pixels:[gun,Cell { col:7,row:20,ink:.Beam }],play:.Present(.Fire),beam:2"
  },
  {
    name:"write_palette",file:"stages",
    args:"SfxType<Write<D1>> {},mut TAPE,[score],290,Position<D0> {}",
    end:impact.colors[1],
    frame:`pixels:[score],play:.Present(.Quiet),palette:${register(20,0,6,290,1)}`
  },
  {
    name:"write_return",file:"stages",
    args:"SfxType<ReturnOp<D0,WithGun,LastStart>> {},mut TAPE,fixed,retreat,Position<D0> {}",
    end:retreat.rows[0][1],
    frame:"pixels:[gun,Cell { col:9,row:21,ink:.Retreat }],play:.Present(.LastDrop)"
  },
  {
    name:"hold_impact",file:"stages",
    args:`Position<Contact> {},mut TAPE,[beam],${register(3,4,5,290,7)}`,
    end:impact.score,
    frame:`pixels:[beam],play:.Fold,palette:${register(3,4,5,290,7)}`
  }
]

function bufferTest(u,{name,args,end,frame}){
  const palette=frame.includes("palette:")?"":`,palette:${blank}`
  return `    {
        let wanted = Exposure { ${frame}${palette},span:${ns(end)-priorEnd} }
        let original = StageTape { frames:[prior.clone()],end:${priorEnd} }
        let _ = ${name}(${args.replace("TAPE","original")})
        assert original.frames == [prior.clone(),wanted.clone()] && original.end == ${ns(end)}
        for fault in [false,true] {
            let tape = StageTape { frames:[prior.clone()],end:${priorEnd} }
            let log:Vec<StageBufferWrite> = []
            let _ = evidence_${name}(mut log,fault,${args.replace("TAPE","tape")})
            let expected = wanted.clone()
            if fault { expected.span += 1 }
            assert (expected != wanted) == fault
            let expected_frames:Vec<Exposure> = [prior.clone(),expected]
            assert tape.frames == expected_frames && tape.end == original.end
            assert log == [StageBufferWrite { site:"${u.site}",frames:expected_frames }]
        }
    }`
}

function awardFrames(){
  const deadlines=[impact.score,...impact.colors,impact.blast,...impact.pairs.slice(1).map(p=>p[0]),impact.end]
  assert.equal(deadlines.length,115)
  return deadlines.map((cycle,i)=>{
    const j=i-2
    let text=14,field=0,border=6
    if(j>=0&&j<100){
      const hue=Math.floor(j/4)+1, phase=j%4
      const before=(hue-1)%16*16, after=hue%16*16
      if(phase<3)text=after+4
      field=phase!==0?after+4:hue===1?0:before+4
      border=phase>=2?after+8:hue===1?6:before+8
    }else if(j>=100)border=152
    const play=j===0?".Present(.Quiet)":j===100?".Present(.Explosion)":".Fold"
    return `    expected.push(Exposure { pixels:[${i===0?"beam":"score"}],play:${play},span:${ns(cycle)-ns(deadlines[i-1]??0)},palette:${register(text,field,border,i===0?0:"points",Math.max(0,j+1))} })`
  }).join("\n")
}

function waveFrames(){
  const {steps,afterContact}=shots.wave
  assert.equal(steps.length,45)
  const recovery=ns(afterContact)-ns(impact.end)
  // Frame numbers at the card changes and audible cues in the BASIC trace.
  const transitions={0:"Blank",2:"Title",3:"Reward",9:"Human",41:"Reset"}
  const cues={0:"Quiet",2:"Quiet",3:"Quiet",5:"Bonus",9:"Human",41:"Quiet"}
  let card
  return `    expected.push(Exposure { pixels:[],play:.Fold,span:${recovery},palette:${blank} })
${steps.slice(0,-1).map(([, ,cycle],i)=>{
  card=transitions[i]??card
  const play=cues[i]?`.Present(.${cues[i]})`:".Fold"
  return `    expected.push(Exposure { pixels:[],play:${play},span:${ns(cycle)-ns(steps[i-1]?.[2]??0)},palette:${blank},card:.${card},completed,bonus,wave_step:${i+1} })`
}).join("\n")}`
}

export function generate(units,probes){
  const parts=[],checks=[],covered=[]
  for(const buffer of buffers){
    const {name,file}=buffer
    const {trace,sites}=instrument(units,name,`priv fn ${name}<`,`src/${file}.blood`,{
      BufPush:{
        stop:"\n    tape.end",
        replace(u,call){
          const changed=call.replace("span:end-tape.end","span:end-tape.end+(if fault { 1u64 } else { 0u64 })")
          assert.notEqual(changed,call,u.site)
          return `${changed}\n    ${record(u,"tape.frames")}`
        }
      }
    })
    parts.push(trace.replace(`fn ${name}<`,`fn evidence_${name}<`)
      .replace(/>\(\s*(?=_)/,">(mut log:Vec<StageBufferWrite>,fault:bool,"))
    assert(parts.at(-1).includes("(mut log:Vec<StageBufferWrite>,fault:bool,"),name)
    checks.push(bufferTest(sites[0],buffer))
    covered.push(...sites)
  }
  const {trace,sites}=instrument(units,"BeamEnding_for_BeamAward#1",
    "    fn append(_tag:Panel<BeamAward<N>>","src/expansion.blood",{
      "stellar.award_stages":{
        stop:"\n",
        replace(u,call){
          const changed=call.replace("data.points","data.points+(if fault == 1 { 1u64 } else { 0u64 })")
          assert.notEqual(changed,call,u.site)
          return `${changed}\n        ${record(u,"frames")}`
        }
      },
      "stellar.AfterAward#0":{
        stop:"\n",
        replace(u,call){
          const changed=call.replace(",data,",",continuation,")
          assert.notEqual(changed,call,u.site)
          return `let continuation = data.clone()
        if fault == 2 { continuation.completed += 1 }
        ${changed}
        ${record(u,"frames")}`
        }
      }
    },"    ")
  parts.push(trace.trim().replace("fn append(","priv fn evidence_award_append<N:AfterAward>(mut log:Vec<StageBufferWrite>,fault:u64,"))
  covered.push(...sites)
  const [award,after]=sites.toReversed()
  const test=`@derive(Eq) priv struct StageBufferWrite { site:str, frames:Vec<Exposure> }
${parts.join("\n")}
priv fn stage_buffer_impact(prior:Exposure,beam:Cell,score:Cell,points:u64) -> Vec<Exposure> {
    let expected:Vec<Exposure> = [prior.clone()]
${awardFrames()}
    expected
}
priv fn stage_buffer_wave(mut expected:Vec<Exposure>,completed:u64,bonus:u64) {
${waveFrames()}
}
test "write evidence stages buffer writes" {
    let gun = Cell { col:5,row:22,ink:.Gun }
    let fixed:Vec<Cell> = [gun]
    let beam = Cell { col:7,row:4,ink:.Beam }
    let retreat = Cell { col:9,row:3,ink:.Retreat }
    let score = Cell { col:6,row:8,ink:.Score }
    let prior = Exposure { pixels:[beam],play:.Present(.Fire),span:19 }
${checks.join("\n")}
    let data = ReelData { args:[],fixed,moving:beam,score:[score],points:290,completed:3,bonus:900 }
    let awarded = stage_buffer_impact(prior,beam,score,290)
    let wanted = awarded.clone()
    stage_buffer_wave(mut wanted,3,900)
    let original:Vec<Exposure> = [prior.clone()]
    assert BeamEnding.append(Panel<BeamAward<ShowWave>> {},data,mut original)
    assert original == wanted
    let finished:Vec<Exposure> = [prior.clone()]
    assert BeamEnding.append(Panel<BeamAward<FinishAward>> {},data,mut finished)
    assert finished == awarded
    for fault in 0u64..3u64 {
        let frames:Vec<Exposure> = [prior.clone()]
        let log:Vec<StageBufferWrite> = []
        assert evidence_award_append(mut log,fault,Panel<BeamAward<ShowWave>> {},data,mut frames)
        let impact = stage_buffer_impact(prior,beam,score,if fault == 1 { 291u64 } else { 290u64 })
        let expected = impact.clone()
        stage_buffer_wave(mut expected,if fault == 2 { 4u64 } else { 3u64 },900)
        assert frames == expected && frames.len() == original.len()
        assert log == [StageBufferWrite { site:"${award.site}",frames:impact },
            StageBufferWrite { site:"${after.site}",frames:expected }]
        for i in 0u64..frames.len() {
            let changed = (fault == 1 && i >= 2 && i < awarded.len()) ||
                (fault == 2 && i > awarded.len())
            assert (frames[i] != original[i]) == changed
        }
    }
}`
  for(const u of covered)probes.set(u.site,"stages")
  return test
}
