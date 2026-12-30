import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// A boot receipt and the checkpoint reached by moving left once after boot.
// These are fixture values, independent of the worker and receipt decoder.
const vworker_nat = n => n ? `${n % 2 ? "Odd" : "Even"}<${vworker_nat(Math.floor(n / 2))}>` : "Z"
const vworker_state = (board, bits) => {
  const seed = [...bits].reduceRight((tail, bit) => `RBit<RB${bit},${tail}>`, "REnd")
  return `Tag<Running<Frame<Board<${board.map(vworker_nat)}>,Walk>,Seed<${seed}>>>`
}
const vworker_boot = vworker_state([15,13,0,0,0,10,10,1,0], "001111011101100001110101")
const vworker_left = vworker_state([14,14,1,0,0,10,10,1,0], "011110111011000011101010")
const vworker_input = "Boot<Start<Origin>>"
const vworker_output = `Output<${vworker_boot},Tag<Raster<RowCons<Row<Z,Px<${vworker_nat(4)},InkSpawn>>,RowCons<Row<GunRow,Px<${vworker_nat(6)},InkGun>>,NoRows>>>>,Effects<Continue,StepSound,Pulse>>`
const vworker_source = `namespace arcade;\npub fn main() {\n    let result = receipt(${vworker_input} {})\n    let _state = result\n}\n`
const vworker_fixtures = {
  VW_BOOT: vworker_boot,
  VW_LEFT: vworker_left,
  VW_INPUT: vworker_input,
  VW_OUTPUT: vworker_output,
  VW_LINE: `Receipt<${vworker_input},${vworker_output}>`,
  VW_SOURCE: vworker_source,
  VW_BADSOURCE: vworker_source + "!",
}

const vworker_fault = id => `vworker_fault(mut vworker_injected,vworker_target,${id})`
const vworker_record = (id, fields) => `vworker_log.push(VworkerRecord { site:${id}, ${fields} })`
const vworker_query = (inner, outer) => {
  const query = "resident_query(tape.state,request)"
  const source = `turn_source(${query} ?? return .None)`
  return {
    sites: [[inner,"stellar.resident_query",query],[outer,"stellar.turn_source",source]],
    original: `let source = ${source}`,
    replacement: `let vworker_input:Option<str> = if ${vworker_fault(inner)} { .None } else { ${query} }
    ${vworker_record(inner, 'text:(vworker_input ?? "").clone()')}
    let source = turn_source(vworker_input ?? return .None)
    if ${vworker_fault(outer)} { source.push("!") }
    ${vworker_record(outer, "text:source.clone()")}`,
  }
}

const vworker_send = (send, status, payload) => {
  const call = `results.try_send(${payload})`
  return {
    sites: [[send,"std.sync.Channel.try_send",call],[status,"std.Result.is_ok",`${call}.is_ok()`]],
    original: `${call}.is_ok()`,
    replacement: `{
            let vworker_result = if ${vworker_fault(send)} { vworker_sink.try_send(${payload}) } else { ${call} }
            ${vworker_record(send, "ok:vworker_result is .Ok(_)")}
            let vworker_ok = vworker_result.is_ok()
            if ${vworker_fault(status)} { vworker_ok = !vworker_ok }
            ${vworker_record(status, "ok:vworker_ok")}
            vworker_ok
        }`,
  }
}

function vworker_edit(id, call, code, replacement, original = code) {
  return {sites:[[id,call,code]], original, replacement}
}

