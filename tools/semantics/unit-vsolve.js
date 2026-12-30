import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const vsolve_file = "src/inference.blood"
const vsolve_sites = {
  solve: [
    [9, "BufLen", "a.work.len()"],
    [13, "BufLen", "a.work.len()"],
    [36, "BufGet", "a.work[i]"],
    [40, "stellar.root_slot", "root_slot(a,job.receiver)"],
    [46, "std.text.is_empty", "name.is_empty()"],
    [70, "std.Map.get_cloned", "rules.index.get_cloned(key)"],
    [84, "BufLen", "rules.plans.len()"],
    [88, "BufLen", "ids"],
    [90, "BufSlice", "for id in ids {"],
    [113, "stellar.fits", "fits(a,x,rules.plans[id],rules.plans[id].receiver)"],
    [160, "BufGet", "rules.plans[found]"],
    [200, "BufLen", "a.proof.len()"],
    [210, "BufLen", "p.bounds"],
    [212, "BufSlice", "for b in p.bounds {"],
    [230, "BufLen", "a.proof.len()"],
    [257, "BufLen", "a.nodes.len()"],
    [261, "BufLen", "a.work.len()"],
  ],
  fits: [
    [9, "std.text.is_empty", "pat.name.is_empty()"],
    [11, "std.text.is_empty", "a.nodes[x].name.is_empty()"],
  ],
  unify: [
    [21, "std.text.is_empty", "a.nodes[x].name.is_empty()"],
    [40, "std.text.is_empty", "a.nodes[y].name.is_empty()"],
  ],
  write_type: [[20, "std.text.is_empty", "node.name.is_empty()"]],
}

const vsolve_fault = id => `vsolve_fault(log,fault,${id})`
const vsolve_record = (id, values) => `log.push((${id}u64,${values}))`

function vsolve_watch(id, code, faultValue, values = "[value]", type = "") {
  return `{ let result = ${code}
      let value${type} = if ${vsolve_fault(id)} { ${faultValue} } else { result }
      ${vsolve_record(id, values)}
      value }`
}

const vsolve_bool = (id, code) =>
  vsolve_watch(id, code, "!result", "[if value { 1u64 } else { 0u64 }]")

function vsolve_extract(data, units, owner, rewrite) {
  const rows = units.filter(u => u.role === "value" && u.site.startsWith(`stellar.${owner}:`))
  const byId = new Map(rows.map(u => [Number(u.site.split(":")[1]), u]))
  assert.deepEqual([...byId.keys()].sort((a,b) => a-b), vsolve_sites[owner].map(([id]) => id), owner)
  assert.equal(rows.length, byId.size)
  const start = data.indexOf(`priv fn ${owner}(`)
  const end = data.indexOf("\n}", start)
  assert(start >= 0 && end > start, owner)
  for (const [id, call, code] of vsolve_sites[owner]) {
    const u = byId.get(id)
    assert.equal(u.file, vsolve_file, u.site)
    assert.equal(u.call, call, u.site)
    assert(u.offset >= start && u.offset < end, u.site)
    if (call === "BufSlice") {
      assert(u.code.startsWith(code), u.site)
      const close = "\n            }"
      const loopEnd = data.indexOf(close, u.offset)
      assert(loopEnd >= u.offset && loopEnd < end, u.site)
      const span = data.subarray(u.offset, loopEnd + close.length).toString()
      assert.equal(span.replace(/\s+/g, " "), u.code, u.site)
      byId.set(id, {...u, code:span})
    } else {
      assert.equal(u.code, code, u.site)
      assert.equal(data.subarray(u.offset, u.offset + Buffer.byteLength(code)).toString(), code, u.site)
    }
  }

  const edits = []
  function edit(id, transform) {
    const row = byId.get(id)
    assert(row, `${owner}:${id}`)
    byId.delete(id)
    edits.push([row.offset, Buffer.byteLength(row.code), transform(row.code)])
  }
  rewrite(edit, byId)
  assert.equal(byId.size, 0, owner)
  let body = data.subarray(start, end+2)
  let next = end
  for (const [offset, length, replacement] of edits.sort((a,b) => b[0]-a[0])) {
    assert(offset+length <= next, owner)
    const at = offset-start
    body = Buffer.concat([body.subarray(0,at), Buffer.from(replacement), body.subarray(at+length)])
    next = offset
  }
  return [
    body.toString().replace(`fn ${owner}(`, `fn vsolve_${owner}(mut log:Vec<(u64,Vec<u64>)>,fault:u64,`),
    rows,
  ]
}

