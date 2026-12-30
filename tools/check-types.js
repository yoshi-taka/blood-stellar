// Ask Blood for the entire next state first, then check it against a
// separately stated expectation. No expected type is supplied to infer().
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir, homedir } from "node:os"
import { join } from "node:path"
import { reels as shapeCases } from "./reel-cases.js"

const dir = mkdtempSync(join(tmpdir(),"stellar-types-"))
const blood = process.env.BLOOD_BIN ?? Bun.which("blood") ?? join(homedir(),".blood/bin/blood")
const nat = n => n === 0 ? "Z" : `${n%2 ? "Odd" : "Even"}<${nat(Math.floor(n/2))}>`
const board = values => `Board<${values.map(nat).join(",")}>`
const bits = n => Array.from({length:24},(_,i)=>`RBit<RB${(n>>>i)&1},`).join("")+"REnd"+">".repeat(24)
const cases = []
// gun, enemy x/y, shots, hits, quota, humans, wave, score
const base = [15,15,0,0,0,9,10,1,0]
function example(before,move,trigger,roll,event,after,spawn=13,quota=9) {
  const seed = `Fixture<${nat(roll)},${nat(spawn)},${nat(quota)}>`
  const start = `Running<Frame<${board(before)},Walk>,${seed}>`
  cases.push({expr:`advance(Tag<${start}> {},Tag<${move}> {},Tag<${trigger}> {})`,event,after,seed,start,move,trigger,before})
}
for (let y=0;y<20;y++) {
  example([15,16,y,0,0,9,10,1,0],"Right","Fire",25,"Hit",[16,13,0,1,1,9,10,1,290-10*y])
}
example(base,"Left","Wait",20,"Walk",[14,14,1,0,0,9,10,1,0])
example([15,28,20,0,0,9,10,1,0],"Stay","Wait",25,"Lost",[15,29,0,0,0,9,9,1,0])
example([15,29,20,0,0,9,9,1,0],"Stay","Wait",25,"Lost",[15,30,0,0,0,9,8,1,0])
example(base,"Left","Fire",30,"Miss",[14,16,1,1,0,9,10,1,0])
example([11,12,0,0,0,9,10,1,0],"Left","Wait",0,"Walk",[11,12,1,0,0,9,10,1,0])
example([28,28,0,0,0,9,10,1,0],"Right","Wait",50,"Walk",[28,27,1,0,0,9,10,1,0])
example([15,27,20,0,0,9,10,1,0],"Stay","Fire",25,"Lost",[15,14,0,0,0,9,9,1,0])
example([15,15,20,74,8,9,1,3,850],"Stay","Fire",25,"Over",[15,15,1,74,8,9,0,3,850])
example([15,16,19,74,8,9,10,1,850],"Stay","Fire",25,"Over",[15,16,20,75,8,9,10,1,850])
example([15,15,19,73,8,9,10,1,850],"Stay","Fire",25,"Clear",[15,13,0,0,0,14,11,2,1850],0,14)
example([15,15,0,74,7,9,10,1,0],"Stay","Fire",25,"Over",[15,15,1,75,8,9,10,1,290])
example([15,15,0,74,8,9,10,3,0],"Stay","Fire",25,"Clear",[15,28,0,0,0,9,11,4,2990],32,0)

const expected = ({event,after,seed}) => event === "Over"
  ? `Tag<Finished<${board(after)}>>`
  : `Tag<Running<Frame<${board(after)},${event}>,${seed}>>`
const effects = {Walk:"Continue,StepSound,Pulse",Miss:"Continue,Silence,AfterShot",
  Hit:"Continue,Silence,AfterHit",Lost:"Continue,Silence,AfterEscape",
  Clear:"Continue,Silence,Intermission",Over:"Final,EndSound,Halt"}
