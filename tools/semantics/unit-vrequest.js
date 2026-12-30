import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// Observe each value before replacing it, then let the original consumer
// handle that replacement. Some of these spans contain another audited call.
const vrequest_value = "vrequest_value"
const vrequest_cases = {
  compiler_check: [
    [2, "std.path.join", `${vrequest_value}.push(".wrong"); ${vrequest_value}`],
    [6, "std.sys.command", 'std.sys.command("/usr/bin/true")', `${vrequest_value}.program`],
    [15, "std.path.join", `${vrequest_value}.push(".wrong"); ${vrequest_value}`],
  ],
  confirmation_source: [
    [1, "std.text.is_empty", `!${vrequest_value}`],
    [8, "std.text.contains", `!${vrequest_value}`],
    [69, "std.text.replace", `${vrequest_value}.push("!"); ${vrequest_value}`],
  ],
  query_state: [
    [120, "BufLen", `${vrequest_value}+1`],
    [121, "stellar.complete_batch", `!${vrequest_value}`],
    [131, "BufLen", `${vrequest_value}-1`],
    [149, "stellar.key_types", "Option<str>.None", null],
  ],
  reported_type: [
    [21, "std.text.starts_with", `!${vrequest_value}`],
    [24, "std.text.split", "[]", null],
    [39, "std.text.replace", `${vrequest_value}.push("!"); ${vrequest_value}`],
    [42, "std.text.replace", `${vrequest_value}.push("?"); ${vrequest_value}`],
  ],
  reveal: [
    [23, "std.text.replace", `${vrequest_value}.push("!"); ${vrequest_value}`],
    [26, "std.text.replace", `${vrequest_value}.push("?"); ${vrequest_value}`],
  ],
  resident_query: [
    [18, "std.text.is_empty", `!${vrequest_value}`],
    [24, "stellar.query_term", `${vrequest_value}.push("!"); ${vrequest_value}`],
  ],
}

function vrequest_record(owner, id, shown) {
  const record = expr => `log.push("${id}:\${${expr}}")`
  if (owner === "reported_type" && id === 24) {
    return `${record(`${vrequest_value}.len()`)}
        for vrequest_part in ${vrequest_value} { ${record("vrequest_part")} }`
  }
  if (owner === "query_state" && id === 149) {
    return `if ${vrequest_value} is .Some(vrequest_key) {
          ${record("vrequest_key")}
        } else { log.push("${id}:None") }`
  }
  return record(shown)
}

function vrequest_render(data, start, end, edits) {
  let result = ""
  for (let i = 0; i < edits.length;) {
    const edit = edits[i++]
    assert(edit.start >= start && edit.end <= end, edit.site)
    const children = []
    while (i < edits.length && edits[i].start < edit.end) children.push(edits[i++])
    result += data.subarray(start, edit.start).toString()
    result += `({
        let ${vrequest_value} = ${vrequest_render(data, edit.start, edit.end, children)}
        ${edit.record}
        if fault == ${edit.id} { ${edit.fault} } else { ${vrequest_value} }
    })`
    start = edit.end
  }
  return result + data.subarray(start, end).toString()
}

export function generate(units, probes) {
  const covered = []
  const copies = Object.entries(vrequest_cases).map(([owner, cases]) => {
    const file = owner === "resident_query" ? "src/requests.blood" : "src/bridge.blood"
    const data = readFileSync(new URL(`../../${file}`, import.meta.url))
    const header = `priv fn ${owner}(`
    const start = data.indexOf(header)
    const end = data.indexOf("\n}", start) + 2
    assert(start >= 0 && end > start, owner)
    const rows = units.filter(u => u.role === "value" && u.site.startsWith(`stellar.${owner}:`))
    assert.equal(rows.length, cases.length, owner)
    const edits = cases.map(([id, call, fault, shown = vrequest_value]) => {
      const site = `stellar.${owner}:${id}`
      const u = rows.find(row => row.site === site)
      assert(u && u.file === file && u.call === call && !probes.has(site), site)
      const after = u.offset + Buffer.byteLength(u.code)
      assert.equal(data.subarray(u.offset, after).toString(), u.code, site)
      covered.push(site)
      return {site, id, start: u.offset, end: after, fault, record: vrequest_record(owner, id, shown)}
    })
    edits.sort((a, b) => a.start - b.start || b.end - a.end)
    return vrequest_render(data, start, end, edits)
      .replace(header, `priv fn vrequest_${owner}(mut log:Vec<str>,fault:u64,`)
  })
  const tests = readFileSync(new URL("./unit-vrequest.blood", import.meta.url), "utf8")
  for (const site of covered) probes.set(site, "vrequest")
  return [...copies, tests].join("\n")
}
