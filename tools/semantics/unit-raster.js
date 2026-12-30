import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const tests = readFileSync(new URL("unit-raster.blood", import.meta.url), "utf8")

export function generate(units, probes) {
  const credited = []
  function trace(file, owner, signature, end, writes) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url))
    const start = source.indexOf(signature)
    const stop = source.indexOf(end, start)
    assert(start >= 0 && stop > start, owner)
    const sites = units.filter(u => u.role === "write" && u.site.startsWith(`stellar.${owner}:`))
    assert.equal(sites.length, Object.keys(writes).length, owner)
    const lines = []
    for (const u of sites) {
      const id = Number(u.site.split(":").at(-1))
      const [call, code, line, replacement] = writes[id]
      assert.equal(u.file, file)
      assert.equal(u.call, call)
      assert.equal(u.code, code)
      assert.equal(source.subarray(u.offset, u.offset + Buffer.byteLength(code)).toString(), code, u.site)
      const from = source.lastIndexOf("\n", u.offset) + 1
      const to = source.indexOf("\n", u.offset)
      assert(from >= start && to <= stop, u.site)
      assert.equal(source.subarray(from, to).toString().trim(), line, u.site)
      lines.push({from, to, replacement})
      credited.push(u.site)
    }
    let last = start
    let body = ""
    for (const {from, to, replacement} of lines.sort((a, b) => a.from - b.from)) {
      body += source.subarray(last, from).toString() + replacement
      last = to
    }
    return body + source.subarray(last, stop).toString() + "\n}"
  }

  function push(id, cell) {
    const code = `cells.push(${cell})`
    return ["BufPush", code, code, `            let written = ${cell}
            cells.push(if fault == ${id} { Cell { col:written.col,row:written.row,ink:.Score } } else { written })
            log.push(RasterWrite { site:${id},cell:cells[cells.len()-1] })`]
  }
  const rows = trace("src/pixels.blood", "decode_rows", "priv fn decode_rows<", "\n}", {
    184: push(184, "left"),
    186: push(186, "right"),
    206: push(206, "decode_cell(Panel<P> {},row[1],y) ?? return .None")
  }).replace("fn decode_rows<", "fn evidence_decode_rows<")
    .replace("(_t:T,input:str)", "(mut log:Vec<RasterWrite>,fault:u64,_t:T,input:str)")

  const settle = "decode_signal(mode,pair[2],mut p.snap)"
  const output = trace("src/pixels.blood", "decode_output", "priv fn decode_output(", "\n}", {
    49: ["stellar.decode_signal", settle, `if !${settle} { return .None }`, `    let ok = if fault == 49 {
        let scratch = p.snap.clone()
        decode_signal(mode,pair[2],mut scratch)
    } else { ${settle} }
    log.push(p.snap.clone())
    if !ok { return .None }`]
  }).replace("fn decode_output(", "fn evidence_decode_output(mut log:Vec<Snapshot>,fault:u64,")

  const ending = "ReadEnding.read(Panel<E> {},award[2],mut data)"
  const score = 'data.score = decode_pixels("Tag<${flash[1]}>") ?? return false'
  const payload = trace("src/film.blood", "ReadPayload_for_ScoredPayload#0",
    "    fn read(_p:Panel<ScoredPayload<E>>,mut data:ReelData) -> bool {", "\n    }", {
      29: ["std.Show#0", "flash[1]", score, `        let raster = if fault == 29 {
            "Raster<RowCons<Row<GunRow,Px<Z,InkBeam>>,NoRows>>"
        } else { flash[1] }
        ${score.replace("flash[1]", "raster")}
        log.push(ScoredWrite.Score(data.score.clone()))`],
      46: ["stellar.ReadEnding#0", ending, ending, `        let ok = if fault == 46 {
            let scratch = data.clone()
            ReadEnding.read(Panel<E> {},award[2],mut scratch)
        } else { ${ending} }
        log.push(ScoredWrite.Ending(data.completed,data.bonus,ok))
        ok`]
    }).replace(/^    fn read\(_p:Panel<ScoredPayload<E>>,/, "priv fn evidence_read_scored<E:ReadEnding>(mut log:Vec<ScoredWrite>,fault:u64,_p:Panel<ScoredPayload<E>>,")

  for (const site of credited) {
    assert(!probes.has(site), site)
    probes.set(site, "raster")
  }
  return [rows, output, payload, tests].join("\n\n")
}
