import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const vboard_file = "src/bridge.blood"
const vboard_kinds = {
  "std.text.starts_with": "bool",
  "std.text.ends_with": "bool",
  BufLen: "u64",
  BufGet: "u64",
}

const vboard_helpers = `
priv fn vboard_bool(mut log:Vec<(u64,u64)>,fault:u64,site:u64,value:bool) -> bool {
    let observed = if fault == site { !value } else { value }
    log.push((site,if observed { 1u64 } else { 0u64 }))
    observed
}
priv fn vboard_u64(mut log:Vec<(u64,u64)>,fault:u64,site:u64,value:u64) -> u64 {
    let observed = if fault == site { value+1 } else { value }
    log.push((site,observed))
    observed
}
priv fn vboard_p(result:Option<P>) -> Option<(u64,u64)> {
    let .Some(p) = result else { return .None }
    .Some((p.next,p.value))
}
priv fn vboard_board(result:Option<BoardP>) -> Option<(u64,Vec<u64>,str)> {
    let .Some(p) = result else { return .None }
    .Some((p.next,p.a.clone(),p.row_type.clone()))
}
priv fn vboard_state(result:Option<CheckedFrame>) -> Option<(Snapshot,str,str,TypedMsg)> {
    let .Some(p) = result else { return .None }
    .Some((p.snap.clone(),p.state.clone(),p.forecast_from.clone(),p.forecast_key))
}
`

function vboard_cases() {
  const digits = [
    "Odd<Z>", "Even<Odd<Z>>", "Odd<Odd<Z>>",
    "Even<Even<Odd<Z>>>", "Odd<Even<Odd<Z>>>", "Even<Odd<Odd<Z>>>",
    "Odd<Odd<Odd<Z>>>", "Even<Even<Even<Odd<Z>>>>", "Odd<Even<Even<Odd<Z>>>>",
  ]
  const board = `Board<${digits.join(",")}>`
  const row = digits[2]
  const seed = `Seed<${"RBit<RB1,RBit<RB0,".repeat(12)}REnd${">".repeat(25)}`
  const running = `Tag<Running<Frame<${board},Walk>,${seed}>>`
  const finished = `Tag<Finished<${board}>>`
  const fields = [1,2,3,4,5,6,7,8,9]
  const stateReads = [[324,9], ...fields.map((n,i) => [356+3*i,n])]
  const stateWant = (event, text) => `.Some((Snapshot {
        event:${JSON.stringify(event)},row_type:${JSON.stringify(row)},
        gun:1,x:2,y:3,shots:4,hits:5,quota:6,humans:7,wave:8,score:9
    },${JSON.stringify(text)},"",TypedMsg.New))`
  return [
    {name:"arguments", input:["Pair<Leaf<A,B>,C>","Pair<",2],
      type:"Vec<str>", want:'["Leaf<A,B>","C"]', log:[[4,1],[8,1]]},
    {name:"parse_bit", input:["xRB1!",1], project:"vboard_p",
      type:"Option<(u64,u64)>", want:".Some((4,1))", log:[[12,0],[26,1]]},
    {name:"parse_board", input:[`x${board}!`,1], project:"vboard_board",
      type:"Option<(u64,Vec<u64>,str)>",
      want:`.Some((${1+board.length},[${fields}],${JSON.stringify(row)}))`, log:[[10,1]]},
    {name:"parse_nat", input:["xEven<Odd<Z>>!",1], project:"vboard_p",
      type:"Option<(u64,u64)>", want:".Some((13,2))",
      log:[[22,0],[44,0],[63,1],[22,0],[44,1],[22,1]]},
    {name:"parse_seed", input:[`x${seed}!`,1], project:"vboard_p",
      type:"Option<(u64,u64)>", want:".Some((251,24))",
      log:[[13,1], ...Array.from({length:24}, () => [[42,0],[56,1]]).flat(), [42,1]]},
    {name:"parse_state_type", input:[running], project:"vboard_state",
      type:"Option<(Snapshot,str,str,TypedMsg)>", want:stateWant("Walk",running),
      log:[[14,1],[18,1],[38,1],[54,1], ...stateReads]},
    {name:"parse_state_type", input:[finished], project:"vboard_state",
      type:"Option<(Snapshot,str,str,TypedMsg)>", want:stateWant("Over",finished),
      log:[[14,1],[18,1],[38,0],[236,1], ...stateReads]},
  ]
}

