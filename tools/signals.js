// Compile the finite Signals / FilmSignals relations into a native decoder.
// Fail closed if the relation changes shape. No hand-maintained event list.
import assert from "node:assert/strict"
import {ammoWitness,rasterWitnesses} from "./raster.js"
const src=(await Bun.file(new URL("../typed/forecast.blood",import.meta.url)).text())
  .replace(/\/\/[^\n]*/g,"").replace(/\s+/g," ")
const game=(await Bun.file(new URL("../typed/game.blood",import.meta.url)).text())
  .replace(/\/\/[^\n]*/g,"").replace(/\s+/g," ")
const active=[...game.matchAll(/impl<B,N> Save<N,Running<Frame<B,(\w+)>,N>> for Frame<B,\1> \{\}/g)].map(m=>m[1])
const terminal=game.match(/impl<B,N> Save<N,Finished<B>> for Frame<B,(\w+)> \{\}/)?.[1]
assert(terminal && game.includes(`Visible<Frame<B,${terminal}>> for Finished<B>`))
assert.equal(active.length+1,(game.match(/impl<B,N> Save</g)??[]).length)
const rules=[...src.matchAll(/impl(?:<[^{}]+?>)? ([^{}]+?) \{\}/g)].map(m=>m[0])
const rows=rules.filter(r=>r.startsWith("impl<B> Signals<"))
const clocks=kind=>rules.flatMap(r=>r.match(new RegExp(`^impl ${kind}Clock for (\\w+) \\{\\}$`))?.slice(1)??[])
const films=rules.filter(r=>r.includes(" FilmSignals<"))
const reels=new Map()
const film=await Bun.file(new URL("../typed/film.blood",import.meta.url)).text()
const columns=[...film.matchAll(/^impl ScreenColumn for (.+) \{\}$/gm)].map(m=>m[1])
const heights=[...film.matchAll(/^impl ShotRow for (.+) \{\}$/gm)].map(m=>m[1])
const trails=new Map([...film.matchAll(/^impl Trail<(.+)> for (.+) \{\}$/gm)].map(m=>[m[2],m[1]]))
const full=film.match(/^impl FullTrail for (.+) \{\}$/m)?.[1]
const nat=n=>n===0?"Z":`${n%2?"Odd":"Even"}<${nat(n>>1)}>`
assert.deepEqual(columns,Array.from({length:21},(_,i)=>nat(i)))
assert.deepEqual(heights,columns.slice(1))
assert.equal(trails.size,heights.length)
assert.equal(full,trails.get(nat(1)))
assert.deepEqual([...src.matchAll(/impl Separate for (\w+)/g)].map(m=>m[1]),["LT","GT"])
const shapes=[]
// Instantiate the actual FilmSignals receiver using the decoded values.
// Repeated variables impose equality; literal row constructors, ink, arity,
// and all nested endings must match byte for byte, including GunRow.
function shape(rule,kind){
  const pattern=rule.split(" for Reel<")[1].split(" {}")[0].replaceAll(" ","")
  const lines=[]
  assert(rule.includes("G: ScreenColumn"))
  lines.push("let gun = data.fixed[data.fixed.len()-1].col","let g = reel_column(gun) ?? return false")
  if(rule.includes("X: ScreenColumn")){
    assert(rule.includes("Cmp<V,X,R>"))
    lines.push(`let enemy = ${pattern.includes("InkRetreat")?"data.moving":"data.fixed[0]"}.col`,
      "let x = reel_column(enemy) ?? return false")
    if(rule.includes("R: Separate")) lines.push("if gun == enemy { return false }")
    else {
      const [,lt,eq,gt]=rule.match(/R: Pick<(\w+),(\w+),(\w+),M>/)??[]
      assert(lt && lt===gt && rule.includes("M: Erasure"))
      for(const name of [lt,eq])assert(src.includes(`impl Erasure for ${name} {}`))
      lines.push(`let m = if gun == enemy { "${eq}" } else { "${lt}" }`)
    }
  }
  if(pattern.includes("Row<Y,")){
    assert(rule.includes("Y: ShotRow")||rule.includes("Y: Trail<T>"))
    lines.push("let y = reel_row(data.fixed[0].row) ?? return false")
  }
  if(rule.includes("Y: Trail<T>"))lines.push("let t = reel_trail(data.fixed[0].row) ?? return false")
  else {
    assert(rule.includes("T: FullTrail"))
    lines.push(`let t = "${full}"`)
  }
  for(const [name,field] of [["N","points"],["W","completed"],["B","bonus"]]){
    if(new RegExp(`\\b${name}\\b`).test(pattern)){
      assert(rule.includes(`${name}: ReelNumber`))
      lines.push(`let ${name.toLowerCase()} = wire_nat(data.${field})`)
    }
  }
  const template=pattern.replace(/\b[GXTYMNWB]\b/g,v=>"${"+v.toLowerCase()+"}")
  lines.push(`raw == "Reel<${template}"`)
  return `impl ReelShape for Wire${kind} {
    fn accepts(_key:Panel<Wire${kind}>,raw:str,data:ReelData) -> bool {
        ${lines.join("\n        ")}
    }
}`
}
function lookup(name,items,start){
  return `priv fn ${name}(n:u64) -> Option<str> {
    match n {
${items.map((v,i)=>{assert(v);return `        ${start+i} => .Some("${v}")`}).join("\n")}
        _ => .None
    }
}`
}
const modes=[]
for(const rule of films){
  const reel=rule.match(/^impl<F: Signals<A> \+ (Plays\w+),.* FilmSignals<(?:Z|\(V,R\)),F,A> for Reel<(\w+),/)
  if(reel){
    const [,kind,sound]=reel
    const ending=rule.includes("Flash<Award<N,SetColor25,Celebrate<Explosion13,W,B>>,")?"Flash<SetColor25,Celebrate<Explosion13>>":
      rule.includes("Flash<Award<N,SetColor25,Explosion13>,")?"Flash<SetColor25,Explosion13>":
      rule.includes("ErasePair<M>")?"ErasePair":rule.endsWith(",Stop> {}")?"Stop":null
    assert(ending && !reels.has(kind),rule)
    reels.set(kind,`${sound}:${ending}`)
    shapes.push(shape(rule,kind))
    continue
  }
  const shared=rule.match(/^impl<F: Signals<Effects<P,S,C>>,P,S,C: (\w+)Clock> FilmSignals<C,F,Effects<P,S,C>> for (Still<\w+>) \{\}$/)
  if(shared){
    const allowed=clocks(shared[1])
    assert(allowed.length>0)
    for(const c of allowed)modes.push([shared[2],c,c])
  }else{
    const [,base,next,mode]=rule.match(/^impl<F: Signals<Effects<P,S,(\w+)>>,P,S> FilmSignals<\1,F,Effects<P,S,(\w+)>> for (Still<\w+>) \{\}$/)??[]
    assert(mode,rule)
    modes.push([mode,base,next])
  }
}
assert.equal(reels.size,5)
assert.equal(new Set(reels.values()).size,reels.size)
const payloads=[...reels].map(([kind,key])=>{
  const [sound,tail]=key.split(":")
  const shape=tail.replace(/\w+/g,n=>`Wire${n}`)
  return {kind,key,type:`PayloadKey<Wire${sound},${shape}>`}
})
const pairs=[...src.matchAll(/impl<B> (Plays\w+) for Frame<B,(\w+)> \{\}/g)]
for(const [,kind] of pairs)assert(reels.has(kind))
const names=new Set(),impls=[],arms=[],events=new Set()
function wire(name){ names.add(name);return `Wire${name}` }
for(const row of rows){
  const [,page,sound,clock,event]=row.match(/^impl<B> Signals<Effects<(\w+),(\w+),(\w+)>> for Frame<B,(\w+)> \{\}$/)??[]
  assert(event&&!events.has(event),row)
  assert.equal(page,event===terminal?"Final":"Continue",`Save and Signals disagree for ${event}`)
  events.add(event)
  const valid=modes.filter(([,base])=>base===clock)
  for(const [,kind,e] of pairs)if(e===event)valid.push([kind,clock,clock])
  assert(valid.length>0,row)
  for(const [mode,,end] of [["Base",clock,clock],...valid]){
    const key=`SignalKey<${wire(event)},${wire(mode.replace(/[<>]/g,""))}>`
    impls.push(`impl Settlement<${wire(page)},${wire(sound)},${wire(end)}> for ${key} {}`)
    arms.push(`        "${mode}:${event}:Effects<${page},${sound},${end}>" => settle(${key} {},mut snap)`)
  }
}
assert.equal(events.size,(src.match(/ Signals<Effects<\w+,\w+,\w+>> for Frame</g)??[]).length)
assert.deepEqual([...events].sort(),[...active,terminal].sort())
const text=`namespace stellar;

// Generated by tools/signals.js from the typed game, engine, forecast, film and raster rules.
${await ammoWitness()}
priv fn running_event(text:str) -> Option<str> {
    match text {
${active.map(e=>`        "${e}" => .Some("${e}")`).join("\n")}
        _ => .None
    }
}
priv fn terminal_event() -> str { "${terminal}" }

${payloads.map(({kind,type})=>`impl PayloadRule<Wire${kind}> for ${type} {}`).join("\n")}

${lookup("reel_column",columns,0)}
${lookup("reel_row",heights,1)}
${lookup("reel_trail",heights.map(y=>trails.get(y)),1)}

${shapes.join("\n")}

priv fn expand_payload(raw:str,data:ReelData) -> Option<DecodedReel> {
    match data.args[0] {
${[...new Set(payloads.map(p=>p.key.split(":")[0]))].map(sound=>{
  const candidates=payloads.filter(p=>p.key.startsWith(sound+":"))
  return `        "${sound}" => {\n${candidates.map(({type})=>`            if expand_as(${type} {},raw,data) is .Some(reel) { return .Some(reel) }`).join("\n")}\n            .None\n        }`
}).join("\n")}
        _ => .None
    }
}

${[...names].map(n=>`@derive(Copy) priv struct Wire${n} {}`).join("\n")}

${await rasterWitnesses(active,terminal)}

${[...reels.keys()].map(kind=>`impl ReelName for Wire${kind} { fn name(_k:Panel<Wire${kind}>) -> str { "${kind}" } }`).join("\n")}

${impls.join("\n")}

priv fn decode_signal(mode:str,effects:str,mut snap:Snapshot) -> bool {
    let key = "$mode:\${snap.event}:$effects"
    match key {
${arms.join("\n")}
        _ => return false
    }
    true
}
`
const path=new URL("../src/signal_program.blood",import.meta.url)
if(process.argv.includes("--check"))assert.equal(await Bun.file(path).text(),text,"Stale signal decoder")
else await Bun.write(path,text)
console.log(`${events.size} events, ${arms.length} signal witnesses`)
