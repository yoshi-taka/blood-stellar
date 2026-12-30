// Run the long differential suite in a disposable copy of the game package.
import { copyFileSync, cpSync, existsSync, mkdtempSync, rmSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import calibration from "./timing/shots.json"
import impact from "./timing/impact.json"
import loss from "./timing/loss.json"
import retreat from "./timing/return.json"
import { reels } from "./reel-cases.js"

const root = resolve(import.meta.dir, "..")
const suffix = process.platform === "win32" ? ".exe" : ""
const installed = join(homedir(), ".blood", "toolchains", "v0.0.26", `blood${suffix}`)
const selected = process.env.BLOOD_BIN ?? (existsSync(installed) ? installed : Bun.which("blood"))
const blood = selected && (Bun.which(selected) ?? resolve(selected))
const driverName = `blood-direct${suffix}`
const driver = join(root, driverName)

for (const exe of [blood, driver]) {
  if (!exe || !existsSync(exe)) {
    throw new Error("The differential suite requires Blood 0.0.26 and a built ./blood-direct")
  }
  const version = Bun.spawnSync([exe, "--version"], { cwd: root })
  if (version.exitCode !== 0 || !version.stdout.toString().startsWith("blood 0.0.26 ")) {
    throw new Error(`${exe} must report Blood 0.0.26`)
  }
  console.log(version.stdout.toString().trim())
}

const dir = mkdtempSync(join(tmpdir(), "stellar-differential-"))
try {
  for (const name of ["package.blood", "package.lock", driverName]) {
    copyFileSync(join(root, name), join(dir, name))
  }
  for (const name of ["src", "typed"]) {
    cpSync(join(root, name), join(dir, name), { recursive: true })
  }
  copyFileSync(join(import.meta.dir, "differential", "differential_tests.blood"),
    join(dir, "src", "differential_tests.blood"))
  // Independent absolute deadlines from the emulator fixture, using BigInt.
  const ns=c=>BigInt(c)*10000000000000n/599227n/29868n
  const sample=c=>ns(c)*22050n/1000000000n
  const arms=calibration.paths.map(({checks,end},height)=>
    `        ${height} => [${[...checks,end].map(ns).join(",")}]`).join("\n")
  await Bun.write(join(dir,"src","expected_shots.blood"),`namespace stellar;
priv fn verify_clock_and_typefaces() {
${[0,1,29867,29868,29869,475310,513898,535352,758423,784100,831312,3994474,4032612].map(c=>`    assert drop_ns(${c}) == ${ns(c)}`).join("\n")}
${[1,100,227,249,1150,4870,5750,175900].map(t=>`    assert ntsc(${t}) == ${BigInt(t)*100000000000n/599227n}`).join("\n")}
${[["title_masks(WaveHeading {})","ATTACK WAVE "],["completed_masks(WaveCompleted {})","COMPLETED"],["bonus_masks(CardBonusArt {})","BONUS "],["human_masks(CardHumanArt {})","FREE HUMAN"],["digit_masks(DecimalFont {})","0123456789"]].map(([call,s])=>`    assert ${call} == [${[...s].map(c=>c===" "?"0u64":`Glyph.mask(ArtTag<${/[0-9]/.test(c)?"D":"Wave"}${c}> {})`).join(",")}]`).join("\n")}
    for n in 1u64..33u64 {
        let (x,size,stride) = line_metrics(CardFont {},n)
        let width = n.to_f32()*6.0-1.0
        let expected = if width*4.0 <= 464.0 { 4.0 } else { 464.0/width }
        assert size == expected && stride == 6.0 && x == (504.0-width*expected)*0.5
    }
}
priv fn verify_reel_shapes(dir:str) needs { std.sys.Fs } {
    let grammar = Grammar {}
    for file in rule_files() {
        let src = std.sys.Fs.read_text(std.path.join(dir,file)) ?? { assert false; return }
        assert parse_clauses(mut grammar,src)
    }
    assert parse_clauses(mut grammar,"impl<M: FilmSignals<C,F,A>,C,F,A> Evaluate<C,A> for Probe<M,F> {}\\n")
    let rules = compile_rules(grammar) ?? { assert false; return }
${reels.map(([,event,valid,term],i)=>`    let raw${i} = "${term}"
    assert (evaluate_type(rules,"Probe<$raw${i},Frame<Z,${event}>>") is .Some(_)) == ${valid}
    assert (decode_motion(raw${i}) is .Some(_)) == ${valid}`).join("\n")}
}
priv fn verify_loss_audio() {
    let .Pokey(normal) = sfx_description(.Lost) else { assert false; return }
    let .Pokey(last) = sfx_description(.LastDrop) else { assert false; return }
    let prefix:Vec<u64> = [${[...retreat.rows.map(r=>r[5]),retreat.end].map(sample).join(",")}]
    let ends:Vec<u64> = [${[...loss.writes,loss.end].map(sample).join(",")}]
    assert prefix.len() == 22 && ends.len() == 202
    assert normal.len() == 224 && last.len() == prefix.len()
    for i in 0..prefix.len() {
        assert normal[i].end_sample == prefix[i] && last[i].end_sample == prefix[i]
        assert normal[i].a == last[i].a && normal[i].b == last[i].b
    }
    for i in 0..ends.len() {
        let stage = normal[prefix.len()+i]
        assert stage.end_sample == ends[i] && stage.b == PokeyRegisters {}
        if i == 0 { assert stage.a == PokeyRegisters {} }
        else { assert stage.a == PokeyRegisters { divider:9+i,distortion:14,volume:8 } }
    }
}
priv fn verify_impact(offset:u64,movie:Vec<Exposure>) {
    let ends:Vec<u64> = [${[impact.score,...impact.colors,impact.blast,...impact.pairs.slice(1).map(p=>p[0]),impact.end].map(ns).join(",")}]
    let elapsed = 0u64
    for i in 0..ends.len() {
        elapsed += movie[offset+i].span
        assert elapsed == ends[i]
    }
}
priv fn verify_beam(height:u64, movie:Vec<Exposure>) {
    let bounds:Vec<u64> = match height {
${arms}
        _ => { assert false; return }
    }
    let elapsed = 0u64
    for i in 0..bounds.len() {
        elapsed += movie[i].span
        assert elapsed == bounds[i] && movie[i].beam == i+1
        if i == 1 { assert movie[i].play == Playback.Present(.Fire) } else { assert movie[i].play is .Fold }
        if i > 0 { assert movie[i].pixels[2].row == 21-i && movie[i].pixels[2].ink is .Beam }
    }
}
`)
  const run = Bun.spawnSync([
    blood, "--db", join(dir, "db"), "test", "src/differential_tests.blood",
    "--show-output", "--timeout", "900", "--offline"
  ], {
    cwd: dir,
    env: { ...process.env, BLOOD_BIN: blood, PATH: `${dirname(blood)}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`, TMPDIR: dir },
    stdio: ["inherit", "inherit", "inherit"]
  })
  process.exitCode = run.exitCode ?? 1
} finally {
  rmSync(dir, { recursive: true, force: true })
}