function vsolve_instrument_solve(edit, rows) {
  const numbers = [
    [9, "0u64"], [13, "0u64"], [40, "2u64"], [84, "result+1"],
    [200, "result+1"], [257, "100001u64"], [261, "100001u64"],
  ]
  for (const [id, faultValue] of numbers) edit(id, code => vsolve_watch(id, code, faultValue))
  edit(36, code => vsolve_watch(36, code,
    "Obligation { receiver:result.head,head:result.head,ticket:result.ticket }",
    "vsolve_job(value)"))
  edit(46, code => vsolve_bool(46, code))
  edit(70, code => vsolve_watch(70, code, ".None", "vsolve_lookup(value)", ":Option<Vec<u64>>"))
  edit(160, code => vsolve_watch(160, code, "rules.plans[1]", "vsolve_plan(value)"))

  // A `for value in vec` lowers to a length and a full-range slice.
  // Make that boundary explicit so each result can be observed and faulted.
  function loop(lengthId, sliceId, item, values, snapshot, bodyId, observe) {
    const outer = rows.get(sliceId)
    const [, inner] = [lengthId, bodyId].map(id => {
      const row = rows.get(id)
      assert(row.offset >= outer.offset &&
        row.offset + Buffer.byteLength(row.code) <= outer.offset + Buffer.byteLength(outer.code), row.site)
      rows.delete(id)
      return row
    })
    edit(sliceId, code => {
      const span = Buffer.from(code)
      const offset = inner.offset-outer.offset
      const source = span.subarray(0,offset).toString() + observe(bodyId, inner.code) +
        span.subarray(offset+Buffer.byteLength(inner.code)).toString()
      const prefix = `for ${item} in ${values}`
      assert(source.startsWith(prefix))
      return `let vsolve_count = ${vsolve_watch(lengthId, `${values}.len()`, "0u64")}
            let vsolve_window = ${values}[0..if ${vsolve_fault(sliceId)} { 0u64 } else { vsolve_count }]
            ${vsolve_record(sliceId, snapshot)}
            for ${item} in vsolve_window${source.slice(prefix.length)}`
    })
  }
  loop(88, 90, "id", "ids", "vsolve_ids(vsolve_window)", 113, vsolve_bool)
  loop(210, 212, "b", "p.bounds", "vsolve_bounds(vsolve_window)", 230,
    (id, code) => vsolve_watch(id, code, "result-1"))
}

// One Outer obligation for Parent<Atom> installs a four-node plan and
// schedules Need<Atom>. The bound adds a two-node plan on the next pass.
const vsolve_expected = [
  [9,[1]], [13,[1]], [36,[0,3,0]], [40,[1]], [46,[0]], [70,[1,0]], [84,[2]],
  [88,[1]], [90,[0]], [113,[1]], [160,[1,2,4,1]], [200,[1]], [210,[1]],
  [212,[0,3,0]], [230,[1]], [257,[8]], [261,[2]],
  [9,[2]], [13,[2]], [36,[4,7,1]], [40,[2]], [46,[0]], [70,[1,1]], [84,[2]],
  [88,[1]], [90,[1]], [113,[1]], [160,[0,1,2,0]], [200,[2]], [210,[0]],
  [212,[]], [257,[10]], [261,[2]], [9,[2]],
]

// Each entry specifies the exact first changed value and the solver result.
// The initial "no plan" sentinel is overwritten on success, so fault 84
// changes only the trace. Every other fault changes the result or arena.
const vsolve_mutants = [
  [9,[0],true], [13,[0],false], [36,[3,3,0],false], [40,[2],false],
  [46,[1],false], [70,[0],false], [84,[3],true], [88,[0],false],
  [90,[],false], [113,[0],false], [160,[0,1,2,0],false], [200,[2],true],
  [210,[0],true], [212,[],true], [230,[0],true], [257,[100001],false],
  [261,[100001],false],
]

export function generate(units, probes) {
  const data = readFileSync(new URL(`../../${vsolve_file}`, import.meta.url))
  const groups = Object.keys(vsolve_sites).map(owner => vsolve_extract(data, units, owner,
    owner === "solve" ? vsolve_instrument_solve : edit => {
      for (const [id] of vsolve_sites[owner]) edit(id, code => vsolve_bool(id, code))
    }))
  assert.deepEqual(vsolve_mutants.map(([id]) => id), vsolve_sites.solve.map(([id]) => id))
  const tests = vsolve_mutants.map(([id, values, ok]) => {
    const index = vsolve_expected.findIndex(([site]) => site === id)
    assert(index >= 0)
    return `    vsolve_check_fault(rules,wanted,${index},(${id}u64,[${values}]),${ok})`
  })
  const fixture = readFileSync(new URL("./unit-vsolve.blood", import.meta.url), "utf8")
    .replace("VSOLVE_RECORDS", vsolve_expected.map(([id, values]) => `(${id}u64,[${values}])`).join(",\n        "))
    .replace("VSOLVE_FAULTS", tests.join("\n"))
  const credited = groups.flatMap(([,rows]) => rows)
  for (const u of credited) assert(!probes.has(u.site), u.site)
  for (const u of credited) probes.set(u.site, "vsolve")
  return [...groups.map(([body]) => body), fixture].join("\n")
}
