// Stock 0.0.26 bootstrap LLVM, macOS arm64. Match before clang can
// merge cleanup blocks. Identify each site by owner, checked basic
// block, opcode and ordinal within that block, never by its exit.
import assert from "node:assert/strict"
import {readFileSync,writeFileSync,readdirSync} from "node:fs"
import {join} from "node:path"
import {pulse} from "./continuation.js"

const functions={main:"main\\$",desktop:"desktop\\$",direct_turns:"direct_turns_", "main/closure0":"main_"}
const tasks=new Map([[83,3],[85,0],[88,2],[92,3],[103,2],[95,4],[347,3],[351,1],[7,3],[65,3]])
// Query TLS with None before and after the real exchange. A missing
// installation is repaired only after observing the returned and live tokens.
function exchange(line,site,arg,allocas){
  const {id}=site,p=`%ex${id}`,pair="{ i64, i64 }"
  const [,reg,fn]=line.match(/^  (%\w+) = (call fastcc .*?)\(ptr %\w+\)$/)
  site.field="next token option"
  site.fault="exchange-token"
  for(const slot of ["none","alt","prior","ret","live","restored"])
    allocas.push(`  ${p}_${slot} = alloca [3 x i64], align 8`)
  const query=(slot,input="none",r=p+"_"+slot+"val")=>`  ${r} = ${fn}(ptr ${p}_${input})
  store ${pair} ${r}, ptr ${p}_${slot}, align 8`
  return `  store [3 x i64] zeroinitializer, ptr ${p}_none, align 8
  store [3 x i64] zeroinitializer, ptr ${p}_alt, align 8
  ${p}_tag = load i8, ptr ${arg}
  ${p}_new = xor i8 ${p}_tag, 1
  store i8 ${p}_new, ptr ${p}_alt
  ${p}_mask = call i64 @audit_mask(i32 ${id})
  ${p}_active = icmp ne i64 ${p}_mask, 0
  ${p}_sent = select i1 ${p}_active, ptr ${p}_alt, ptr ${arg}
${query("prior")}
${query("ret","sent",reg)}
${query("live")}
  ${p}_repair = select i1 ${p}_active, ptr ${arg}, ptr ${p}_none
  ${p}_discard = ${fn}(ptr ${p}_repair)
${query("restored")}
  call void @audit_exchange(i32 ${id}, ptr ${arg}, ptr ${p}_sent, ptr ${p}_prior, ptr ${p}_ret, ptr ${p}_live, ptr ${p}_restored)`
}
export function instrument(dir,ir,sites){
  const blocks=new Map(),found=new Set(),methods=new Map()
  let name,bb
  for(const line of readFileSync(ir,"utf8").split("\n")){
    const [kind,ids,owner]=line.split("\t")
    if(kind==="body"){name=owner;bb=0}
    if(kind!=="block")continue
    const keys=ids.split(",").map(id=>`${name}:${id}`).filter(k=>sites.has(k))
    if(keys.length)blocks.set(`${name}:${bb}`,keys)
    bb++
  }
  const sources=new Map()
  for(const file of readdirSync(dir).filter(f=>f.endsWith(".ll"))){
    const path=join(dir,file),src=readFileSync(path,"utf8")
    if(/define (?:hidden|internal) fastcc .*@blood\$(?:stellar_stellar\.(?:main|direct_turns|desktop)|std\.sync\.Channel.try_send_)/.test(src))sources.set(path,src)
  }
  // Only the headless driver creates input. Use the game's own two
  // channel specializations, exposing a C wrapper in their defining shard.
  let wrappers=0
  for(const [file,src] of sources){
    let extra=""
    for(const [,symbol,ty,size] of src.matchAll(/^define (?:internal|hidden) fastcc void (@blood\$std\.sync\.Channel\.try_send_\w+\$\w+)\(ptr .*?sret\((%\w+)\) align 8 dereferenceable\((\d+)\)/gm)){
      assert(["32","288"].includes(size))
      const job=size==="32"
      extra+=`
define void @audit_${job?"job":"fill"}(ptr %chan, i64 %key) {
  %out = alloca ${ty}, align 8
  ${job?`%msg = insertvalue { i64, i64 } zeroinitializer, i64 %key, 0`:`%msg = alloca [272 x i8], align 8
  store [272 x i8] zeroinitializer, ptr %msg, align 8`}
  call fastcc void ${symbol}(ptr sret(${ty}) align 8 %out, ptr %chan, ${job?"{ i64, i64 }":"ptr"} %msg)
  ret void
}
`
      wrappers++
    }
    sources.set(file,src+extra)
  }
  assert.equal(wrappers,2)
  for(const [file,src] of sources){
    let code=src
    for(const [owner,pattern] of Object.entries(functions)){
      const fn=new RegExp(`^define hidden fastcc [^\\n]*@blood\\$stellar_stellar\\.${pattern}[^\\n]*\\n[\\s\\S]*?^\\}`,"gm")
      code=code.replace(fn,body=>{
        if(owner==="desktop"){
          // No window/audio objects are constructed. Keep both original
          // unwind chains and their returns, omitting the device drops.
          assert(body.includes("br label %bb_0\nbb_0:"))
          body=body.replace("br label %bb_0\nbb_0:",`%audit_ok = call i32 @audit_input(ptr %arg_0, ptr %arg_1)
  %audit_normal = icmp ne i32 %audit_ok, 0
  br i1 %audit_normal, label %bb_14, label %bb_4
bb_0:`)
          for(const n of [18,20,22,24]){
            const close=new RegExp(`bb_${n}:\\n  %r_\\d+ = call .*?(?:Runner|Audio)\\.close.*\\n  call void @__blood_drop_.*\\n  br label %bb_${n+1}\\n`)
            assert(close.test(body))
            body=body.replace(close,`bb_${n}:\n  br label %bb_${n+1}\n`)
          }
        }
        const allocas=[]
        const patched=body.replace(/^bb_(\d+):\n[\s\S]*?(?=^bb_\d+:|^})/gm,(block,b)=>{
          const keys=blocks.get(`stellar.${owner}:${b}`)
          if(!keys)return block
          let ordinal=0
          const result=block.split("\n").map(line=>{
            const store=line.match(/^  store i64 %(uw[be])_nv_(\d+), ptr %\1_p_\2, align 8$/)
            const call=line.match(/ call fastcc .*?@blood\$(std\.(?:tasks\.PoolTasks|os\.args|test\.TempDir\.close_quiet|sys\.IoChild\.abort))_(\w+\$\w+)\(/)
            if(!store&&!call)return line
            const key=keys[ordinal++],site=sites.get(key)
            assert(site&&!found.has(key),`${owner} bb${b}: ${line}`)
            found.add(key)
            const id=site.id
            if(store){
              const prefix=store[1],suffix=store[2],ptr=`%${prefix}_p_${suffix}`
              assert.equal(site.op,prefix==="uwb"?"UnwindBegin":"UnwindEnd")
              assert(block.includes(`${ptr} = getelementptr inbounds i8, ptr %${prefix}_tp_${suffix}, i64 280`))
              // Corrupt only the selected store, read back its actual
              // result, then restore it before any runtime operation.
              return `  %fault_${id} = call i64 @audit_mask(i32 ${id})
  %value_${id} = xor i64 %${prefix}_nv_${suffix}, %fault_${id}
  store volatile i64 %value_${id}, ptr ${ptr}, align 8
  %read_${id} = load volatile i64, ptr ${ptr}, align 8
  call void @audit_done(i32 ${id}, i64 %${prefix}_cur_${suffix}, i64 %read_${id})
  store volatile i64 %${prefix}_nv_${suffix}, ptr ${ptr}, align 8`
            }
            if(call[1]==="std.tasks.PoolTasks"){
              const method=tasks.get(Number(key.split(":")[1]))
              assert.equal(site.op,"std.tasks.Tasks#"+method)
              assert.equal(methods.get(method)??call[2],call[2])
              methods.set(method,call[2])
            }else assert.equal(call[1],site.op)
            const release=/\.abort$|\.close_quiet$/.test(site.op)
            if(!release){
              const arg=line.match(/\(ptr (%\w+)/)?.[1]
              const dest=line.match(/sret\(\S+\) align 8 (%\w+)/)?.[1]
              if(site.op==="std.tasks.Tasks#3")return exchange(line,site,arg,allocas)
              if(site.op==="std.tasks.Tasks#1"){
                site.field="scope exit policy"
                site.fault="drain-scope"
                const reg=line.match(/%\w+/)[0]
                return `  %policy = getelementptr i8, ptr ${arg}, i64 304
  %cell = getelementptr i8, ptr ${arg}, i64 264
  %initial = load atomic i64, ptr %cell acquire, align 8
  %change = call i64 @audit_mask(i32 ${id})
  %drain = trunc i64 %change to i8
  %default_policy = load i8, ptr %policy
  %effective = xor i8 %default_policy, %drain
  store i8 %effective, ptr %policy
${line}
  %cancelled = load atomic i64, ptr %cell acquire, align 8
  %unit = zext i8 ${reg} to i64
  %chosen = zext i8 %effective to i64
  call void @audit_scope(i32 ${id}, i64 %initial, i64 %unit, i64 %chosen, i64 %cancelled)`
              }
              const spec={
                "std.os.args":{field:"argv length",offset:8,width:64},
                "std.tasks.Tasks#0":{field:"scope exit policy",ptr:dest,offset:304,live:{fn:"audit_live",op:"xor",amount:1}},
                "std.tasks.Tasks#2":{field:"cancel address present",width:64,nonzero:true},
                "std.tasks.Tasks#4":{field:"fork id present",ptr:dest,offset:8,width:64,nonzero:true}
              }[site.op]
              assert(spec,site.op)
              const changed=pulse(line,site,allocas,{...spec,mask:`%change_${id}`})
              return `  %change_${id} = call i64 @audit_mask(i32 ${id})
${changed.line}
  call void @audit_done(i32 ${id}, i64 0, i64 ${changed.value})`
            }
            const reg=line.match(/%r_\d+/)[0]
            assert.equal(body.match(new RegExp(reg+"\\b","g")).length,1)
            return `  %stop_${id} = call i32 @audit_stop(i32 ${id})
  %bad_${id} = icmp ne i32 %stop_${id}, 0
  br i1 %bad_${id}, label %skip_${id}, label %run_${id}
run_${id}:
${line}
  call void @audit_done(i32 ${id}, i64 0, i64 0)
  br label %skip_${id}
skip_${id}:`
          }).join("\n")
          assert.equal(ordinal,keys.length,owner+":"+b)
          return result
        })
        return patched.replace("entry_alloca:",["entry_alloca:",...allocas].join("\n"))
      })
    }
    writeFileSync(file,code+`
declare i32 @audit_input(ptr, ptr)
declare i64 @audit_mask(i32)
declare i64 @audit_live(i64)
declare i32 @audit_stop(i32)
declare void @audit_done(i32, i64, i64)
declare void @audit_exchange(i32, ptr, ptr, ptr, ptr, ptr, ptr)
declare void @audit_scope(i32, i64, i64, i64, i64)
`)
  }
  assert.equal(new Set(methods.values()).size,5)
  assert.deepEqual(found,new Set(sites.keys()))
}