function vboard_extract(source, name, sites) {
  const signature = `priv fn ${name}(`
  const start = source.indexOf(signature)
  const end = source.indexOf("\n}",start)
  assert(start >= 0 && end > start, name)
  let copy = source.subarray(start,end+2).toString()
  assert.equal(Buffer.byteLength(copy),copy.length,name)
  // Keep the checked byte offsets intact while wrapping each original value.
  for (const [id,u] of [...sites].sort((a,b) => b[1].offset-a[1].offset)) {
    const kind = vboard_kinds[u.call]
    const at = u.offset-start
    assert(kind && u.file === vboard_file && at >= signature.length &&
      u.offset+u.code.length <= end, u.site)
    assert.equal(copy.slice(at,at+u.code.length),u.code,u.site)
    copy = copy.slice(0,at)+`vboard_${kind}(mut log,fault,${id},${u.code})`+
      copy.slice(at+u.code.length)
  }
  return copy.replace(signature,`priv fn vboard_${name}(mut log:Vec<(u64,u64)>,fault:u64,`)
}

function vboard_test({name,input,project,type,want,log}, sites, covered) {
  // Require the first divergence at the chosen site; later control flow may
  // differ because the parser consumes the altered value.
  const faults = new Map()
  for (const [first,[id,value]] of log.entries()) {
    const u = sites.get(id)
    assert(u,`stellar.${name}:${id}`)
    if (!faults.has(id)) {
      const bad = vboard_kinds[u.call] === "bool" ? 1-value : value+1
      faults.set(id,`(${id}u64,${first}u64,${bad}u64)`)
      covered.add(u.site)
    }
  }
  const values = input.map(x => typeof x === "string" ? JSON.stringify(x) : `${x}u64`)
  const actual = traced => {
    const args = traced ? ["mut log","fault",...values] : values
    const call = `${traced ? "vboard_" : ""}${name}(${args.join(",")})`
    return project ? `${project}(${call})` : call
  }
  return `    {
        let want:${type} = ${want}
        assert ${actual(false)} == want
        let expected:Vec<(u64,u64)> = [${log.map(([id,value]) => `(${id},${value})`)}]
        for (fault,first,bad) in [(0u64,0u64,0u64),${[...faults.values()]}] {
            let log:Vec<(u64,u64)> = []
            let result = ${actual(true)}
            if fault == 0 {
                assert result == want && log == expected
            } else {
                assert result != want && log.len() > first
                for i in 0..first { assert log[i] == expected[i] }
                assert log[first] == (fault,bad) && log[first] != expected[first]
            }
        }
    }`
}

export function generate(units,probes) {
  const cases = vboard_cases()
  const owners = new Map(cases.map(({name}) => [name,new Map()]))
  for (const u of units) {
    if (u.role !== "value") continue
    const [owner,id] = u.site.split(":")
    const sites = owners.get(owner.replace(/^stellar\./,""))
    if (!sites || !owner.startsWith("stellar.")) continue
    assert(Number(id) > 0 && !sites.has(Number(id)),u.site)
    sites.set(Number(id),u)
  }
  const source = readFileSync(vboard_file)
  const copies = [...owners].map(([name,sites]) => vboard_extract(source,name,sites))
  const covered = new Set()
  const tests = cases.map(fixture => vboard_test(fixture,owners.get(fixture.name),covered))
  const sites = [...owners.values()].flatMap(rows => [...rows.values()])
  for (const u of sites) assert(covered.has(u.site),`Missing vboard case for ${u.site}`)
  for (const u of sites) probes.set(u.site,"vboard")
  return `${vboard_helpers}\n${copies.join("\n")}\ntest "write evidence vboard parser values" {\n${tests.join("\n")}\n}\n`
}
