import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const tests = readFileSync(new URL("unit-vfilm.blood", import.meta.url), "utf8")

// Each entry specifies the exact audited expression, its observation and
// a replacement value for the single-site negative control.
const vfilmBool = (code, call = "std.text.starts_with") =>
  [call, code, ".Flag(vfilm_value)", "!vfilm_value"]
const vfilmNumber = (code, fault = "0") =>
  ["BufLen", code, ".Count(vfilm_value)", fault]
const vfilmFrame = code =>
  ["stellar.decode_output", code, "vfilm_frame(vfilm_value)", "Option<CheckedFrame>.None"]
const vfilmOp = (call, code) =>
  [call, code, ".Op(vfilm_value)", "FilmOp.Wait"]
const vfilmSites = {
  parse_output: ["src/pixels.blood", {
    2: vfilmBool('text.starts_with("Film<")'),
    6: ["stellar.arguments", 'arguments(text,"Film<",2)', ".Fields(vfilm_value.clone())", "[]"],
    9: vfilmNumber("film.len()"),
    18: vfilmBool('film[0].starts_with("Still<")'),
    22: vfilmFrame("decode_output(film[1],film[0])"),
    26: ["stellar.decode_motion", "decode_motion(film[0])", "vfilm_reel(vfilm_value)", "Option<DecodedReel>.None"],
    35: vfilmFrame("decode_output(film[1],reel.mode)"),
    53: vfilmFrame('decode_output(text,"Base")'),
  }],
  decode_output: ["src/pixels.blood", {
    18: ["stellar.expected_raster", "expected_raster(p.snap)", ".Raster(vfilm_value.clone())", "Option<str>.None"],
    27: ["BufGet", "pair[1]", ".Raster(.Some(vfilm_value.clone()))", '""'],
    36: ["stellar.decode_pixels", "decode_pixels(pair[1])", ".Pixels(vfilm_value.clone())", "Option<Vec<Cell>>.None"],
    65: vfilmBool('pair[0].starts_with("Tag<Finished<")'),
  }],
  read_response: ["src/requests.blood", {
    2: vfilmBool("text.starts_with(request.prefix)"),
  }],
  project_film: ["src/film.blood", {
    4: vfilmNumber("next.animation.len()"),
    9: vfilmOp("stellar.film_op", "film_op(s.exposure,next.animation.len(),now >= s.deadline)"),
    27: ["BufGet", "next.animation[s.exposure]", ".Exposure(vfilm_value.clone())", "next.animation[1].clone()"],
    68: ["stellar.exposure_cue", "exposure_cue(frame.play)", ".Cue(vfilm_value)", "Option.Some(Cue.End)"],
    84: ["stellar.play_span", "play_span(s.film_speed,next.cue,next.delay_ns)", ".Count(vfilm_value)", "vfilm_value+1"],
  }],
  exposure_cue: ["src/film.blood", {
    4: ["stellar.exposure_row", "exposure_row(Panel<Fold<StageQuiet>> {},.Quiet)", ".Cue(vfilm_value)", "Option.Some(Cue.End)"],
    7: ["stellar.exposure_row", "exposure_row(Panel<HoldFrame<StageQuiet>> {},cue)", ".Cue(vfilm_value)", "Option<Cue>.None"],
  }],
  film_op: ["src/film.blood", {
    5: vfilmOp("stellar.film_row", "film_row(MoreFrames {},due)"),
    12: vfilmOp("stellar.film_row", "film_row(EndOfFilm {},due)"),
    16: vfilmOp("stellar.film_row", "film_row(PastEnd {},due)"),
  }],
  film_row: ["src/film.blood", {
    2: vfilmOp("stellar.FilmAction#0", "FilmAction.action(Panel<D> {})"),
    4: vfilmOp("stellar.FilmAction#0", "FilmAction.action(Panel<E> {})"),
  }],
}

export function generate(units, probes) {
  const copies = []
  const credited = []
  for (const [owner, [file, sites]] of Object.entries(vfilmSites)) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url))
    const marker = `priv fn ${owner}`
    const start = source.indexOf(marker)
    const stop = source.indexOf("\n}", start) + 2
    assert(start >= 0 && stop > start && ["(", "<"].includes(String.fromCharCode(source[start + marker.length])), owner)
    const values = units.filter(u => u.role === "value" && u.site.startsWith(`stellar.${owner}:`))
    assert.equal(values.length, Object.keys(sites).length, owner)
    const edits = []
    for (const u of values) {
      const id = Number(u.site.split(":")[1])
      const [call, code, observe, replacement] = sites[id]
      const end = u.offset + Buffer.byteLength(code)
      assert(u.offset > start && end < stop, u.site)
      assert.deepEqual([u.file, u.call, u.code, source.subarray(u.offset, end).toString()], [file, call, code, code], u.site)
      // Keep the call/access itself intact, even on faulted runs. An expression
      // nested inside another audited site records before its consumer.
      edits.push([u.offset, "({ let vfilm_value = "])
      edits.push([end, `${call === "BufGet" ? ".clone()" : ""}
          let vfilm_value = if vfilm_fault == ${id} { ${replacement} } else { move vfilm_value }
          vfilm_log.push(VFilmRecord { site:${id},value:${observe} })
          move vfilm_value
      })`])
      credited.push(u.site)
    }
    let copy = ""
    let from = start
    for (const [at, insert] of edits.sort((a,b) => a[0]-b[0])) {
      copy += source.subarray(from, at).toString() + insert
      from = at
    }
    copy += source.subarray(from, stop).toString()
    copies.push(copy.replace(marker, `priv fn vfilm_${owner}`).replace("(", "(mut vfilm_log:Vec<VFilmRecord>,vfilm_fault:u64,"))
  }
  for (const site of credited) {
    assert(!probes.has(site), site)
    probes.set(site, "vfilm")
  }
  return [tests, ...copies].join("\n\n")
}
