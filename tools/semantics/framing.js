import assert from "node:assert/strict"

// Deterministic copies of the receive loop. Keep the real Bytes type,
// append_reply, frame validation and errors. Substitute only clock and I/O.
export function framing(src){
  const fn=src.slice(src.indexOf("priv fn receive_line("),src.indexOf("priv fn launch_driver("))
  const reads=fn.slice(fn.indexOf("    let bytes ="))
  assert.equal(reads.split("std.perf.now_ns()").length,4)
  const times=["100u64","100u64+before","100u64+after"]
  const loop=reads.replaceAll("std.perf.now_ns()",()=>times.shift())
    .replace("child.read_stdout_within(mut chunk,5_000_000_000-elapsed)?",
      "fixture_read(mut chunk,mut calls,parts,5_000_000_000-elapsed,before)")
  const cases=[]
  const add=(before,after,parts,expected,calls)=>{
    cases.push(`    assert fixture_receive(${before},${after},[${parts.map(s=>JSON.stringify(s)).join(",")}],${calls}) == "${expected}"`)
  }
  const end=5_000_000_000
  add(end,end,["ok\n"],"timeout",0)
  add(end-1,end,["ok\n"],"timeout",1)
  add(0,end+1,["ok\n"],"timeout",1)
  add(end-2,end-1,["ok\n"],"ok",1)
  add(0,1,["a\nb\n"],"reject",1)
  add(0,1,["a","\nb"],"reject",2)
  add(0,1,["a","b"],"reject",3)
  // All cut sets for the seven-byte wire sample; compare to a single
  // unsplit text oracle. Empty reads are EOF, never fragmentation.
  const wire="A<B,C>\n"
  for(let mask=0;mask<2**(wire.length-1);mask++){
    const parts=[]
    let pos=0
    for(let i=1;i<wire.length;i++)if(mask&(1<<(i-1))){parts.push(wire.slice(pos,i));pos=i}
    parts.push(wire.slice(pos))
    add(0,1,parts,wire.trim(),parts.length)
  }
  return `namespace stellar;
priv fn fixture_read(mut chunk:std.bytes.Bytes,mut calls:u64,parts:Vec<str>,remaining:u64,before:u64) -> u64 {
    assert chunk.len() == 0 && remaining+before == 5_000_000_000
    let pos = calls
    calls += 1
    if pos == parts.len() { return 0 }
    let text = parts[pos]
    for i in 0u64..text.len { chunk.push_byte(text.byte(i)) }
    chunk.len()
}
priv fn fixture_loop(before:u64,after:u64,parts:Vec<str>,mut calls:u64) -> Option<str> fails { std.sys.IoError } {
${loop}
priv fn fixture_receive(before:u64,after:u64,parts:Vec<str>,expected:u64) -> str {
    let calls = 0u64
    let result = try { fixture_loop(before,after,parts,mut calls)? ?? "reject" } catch {
        std.sys.IoError { kind,path } => { assert kind is .TimedOut && path == "stdout"; "timeout" }
    }
    assert calls == expected
    result
}
test "untrusted receipt deterministic framing" {
${cases.join("\n")}
}
`
}
