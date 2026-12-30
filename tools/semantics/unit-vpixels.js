import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const file = "src/pixels.blood"
const tests = readFileSync(new URL("unit-vpixels.blood", import.meta.url), "utf8")
const types = {
  Text: "str", Fields: "Option<Vec<str>>", Length: "u64", Flag: "bool",
  Number: "Option<u64>", Pixel: "Option<Cell>", Paint: "Ink", Column: "Option<str>",
}

// Each replacement is the value delivered to the production continuation.
// The original expression still runs, with nested sites evaluated first.
const sites = {
  decode_rows: [
    [24, "stellar.WireName#0", "WireName.token(Panel<E> {})", "Text", '"InvalidEnd"'],
    [29, "stellar.wire_fields", "wire_fields(Panel<L> {},tail)", "Fields", ".None"],
    [41, "stellar.wire_fields", "wire_fields(Panel<H> {},rows[0])", "Fields", ".None"],
    [54, "stellar.WireName#0", "WireName.token(Panel<G> {})", "Text", '"NotGunRow"'],
    [56, "BufGet", "row[0]", "Text", '"NotRow"'],
    [59, "stellar.number", "number(row[0])", "Number", ".Some(3u64)"],
    [86, "BufLen", "cells.len()", "Length", "0u64"],
    [91, "BufLen", "cells.len()", "Length", "1u64"],
    [96, "stellar.AxisOrder#0", "AxisOrder.valid(Panel<R> {},cells[cells.len()-1].row,y)", "Flag", "false"],
    [110, "stellar.WireName#0", "WireName.token(Panel<F> {})", "Text", '"NotPair<"'],
    [112, "std.text.starts_with", "row[1].starts_with(WireName.token(Panel<F> {}))", "Flag", "false"],
    [115, "stellar.wire_fields", "wire_fields(Panel<F> {},row[1])", "Fields", ".None"],
    [132, "stellar.decode_cell", "decode_cell(Panel<P> {},pair[0],y)", "Pixel", ".None"],
    [150, "stellar.decode_cell", "decode_cell(Panel<P> {},pair[1],y)", "Pixel", ".None"],
    [168, "stellar.AxisOrder#0", "AxisOrder.valid(Panel<C> {},left.col,right.col)", "Flag", "false"],
    [194, "stellar.decode_cell", "decode_cell(Panel<P> {},row[1],y)", "Pixel", ".None"],
    [216, "BufLen", "cells.len()", "Length", "0u64"],
    [218, "stellar.SfxNumber#0", "SfxNumber.value(SfxType<M> {})", "Length", "4u64"],
  ],
  read_ink: [
    [5, "stellar.PaintValue#0", "PaintValue.ink(Panel<P> {})", "Paint", "Ink.Score"],
  ],
  gun_tail: [
    [1, "stellar.board_column", "board_column(b.gun)", "Column", '.Some("Z")'],
    [7, "stellar.WireName#0", "WireName.token(Panel<G> {})", "Text", '"InkBeam"'],
  ],
  wire_fields: [
    [10, "BufLen", "fields.len()", "Length", "1u64"],
  ],
}

// Audited expressions can contain other audited expressions. Render their
// original byte ranges from the inside out so the inner record is retained.
function vpixels_render(source, from, to, edits) {
  let text = ""
  while (edits.length && edits[0].from < to) {
    const edit = edits.shift()
    assert(edit.from >= from && edit.to <= to, edit.id)
    text += source.subarray(from, edit.from).toString()
    const expression = vpixels_render(source, edit.from, edit.to, edits)
    const value = ["Fields", "Text", "Column"].includes(edit.kind) ? "value.clone()" : "value"
    text += `{ let original = ${expression}
        let value:${types[edit.kind]} = if fault == ${edit.id} { ${edit.fault} } else { original }
        log.push(vpixels_Value.${edit.kind}(${edit.id},${value}))
        value }`
    from = edit.to
  }
  return text + source.subarray(from, to).toString()
}

export function generate(units, probes) {
  const source = readFileSync(new URL(`../../${file}`, import.meta.url))
  const covered = []
  const copies = Object.entries(sites).map(([name, cases]) => {
    const start = source.indexOf(`priv fn ${name}<`)
    const end = source.indexOf("\n}", start)
    const bodyStart = source.indexOf(" {\n", start)
    assert(start >= 0 && end > bodyStart && bodyStart > start, name)
    const rows = units.filter(u => u.role === "value" && u.site.startsWith(`stellar.${name}:`))
    assert.equal(rows.length, cases.length, name)
    const edits = cases.map(([id, call, code, kind, fault]) => {
      const site = `stellar.${name}:${id}`
      const u = rows.find(row => row.site === site)
      assert(u && u.file === file && u.call === call && u.code === code, site)
      const from = u.offset
      const to = from + Buffer.byteLength(code)
      assert(from > bodyStart && to <= end, site)
      assert.equal(source.subarray(from, to).toString(), code, site)
      covered.push(site)
      return {from, to, id, kind, fault}
    }).sort((a, b) => a.from - b.from || b.to - a.to)
    const header = source.subarray(start, bodyStart).toString()
      .replace(`fn ${name}<`, `fn vpixels_${name}<`)
      .replace(">(_t:", ">(mut log:Vec<vpixels_Value>,fault:u64,_t:")
      .replace(">(_i:", ">(mut log:Vec<vpixels_Value>,fault:u64,_i:")
    assert(header.includes("mut log:"), name)
    const body = vpixels_render(source, bodyStart, end + 2, edits)
    assert.equal(edits.length, 0, name)
    return header + body
  })
  for (const site of covered) assert(!probes.has(site), site)
  for (const site of covered) probes.set(site, "vpixels")
  return [tests, ...copies].join("\n\n")
}
