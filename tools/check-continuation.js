// Reconcile the former forced-exit population against checked operation
// keys, independently of the fault currently selected by each emitter.
import assert from "node:assert/strict"
import {resolve} from "node:path"

const ir=resolve(process.argv[2])
function run(script,...args){
  const result=Bun.spawnSync([process.execPath,"tools/"+script+".js",ir,...args],
    {timeout:360000,maxBuffer:16<<20})
  assert.equal(result.exitCode,0,result.stderr.toString().slice(-1800))
  return result.stdout.toString().trimEnd().split("\n")
}
const groups={"output-link":"output","service-link":"services","boundary-link":"boundaries","cleanup-cfg":"cleanup"}
const inventory=new Map()
for(const line of run("ast/host-paths","--semantics","--list")){
  const [key,location,,op,status]=line.split("\t")
  if(!groups[status])continue
  assert(!inventory.has(key),key)
  inventory.set(key,{key,location,op,suite:groups[status]})
}
assert.equal(inventory.size,326)
const former=new Set()
function mark(owner,...ids){
  for(const id of ids){
    const key=`stellar.${owner}:${id}`
    assert(inventory.has(key)&&!former.has(key),key)
    former.add(key)
  }
}
mark("main",13,83,85,88,92,95,103,347,351)
mark("main/closure0",7,65)
mark("compiler_path",1,9,17,24)
mark("desktop",2,22,24)
mark("desktop/closure0",5)
mark("desktop/closure3",5)
mark("main",1,37,77,80,325,327)
mark("prepare_game",28,31,35)
mark("sibling",0,5,12,15)
mark("typed_shell",4)
mark("update_typed",7,86,103)
mark("direct_turns",5,10,20,30,38,42,45,64,68)
mark("launch_driver",2,7,9,12,14,15,17)
mark("request_type",2,4,7,9,40,86,98,101,104)
mark("sample_delay",1)
mark("ArenaLayer_for_AwardLayer#0",6)
mark("ArenaLayer_for_CardLayer#0",8)
mark("ArenaLayer_for_CellLayer#0",25)
mark("Audio.close",9)
mark("Audio.sound",34,39)
for(const [kind,ids] of Object.entries({Button:[6],Canvas:[5],Column:[5],Label:[9,70,75],Row:[5]}))
  mark("DrawWidget_for_"+kind+"#0",...ids)
for(const [kind,ids] of Object.entries({Card:[8,15],Main:[6,13],Controls:[4,13],Menu:[4,13],Session:[4,13]}))
  mark("PanelBox_for_"+kind+"Box#0",...ids)
mark("TriangleAction_for_ClipSpan#0",11,18)
mark("WaveLayer_for_WaveField#0",36,42)
mark("bar",19)
mark("color",2)
mark("init",12,17,22,28,34,40,45,50,55,60,65,71,200,204,220,226,246)
mark("library",4,13,18)
mark("paint_wave_card",24,28,32,36,40)
mark("tv_arena",5,14,18,22)
mark("typed_draw",5,9,13,17,21,25)
assert.equal(former.size,127)
const counts={output:64,services:26,boundaries:26,cleanup:11}
for(const row of inventory.values()){
  row.previous=former.has(row.key)?"before":row.suite==="cleanup"||
    row.suite==="services"&&["std.sys.Stdio#4","stellar.Audio.sound","stellar.Audio.close","ui.app.Runner.close",
      "std.sync.Channel.release","std.sync.Channel.close"].includes(row.op)?"continued":"after"
}
const all=[...inventory.values()]
// Classify the proposed mutation, not every possible value of the type.
// A tag flip never constructs a new payload, and a count flip cannot
// establish initialized elements, allocation size or ownership.
const risks=new Map()
function risk(reason,...ops){
  for(const op of ops){
    assert(!risks.has(op))
    risks.set(op,reason)
  }
}
risk("invalid C string representation","std.ffi.cstr_static")
risk("unregistered style index","ui.StyleId.none","ui.View.style")
risk("parallel declaration arrays would disagree","ui.View.col","ui.View.row","ui.View.canvas",
  "ui.View.button","ui.View.text","stellar.draw_panel")
