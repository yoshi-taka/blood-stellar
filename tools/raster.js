// Compile the finite Visible / Rasterize projection used by decode_output.
// Reject unfamiliar clauses so a rule edit cannot silently reuse an old layout.
import assert from "node:assert/strict"

const source=async name=>(await Bun.file(new URL(`../typed/${name}.blood`,import.meta.url)).text())
  .replace(/\/\/[^\n]*/g,"").replace(/\s+/g,"")
const numeral=s=>{
  if(s==="Z")return 0
  const [,tag,rest]=s.match(/^(Odd|Even)<(.+)>$/)??[]
  assert(tag,s)
  const value=numeral(rest)*2+Number(tag==="Odd")
  assert(Number.isSafeInteger(value)&&value>0,s)
  return value
}

export async function ammoWitness(){
  const engine=await source("engine")
  const limits=[...engine.matchAll(/ShotsFire:Cmp<\w+,([^,]+),RE>/g)]
  assert.equal(limits.length,1)
  const limit=numeral(limits[0][1])
  assert(limit>0)
  const digits=String(limit).split("").map(d=>`D${d}`).reduce((a,b)=>`Dec<${a},${b}>`)
  return `impl AmmoRule<${digits}> for AmmoText {}`
}

export async function rasterWitnesses(active,terminal){
  const [game,src,numbers]=await Promise.all(["game","raster","numbers"].map(source))
  const impls=s=>[...s.matchAll(/impl([^{}]*)\{\}/g)].map(m=>m[1])
  assert.deepEqual(impls(game).filter(r=>r.includes("Visible<")).sort(),[
    "<F,S>Visible<F>forRunning<F,S>",`<B>Visible<Frame<B,${terminal}>>forFinished<B>`
  ].sort())
  const rules=impls(src)
  const column=rules.filter(r=>r.startsWith("Column<")).map(r=>{
    const [,col,x]=r.match(/^Column<(.+)>for(.+)$/)??[]
    return `        ${numeral(x)} => .Some("${col}")`
  })
  assert(column.length)
  const clip=rules.filter(r=>r.includes("Clip<")&&!r.includes("Rasterize<"))
  assert(clip.includes("<X:Column<O>,O>Clip<X,O>forLT")&&clip.length===3)
  const clipped=order=>{
    const rule=clip.find(r=>r.endsWith(`for${order}`))
    const [,value]=rule.match(/^<X>Clip<X,(.+)>for(?:EQ|GT)$/)??[]
    numeral(value)
    return value
  }
  const eq=clipped("EQ"),gt=clipped("GT")
  assert.deepEqual(rules.filter(r=>r.includes("NonZero<")&&!r.includes("Rasterize<")).sort(),
    ["NonZero<EQ>forZ","<N>NonZero<GT>forEven<N>","<N>NonZero<GT>forOdd<N>"].sort())
  for(const [order,out] of [["LT","L"],["EQ","E"],["GT","G"]])
    assert(numbers.includes(`impl<L,E,G>Pick<L,E,G,${out}>for${order}{}`))

  const decimal=n=>n<10?`D${n}`:`Dec<${decimal(Math.floor(n/10))},D${n%10}>`
  const arms=[],witnesses=[]
  for(const rule of rules.filter(r=>r.includes("Rasterize<"))){
    const [,bounds,layout,event]=rule.match(/^<(.+)>Rasterize<(?:\([^)]+\)|\w+),(Raster<.+>)>forFrame<Board<Gun,X,Y,Shots,Hits,Quota,Humans,Wave,Score>,(\w+)>$/)??[]
    assert(event&&bounds.includes("Gun:Column<Gx>"),rule)
    const gun=layout.match(/^Raster<RowCons<Row<GunRow,Px<Gx,(Ink\w+)>>,NoRows>>$/)
    let shape
    if(gun){
      assert.equal(bounds,"Gun:Column<Gx>,X,Y,Shots,Hits,Quota,Humans,Wave,Score,Gx")
      shape=`GunOnly<${gun[1]}>`
    }else{
      const [,ink,base]=layout.match(/^Raster<RowCons<Row<Y,Px<Ex,(Ink\w*)>>,RowCons<Row<GunRow,Px<Gx,(Ink\w+)>>,NoRows>>>$/)??[]
      assert(ink&&base,layout)
      const [,limit]=bounds.match(/^X:Cmp<Via1,([^,]+),Order>,Order:Clip<X,Ex>,/)??[]
      const axis=limit?`ClipAt<${decimal(numeral(limit))},${decimal(numeral(eq))},${decimal(numeral(gt))}>`:"ExactColumn"
      const prefix=limit?`X:Cmp<Via1,${limit},Order>,Order:Clip<X,Ex>,`:"X:Column<Ex>,"
      let zero=ink,positive=ink,row="Y,"
      if(ink==="Ink"){
        const pick=bounds.match(/Y:NonZero<YZ>,YZ:Pick<Ink\w+,(Ink\w+),(Ink\w+),Ink>,/)
        assert(pick,rule)
        ;[row,zero,positive]=pick
      }
      assert.equal(bounds,`${prefix}Gun:Column<Gx>,${row}Shots,Hits,Quota,Humans,Wave,Score,Ex,Gx${ink==="Ink"?",Ink":""}${limit?",Via1":""}`)
      shape=`FieldRows<${axis},${zero},${positive},${base}>`
    }
    witnesses.push(`impl RasterWitness<${shape}> for Wire${event} {}`)
    arms.push([event,`        "${event}" => project_raster(Wire${event} {},b)`])
  }
  assert.deepEqual(arms.map(([e])=>e).sort(),[...active,terminal].sort())
  return `priv fn board_column(x:u64) -> Option<str> {
    match x {
${column.join("\n")}
        _ => .None
    }
}
${witnesses.join("\n")}
priv fn expected_raster(b:Snapshot) -> Option<str> {
    match b.event {
${arms.map(([,arm])=>arm).join("\n")}
        _ => .None
    }
}`
}
