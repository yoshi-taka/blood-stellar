import assert from "node:assert/strict"
import {join} from "node:path"
import {writeFileSync} from "node:fs"

// Copy only the functions under test. Record the selected arm at execution
// time, and compare both the copy and the untouched function to the model.
export function timing(src){
  const fn=name=>{
    const start=src.indexOf("priv fn "+name)
    assert(start>=0)
    return src.slice(start,src.indexOf("\n}",start)+2)
      .replace("fn "+name,"fn trace_"+name).replace("(", "(mut trace:Vec<str>,")
  }
  return fn("event_op").replace(/=> event_rule\((\w+) \{\}\)/g,
      '=> { trace.push("$1"); event_rule($1 {}) }')+"\n"+
    fn("sample_delay").replace("return .None","trace.push(\"blocked\"); return .None")
      .replace("{ return .None }",'{ trace.push("expired"); return .None }')
      .replace(/(\w+)\.pick\(Panel<(\w)>/g,'trace.push("$2"); $1.pick(Panel<$2>')
      .replace(/RowFlag.enabled\(Panel<(\w)>/g,'trace.push("$1"); RowFlag.enabled(Panel<$1>')+"\n"+
    fn("refresh_wait").replace("{ due }",'{ trace.push("due"); due }')
      .replace("{ earliest }",'{ trace.push("floor"); earliest }')
      .replace("{ target-clock }",'{ trace.push("wait"); target-clock }')
      .replace("{ SfxNumber.value",'{ trace.push("minimum"); SfxNumber.value')
}

export function pipe(src){
  const read=src.slice(src.indexOf("priv fn request_type"),src.indexOf("priv fn launch_driver"))
    .replace("request_type(","trace_request(mut log:Vec<str>,")
    .replace('child.write_all("check\\n")?',`child.write_all("check\\n")?
    log.push("sent")`)
    .replace("== 0 { return .None }",'== 0 { log.push("eof"); return .None }')
    .replace("!append_reply(mut bytes,chunk) { return .None }",'!append_reply(mut bytes,chunk) { log.push("encoding"); return .None }')
    .replace("bytes.to_str() ?? return .None",'bytes.to_str() ?? { log.push("encoding"); return .None }')
    .replace("return .Some(line", 'log.push("line"); return .Some(line')
    .replace("\n    .None\n",'\n    log.push("limit")\n    .None\n')
  const loop=src.slice(src.indexOf("priv fn direct_turns"))
    .replace("direct_turns(","trace_pipe(mut log:Vec<str>,")
    .replace("defer std.sys.IoChild.abort(move child)",'defer { std.sys.IoChild.abort(move child); log.push("abort") }')
    .replace("request_type(mut child","trace_request(mut log,mut child")
    .replace("let next = accept_answer(mut tape,request,line)",`let before = tape.state.clone()
        let next = accept_answer(mut tape,request,line)
        log.push(if next is .None { "reject" } else { "accept" })
        log.push(if tape.state == before { "same" } else { "changed" })
        log.push("cache:\${tape.answers.len()}")`)
    .replace("is_ok() { return ",'is_ok() { log.push("full"); return ')
  return read+loop
}

export function driver(cwd,queries,types){
  // Fresh stock Play/FilmStep values. The peer knows the entire expected
  // request bytes, including the seed; never echo a label from the worker.
  const file=join(cwd,"mock-driver")
  const expected=[0,2,3].map(i=>({
    source:`namespace arcade;\npub fn main() {\n    let result = receipt(${queries[i]} {})\n    let _state = result\n}\n`,
    line:`Receipt<${queries[i]},${types[i]}>`
  }))
  writeFileSync(file,`#!${process.execPath}
import {readFileSync,writeFileSync,writeSync,readSync,fstatSync} from "node:fs"
if(process.argv.length===5 && process.argv.includes("extra argument with spaces and owned storage")){
  writeFileSync("work/argv.json",JSON.stringify(process.argv.slice(2)))
  for await(const cmd of console)process.exit(cmd==="check"?2:3)
  process.exit(4)
}
const [dir,headers]=process.argv.slice(2)
if(headers!=="--headers"||process.argv.length!==4)process.exit(2)
const mode=readFileSync(dir+"/scenario","utf8")
if(mode==="stdin-probe"){
  const detached=fstatSync(0).isCharacterDevice()
  if(detached&&readSync(0,Buffer.alloc(1),0,1,null)!==0)process.exit(9)
  writeSync(1,detached?"N":"P")
  if(detached)process.exit(0)
}
if(mode==="startup"){
  const expected="namespace arcade;\\npub fn main() {\\n    let t0 = infer(Tag<Start<Origin>> {})\\n    let result = output(t0)\\n    let _state = result\\n}\\n"
  if(readFileSync(dir+"/main.blood","utf8")!==expected)process.exit(8)
  writeSync(1,"ready\\n")
  process.exit(0)
}
const q=${JSON.stringify(expected)}
let n=0
for await(const cmd of console){
  const source=readFileSync(dir+"/main.blood","utf8")
  const step=mode==="recover"?[0,2,1][n]:0
  if(cmd!=="check"||source!==q[step]?.source)process.exit(3)
  if(mode==="directory")writeFileSync("work/directory.json",JSON.stringify({dir,source}))
  n++
  if(mode==="newline"){writeSync(1,"\\n");continue}
  if(mode==="eof")process.exit(4)
  if(mode==="partial"){writeSync(1,q[0].line);process.exit(5)}
  if(mode==="invalid"){writeSync(1,Buffer.from([255,10]));process.exit(6)}
  if(mode==="limit"){writeSync(1,"x".repeat(65536));process.exit(7)}
  if(mode==="timeout")await Bun.sleep(6500)
  if(mode==="recover"&&n===2){console.log(q[1].line);continue}
  if(mode==="malformed"){console.log("Receipt<broken>");continue}
  const text="  arcade."+q[step].line.replaceAll(",",", ")+"  \\n"
  if(mode==="split"){writeSync(1,text.slice(0,15));await Bun.sleep(30);writeSync(1,text.slice(15))}
  else writeSync(1,text)
}
`,{mode:0o700})
  return file
}
