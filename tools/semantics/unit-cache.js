import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// Two fixed, independently inferred Play/FilmStep results (New, then Left).
const nat=n=>n===0?"Z":`${n%2?"Odd":"Even"}<${nat(Math.floor(n/2))}>`
const seed=bits=>[...bits].reduceRight((tail,bit)=>`RBit<RB${bit},${tail}>`,"REnd")
const fixture=(fields,bits,row,col,ink,gun,clock)=>{
  const state=`Tag<Running<Frame<Board<${fields.map(nat)}>,Walk>,Seed<${seed(bits)}>>>`
  const output=`Output<${state},Tag<Raster<RowCons<Row<${nat(row)},Px<${nat(col)},${ink}>>,RowCons<Row<GunRow,Px<${nat(gun)},InkGun>>,NoRows>>>>,Effects<Continue,StepSound,${clock}>>`
  return {state,output}
}
export const boot=fixture([15,13,0,0,0,10,10,1,0],"001111011101100001110101",0,4,"InkSpawn",6,"Pulse")
const left=fixture([14,14,1,0,0,10,10,1,0],"011110111011000011101010",1,5,"InkEnemy",5,"Steered")
const bootInput="Boot<Start<Origin>>"
const bootLine=`Receipt<${bootInput},${boot.output}>`
const bootSource=`namespace arcade;\npub fn main() {\n    let result = receipt(${bootInput} {})\n    let _state = result\n}\n`

export function generate(units,probes){
  const credited=[]
  function instrument(name,id,file,call,signature,rewrite){
    const site=`stellar.${name}:${id}`
    const writes=units.filter(u=>u.role==="write"&&u.site.startsWith(`stellar.${name}:`))
    assert.equal(writes.length,1,name)
    const [u]=writes
    assert.equal(u.site,site)
    assert.equal(u.file,file)
    assert.equal(u.call,call)
    assert.equal(u.failures.length,0)
    assert(u.writes.length>0)
    assert(!probes.has(site),site)
    const data=readFileSync(file)
    const start=data.indexOf(`priv fn ${name}(`)
    const end=data.indexOf("\n}",start)
    assert(start>=0&&u.offset>start&&u.offset<end,site)
    assert.equal(data.subarray(u.offset,u.offset+u.code.length).toString(),u.code)
    const body=data.subarray(start,u.offset).toString()+rewrite(u.code)+
      data.subarray(u.offset+u.code.length,end+2).toString()
    credited.push(u)
    return body.replace(`fn ${name}(`,`fn cache_trace_${name}(${signature},fault:bool,`)
  }
  const accept=instrument("accept_answer",28,"src/direct.blood","std.Map.insert",
    "mut log:Vec<Option<str>>",code=>`if !fault { ${code} }
    log.push(tape.answers.get_cloned(source))`)
  const stock=instrument("stock_turn",35,"src/direct.blood","stellar.accept_answer",
    "mut log:Vec<(str,u64)>",code=>`let result = if fault {
        let shadow = CompilerTape { rules:tape.rules.clone(),state:tape.state.clone(),answers:tape.answers.clone() }
        ${code.replace("mut tape","mut shadow")}
    } else { ${code} }
    log.push((tape.state.clone(),tape.answers.len()))
    result`)
  const worker=instrument("worker",31,"src/play.blood","stellar.stock_turn",
    "mut log:Vec<(str,u64)>",code=>`if fault && log.is_empty() {
                let shadow = CompilerTape { rules:tape.rules.clone() }
                ${code.replace("mut tape","mut shadow")}
            } else { ${code} }
            log.push((tape.state.clone(),tape.answers.len()))`)
  const fixtures={BOOT_STATE:boot.state,LEFT_STATE:left.state,BOOT_LINE:bootLine,BOOT_SOURCE:bootSource}
  const test=readFileSync(new URL("./unit-cache.blood",import.meta.url),"utf8")
    .replace(/\b(?:BOOT_STATE|LEFT_STATE|BOOT_LINE|BOOT_SOURCE)\b/g,key=>JSON.stringify(fixtures[key]))
  for(const u of credited)probes.set(u.site,"cache")
  return [accept,stock,worker,test].join("\n")
}