risk("invalid vector, map or allocation metadata","BufPush","std.os.args","std.Map.new",
  "std.bytes.Bytes.with_capacity","std.sys.command","std.sys.arg")
risk("invalid string length or path escaping fixture","std.Show#0","std.test.TempDir.path","std.path.parent","std.path.join")
risk("invalid cancellation or task identity","std.tasks.Tasks#2","std.tasks.Tasks#4")
risk("peer may block with stdin detached","std.sys.SpawnOptions.piped")
const tagRisk="tag without matching payload or ownership"
risk(tagRisk,"std.sys.Env.var_non_empty","std.sys.Fs#14",
  "std.test.TempDir.with_prefix","std.test.TempDir.join","std.sys.Fs.copy_file","std.sys.Process#1",
  "std.sync.Channel.recv","stellar.request_for","stellar.request_type","stellar.accept_answer",
  "std.sync.Channel.try_send","std.sys.write_text","std.sys.spawn_io","std.sys.IoChild.write_all",
  "std.sys.IoChild.read_stdout_within")
const safe=new Set(["stellar.award_field","stellar.paint_wave_card","stellar.stamp_cell",
  "ui.canvas.Ctx.line","ui.canvas.Ctx.set_clip","ui.canvas.Ctx.tri_solid","stellar.render_layers",
  "stellar.WaveLayer#0","stellar.AudioHost#10","ui.Font.sized","ui.Insets.unset",
  "stellar.cue_policy","std.tasks.Tasks#0","ui.app.Runner.open","stellar.typed_shell",
  "stellar.update_typed","ui.app.Shell.window","ui.Cmds.after","ui.Cmds.quit"])
for(const [suite,count] of Object.entries(counts))assert.equal(all.filter(r=>r.suite===suite&&r.previous==="before").length,count)
if(process.argv.includes("--inventory")){
  for(const row of all)if(row.previous!=="continued")console.log(JSON.stringify(row))
  process.exit(0)
}
// Build one disposable executable at a time to bound peak disk usage.
for(const [suite,count] of Object.entries(counts)){
  const subset=all.filter(row=>row.suite===suite)
  for(const line of run("check-"+suite,"--list",...(suite==="boundaries"?["--tags"]:[]))){
    const item=JSON.parse(line)
    if(suite==="cleanup"&&!item.detected)continue
    const row=inventory.get(item.key)
    if(item.pipe){
      assert(suite==="boundaries"&&item.companion&&row&&!row.pipe,item.key)
      assert.equal(row.key,"stellar.launch_driver:15")
      assert.equal(row.op,"std.sys.SpawnOptions.piped")
      assert.deepEqual(item.pipe,[
        {mode:"pipe_base",drops:"CBT",peer:"peer:P",outcome:"ok",exit:0},
        {mode:"pipe_null",drops:"CT",peer:"peer:N",outcome:"broken:./peer",exit:0}
      ])
      row.pipe=item.pipe
      continue
    }
    if(item.ownedPath){
      assert(suite==="boundaries"&&item.companion&&row&&!row.ownedPath,item.key)
      row.ownedPath=item.ownedPath
      continue
    }
    if(item.container){
      assert(row&&!row.container,item.key)
      row.container=item.container
      if(item.companion){
        assert.equal(suite,"boundaries")
        continue
      }
      assert.equal(item.key,"stellar.init:246")
    }
    if(item.typedTag){
      assert(suite==="boundaries"&&row?.reason===tagRisk&&!row.typedTag,item.key)
      assert(item.typedTag.events>0&&item.typedTag.exit===0)
      row.typedTag=item.typedTag
      continue
    }
    assert(row?.suite===suite&&!row.detected&&item.detected&&item.normalExit&&item.records.length,item.key)
    row.detected=item.fault??item.detected
    row.field=item.field??item.observation
    row.records=item.records.length
    if(["write-pulse","result-pulse"].includes(row.detected)){
      assert.equal(row.previous,"before")
      assert.notEqual(safe.has(row.op),risks.has(row.op),row.key)
      row.safety=safe.has(row.op)?"safe-alternative":"restore"
      row.reason=risks.get(row.op)
      assert.equal(Boolean(item.propagation),safe.has(row.op),row.key)
      row.propagation=item.propagation
      if(item.cstr){
        assert.equal(row.op,"std.ffi.cstr_static")
        assert.equal(row.suite,"output")
        row.cstr=item.cstr
      }
    }else assert(!item.propagation,row.key)
    assert(!/stop|halt/.test(row.detected))
  }
  assert(subset.every(row=>row.detected))
  console.error(`${suite}: ${count}/${count} former pre-call stops, ${subset.length}/${subset.length} total`)
}
const values=all.filter(r=>r.safety)
assert.equal(values.length,101)
assert.equal(values.filter(r=>r.detected==="write-pulse").length,62)
const verified=values.filter(r=>r.propagation)
assert.deepEqual(Object.fromEntries(Object.keys(counts).map(s=>[s,verified.filter(r=>r.suite===s).length])),
  {output:25,services:8,boundaries:1,cleanup:1})
