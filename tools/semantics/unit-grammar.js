import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// Validate the checked IR's byte offsets against the production source before
// copying the functions. Replacements are applied from right to left.
function instrument(units, name, file, writes, siteEdits = []) {
  const prefix = `stellar.${name}:`
  const rows = units.filter(u => u.role === "write" && u.site.startsWith(prefix))
  assert.deepEqual(rows.map(u => Number(u.site.slice(prefix.length))).sort((a,b) => a-b),
    Object.keys(writes).map(Number))
  const data = readFileSync(file)
  const signature = `priv fn ${name}(`
  const start = data.indexOf(signature)
  const end = data.indexOf("\n}", start)
  assert(start >= 0 && end > start)
  const edits = rows.map(u => {
    const id = Number(u.site.slice(prefix.length))
    const [call, code, replacement] = writes[id]
    assert.equal(u.file, file)
    assert.equal(u.call, call)
    assert.equal(u.code, code)
    assert(u.offset >= start && u.offset + code.length <= end)
    assert.equal(data.subarray(u.offset, u.offset + code.length).toString(), code)
    return {offset:u.offset, code, replacement}
  })
  const source = data.subarray(start, end + 2).toString()
  assert.equal(Buffer.byteLength(source), source.length)
  let copy = source
  for (const {offset, code, replacement} of edits.sort((a,b) => b.offset-a.offset)) {
    const at = offset - start
    copy = copy.slice(0, at) + replacement + copy.slice(at + code.length)
  }
  for (const [line, replacement] of siteEdits) {
    assert.equal(copy.split(line).length, 2)
    copy = copy.replace(line, () => replacement)
  }
  return {
    source:copy.replace(signature, `priv fn trace_${name}(mut log:Vec<str>,fault:u64,`),
    rows,
  }
}

export function generate(units, probes) {
  const parse = instrument(units, "parse_clauses", "src/clauses.blood", {
    28:["std.Vec.truncate", "g.nodes.truncate(node_start)",
      `if fault != 28 { g.nodes.truncate(node_start) }
                log.push("28:\${g.nodes.len()}:\${g.clauses.len()}")`],
    30:["std.Vec.truncate", "g.clauses.truncate(clause_start)",
      `if fault != 30 { g.clauses.truncate(clause_start) }
                log.push("30:\${g.nodes.len()}:\${g.clauses.len()}")`],
  })

  // Faults in the compiler apply only to the second clause. Keep the head
  // and receiver interpolations separate in the trace to observe each write.
  const head = 'if second && fault == 145 { "AltOut" } else { p.nodes[head].name }'
  const receiver = 'if second && fault == 151 { "AltBox" } else { p.nodes[receiver].name }'
  const compile = instrument(units, "compile_rules", "src/inference.blood", {
    145:["std.Show#0", "p.nodes[head].name", head],
    151:["std.Show#0", "p.nodes[receiver].name", receiver],
    164:["BufPush", "ids.push(rules.plans.len())",
      `ids.push(if second && fault == 164 { 99u64 } else { rules.plans.len() })
        log.push(grammar_ids_record(164,ids))`],
    167:["std.Map.insert", "rules.index.insert(key,move ids)",
      `let observed_key = key.clone()
        if !second || fault != 167 { rules.index.insert(key,move ids) }
        log.push(grammar_ids_record(167,rules.index.get_cloned(observed_key) ?? []))`],
    169:["BufPush", "rules.plans.push(move p)",
      `if !second || fault != 169 { rules.plans.push(move p) }
        log.push("169:\${rules.plans.len()}")`],
  }, [
    ["for c in g.clauses {", `for c in g.clauses {
        let second = rules.plans.len() == 1`],
    [`let key = "\${${head}}:\${${receiver}}"`,
      `let key_head = "\${${head}}"
        log.push("145:$key_head")
        let key = "$key_head:\${${receiver}}"
        log.push("151:$key")`],
  ])
  const tests = readFileSync(new URL("./unit-grammar.blood", import.meta.url), "utf8")
  for (const u of [...parse.rows, ...compile.rows]) probes.set(u.site, "grammar")
  return `${parse.source}\n${compile.source}\n${tests}`
}