const vworker_sites = {
  read_receipt: [
    vworker_edit(9, "stellar.wire_fields", "wire_fields(Panel<ReceiptFields> {},line)",
      `let vworker_fields = wire_fields(Panel<ReceiptFields> {},if ${vworker_fault(9)} { "invalid" } else { line })
    ${vworker_record(9, "fields:(vworker_fields ?? []).clone()")}
    let fields = vworker_fields ?? return .None`,
      "let fields = wire_fields(Panel<ReceiptFields> {},line) ?? return .None"),
    vworker_edit(17, "BufGet", "fields[0]",
      `{
        let vworker_label = if ${vworker_fault(17)} { fields[1] } else { fields[0] }
        ${vworker_record(17, "text:vworker_label.clone()")}
        vworker_label
    }`),
    vworker_edit(28, "stellar.verified_frame", "verified_frame(rules,input,request,fields[1])",
      `let vworker_frame = verified_frame(rules,input,request,if ${vworker_fault(28)} { "invalid" } else { fields[1] })
    ${vworker_record(28, "text:vworker_checkpoint(vworker_frame)")}
    vworker_frame`),
  ],
  accept_answer: [
    vworker_edit(4, "stellar.read_receipt", "read_receipt(tape.rules,tape.state,request,line)",
      `let vworker_frame = read_receipt(tape.rules,tape.state,request,if ${vworker_fault(4)} { "invalid" } else { line })
    ${vworker_record(4, "text:vworker_checkpoint(vworker_frame)")}
    let frame = vworker_frame ?? return .None`,
      "let frame = read_receipt(tape.rules,tape.state,request,line) ?? return .None"),
    vworker_query(11, 16),
    vworker_edit(19, "std.Map.len", "tape.answers.len()",
      `{
        let vworker_count = if ${vworker_fault(19)} { 1023u64 } else { tape.answers.len() }
        ${vworker_record(19, "count:vworker_count")}
        vworker_count
    }`),
    vworker_edit(22, "std.Map.new", "Map.new()",
      `{
        let vworker_map:Map<str,str> = Map.new()
        if ${vworker_fault(22)} { vworker_map.insert("extra","fault") }
        ${vworker_record(22, "count:vworker_map.len()")}
        vworker_map
    }`),
  ],
  stock_turn: [
    vworker_query(8, 13),
    vworker_edit(17, "std.Map.get_cloned", "tape.answers.get_cloned(source)",
      `{
        let vworker_hit = tape.answers.get_cloned(if ${vworker_fault(17)} { "absent" } else { source })
        ${vworker_record(17, 'text:(vworker_hit ?? "").clone()')}
        vworker_hit
    }`),
  ],
  worker: [
    vworker_edit(12, "std.Map.new", "CompilerTape { rules:move rules }",
      `let tape = CompilerTape { rules:move rules }
        if ${vworker_fault(12)} { tape.answers.insert(VW_SOURCE,"invalid") }
        ${vworker_record(12, "count:tape.answers.len()")}`,
      "let tape = CompilerTape { rules:move rules }"),
    vworker_send(35, 36, "move next"),
    vworker_edit(85, "stellar.infer_turn", "infer_turn(rules,checkpoint,job)",
      `let vworker_inferred = infer_turn(rules,checkpoint,if ${vworker_fault(85)} { .Quit } else { job })
        ${vworker_record(85, "text:vworker_checkpoint(vworker_inferred)")}
        let .Some(frame) = vworker_inferred else {`,
      "let .Some(frame) = infer_turn(rules,checkpoint,job) else {"),
    vworker_send(89, 90, ".None"),
    vworker_send(102, 103, ".Some(frame.snap)"),
  ],
}

function vworker_extract(units, name, groups) {
  const file = name === "worker" ? "src/play.blood" : "src/direct.blood"
  const data = readFileSync(new URL(`../../${file}`, import.meta.url))
  const header = `priv fn ${name}(`
  const start = data.indexOf(header)
  const end = data.indexOf("\n}", start)
  assert(start >= 0 && end > start, header)
  const source = data.subarray(start, end + 2)
  const rows = units.filter(u => u.role === "value" && u.site.startsWith(`stellar.${name}:`))
  assert.equal(rows.length, groups.flatMap(group => group.sites).length, name)
  const edits = groups.map(({sites, original, replacement}) => {
    const at = source.indexOf(original)
    assert(at >= 0 && source.indexOf(original, at + 1) < 0, original)
    for (const [id, call, code] of sites) {
      const site = `stellar.${name}:${id}`
      const u = rows.find(row => row.site === site)
      assert(u && u.file === file && u.call === call && u.code === code, site)
      const offset = original.indexOf(code)
      assert(offset >= 0 && u.offset === start + at + offset, site)
    }
    return {at, after:at + Buffer.byteLength(original), replacement}
  })
  let traced = source
  let next = source.length
  for (const {at, after, replacement} of edits.sort((a,b) => b.at - a.at)) {
    assert(after <= next, `overlapping edits in ${name}`)
    traced = Buffer.concat([traced.subarray(0, at), Buffer.from(replacement), traced.subarray(after)])
    next = at
  }
  const sink = name === "worker" ? ",vworker_sink:std.sync.Channel<Option<Snapshot>>" : ""
  return {
    rows,
    body: traced.toString()
      .replace(header, `priv fn vworker_${name}(mut vworker_log:Vec<VworkerRecord>,vworker_target:u64${sink},`)
      .replace(/ \{\n/, " {\n    let vworker_injected = false\n"),
  }
}

export function generate(units, probes) {
  const suites = Object.entries(vworker_sites).map(([name, groups]) => vworker_extract(units, name, groups))
  const tests = readFileSync(new URL("./unit-vworker.blood", import.meta.url), "utf8")
  const code = [...suites.map(({body}) => body), tests].join("\n")
    .replace(/\bVW_[A-Z]+\b/g, key => JSON.stringify(vworker_fixtures[key]))
  for (const {rows} of suites) {
    for (const u of rows) {
      assert(!probes.has(u.site), u.site)
      probes.set(u.site, "vworker")
    }
  }
  return code
}
