// Inject complete, syntactically valid receipts at the process boundary.
// Both fake compilers claim success, even for the relabelled answer.
import {mkdtempSync,cpSync,rmSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {tmpdir,homedir} from "node:os"
import assert from "node:assert/strict"
import {framing} from "./semantics/framing.js"
const cwd=mkdtempSync(join(tmpdir(),"stellar-transport-"))
process.env.STELLAR_TEST_DRIVER=join(process.cwd(),"blood-direct")
try{
  for(const file of ["src","typed","package.blood","package.lock"])
    cpSync(file,join(cwd,file),{recursive:true})
  const fake=join(cwd,"reply")
  await Bun.write(join(cwd,"src/framing_tests.blood"),framing(await Bun.file("src/direct.blood").text()))
  writeFileSync(fake,`#!${process.execPath}
import {readFileSync,appendFileSync,existsSync,writeSync} from "node:fs"
import {join} from "node:path"
const stock=process.argv[2]==="check",dir=stock?process.cwd():process.argv[2]
function reply(){
  const source=readFileSync(join(dir,"main.blood"),"utf8")
  const input=source.match(/receipt\\((\\S+) \\{\\}\\)/)[1]
  const boot=input.startsWith("Boot<"),wrong=input.endsWith(",Right,Wait>")
  const flag=join(dir,stock?"cli-seed":"pipe-seed")
  const corrupt=!boot&&!wrong&&!existsSync(flag)
  if(corrupt)appendFileSync(flag,"1")
  const output=readFileSync(join(dir,boot?"opening":corrupt?"changed":"left"),"utf8")
  appendFileSync(${JSON.stringify(join(cwd,"log"))},[stock?"cli":"pipe",boot?"boot":wrong?"forged":corrupt?"seed":"valid"].join(":")+"\\n")
  return "Receipt<"+input+","+output+">"
}
if(stock){
  if(!readFileSync("main.blood","utf8").includes(": StateReveal = result"))process.exit(0)
  console.log(JSON.stringify({diagnostics:["[check] rejected type_mismatch: expected \`arcade.StateReveal\`, found \`arcade."+reply()+"\`"]}))
  process.exitCode=1
}else if(existsSync(join(dir,"scenario"))){
  const scenario=readFileSync(join(dir,"scenario"),"utf8")
  const boot=readFileSync(join(dir,"boot-line"),"utf8")+"\\n"
  const left=readFileSync(join(dir,"left-line"),"utf8")+"\\n"
  let n=0
  for await(const command of console){
    if(command!=="check")process.exit(3)
    appendFileSync(join(dir,"commands"),"x")
    if(++n===1){writeSync(1,boot);continue}
    if(n===3&&scenario==="split-stale"){writeSync(1,boot);continue}
    if(n>2)process.exit(4)
    if(scenario==="split-stale"){
      writeSync(1,"Receipt<broken>\\n")
    }else if(scenario==="exact"||scenario==="overflow"){
      const size=scenario==="exact"?65536:65537
      const data=left.padStart(size," ")
      writeSync(1,data.slice(0,65530))
      await Bun.sleep(20)
      writeSync(1,data.slice(65530))
    }else if(scenario==="multi")writeSync(1,left+boot)
    else if(scenario==="stale"){await Bun.sleep(25);writeSync(1,boot)}
    else if(scenario==="slow"){
      writeSync(1," ")
      await Bun.sleep(2800)
      writeSync(1," ")
      await Bun.sleep(2800)
      writeSync(1,left)
    }else if(scenario==="illegal")writeSync(1,Buffer.from([0xff,10]))
    else if(scenario==="partial"){writeSync(1,left.slice(0,-1));break}
    else if(scenario==="invalid")writeSync(1,"Receipt<broken>\\n")
    else process.exit(5)
  }
}else{
  for await(const line of console)console.log(reply())
}
`,{mode:0o700})
  await Bun.write(join(cwd,"src","transport_tests.blood"),`namespace stellar;
test "untrusted receipt transport" {
    provide { std.sys.Host } {
        let td = std.r#test.TempDir.with_prefix("stellar-transport-")?
        defer std.r#test.TempDir.close_quiet(move td)
        prepare_game(td)?
        let tmp = std.r#test.TempDir.with_prefix("stellar-library-")?
        defer std.r#test.TempDir.close_quiet(move tmp)
        prepare_game(tmp)?
        let library_dir = tmp.path()
        let child = launch_driver(test_driver(),library_dir)?
        defer std.sys.IoChild.abort(move child)
        let boot = library_output(mut child,library_dir,"Boot<Start<Origin>>") ?? { assert false; return }
        let first = parse_output(boot) ?? { assert false; return }
        let left = library_output(mut child,library_dir,"Input<\${first.state},Left,Wait>") ?? { assert false; return }
        let good = parse_output(left) ?? { assert false; return }
        let changed = left.replace("Seed<RBit<RB0,","Seed<RBit<RB1,")
        let forged = parse_output(changed) ?? { assert false; return }
        assert forged.state != good.state && forged.snap == good.snap
        std.sys.write_text(td.join("changed")?,changed)?
        std.sys.write_text(td.join("opening")?,boot)?
        std.sys.write_text(td.join("left")?,left)?
        for mode in [Engine.Stock,.Direct] {
            let jobs = std.sync.Channel.new<TypedMsg>(4)
            let results = std.sync.Channel.new<Option<Snapshot>>(4)
            defer std.sync.Channel.release(move jobs)
            defer std.sync.Channel.release(move results)
            for key in [TypedMsg.New,.Right,.Left,.Left] { assert jobs.try_send(key).is_ok() }
            jobs.close()
            if mode is .Stock {
                let tape = CompilerTape { compiler:compiler_path(),dir:td.path() }
                for key in [TypedMsg.New,.Right,.Left,.Left] {
                    let next = stock_turn("${fake}",td.path(),mut tape,key)
                    assert results.try_send(move next).is_ok()
                }
            }
            else { assert direct_turns(compiler_path(),"${fake}",td.path(),jobs,results)? }
            assert results.try_recv() is .Ok(.Some(a)) && a == first.snap
            assert results.try_recv() is .Ok(.None)
            assert results.try_recv() is .Ok(.None)
            assert results.try_recv() is .Ok(.Some(b)) && b == good.snap
        }
    }
}
`+await Bun.file("tools/semantics/receive.blood").text().then(s=>s.replace("namespace stellar;","").replaceAll("DRIVER_PATH",fake)))
  const result=Bun.spawnSync([process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood"),"test","--db",join(cwd,"db"),"-k","untrusted receipt","--timeout","120"],
    {cwd,env:{...process.env,BLOOD_NO_VERDICT_CACHE:"1"},stdout:"inherit",stderr:"inherit"})
  assert.equal(result.exitCode,0)
  const log=(await Bun.file(join(cwd,"log")).text()).trim().split("\n")
  assert.deepEqual(log,["cli","pipe"].flatMap(mode=>["boot","forged","seed","valid"].map(k=>mode+":"+k)))
  console.log("CLI and pipe: forged Right and invisible seed change rejected, fresh Left from original state accepted")
  console.log("Direct framing: warmed cache, boundary crossing, multiple/stale replies, malformed data, EOF, deadline and 64 split patterns")
  if(process.argv.includes("--mutation")){
    // Negative control: change only the disposable game, keeping its
    // receipt-label check intact, and require the forged turn to be caught.
    const file=join(cwd,"src","direct.blood")
    const src=await Bun.file(file).text()
    const clockFile=join(cwd,"src/framing_tests.blood")
    for(const [name,old,change,filter] of [
      ["overrun","n > 65536-used","n > 65537-used","reply chunks enforce"],
      ["embedded LF","i+1 != n","i+1 > n","reply byte alphabet"],
      ["pre-read deadline","elapsed >= 5_000_000_000","elapsed > 5_000_000_000","untrusted receipt deterministic"],
      ["post-read deadline","now_ns()-start >= 5_000_000_000","now_ns()-start > 5_000_000_000","untrusted receipt deterministic"]
    ]){
      assert.equal(src.split(old).length,2)
      const changed=src.replace(old,change)
      await Bun.write(file,changed)
      await Bun.write(clockFile,framing(changed))
      const mutant=Bun.spawnSync([process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood"),"test","--db",join(cwd,"db"),"-k",filter,"--timeout","60"],
        {cwd,env:{...process.env,BLOOD_NO_VERDICT_CACHE:"1"},timeout:90000})
      const output=mutant.stdout.toString()+mutant.stderr.toString()
      assert(mutant.exitCode===1&&output.includes(filter)&&/executed=1 passed=0 failed=1/.test(output)&&/assert failed|assertion_failed/.test(output),output)
      console.log(`Negative control: detected ${name}`)
    }
    await Bun.write(clockFile,framing(src))
    const check="if (compiler_check(tape.compiler,tape.dir,check,0) ?? Option.None) is .None"
    assert.equal(src.split(check).length,2)
    for(const [direction,condition] of [["Right","true"],["seed",'input.ends_with(",Left,Wait>")']]){
      // Keep the Right check in the second build so that only the
      // invisible seed substitution can trip its rejection assertion.
      const replacement=check.replace("if ",`if !(${condition.replace("input.ends_with", "line.contains")}) && `)
      await Bun.write(file,src.replace(check,replacement))
      await Bun.write(join(cwd,"log"),"")
      const mutant=Bun.spawnSync([process.env.BLOOD_BIN??join(homedir(),".blood/bin/blood"),"test","--db",join(cwd,"db"),"-k","untrusted receipt transport","--timeout","120"],
        {cwd,env:{...process.env,BLOOD_NO_VERDICT_CACHE:"1"}})
      const output=mutant.stdout.toString()+mutant.stderr.toString()
      assert(mutant.exitCode===1&&/failed=1/.test(output)&&/assert failed|assertion_failed/.test(output)&&/untrusted receipt transport/.test(output),output)
      const recorded=(await Bun.file(join(cwd,"log")).text()).trim().split("\n")
      assert.deepEqual(recorded.slice(0,3),["cli:boot","cli:forged","cli:seed"])
      console.log(`Negative control: detected verifier bypass (${direction})`)
    }
  }
}finally{rmSync(cwd,{recursive:true,force:true})}