const tags=values.filter(r=>r.reason===tagRisk)
assert.equal(tags.length,18)
assert(tags.every(r=>r.typedTag&&!r.propagation))
assert.equal(new Set(tags.map(r=>r.typedTag.mode)).size,18)
assert.equal(tags.filter(r=>r.suite==="services").length,8)
const strings=values.filter(r=>r.op==="std.ffi.cstr_static")
assert.equal(strings.length,15)
for(const row of strings){
  const platform={"stellar.library:18":4,"stellar.library:13":5,"stellar.library:4":6}[row.key]
  assert(platform||row.key.startsWith("stellar.init:"))
  assert.deepEqual(row.cstr,(platform?[platform]:[4,5,6]).flatMap(phase=>
    [true,false].map(alias=>({phase,alias,opened:alias||!platform,initialized:alias}))),row.key)
}
assert.equal(strings.flatMap(r=>r.cstr).length,78)
const declarations=values.filter(r=>r.reason==="parallel declaration arrays would disagree")
assert.equal(declarations.length,11)
const styles=values.filter(r=>r.reason==="unregistered style index")
assert.equal(styles.length,6)
for(const line of run("check-declarations")){
  const {key,declaration,style}=JSON.parse(line)
  const row=inventory.get(key)
  if(style){
    assert(styles.includes(row)&&!row.style&&style.drops===4,key)
    assert(style.dy>0&&Math.abs(style.pair[1].y-style.pair[0].y-style.dy)<0.001,key)
    row.style=style
    continue
  }
  assert(declarations.includes(row)&&!row.declaration&&declaration.drops===2,key)
  row.declaration=declaration
}
assert(declarations.every(r=>r.declaration))
assert(styles.every(r=>r.style))
assert.equal(new Set(declarations.map(r=>r.declaration.message)).size,11)
const containers=values.filter(r=>r.reason==="invalid vector, map or allocation metadata")
assert.equal(containers.length,7)
assert.equal(all.filter(r=>r.container).length,7)
const modes={
  "main:13":["argv_direct","argv_both"],
  "direct_turns:5":["cache_last","cache_full","cache_bad"],
  "launch_driver:9":["command_first"],"launch_driver:12":["command_middle"],"launch_driver:14":["command_last"],
  "request_type:9":["bytes_last","bytes_full"]
}
for(const {key,container} of containers){
  if(key==="stellar.init:246"){
    assert.deepEqual(container,[{variant:36,slots:9,platforms:3},{variant:37,slots:0,platforms:3}])
    continue
  }
  assert.deepEqual(container.map(c=>c.mode),modes[key.slice(8)],key)
  assert(container.every(c=>c.events>0&&c.exit===0&&c.drops))
}
const paths=values.filter(r=>r.reason==="invalid string length or path escaping fixture")
assert.equal(paths.length,5)
assert.equal(all.filter(r=>r.ownedPath).length,5)
const pathModes={
  "compiler_path:17":["find_compiler","find_compiler_missing"],
  "sibling:5":["find_parent","find_parent_missing"],
  "sibling:12":["find_name","find_name_missing"],
  "prepare_game:28":["source_other","source_missing"],
  "main:37":["directory_other","directory_missing"]
}
for(const {key,ownedPath} of paths){
  assert.deepEqual(ownedPath.map(c=>c.mode),pathModes[key.slice(8)],key)
  for(const c of ownedPath){
    assert(c.exit===0&&c.events>0)
    assert.equal(c.copiedFile,c.mode==="source_other")
    assert.equal(c.launched,c.mode==="directory_other")
    assert.equal(c.drops,c.launched?"CBT":"")
  }
}
const tasks=values.filter(r=>r.reason==="invalid cancellation or task identity")
assert.equal(tasks.length,3)
for(const line of run("check-tasks")){
  const {key,task}=JSON.parse(line),row=inventory.get(key)
  assert(tasks.includes(row)&&!row.task&&row.suite==="cleanup",key)
  assert.equal(row.op,key==="stellar.main:95"?"std.tasks.Tasks#4":"std.tasks.Tasks#2")
  assert.deepEqual(task.map(c=>c.phase),["none","before","after"])
  assert(task.every(c=>c.completed==="JJIJOC"&&c.lines.at(-1)==="closed"))
  row.task=task
}
assert(tasks.every(r=>r.task))
const pipes=values.filter(r=>r.pipe)
assert.equal(pipes.length,1)
for(const row of values){
  const evidence=[row.propagation,row.typedTag,row.cstr,row.declaration,row.container,row.style,row.ownedPath,row.task,row.pipe]
  assert.equal(evidence.filter(Boolean).length,1,row.key)
}
console.error(`value propagation: native=${verified.length} cstr=${strings.length} typed-source=${tags.length} declarations=${declarations.length} containers=${containers.length} styles=${styles.length} paths=${paths.length} tasks=${tasks.length} pipes=${pipes.length} total=${values.length}/101 restore-only=0`)
const propagated=all.filter(r=>["exchange-token","drain-scope"].includes(r.detected))
assert.equal(propagated.filter(r=>r.detected==="exchange-token").length,5)
assert.equal(propagated.length,6)
for(const row of propagated)row.argumentEvidence="native"
const serviceArgs=new Map([["stellar.desktop:24","ui.app.Runner.reconcile_windows"],
  ["stellar.main:325","std.sync.Channel.close"],["stellar.main:327","std.tasks.Task.join_ok"]])
for(const line of run("check-arguments")){
  const {key,observed,normalExit}=JSON.parse(line)
  const row=inventory.get(key)
  assert(row?.detected==="argument-pulse"&&normalExit&&observed&&serviceArgs.has(key),key)
  assert.equal(row.op,serviceArgs.get(key))
  serviceArgs.delete(key)
  row.argumentEvidence="source-fixture"
  row.observed=observed
}
assert.equal(serviceArgs.size,0)
assert.equal(all.filter(r=>r.argumentEvidence).length,9)
console.error("argument propagation: native=6/6 source-fixture=3/3")
const after=all.filter(row=>row.previous==="after").length
assert.equal(after,159)
console.error(`before=${former.size} after=${after} previously_continued=${all.length-after-former.size} detected=${all.length} forced_exits=0`)
if(process.argv.includes("--values"))for(const row of values)console.log(JSON.stringify(row))
else if(process.argv.includes("--list"))for(const row of all)console.log(JSON.stringify(row))
