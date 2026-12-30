import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// Each replacement consumes the actual production expression. Faults select
// one recorded occurrence, including when a site runs repeatedly.
const sites = {
  check_derivation: ["derivation", [
    [543, "std.Vec.is_empty", "a.nodes[marker].args.is_empty()", "bool"],
  ]],
  consume_ground: ["derivation", [
    [55, "std.Vec.is_empty", "v.args.is_empty()", "bool"],
  ]],
  ground_node: ["derivation", [
    [36, "std.text.is_empty", "node.name.is_empty()", "bool"],
    [42, "std.Vec.is_empty", "node.args.is_empty()", "bool"],
  ]],
  instance_of: ["derivation", [
    [28, "std.Vec.is_empty", "p.args.is_empty()", "bool"],
  ]],
  clause_keyword: ["clauses", [
    [14, "std.text.starts_with", "source[pos..source.len].starts_with(word)", "bool"],
  ]],
  compile_rules: ["inference", [
    [4, "std.Map.new", "Rules {}", "rules"],
    [81, "std.text.is_empty", "p.nodes[receiver].name.is_empty()", "bool"],
    [157, "std.Map.get_cloned", "rules.index.get_cloned(key)", "ids"],
    [163, "BufLen", "rules.plans.len()", "count"],
  ]],
  derive_goal: ["inference", [
    [103, "std.text.is_empty", "a.nodes[i].name.is_empty()", "bool"],
  ]],
  infer_turn: ["inference", [
    [1, "stellar.request_for", "request_for(key)", "request"],
    [8, "stellar.resident_query", "resident_query(state,request)", "text"],
    [16, "stellar.evaluate_type", "evaluate_type(rules,input)", "text"],
    [27, "stellar.verify_response", "verify_response(rules,state,key,text)", "frame"],
  ]],
  load_rules: ["inference", [
    [26, "std.path.join", "std.path.join(dir,file)", "path"],
  ]],
  verify_response: ["inference", [
    [8, "stellar.resident_query", "resident_query(state,request)", "text"],
    [18, "stellar.verified_frame", "verified_frame(rules,input,request,text)", "frame"],
  ]],
}

const nat = n => n === 0 ? "Z" : `${n % 2 ? "Odd" : "Even"}<${nat(Math.floor(n/2))}>`
const seed = [..."001111011101100001110101"].reduceRight((tail, bit) => `RBit<RB${bit},${tail}>`, "REnd")
const state = `Tag<Running<Frame<Board<${[15,13,0,0,0,10,10,1,0].map(nat)}>,Walk>,Seed<${seed}>>>`
const output = `Output<${state},Tag<Raster<RowCons<Row<Z,Px<${nat(4)},InkSpawn>>,RowCons<Row<GunRow,Px<${nat(6)},InkGun>>,NoRows>>>>,Effects<Continue,StepSound,Pulse>>`

export function generate(units, probes) {
  const credited = []
  const copies = Object.entries(sites).map(([name, [module, specs]]) => {
    const file = `src/${module}.blood`
    const signature = `priv fn ${name}(`
    const data = readFileSync(new URL(`../../${file}`, import.meta.url))
    const start = data.indexOf(signature)
    const end = data.indexOf("\n}", start)
    assert(start >= 0 && end > start, name)
    const prefix = `stellar.${name}:`
    const rows = units.filter(u => u.role === "value" && u.site.startsWith(prefix))
    assert.equal(rows.length, specs.length, name)
    const edits = specs.map(([id, call, code, kind]) => {
      const u = rows.find(u => u.site === `${prefix}${id}`)
      assert(u && !probes.has(u.site), `${prefix}${id}`)
      assert.deepEqual([u.file, u.call, u.code], [file, call, code])
      const length = Buffer.byteLength(code)
      assert(u.offset > start && u.offset + length <= end, u.site)
      assert.equal(data.subarray(u.offset, u.offset + length).toString(), code)
      credited.push(u)
      return {offset:u.offset, length, replacement:`vproof_${kind}(mut trace,${id},${code})`}
    })
    let tail = end + 2
    const pieces = []
    for (const {offset, length, replacement} of edits.sort((a,b) => b.offset-a.offset)) {
      assert(offset + length <= tail, name)
      pieces.unshift(replacement, data.subarray(offset + length, tail).toString())
      tail = offset
    }
    const head = data.subarray(start, tail).toString()
    // Recursive calls use the same trace so descendants expose their own
    // occurrences. Calls into other functions remain production calls.
    const body = (head + pieces.join("")).slice(signature.length)
      .replace(new RegExp(`\\b${name}\\(`, "g"), `vproof_${name}(mut trace,`)
    return `priv fn vproof_${name}(mut trace:VproofTrace,${body}`
  })
  const fixtures = {VPROOF_BOOT_STATE:state, VPROOF_BOOT_OUTPUT:output}
  const test = readFileSync(new URL("./unit-vproof.blood", import.meta.url), "utf8")
    .replace(/\bVPROOF_BOOT_(STATE|OUTPUT)\b/g, key => JSON.stringify(fixtures[key]))
  for (const u of credited) probes.set(u.site, "vproof")
  return [...copies, test].join("\n")
}
