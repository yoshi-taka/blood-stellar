import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const sites = new Map([
  [5, ["BufPush", "a.proof.push(ProofStep {})"]],
  [48, ["BufPush", "a.work.push(job)"]],
  [59, ["std.Show#0", "a.nodes[job.head].name"]],
  [61, ["StrPush", '"${a.nodes[job.head].name}:$name"']],
  [64, ["std.Show#0", "$name"]],
  [148, ["BufPush", "a.work.push(job)"]],
  [165, ["stellar.install_nodes", "install_nodes(mut a,p.nodes)"]],
  [172, ["stellar.unify", "unify(mut a,x,base+p.receiver,0)"]],
  [179, ["stellar.unify", "unify(mut a,h,base+p.head,0)"]],
  [209, ["BufSet", "a.proof[job.ticket] = ProofStep { rule:found,receiver:job.receiver,head:h,first }"]],
  [237, ["BufPush", "a.proof.push(ProofStep {})"]],
  [246, ["BufPush", "a.work.push(Obligation { receiver:base+b.receiver,head:base+b.head,ticket })"]],
])

// The fixture starts with Need<?>, Pick<Box<?>>, Make<Seed<Atom>>.
// Make fixes both unknowns and issues its own Need<Atom> bound. The next
// pass resolves the two postponed jobs and the new bound, in that order.
const links = (length, changes = {}) => Array.from({length}, (_, i) => changes[i] ?? i)
const solvedLinks = {0:10, 1:11, 8:5}
const record = (site, value) => typeof value === "string"
  ? `SolveWriteRecord { site:${site}, text:${JSON.stringify(value)} }`
  : `SolveWriteRecord { site:${site}, values:[${value}] }`

function expectedRecords() {
  const resolve = ({key, base, size, proof}) => {
    const [head, receiver] = key.split(":")
    return [
      [59, head], [61, `${head}:`], [64, key],
      [165, [base, size]], [172, links(size, solvedLinks)], [179, links(size, solvedLinks)],
      [209, proof],
    ]
  }
  return [
    [5, [3, 1000000, 0, 0, 0]],
    [48, [4, 0, 2, 0]],
    [59, "Pick"], [61, "Pick:"], [64, "Pick:Box"],
    [148, [5, 3, 4, 1]],
    [59, "Make"], [61, "Make:"], [64, "Make:Seed"],
    [165, [8, 14]], [172, links(14, {8:5})], [179, links(14, solvedLinks)],
    [209, [3, 3, 6, 7, 3]],
    [237, [4, 1000000, 0, 0, 0]], [246, [6, 8, 13, 3]],
    ...resolve({key:"Need:Atom", base:14, size:16, proof:[4, 0, 0, 2, 4]}),
    ...resolve({key:"Pick:Box", base:16, size:19, proof:[4, 1, 3, 4, 4]}),
    ...resolve({key:"Need:Atom", base:19, size:21, proof:[4, 0, 8, 13, 4]}),
  ]
}

