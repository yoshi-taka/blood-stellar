import assert from "node:assert/strict"
import {mkdtempSync,readFileSync,writeFileSync,cpSync,rmSync,readdirSync,renameSync} from "node:fs"
import {join} from "node:path"
import {homedir,tmpdir} from "node:os"

// Production lowering: the two token results come from the same frame.
// The first feeds the parent exchange, the second is captured for the job.
const main=readFileSync(process.argv[2],"utf8").split("\tstellar.main\t0\t")[1].split("\nbody\t")[0]
const ops=main.split("\n").filter(l=>l.startsWith("op\t")).map(l=>l.split("\t"))
for(const [i,method] of [[88,2],[92,3],[95,4],[103,2]]){
  assert.equal(ops[i][2],"std.tasks.Tasks#"+method)
  assert.equal(ops[i][7],"std.tasks.PoolTasks#"+method)
  if(i!==92)assert.equal(ops[i][3].split(",")[0],ops[88][3].split(",")[0])
}
for(const i of [88,89,90,91,95,103])assert.equal(ops[i][4],ops[i+1][3])
assert.equal(ops[95][1],ops[103][1])
assert.equal(ops[96][4],ops[304][3])
assert.equal(ops[104][4],ops[138][3])

function instrument(body){
  const pool=body.split("\n").filter(l=>l.includes("call fastcc")&&l.includes("@blood$std.tasks.PoolTasks_"))
  const frames=pool.filter(l=>l.includes("sret(")).map(l=>l.match(/align 8 (%slot_\d+),/)[1])
  assert.equal(frames.length,5)
  const [outer,,inner]=frames
  const tokens=pool.filter(l=>l.includes("{ i64, i64 }")&&l.endsWith(`(ptr ${inner})`))
  assert.equal(tokens.length,4)
  const method=l=>l.match(/@blood\$\S+?\(/)[0]
  assert.equal(new Set(tokens.map(method)).size,1)
  const forks=pool.filter(l=>l.includes(`, ptr ${inner},`))
  assert.equal(forks.length,2)
  assert.equal(method(forks[0]),method(forks[1]))
  assert(pool.indexOf(tokens[0])+2===pool.indexOf(tokens[1]))
  assert.equal(method(pool[pool.indexOf(tokens[0])+1]),method(pool[0]))
  assert.equal(pool.indexOf(tokens[2])+1,pool.indexOf(forks[0]))
  assert.equal(pool.indexOf(tokens[3])+1,pool.indexOf(forks[1]))
  // Borrow only a live ancestor's full CancelToken. Keep the explicit
  // inner token used to trigger cancellation and the second fork intact.
  for(const [index,id] of [[0,88],[2,103]]){
    const line=tokens[index],reg=line.trim().split(" ")[0]
    body=body.replace(line,()=>`${line.replace(reg,`%orig${id}`)}
${line.replace(reg,`%alt${id}`).replace(inner,outer)}
  %mode${id} = call i32 @task_choice()
  %use${id} = icmp eq i32 %mode${id}, ${id}
  ${reg} = select i1 %use${id}, { i64, i64 } %alt${id}, { i64, i64 } %orig${id}`)
  }
  // Swap the two fully assembled linear handles before their first ID
  // read. Both remain in the same live scope. No outcome box is shared.
  const ids=[...body.matchAll(/^  %\w+ = call fastcc i64 @blood\$std\.tasks\.Task\.id_\w+\$\w+\(ptr (%slot_\d+)\)$/gm)]
  assert.equal(ids.length,2)
  assert(body.indexOf(forks[1])<ids[0].index)
  const [a,b]=ids.map(m=>m[1])
  assert.notEqual(a,b)
  const type=slot=>body.match(new RegExp(`^  ${slot} = alloca (%S_\\w+), align 8$`,"m"))[1]
  const ty=type(a)
  assert.equal(ty,type(b))
  body=body.replace(ids[0][0],()=>`  %mode95 = call i32 @task_choice()
  %use95 = icmp eq i32 %mode95, 95
  %left95 = load ${ty}, ptr ${a}, align 8
  %right95 = load ${ty}, ptr ${b}, align 8
  %first95 = select i1 %use95, ${ty} %right95, ${ty} %left95
  %next95 = select i1 %use95, ${ty} %left95, ${ty} %right95
  store ${ty} %first95, ptr ${a}, align 8
  store ${ty} %next95, ptr ${b}, align 8
${ids[0][0]}`)
  const exits=pool.filter(l=>l.includes("call fastcc i8"))
  assert.equal(exits.length,2)
  for(const [i,slot] of [inner,outer].entries()){
    assert(exits[i].endsWith(`(ptr ${slot})`))
    body=body.replace(exits[i],()=>exits[i]+`\n  call i32 @putchar(i32 ${i?79:73})`)
  }
  return body.replace(/^  .*call fastcc .*@blood\$std\.(tasks\.Task\.join_ok|sync\.WaitFlag\.close).*$/gm,
    (line,name)=>line+`\n  call i32 @putchar(i32 ${name.startsWith("tasks")?74:67})`)
}

const cwd=mkdtempSync(join(tmpdir(),"stellar-tasks-"))
function run(cmd,dir,env={}){
  const r=Bun.spawnSync(cmd,{cwd:dir,env:{...process.env,...env},timeout:cmd[0]==="./probe"?12000:180000})
  assert.equal(r.exitCode,0,r.stderr.toString().slice(-1500))
  return r
}
try{
  writeFileSync(join(cwd,"package.blood"),'Package { toolchain: "0.0.28", name: "stellar", entry: "stellar.main" }')
  cpSync("tools/semantics/tasks.blood",join(cwd,"main.blood"))
  run([join(homedir(),".blood/bin/blood"),"build","--emit","ir","--db","db","-o","llvm"],cwd)
  rmSync(join(cwd,"db"),{recursive:true})
  const dir=join(cwd,"llvm")
  let count=0
  for(const f of readdirSync(dir).filter(f=>f.endsWith(".ll"))){
    const path=join(dir,f),src=readFileSync(path,"utf8")
    const code=src.replace(/^define hidden .*stellar_stellar\.main\$.*\n[\s\S]*?^}/gm,body=>{
      count++
      return instrument(body)
    })
    if(code!==src)writeFileSync(path,code+"\ndeclare i32 @task_choice()\ndeclare i32 @putchar(i32)\n")
  }
  assert.equal(count,1)
  writeFileSync(join(dir,"choice.c"),'#include <stdlib.h>\nint task_choice(void){return atoi(getenv("TASK_CHOICE"));}\n')
  const script=readFileSync(join(dir,"bootstrap.sh"),"utf8").replace(".obj/*.o -lm",".obj/*.o choice.c -lm")
  writeFileSync(join(dir,"build.sh"),script)
  run(["sh","build.sh"],dir)
  renameSync(join(dir,"blood0"),join(cwd,"probe"))
  rmSync(dir,{recursive:true})
  const baseline=[]
  for(const id of [0,88,95,103]){
    const cases=[]
    for(const phase of ["none","before","after"]){
      const cancel=phase!=="none",late=phase==="after"
      const args=late?["--cancel","--late"]:cancel?["--cancel"]:[]
      const result=run(["./probe",...args],cwd,{TASK_CHOICE:String(id),BLOOD_THREADS:"4"})
      const lines=result.stderr.toString().trimEnd().split("\n")
      const values=[10+Number(!late&&cancel&&id!==103),30+Number(!late&&cancel)]
      if(id===95)values.reverse()
      assert.deepEqual(lines,[...(late?["published"]:[]),`parent:${cancel&&id!==88}`,`first:${values[0]}`,`next:${values[1]}`,"second:20","closed"],`${id}:${phase}`)
      assert.equal(result.stdout.toString(),"JJIJOC")
      if(!id)baseline.push(lines)
      else if(phase==="before")assert.notDeepEqual(lines,baseline[1])
      cases.push({phase,lines,completed:"JJIJOC"})
    }
    if(id)console.log(JSON.stringify({key:`stellar.main:${id}`,task:cases}))
  }
}finally{rmSync(cwd,{recursive:true,force:true})}
