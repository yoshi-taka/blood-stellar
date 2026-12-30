// Infer independently through Play and FilmStep, never Evaluate, Verify,
// the worker, the local solver or its wire decoder. Recheck every printed
// type as an explicit annotation before supplying it as an oracle.
import assert from "node:assert/strict"
import {join} from "node:path"
import {driver} from "./boundaries.js"
export async function receipts(cwd,blood,peerOnly=false){
  const dir=join(cwd,"typed")
  const check=async source=>{
    await Bun.write(join(dir,"main.blood"),source)
    const result=Bun.spawnSync([blood,"check","--json","--all-errors","--db",join(cwd,"oracle-db")],{cwd:dir,timeout:120000})
    assert([0,1].includes(result.exitCode),result.stderr.toString())
    return JSON.parse(result.stdout.toString())
  }
  const choices=["Wait","Fire"].flatMap(t=>["Stay","Left","Right"].map(d=>[d,t]))
  const program=["output(infer(Tag<Start<Origin>> {}))"]
  for(const p of ["Start<Origin>",...choices.map(([d,t])=>`Press<Start<Origin>,${d},${t}>`)])
    for(const [d,t] of choices)program.push(`film(prepare(infer(Tag<${p}> {})),Tag<${d}> {},Tag<${t}> {})`)
  // The CLI prints "another type" unless constructor names are in scope.
  const names=[]
  for(const f of new Bun.Glob("*.blood").scanSync(dir)){
    if(["main.blood","package.blood"].includes(f))continue
    for(const [,n,args] of (await Bun.file(join(dir,f)).text()).matchAll(/pub struct (\w+)(?:<([^>]+)>)?\s*\{\s*\}/g)){
      const params=args?"<"+args.split(",").map(()=>"Z").join(",")+">":""
      names.push(`    let _n${names.length} = ${n}${params} {}`)
    }
  }
  const source=types=>`namespace arcade;
${program.map((_,i)=>`@derive(Copy) pub struct Expect${i} {}`).join("\n")}
pub fn main() {
${names.join("\n")}
${program.map((expr,i)=>`    let a${i} = ${expr}
    let _check${i}: ${types?.[i]??"Expect"+i} = a${i}`).join("\n")}
}\n`
  const report=await check(source())
  const results=new Map()
  for(const d of report.diagnostics){
    const match=d.match(/^\[check\] rejected type_mismatch: expected `arcade\.Expect(\d+)`, found `([^`]+)`/)
    assert(match,d.slice(0,400))
    assert(!results.has(+match[1]))
    results.set(+match[1],match[2].replaceAll("arcade.","").replaceAll(" ",""))
  }
  const types=program.map((_,i)=>results.get(i))
  assert.equal(results.size,program.length)
  assert(types.every(t=>t&&/^[A-Za-z0-9_,<>]+$/.test(t)))
  const confirm=await check(source(types))
  assert(confirm.ok,confirm.diagnostics.join("\n").slice(0,500))
  function parse(text){
    let i=0
    function node(){
      const start=i,name=text.slice(i).match(/^\w+/)[0],args=[]
      i+=name.length
      if(text[i]==="<"){
        do{i++;args.push(node())}while(text[i]===",")
        assert.equal(text[i++],">")
      }
      return {name,args,text:text.slice(start,i)}
    }
    const root=node()
    assert.equal(i,text.length)
    return root
  }
  function nat(n){
    if(n.name==="Z")return 0
    assert(["Odd","Even"].includes(n.name))
    return 2*nat(n.args[0])+Number(n.name==="Odd")
  }
  const states=types.map((t,i)=>{
    const root=parse(t),out=i?root.args[1]:root
    assert.equal(out.name,"Output")
    const state=out.args[0],frame=state.args[0].args[0]
    assert.equal(frame.name,"Frame")
    const fields=frame.args[0].args.map(nat)
    assert.equal(fields.length,9)
    return {state:state.text,event:frame.args[1].name,fields}
  })
  const queries=types.map((_,i)=>{
    if(!i)return "Boot<Start<Origin>>"
    const [d,t]=choices[(i-1)%6]
    return `Input<${states[Math.floor((i-1)/6)].state},${d},${t}>`
  })
  const values=a=>a.map(s=>JSON.stringify(s)).join(",\n        ")
  driver(cwd,queries,types)
  if(peerOnly)return {queries,types,states}
  await Bun.write(join(cwd,"src/expected_pipe_tests.blood"),`namespace stellar;
priv fn expected_pipe(left:bool) -> Vec<u64> {
    if left { [${states[2].fields}] } else { [${states[0].fields}] }
}
`)
  const accepted=types.reduce((n,t)=>n+types.filter(v=>t===v).length,0)
  const bits=types.map(t=>{
    const offsets=[...t.matchAll(/RBit<RB[01],/g)].map(m=>m.index+7)
    assert.equal(offsets.length,24)
    return `[${offsets}]`
  })
  console.log(`Stock CLI: ${types.length} inferred and rechecked; matrix expects ${accepted} accepts and ${types.length**2-accepted} rejects`)
  return `namespace stellar;
test "semantic matrix receipts" {
    provide { std.sys.Host } {
        let rules = load_rules(rule_dir()) ?? { assert false; return }
        let tape = CompilerTape { rules }
        let outputs = [${values(types)}]
        let bits:Vec<Vec<u64>> = [${bits.join(",")}]
        let states = [${values(states.map(s=>s.state))}]
        let events = [${values(states.map(s=>s.event))}]
        let fields:Vec<Vec<u64>> = [${states.map(s=>`[${s.fields}]`).join(",")}]
        let inputs = [${values(queries)}]
        let keys:Vec<TypedMsg> = [.Wait,.Left,.Right,.Fire,.LeftFire,.RightFire]
        let jobs = std.sync.Channel.new<TypedMsg>(144)
        let replies = std.sync.Channel.new<Option<Snapshot>>(144)
        defer std.sync.Channel.release(move jobs)
        defer std.sync.Channel.release(move replies)
        for first in keys {
            for second in keys {
                for key in [TypedMsg.New,first,.Quit,second] { assert jobs.try_send(key).is_ok() }
            }
        }
        jobs.close()
        worker(.Resident,"","",rule_dir(),jobs,replies)
        for h in 0u64..36u64 {
            for idx in [0u64,1+h/6,43,7+h] {
                let .Ok(result) = replies.try_recv() else { assert false; return }
                if idx == 43 { assert result is .None; continue }
                let .Some(b) = result else { assert false; return }
                assert b.event == events[idx]
                assert [b.gun,b.x,b.y,b.shots,b.hits,b.quota,b.humans,b.wave,b.score] == fields[idx]
            }
        }
        let ok = 0u64
        for i in 0u64..outputs.len() {
            let before = if i == 0 { "" } else { states[(i-1)/6].clone() }
            let key = if i == 0 { TypedMsg.New } else { keys[(i-1)%6] }
            let req = request_for(key) ?? { assert false; return }
            let original = read_response(req,outputs[i]) ?? { assert false; return }
            tape.state = before.clone()
            tape.answers = Map.new()
            tape.answers.insert("guard","kept")
            for pos in bits[i] {
                let t = outputs[i]
                let bit = if t.byte(pos) == 48 { "1" } else { "0" }
                let changed = "\${t[0..pos]}$bit\${t[pos+1..t.len]}"
                let parsed = read_response(req,changed) ?? { assert false; return }
                assert parsed.state != original.state && parsed.snap == original.snap
                assert accept_answer(mut tape,req,"Receipt<\${inputs[i]},$changed>") is .None
                assert tape.state == before && tape.answers.len() == 1
                assert tape.answers.get_cloned("guard") == .Some("kept")
            }
            for j in 0u64..outputs.len() {
                tape.state = before.clone()
                tape.answers = Map.new()
                tape.answers.insert("guard","kept")
                let line = "Receipt<\${inputs[i]},\${outputs[j]}>"
                let result = accept_answer(mut tape,req,line)
                assert tape.answers.get_cloned("guard") == .Some("kept")
                if outputs[i] != outputs[j] {
                    assert result is .None && tape.state == before && tape.answers.len() == 1
                    continue
                }
                let .Some(b) = result else { assert false; return }
                assert tape.state == states[i] && tape.answers.len() == 2
                let source = "namespace arcade;\\npub fn main() {\\n    let result = receipt(\${inputs[i]} {})\\n    let _state = result\\n}\\n"
                assert tape.answers.get_cloned(source) == .Some(line)
                assert b.event == events[i]
                let projected = [b.gun,b.x,b.y,b.shots,b.hits,b.quota,b.humans,b.wave,b.score]
                assert projected == fields[i]
                ok += 1
            }
        }
        assert ok == ${accepted}
        let boot = request_for(.New) ?? { assert false; return }
        for size in [1023u64,1024,1025] {
            tape.answers = Map.new()
            for k in 0u64..size { tape.answers.insert("old$k","value$k") }
            let prior = tape.state.clone()
            let bad = "Receipt<\${inputs[0]},\${outputs[1]}>"
            assert accept_answer(mut tape,boot,bad) is .None
            assert tape.state == prior && tape.answers.len() == size
            for k in 0u64..size { assert tape.answers.get_cloned("old$k") == .Some("value$k") }
            let valid = "Receipt<\${inputs[0]},\${outputs[0]}>"
            assert accept_answer(mut tape,boot,valid) is .Some(_)
            let kept = size < 1024
            assert tape.answers.len() == if kept { size+1 } else { 1u64 }
            for k in 0u64..size {
                if kept { assert tape.answers.get_cloned("old$k") == .Some("value$k") }
                else { assert tape.answers.get_cloned("old$k") is .None }
            }
        }
    }
}\n`
}
