import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// Each fault changes the call at one audited site. In particular, the empty
// reply is a potential write: substitute the closed policy to check that the
// empty arm really leaves the app waiting.
const sites = {
  begin_typed: [
    [38, "submit", "submit(mut s,jobs,key)",
      "if fault != 38 { submit(mut s,jobs,key) }"],
  ],
  drive: [
    [55, "begin_typed", "begin_typed(mut s,jobs,now,msg)",
      "trace_begin_typed(mut log,fault,mut s,jobs,if fault == 55 { now+1 } else { now },msg)"],
    [166, "empty_reply", "empty_reply(WorkerLink {},mut s)",
      "if fault == 166 { closed_reply(WorkerLink {},mut s) } else { empty_reply(WorkerLink {},mut s) }"],
    [176, "closed_reply", "closed_reply(WorkerLink {},mut s)",
      "if fault == 176 { Cue.Quiet } else { closed_reply(WorkerLink {},mut s) }"],
    [202, "submit", "submit(mut s,jobs,restart)",
      "if fault != 202 { submit(mut s,jobs,restart) }"],
    [292, "project_film", "project_film(mut s,now)",
      "if fault == 292 { Cue.Quiet } else { project_film(mut s,now) }"],
    [315, "submit", "submit(mut s,jobs,key)",
      "if fault != 315 { submit(mut s,jobs,key) }"],
  ],
}

export function generate(units, probes) {
  const file = "src/play.blood"
  const source = readFileSync(new URL(`../../${file}`, import.meta.url))
  const covered = []
  const traces = Object.entries(sites).map(([fn, cases]) => {
    const header = `priv fn ${fn}(`
    const start = source.indexOf(header)
    const end = source.indexOf("\n}", start)
    assert(start >= 0 && end > start, header)
    let trace = source.subarray(start, end + 2)
    const rows = units.filter(u => u.site.startsWith(`stellar.${fn}:`) && u.writes.length)
    assert.equal(rows.length, cases.length, fn)
    const edits = cases.map(([id, call, code, fault]) => {
      const key = `stellar.${fn}:${id}`
      const u = rows.find(row => row.site === key)
      assert(u && u.file === file && u.call === `stellar.${call}` && u.code === code
        && u.role === "write" && u.offset >= start && u.offset < end, key)
      covered.push(key)
      return {at:u.offset-start, code, replacement:`{ log.push(${id}); ${fault} }`}
    })
    for (const {at, code, replacement} of edits.sort((a, b) => b.at - a.at)) {
      const after = at + Buffer.byteLength(code)
      assert.equal(trace.subarray(at, after).toString(), code)
      trace = Buffer.concat([trace.subarray(0, at), Buffer.from(replacement), trace.subarray(after)])
    }
    return trace.toString().replace(header, `priv fn trace_${fn}(mut log:Vec<u64>,fault:u64,`)
  })
  const tests = readFileSync(new URL("./unit-drive.blood", import.meta.url), "utf8")
  for (const key of covered) probes.set(key, "drive")
  return [...traces, tests].join("\n")
}
