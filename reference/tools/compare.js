// Compare the Blood rules with the Atari BASIC file, without executing
// untrusted native code. Only the arithmetic and IF subset below is needed.
import { createHash } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir, homedir } from "node:os"
import { join } from "node:path"

const file = process.argv[2]
const b = file ? await Bun.file(file).bytes() :
  new Uint8Array(await (await fetch("https://www.atarimagazines.com/software/83-02/STELLAR.BAS")).arrayBuffer())
if (createHash("sha256").update(b).digest("hex") !== "5987b327eaa883571f438be95e19e5949852bb9f32666df8e4d2fc7a96e6845c")
  throw Error("Expected the ANTIC STELLAR.BAS file")
const word = i => b[i]+256*b[i+1]
const offset = 14-word(2)
const lines = new Map()
for (let p=offset+word(8);p<offset+word(10);p+=b[p+2]) {
  const statements = []
  for (let i=p+3;i<p+b[p+2];i=p+b[i])
    statements.push(b.slice(i+1,p+b[i]))
  lines.set(word(p),statements)
}

// Variables indexed by Atari variable-number token. RND is supplied by the
// caller so every possible integer roll is exercised exactly once per state.
const ops = new Map([
  [0x2a,[1,(a,b)=>a&&b]], [0x1d,[2,(a,b)=>a<=b]], [0x1f,[2,(a,b)=>a>=b]],
  [0x20,[2,(a,b)=>a<b]], [0x21,[2,(a,b)=>a>b]], [0x22,[2,(a,b)=>a===b]],
  [0x25,[3,(a,b)=>a+b]], [0x26,[3,(a,b)=>a-b]], [0x24,[4,(a,b)=>a*b]]
])
function run(numbers,vars,rnd=0) {
  for(const n of numbers) for(const s of lines.get(n)) {
    if (s[0]!==7 && s[0]!==54) continue // skip display, sound and loop setup
    let i=1
    function atom(){
      const t=s[i++]
      if(t>=128 && t in vars) return vars[t]
      if(t===14) {
        const power=s[i++]
        let m=0
        for(let k=0;k<5;k++){const d=s[i++];m=m*100+(d>>4)*10+(d&15)}
        return Math.round(m*100**(power-68))
      }
      if(t===0x2b || t===0x50 || t===0x48) {
        if(t!==0x2b && s[i++]!==0x3a) throw Error("bad call")
        const a=expr()
        if(s[i++]!==0x2c) throw Error("bad parentheses")
        return t===0x50?Math.floor(a):t===0x48?rnd:a
      }
      throw Error(`unsupported atom ${t} in ${n}`)
    }
    function expr(min=0){
      let value=atom()
      while(ops.has(s[i]) && ops.get(s[i])[0]>=min){
        const [prec,op]=ops.get(s[i++])
        value=op(value,expr(prec+1))
      }
      return value
    }
    if(s[0]===7){if(!expr()) break}
    else {
      const dest=s[i++]
      if(s[i++]!==0x2d) throw Error("bad assignment")
      vars[dest]=expr()
    }
    if(i!==s.length-1) throw Error(`unconsumed expression at ${n}`)
  }
  return vars
}
const seq=(count,fn)=>Array.from({length:count},(_,i)=>fn(i))
const starts=seq(33,i=>run([140,150,160],{},(i+.5)/33)[131])
const zig=seq(18*51,i=>run([174,177,179],{131:12+Math.floor(i/51)},(i%51+.5)/51)[131])
const gun=seq(18*3,i=>run([185,186,187,188],{129:[11,15,7][i%3],130:11+Math.floor(i/3)})[130])
const points=seq(20,i=>run([400],{128:20-i})[141])
const bonus=run([620,625],{135:0,136:3,137:9,144:10})
const bytes=values=>values.map(v=>String.fromCharCode(54+v)).join("")
const test=`namespace stellar;
test "ANTIC v1n6 numeric token comparison" {
    let g = game(1)
    for i in 0u64..33u64 { assert spawn_x(i) == "${bytes(starts)}".byte(i).to_u64()-54 }
    for i in 0u64..918u64 { assert drift(12+i/51,i%51) == "${bytes(zig)}".byte(i).to_u64()-54 }
    for i in 0u64..54u64 {
        let keys = Controls { left: i%3 == 0, right: i%3 == 2 }
        assert steer(11+i/3,keys) == "${bytes(gun)}".byte(i).to_u64()-54
    }
    let p: Vec<u64> = [${points}]
    for i in 0u64..20u64 { assert g.awards[i] == p[i] }
    g.phase = .Flash; g.delay = 0; g.wave = 3; g.hits = 9
    let _ = tick(mut g,Controls {})
    assert g.score == ${bonus[135]} && g.humans == ${bonus[144]}
}`
const dir=mkdtempSync(join(tmpdir(),"stellar-oracle-"))
try {
  for (const f of ["game.blood", "rules.blood"]) {
    await Bun.write(join(dir, f), Bun.file(join(import.meta.dir, "..", "src", f)))
  }
  await Bun.write(join(dir,"package.blood"),'Package { name: "stellar" }')
  await Bun.write(join(dir,"basic_tests.blood"),test)
  const cmd=Bun.which("blood") || join(homedir(),".blood/bin/blood")
  const r=Bun.spawnSync([cmd,"test","basic_tests.blood","--db","db"],{cwd:dir,stdout:"inherit",stderr:"inherit"})
  process.exitCode=r.exitCode??1
} finally {rmSync(dir,{recursive:true,force:true})}
