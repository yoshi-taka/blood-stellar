// Companion to the exact LLVM service probes. Keep the resident worker,
// run a second valid fork, and identify each join by its returned payload.
import assert from "node:assert/strict"
import {cpSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {homedir,tmpdir} from "node:os"
import {fixture} from "./semantics/service-ir.js"

const cwd=mkdtempSync(join(tmpdir(),"stellar-arguments-"))
function edit(file,changes){
  const path=join(cwd,"src",file)
  let src=readFileSync(path,"utf8")
  for(const [from,to] of changes){
    assert.equal(src.split(from).length,2,from)
    src=src.replace(from,to)
  }
  writeFileSync(path,src)
}
try{
  for(const f of ["src","package.blood","package.lock","typed"])cpSync(f,join(cwd,f),{recursive:true})
  fixture(cwd)
  edit("driver.blood",[
    ["fn ServiceRunner.reconcile_windows(r:ServiceRunner) { assert r.calls <= 2 }",
     `fn ServiceRunner.reconcile_windows(mut r:ServiceRunner) -> bool {
        if r.sh.opened { r.calls += 1 }
        r.sh.opened
    }`]
  ])
  edit("play.blood",[
    ["let now = std.perf.now_ns()","let now = 100000000u64"],
    ["let clock = std.perf.now_ns()","let clock = 100000001u64"],
    ["estimated:bool,direct:bool) -> u8 needs { ui.WindowHost, AudioHost }",
     "estimated:bool,direct:bool,closed:bool) -> u8 needs { ui.WindowHost, AudioHost, std.sys.Stdio }"],
    ["    r.reconcile_windows()",`    r.sh.opened = !closed
    let opened = r.reconcile_windows()
    let calls = r.calls
    std.sys.Stdio.eprintln("probe:window:$opened:$calls")
    r.sh.opened = true
    r.calls = 0`],
    ["let task = fork { worker(engine,compiler,driver,dir,jobs,results) }",
     `let extra = std.sync.Channel.new<TypedMsg>(1)
            defer std.sync.Channel.release(move extra)
            let task = fork { worker(engine,compiler,driver,dir,jobs,results); 11u64 }
            let spare = fork { 22u64 }`],
    ["clock_mode(engine))","clock_mode(engine),args.contains(\"--window\"))"],
    [`            jobs.close()
            std.tasks.Task.join_ok(move task)`,
     `            if args.contains("--channel") { extra.close() } else { jobs.close() }
            let a = jobs.is_closed()
            let b = extra.is_closed()
            std.sys.Stdio.eprintln("probe:close:$a:$b")
            if !a { jobs.close() }
            if !b { extra.close() }
            assert jobs.is_closed() && extra.is_closed()
            let order = if args.contains("--task") {
                let x = std.tasks.Task.join_ok(move spare)
                let y = std.tasks.Task.join_ok(move task)
                x * 100 + y
            } else {
                let x = std.tasks.Task.join_ok(move task)
                let y = std.tasks.Task.join_ok(move spare)
                x * 100 + y
            }
            std.sys.Stdio.eprintln("probe:join:$order")`]
  ])
  const db=join(cwd,"db"),temp=join(cwd,"temp"),game=join(cwd,"game")
  mkdirSync(temp)
  const build=Bun.spawnSync([join(homedir(),".blood/bin/blood"),"build","--db",db,"-o",game],{cwd,timeout:180000})
  assert.equal(build.exitCode,0,build.stderr.toString().slice(0,1800))
  rmSync(db,{recursive:true,force:true})
  const baseline=["probe:window:true:1","probe:close:true:false","probe:join:1122"]
  const tests=[
    ["stellar.desktop:24","--window","probe:window:false:0"],
    ["stellar.main:325","--channel","probe:close:false:true"],
    ["stellar.main:327","--task","probe:join:2211"]
  ]
  for(const [i,[key,flag,change]] of [[null],...tests].entries()){
    const r=Bun.spawnSync([game,...(flag?[flag]:[])],{cwd,timeout:15000,env:{...process.env,TMPDIR:temp}})
    const text=r.stderr.toString().trim()
    assert.equal(r.exitCode,0,text)
    assert.deepEqual(readdirSync(temp),[])
    const actual=text.split("\n"),want=baseline.slice()
    if(key){
      assert.notDeepEqual(actual,baseline)
      want[i-1]=change
    }
    assert.deepEqual(actual,want)
    if(key)console.log(JSON.stringify({key,observed:actual[i-1],normalExit:true}))
  }
}finally{rmSync(cwd,{recursive:true,force:true})}