export function generate(units, probes) {
  const rows = units.filter(u => u.site.startsWith("stellar.solve:") && u.role === "write")
  assert.deepEqual(rows.map(u => Number(u.site.split(":")[1])).sort((a,b) => a-b), [...sites.keys()])
  const data = readFileSync(new URL("../../src/inference.blood", import.meta.url))
  const start = data.indexOf("priv fn solve(")
  const end = data.indexOf("\n}", start)
  assert(start >= 0 && end > start)
  const source = data.subarray(start, end+2)
  const offsets = new Map()
  for (const u of rows) {
    const id = Number(u.site.split(":")[1])
    assert.deepEqual([u.file, u.call, u.code], ["src/inference.blood", ...sites.get(id)])
    assert(u.offset >= start && u.offset < end)
    assert.equal(data.subarray(u.offset, u.offset+u.code.length).toString(), u.code)
    offsets.set(id, u.offset-start)
  }

  const edits = []
  function replace(ids, original, replacement) {
    const index = source.indexOf(original)
    assert(index >= 0 && source.indexOf(original, index+1) === -1, original)
    for (const id of ids) {
      const offset = offsets.get(id)
      assert(offset >= index && offset+sites.get(id)[1].length <= index+original.length, id)
      offsets.delete(id)
    }
    edits.push({index, length:original.length, replacement})
  }
  const push = (id, fields) => `log.push(SolveWriteRecord { site:${id}, ${fields} })`
  const take = id => `solve_evidence_fault(mut injected,fault,${id})`
  const proof = (id, slot) => push(id, `values:solve_evidence_step(a,${slot})`)
  const placeholder = id => `a.proof.push(if ${take(id)} { ProofStep { rule:999999 } } else { ProofStep {} })`
  const work = id => push(id, "values:solve_evidence_last_work(a)")
  const key = id => push(id, "text:key.clone()")
  replace([5], "    a.proof.push(ProofStep {})\n    let start", `    let injected = false
    ${placeholder(5)}
    ${proof(5, "a.proof.len()-1")}
    let start`)
  replace([48], "if name.is_empty() { a.work.push(job); continue }", `if name.is_empty() {
                if !${take(48)} { a.work.push(job) }
                ${work(48)}
                continue
            }`)
  // Spelling out the compiler's three interpolation writes exposes the
  // builder between the two Show calls and the literal separator push.
  replace([59,61,64], 'let key = "${a.nodes[job.head].name}:$name"', `let key = ""
            if !${take(59)} { std.Show.show(a.nodes[job.head].name,mut key) }
            ${key(59)}
            if !${take(61)} { key.push(":") }
            ${key(61)}
            if !${take(64)} { std.Show.show(name,mut key) }
            ${key(64)}`)
  replace([148], "if count > 1 { a.work.push(job); continue }", `if count > 1 {
                if !${take(148)} { a.work.push(job) }
                ${work(148)}
                continue
            }`)
  replace([165], "let base = install_nodes(mut a,p.nodes)", `let installed = p.nodes.clone()
            if ${take(165)} { installed.push(Pattern { name:"Extra" }) }
            let base = install_nodes(mut a,installed)
            ${push(165, "values:[base,a.nodes.len()]")}`)
  replace([172,179], "if !unify(mut a,x,base+p.receiver,0) || !unify(mut a,h,base+p.head,0) { return false }", `let receiver_ok = ${take(172)} || unify(mut a,x,base+p.receiver,0)
            ${push(172, "values:a.links.clone()")}
            if !receiver_ok { return false }
            let head_ok = ${take(179)} || unify(mut a,h,base+p.head,0)
            ${push(179, "values:a.links.clone()")}
            if !head_ok { return false }`)
  replace([209], sites.get(209)[1], `${sites.get(209)[1].replace("first }", `first:if ${take(209)} { first+1 } else { first } }`)}
            ${proof(209, "job.ticket")}`)
  replace([237], "let ticket = a.proof.len()\n                a.proof.push(ProofStep {})", `let ticket = a.proof.len()
                ${placeholder(237)}
                ${proof(237, "ticket")}`)
  replace([246], sites.get(246)[1], `if !${take(246)} { ${sites.get(246)[1]} }
                ${work(246)}`)
  assert.equal(offsets.size, 0)

  let traced = source
  let next = source.length
  for (const {index, length, replacement} of edits.sort((a,b) => b.index-a.index)) {
    assert(index+length <= next, "overlapping solve write instrumentation")
    traced = Buffer.concat([traced.subarray(0,index), Buffer.from(replacement), traced.subarray(index+length)])
    next = index
  }
  const body = traced.toString().replace("fn solve(", "fn trace_solve(mut log:Vec<SolveWriteRecord>,fault:u64,")
  const expected = expectedRecords()
  // The first changed record must be the selected write; earlier records
  // are compared in full. The fixture also distinguishes observable solver
  // failures from transient writes, such as an overwritten proof placeholder.
  const faults = [
    [5, [3, 999999, 0, 0, 0]], [48, [3, 6, 7, 2]],
    [59, "", false], [61, "Pick", false], [64, "Pick:", false],
    [148, [4, 0, 2, 0]], [165, [8, 15]],
    [172, links(14), false], [179, links(14, {8:5}), false],
    [209, [3, 3, 6, 7, 4]], [237, [4, 999999, 0, 0, 0]],
    [246, [5, 3, 4, 1]],
  ]
  assert.deepEqual(faults.map(([id]) => id), [...sites.keys()])
  const tests = faults.map(([id, value, ok = true]) => {
    const index = expected.findIndex(([site]) => site === id)
    assert(index >= 0)
    return `    check_solve_fault(rules,wanted,production,${index},${record(id,value)},${ok},${id === 5 || id === 237})`
  })
  const test = `
@derive(Eq) priv struct SolveWriteRecord {
    site:u64, text:str = "", values:Vec<u64> = []
}
priv fn solve_evidence_fault(mut injected:bool, fault:u64, site:u64) -> bool {
    if injected || fault != site { return false }
    injected = true
    true
}
priv fn solve_evidence_step(a:ArenaTypes, slot:u64) -> Vec<u64> {
    let step = a.proof[slot]
    [a.proof.len(),step.rule,step.receiver,step.head,step.first]
}
priv fn solve_evidence_job(job:Obligation) -> Vec<u64> {
    [job.receiver,job.head,job.ticket]
}
priv fn solve_evidence_last_work(a:ArenaTypes) -> Vec<u64> {
    let n = a.work.len()
    let last = a.work[n-1]
    [n,last.receiver,last.head,last.ticket]
}
${body}
priv fn solve_evidence_input() -> ArenaTypes {
    ArenaTypes {
        nodes:[Pattern { name:"" },Pattern { name:"" },Pattern { name:"Need" },
            Pattern { name:"Box",args:[1] },Pattern { name:"Pick" },Pattern { name:"Atom" },
            Pattern { name:"Seed",args:[5] },Pattern { name:"Make",args:[0,1] }],
        bases:[0,0,0,0,0,0,0,0],
        links:[0,1,2,3,4,5,6,7],
        work:[Obligation { receiver:0,head:2 },Obligation { receiver:3,head:4,ticket:1 },
            Obligation { receiver:6,head:7,ticket:2 }],
        proof:[ProofStep {},ProofStep {}]
    }
}
priv fn solve_evidence_state(a:ArenaTypes) -> (Vec<str>,Vec<u64>,Vec<Vec<u64>>,Vec<Vec<u64>>) {
    let nodes:Vec<str> = []
    for i in 0..a.nodes.len() {
        let node = a.nodes[i]
        let description = "\${a.bases[i]}:\${node.name}"
        for arg in node.args { description.push(":$arg") }
        nodes.push(description)
    }
    let work:Vec<Vec<u64>> = []
    for job in a.work { work.push(solve_evidence_job(job)) }
    let proof:Vec<Vec<u64>> = []
    for i in 0..a.proof.len() { proof.push(solve_evidence_step(a,i)) }
    (nodes,a.links.clone(),work,proof)
}
priv fn check_solve_fault(rules:Rules, wanted:Vec<SolveWriteRecord>, production:ArenaTypes,
    index:u64, fault:SolveWriteRecord, ok:bool, same_state:bool) {
    let arena = solve_evidence_input()
    let log:Vec<SolveWriteRecord> = []
    assert trace_solve(mut log,fault.site,rules,mut arena) == ok
    assert log.len() > index && log[index] == fault && fault != wanted[index]
    for i in 0..index { assert log[i] == wanted[i] }
    assert (solve_evidence_state(arena) == solve_evidence_state(production)) == same_state
}
test "write evidence solve postponement and proof writes" {
    let grammar = Grammar {}
    assert parse_clauses(mut grammar,"impl Need for Atom {}\\nimpl Pick for Box<Red> {}\\nimpl Pick for Box<Blue> {}\\nimpl<T: Need> Make<Atom,Red> for Seed<T> {}\\n")
    let rules = compile_rules(grammar) ?? { assert false; return }
    let production = solve_evidence_input()
    assert solve(rules,mut production)
    let (nodes, links, work, proof) = solve_evidence_state(production)
    assert nodes == ["0:","0:","0:Need","0:Box:1","0:Pick","0:Atom","0:Seed:5","0:Make:0:1",
        "8:","8:Seed:0","8:Atom","8:Red","8:Make:2:3","8:Need","14:Atom","14:Need",
        "16:Red","16:Box:0","16:Pick","19:Atom","19:Need"]
    assert links == [${links(21, solvedLinks)}]
    assert work == [[0,2,0],[3,4,1],[6,7,2],[0,2,0],[3,4,1],[8,13,3]]
    assert proof == [[4,0,0,2,4],[4,1,3,4,4],[4,3,6,7,3],[4,0,8,13,4]]
    let wanted:Vec<SolveWriteRecord> = [
        ${expected.map(([id,value]) => record(id,value)).join(",\n        ")}
    ]
    let traced = solve_evidence_input()
    let log:Vec<SolveWriteRecord> = []
    assert trace_solve(mut log,0,rules,mut traced)
    assert log == wanted && solve_evidence_state(traced) == (nodes,links,work,proof)
${tests.join("\n")}
}
`
  for (const u of rows) {
    assert(!probes.has(u.site), u.site)
    probes.set(u.site, "solve")
  }
  return test
}
