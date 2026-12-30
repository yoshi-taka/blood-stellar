// Isolate the actual interpolation templates. Use fixed typed arguments;
// compare the compiler result and a recorded expansion to a separate
// grammar. This tests formatting, not execution of individual VM opcodes.
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// Owner, first Show operation, grammar with holes, hole values.
const cases=[
  ["beam_program",8,"@:@","miss","At<Z,Stop>"],
  ["confirmation_source",63,"let _state: @ = result","Output<X>"],
  ["decode_motion",12,"Tag<@>","Raster<NoRows>"],
  ["decode_signal",4,"@:@:@","Base","Walk","Effects<Continue,StepSound,Pulse>"],
  ["derive_goal",8,"impl Evaluate<V,O> for @ {}\n","Boot<Start<Origin>>"],
  ["gun_tail",13,"RowCons<Row<GunRow,Px<@,@>>,NoRows>","Odd<Z>","InkGun"],
  ["key_types",14,"Tag<@> {},Tag<@> {}","Right","Fire"],
  ["project_raster",11,"Tag<Raster<@>>","NoRows"],
  ["ProjectRows_for_FieldRows#0",27,"RowCons<Row<@,Px<@,@>>,@>","Z","Odd<Z>","InkEnemy","NoRows"],
  ["query_state",12,"    let t0 = @ {}\n","Saved"],
  ["query_state",27,"    let t0 = infer(Tag<@> {})\n","Start<Origin>"],
  ["query_state",83,"    let t@ = advance(t@,@)\n",11,10,"Tag<Left> {},Tag<Wait> {}"],
  ["query_state",111,"    let draw = prepare(t@)\n",12],
  ["query_state",163,"    let b@ = film(draw,@)\n",4,"Tag<Left> {},Tag<Fire> {}"],
  ["query_state",184,"b@",5],
  ["query_state",198,"    let result = pack(@)\n","b0,b1,b2,b3,b4,b5"],
  ["query_state",222,"    let result = film(prepare(t@),@)\n",42,"Tag<Stay> {},Tag<Fire> {}"],
  ["query_state",239,"    let result = output(t@)\n",0],
  ["resident_query",10,"Boot<@>","Start<Origin>"],
  ["resident_query",30,"Input<@,@,@>","Prior","Right","Wait"],
  ["turn_source",4,"namespace arcade;\npub fn main() {\n    let result = receipt(@ {})\n    let _state = result\n}\n","Boot<Start<Origin>>"],
  ["verified_frame",11,"Verify<@,@>","Boot<Start<Origin>>","Output<X>"],
  ["wire_nat",17,"@<@>","Odd","Even<Odd<Z>>"]
]
const q=JSON.stringify
export function generate(units,probes){
  const blocks=[]
  for(const [name,start,grammar,...values] of cases){
    const rows=units.filter(u=>u.role==="write"&&u.site.startsWith(`stellar.${name}:`))
    const first=rows.find(u=>u.site===`stellar.${name}:${start}`)
    const data=readFileSync(first.file)
    const at=data.lastIndexOf(34,first.offset)
    const literal=data.subarray(at,data.indexOf(34,first.offset)+1).toString()
    const holes=[...literal.matchAll(/\$\{([^}]+)\}|\$(\w+)/g)]
    const expected=grammar.split("@")
    assert.equal(holes.length,values.length)
    assert.equal(expected.length,values.length+1)
    const actual=literal.slice(1,-1).split(/\$\{[^}]+\}|\$\w+/).map(x=>JSON.parse(`"${x}"`))
    const fmt=values.map((v,i)=>`let arg${i} = ${typeof v==="number"?v+"u64":q(v)}`)
    const actions=[],variants=[],ids=[]
    let output=expected[0]
    const render=(bad=-1)=>{
      let i=0
      return literal.replace(/\$\{[^}]+\}|\$\w+/g,()=>{
        const j=i++
        return "${arg"+j+"}"+(j===bad?"?":"")
      })
    }
    for(const [i,h] of holes.entries()){
      const show=rows.find(u=>u.call==="std.Show#0"&&u.offset===at+h.index+(h[1]?2:0))
      assert(show,`${name} ${h[0]}`)
      const id=Number(show.site.split(":")[1])
      const push=rows.find(u=>u.site===`stellar.${name}:${id+2}`&&u.call==="StrPush"&&u.offset===at)
      const damaged=typeof values[i]==="number"?`${values[i]+1}u64`:q(values[i]+"!")
      variants.push(`${id} => ${render().replace("${arg"+i+"}","${"+(typeof values[i]==="number"?`arg${i}+1`:`bad${i}`)+"}")}`)
      if(typeof values[i]==="string")fmt.push(`let bad${i} = ${damaged}`)
      output+=values[i]
      actions.push(`std.Show.show(if fault == ${id} { ${damaged} } else { arg${i} },mut built)`)
      actions.push(`if fault == 0 { assert built == ${q(output)} }`)
      ids.push(id)
      probes.set(show.site,"format")
      if(push){
        variants.push(`${id+2} => ${render(i)}`)
        ids.push(id+2)
        probes.set(push.site,"format")
      }
      output+=expected[i+1]
      actions.push(`built.push(${push?`if fault == ${id+2} { ${q("?"+actual[i+1])} } else { ${q(actual[i+1])} }`:q(actual[i+1])})`)
      actions.push(`if fault == 0 { assert built == ${q(output)} }`)
    }
    blocks.push(`    {
        ${fmt.join("\n        ")}
        for fault in [0u64,${ids}] {
            let built = ${q(actual[0])}
            ${actions.join("\n            ")}
            let compiled = match fault {
                ${variants.join("\n                ")}
                _ => ${render()}
            }
            assert built == compiled && (compiled == ${q(output)}) == (fault == 0)
        }
    }`)
  }
  assert.equal(probes.size,61)
  return `test "write evidence formatting model" {\n${blocks.join("\n")}\n}`
}