function check(items,extra="") {
  const text = items.map((c,i) =>
    `    let actual${i} = ${c.expr}
    let _pixels${i} = raster(screen(actual${i}))
    let result${i} = output(actual${i})
    let movie${i} = film(prepare(Tag<${c.start}> {}),Tag<${c.move}> {},Tag<${c.trigger}> {})
    let eval${i} = evaluate(Input<Tag<${c.start}>,${c.move},${c.trigger}> {})
    agree(movie${i},eval${i},result${i})
    let _filmSignals${i}: Tag<Effects<${c.event==="Walk"&&c.move!=="Stay"?"Continue,StepSound,Steered":effects[c.event]}>> = film_signals(movie${i})
    let _signals${i}: Tag<Effects<${effects[c.event]}>> = signals(result${i})
    let _expected${i}: ${expected(c)} = actual${i}`).join("\n")
  writeFileSync(join(dir,"main.blood"),`namespace arcade;
@derive(Copy) pub struct Fixture<R,X,Q> {}
@derive(Copy) pub struct BonusSound {}
impl<R,X,Q> Initialize<Fixture<R,X,Q>> for Fixture<R,X,Q> {}
impl<R,X,Q> Roll<Z,R,X,Q,Fixture<R,X,Q>> for Fixture<R,X,Q> {}
priv fn ended<B>(_before:Tag<Finished<B>>,_after:Tag<Finished<B>>) {}
priv fn signals<S,P,A>(_out:Output<S,P,A>) -> Tag<A> { Tag<A> {} }
priv fn base_witness<F:Signals<A>,A>(_frame:Tag<F>) -> Tag<A> { Tag<A> {} }
priv fn visible_raster<S:Visible<F>,F:Rasterize<V,P>,V,P>(_state:Tag<S>,_pixels:Tag<P>) {}
priv fn claim<S,D,M,N,O,O2>(_state:Tag<S>,_direction:Tag<D>,_film:Film<M,O>,_other:Film<N,O2>) -> Verify<Input<Tag<S>,D,Fire>,Film<N,O>> { Verify<Input<Tag<S>,D,Fire>,Film<N,O>> {} }
priv fn motion_witness<M:FilmSignals<C,F,A>,C,F,A>(_motion:Tag<M>,_frame:Tag<F>) -> Tag<A> { Tag<A> {} }
priv fn reel_of<M,O>(_film:Film<M,O>) -> Tag<M> { Tag<M> {} }
priv fn truncated<R,X,Y,T,E,O>(_film:Film<Reel<R,X,Y,T,E>,O>) -> Tag<Reel<R,X,Y,Stop,E>> { Tag<Reel<R,X,Y,Stop,E>> {} }
priv fn wrong_ink<R,X,Y,T,E,O>(_film:Film<Reel<R,X,Px<Y,InkBeam>,T,E>,O>) -> Tag<Reel<R,X,Px<Y,InkRetreat>,T,E>> { Tag<Reel<R,X,Px<Y,InkRetreat>,T,E>> {} }
priv fn wrong_erase<R,X,Y,T,E,O>(_film:Film<Reel<R,X,Y,T,E>,O>) -> Tag<Reel<R,X,Y,T,ErasePair<Stop>>> { Tag<Reel<R,X,Y,T,ErasePair<Stop>>> {} }
priv fn film_signals<M,S,P,A>(_f:Film<M,Output<S,P,A>>) -> Tag<A> { Tag<A> {} }
priv fn agree<M,S,P,A,B>(_f:Film<M,Output<S,P,A>>,_e:Tag<Film<M,Output<S,P,A>>>,_out:Output<S,P,B>) {}
priv fn stack<C,F,P,R,E,O>(_film:Film<Reel<C,F,P,R,E>,O>) -> Tag<R> { Tag<R> {} }
priv fn card<C,F,P,R,N,W,B,A,O>(_film:Film<Reel<C,F,P,R,Flash<Award<N,SetColor25,Celebrate<Explosion13,W,B>>,A>>,O>) -> Tag<Celebrate<Explosion13,W,B>> { Tag<Celebrate<Explosion13,W,B>> {} }
priv fn step<W: RStep<N>,N>(_w:Tag<W>) -> Tag<N> { Tag<N> {} }
priv fn roll<S: Roll<V,D,X,Q,N>,V,D,X,Q,N>(_s:Tag<S>) -> Tag<(D,X,Q,N)> { Tag<(D,X,Q,N)> {} }
pub fn main() {
${text}
${extra}
}
`)
  return Bun.spawnSync([blood,"check","--all-errors","--db",join(dir,"db")],{cwd:dir})
}
try {
  for (const f of ["package.blood","numbers.blood","engine.blood","game.blood","random.blood","raster.blood","forecast.blood","film.blood"])
    await Bun.write(join(dir,f),Bun.file(join(import.meta.dir,"..","typed",f)))
  // Each lane visits every byte, in different orders. Invert one LFSR
  // step to exercise the actual Roll binding including the next seed.
  for(let base=0;base<256;base+=32){
    const probes=[]
    for(let n=base;n<base+32;n++){
      const a=n,b=255-n,c=(n+73)%256
      const next=a+(b<<8)+(c<<16)
      const bit=next>>>23
      const prior=((next^(bit?0xe10000:0))<<1)|bit
      const expected=[a*51,b*33,c*15].map(x=>nat(Math.floor(x/256)))
      probes.push(`    let r${n} = roll(Tag<Seed<${bits(prior)}>> {})`,
        `    let _ok${n}: Tag<(${expected},Seed<${bits(next)}>)> = r${n}`)
    }
    const run=check([],probes.join("\n"))
    if(run.exitCode!==0)throw Error(run.stderr.toString().slice(0,1000))
  }
  console.log("Stock Roll matched every byte in all three lanes and 256 next seeds")
  // Same synthetic domain as the native projection test. Infer the
  // complete raster before checking any annotation. No decoder imports.
  const views=[]
  for(const [event,inks] of Object.entries({
    Walk:["Spawn","Enemy"],Hit:["Spawn","Enemy"],Clear:["Spawn","Enemy"],
    Lost:["Spawn","Retreat"],Miss:["Enemy","Enemy"],Over:[]
  }))for(const y of [0,1,2])for(const x of [8,9,28,29,30]){
    if(inks.length&&(x===8||x===30&&["Hit","Clear"].includes(event)))continue
    const frame=`Frame<${board([10,x,y,0,0,10,10,1,0])},${event}>`
    const gun="RowCons<Row<GunRow,Px<Odd<Z>,InkGun>>,NoRows>"
    const rows=inks.length?`RowCons<Row<${nat(y)},Px<${nat(Math.min(x,29)-9)},Ink${inks[Number(y>0)]}>>,${gun}>`:gun
    const i=views.length
    views.push(`    let view${i} = raster(Tag<${frame}> {})
    let _rows${i}: Tag<Raster<${rows}>> = view${i}`)
  }
  const projected=check([],views.join("\n"))
  if(projected.exitCode!==0)throw Error(projected.stderr.toString().slice(0,1200))
  console.log(`${views.length} independently annotated Rasterize results matched stock inference`)
  // Play from an actual initial state, threading the inferred board from
  // each turn directly into the next. No intermediate board is supplied.
  const seed = `Fixture<${nat(25)},${nat(15)},Z>`
  let history = `Start<${seed}>`
  for (let i=1;i<=9;i++) history=`Press<${history},Stay,Fire>`
  const wave = [`    let f9 = infer(Tag<${history}> {})`,
    `    let _right_edge: Tag<Raster<RowCons<Row<Z,Px<${nat(20)},InkSpawn>>,RowCons<Row<GunRow,Px<${nat(6)},InkGun>>,NoRows>>>> = _pixels22`,
    `    let _clear: ${expected({event:"Clear",after:[15,15,0,0,0,9,11,2,3510],seed})} = f9`,
    `    let stopped = advance(actual${cases.length-2},Tag<Right> {},Tag<Fire> {})`,
    `    let _same: ${expected(cases.at(-2))} = stopped`]
  for (let i=0;i<20;i++) {
    let rows="Stop"
    for(let r=20;r>=i+1;r--)rows=`At<${nat(r)},${rows}>`
    wave.push(`    let _trail${i}: Tag<${rows}> = stack(movie${i})`)
  }
  for (const x of [0x9e3779,0xffffff,...Array.from({length:24},(_,i)=>1<<i)]) {
    const next = (x>>>1)^((x&1)?0xe10000:0)
    wave.push(`    let word${x} = step(Tag<${bits(x)}> {})`,
      `    let _check${x}: Tag<${bits(next)}> = word${x}`)
  }
  const card=(i,w,b)=>`    let _card${i}: Tag<Celebrate<Explosion13,${nat(w)},${nat(b)}>> = card(movie${i})`
  wave.push(card(cases.length-3,1,900),card(cases.length-1,3,2700))
  // Preserve the complete motion inferred from a real turn. Vary only the
  // frame event when testing FilmSignals, independently of Resolve.
  const reels={PlaysHit:0,PlaysMiss:23,PlaysClear:29,PlaysLoss:21,PlaysLast:27}
  const allowed={PlaysHit:["Hit","Over"],PlaysMiss:["Miss","Over"],PlaysClear:["Clear"],PlaysLoss:["Lost"],PlaysLast:["Over"]}
  const decoder=await Bun.file(join(import.meta.dir,"..","src","signal_program.blood")).text()
  const witnesses=[...decoder.matchAll(/"([^":]+):(\w+):(Effects<[^>]+>)" => settle/g)]
  if(witnesses.length!==16)throw Error(`Unexpected decoder size: ${witnesses.length}`)
  for(const [i,[,mode,event,signature]] of witnesses.entries()){
    const frame=`Tag<Frame<Z,${event}>> {}`
    const motion=mode in reels?`reel_of(movie${reels[mode]})`:`Tag<${mode}> {}`
    const expr=mode==="Base"?`base_witness(${frame})`:`motion_witness(${motion},${frame})`
    wave.push(`    let wire${i} = ${expr}`,`    let _verified${i}: Tag<${signature}> = wire${i}`)
  }
  const result = check(cases,wave.join("\n"))
  if (result.exitCode !== 0) throw Error(result.stderr.toString().slice(0,3000))
  console.log(`${witnesses.length} native signal signatures matched stock inference`)
  const swap=`    let origin = infer(Tag<Start<Origin>> {})
    let left = advance(origin,Tag<Left> {},Tag<Wait> {})
    let right = advance(origin,Tag<Right> {},Tag<Wait> {})
    let view = raster(screen(left))
    visible_raster(left,view)`
  const same=check([],swap)
  if(same.exitCode!==0)throw Error(same.stderr.toString().slice(0,900))
  const swapped=check([],swap.replace("visible_raster(left,view)","visible_raster(right,view)"))
  const reason=swapped.stderr.toString()
  if(swapped.exitCode!==1 || !reason.includes("visible_raster(right,view)") ||
     !/rejected (trait_impl|type_mismatch|type_argument|trait_bound)/.test(reason))
    throw Error(`Expected a swapped raster rejection: ${reason.slice(0,900)}`)
  console.log("Visible + Rasterize accepted the original board and rejected the swapped raster")
  for(const donor of ["stationary","moving"]){
    const probe=check([],`    let start = infer(Tag<Start<Origin>> {})
    let stationary = film(prepare(start),Tag<Stay> {},Tag<Fire> {})
    let moving = film(prepare(start),Tag<Right> {},Tag<Fire> {})
    let _verified: Tag<Verified> = evaluate(claim(start,Tag<Stay> {},stationary,${donor}))`)
    const diagnostic=probe.stderr.toString()
    if(donor==="stationary"?probe.exitCode!==0:probe.exitCode!==1||!diagnostic.includes("_verified")||!/rejected (trait_impl|type_mismatch|type_argument|trait_bound)/.test(diagnostic))
      throw Error(`Unexpected Verify result for ${donor}: ${diagnostic.slice(0,900)}`)
  }
  console.log("Verify accepted the original miss and rejected another miss's reel")
  for(const [name,event,valid,term] of shapeCases){
    const r=check([],`    let _shape = motion_witness(Tag<${term}> {},Tag<Frame<Z,${event}>> {})`)
    const msg=r.stderr.toString()
    if(valid?r.exitCode!==0:r.exitCode!==1 || !msg.includes("_shape") || !/rejected (trait_impl|type_mismatch|type_argument)/.test(msg))
      throw Error(`Unexpected shape result ${name}: ${msg.slice(0,900)}`)
  }
  console.log(`${shapeCases.length} reel shape probes matched stock Blood`)
  for(const [mode,i] of Object.entries(reels)){
    const invalid=Object.keys(effects).filter(e=>!allowed[mode].includes(e))
    for(const e of invalid){
      const rejected=check([cases[i]],`    let _bad${e} = motion_witness(reel_of(movie0),Tag<Frame<Z,${e}>> {})`)
      const msg=rejected.stderr.toString()
      if(rejected.exitCode!==1 || !msg.includes("rejected trait_impl") || !msg.includes(`arcade.${mode}`) || !msg.includes(`_bad${e} `))
        throw Error(`Expected ${mode} rejection for ${e}: ${msg.slice(0,1400)}`)
    }
    console.log(`${mode} rejected ${invalid.join(", ")}`)
  }
  for(const [mode,edit] of [["PlaysMiss","truncated"],["PlaysHit","truncated"],["PlaysHit","wrong_ink"],["PlaysLoss","wrong_erase"]]){
    const event=allowed[mode][0]
    const r=check([cases[reels[mode]]],`    let _malformed = motion_witness(${edit}(movie0),Tag<Frame<Z,${event}>> {})`)
    const msg=r.stderr.toString()
    if(r.exitCode!==1 || !msg.includes("_malformed") || !/rejected (trait_impl|type_mismatch|type_argument)/.test(msg))
      throw Error(`Expected ${mode} ${edit} rejection: ${msg.slice(0,700)}`)
    console.log(`${mode} rejected ${edit}`)
  }
  const clear = cases.at(-1)
  for(const [sample,wrong] of [
    [cases[20],"Continue,StepSound,Pulse"],
    [cases[0],"Continue,Silence,AfterShot"],
    [clear,"Continue,BonusSound,Intermission"],
    [cases.at(-2),"Continue,EndSound,Halt"],
    [cases.at(-2),"Final,EndSound,Pulse"],
    [cases.at(-2),"Final,StepSound,Halt"],
    [cases[21],"Final,Silence,AfterEscape"]
  ]){
    const r=check([sample],`    let _invalid: Tag<Effects<${wrong}>> = film_signals(movie0)`)
    const msg=r.stderr.toString()
    if(r.exitCode!==1 || !msg.includes("type_mismatch") || !msg.includes("_invalid"))
      throw Error(`Expected rejection of ${sample.event}:${wrong}: ${msg.slice(0,800)}`)
    console.log(`rejected ${sample.event}:${wrong}`)
  }
  const wrongBonus=check([clear],card(0,3,2699))
  if(!wrongBonus.exitCode || !wrongBonus.stderr.toString().includes("type_mismatch"))
    throw Error(`Expected wrong wave bonus rejection: ${wrongBonus.stderr}`)
  for (const wrong of [{...clear,event:"Over"},{...clear,after:clear.after.with(-1,2989)}]) {
    const r = check([wrong])
    if (!r.exitCode || !r.stderr.toString().includes("type_mismatch"))
      throw Error(`Expected a type mismatch: ${r.stderr}`)
  }
  // Real type-level generator, no supplied boards or rolls. Ten breaches
  // end the game. A shot after that must leave the entire type unchanged.
  const run = ["    let s0 = infer(Tag<Start<Origin>> {})"]
  for (let i=1;i<=210;i++) run.push(`    let s${i} = advance(s${i-1},Tag<Stay> {},Tag<Wait> {})`)
  run.push("    let after = advance(s210,Tag<Left> {},Tag<Fire> {})",
    "    ended(s210,after)")
  const long = check([],run.join("\n"))
  if (long.exitCode !== 0) throw Error(long.stderr.toString().slice(0,1500))
  const pixels = `Tag<Raster<RowCons<Row<Z,Px<${nat(4)},InkSpawn>>,RowCons<Row<GunRow,Px<${nat(5)},InkGun>>,NoRows>>>>`
  const opening = `let shot = infer(Tag<Press<Start<Origin>,Left,Fire>> {})
    let view = raster(screen(shot))
    let _target: ${pixels} = view`
  const good = check([],opening)
  if (good.exitCode) throw Error(good.stderr.toString())
  const bad = check([],opening.replace("InkSpawn","InkBeam"))
  if (!bad.exitCode || !bad.stderr.toString().includes("type_mismatch"))
    throw Error(`Expected incorrect pixel rejection: ${bad.stderr}`)
  const wrongSound = check([],opening+`\n    let result = output(shot)
    let _wrong: Tag<Effects<Continue,Laser,AfterHit>> = signals(result)`)
  if (!wrongSound.exitCode || !wrongSound.stderr.toString().includes("type_mismatch"))
    throw Error(`Expected incorrect cue rejection: ${wrongSound.stderr}`)
  console.log(`${cases.length} states and effects, 26 register steps, one full wave and a 211-key replay matched; wrong outcome, score, bonus, pixel and sound rejected.`)
} finally {
  rmSync(dir,{recursive:true,force:true})
}
