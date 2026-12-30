import assert from "node:assert/strict"
import {pulse} from "./continuation.js"

export const declarations="\ndeclare void @boundary_string(i32, ptr, i64, i32)\ndeclare i64 @boundary_live(i64)\n"
// Prevent callers from inlining uninstrumented copies from other shards.
export function prepare(src){
  return src.replace(/^define available_externally fastcc (.*@blood\$stellar_stellar\.(?:event_op|sample_delay|refresh_wait|direct_turns|launch_driver|request_type)(?:_[a-f0-9]+)?\$\w+\(.*\)).*\n[\s\S]*?^}/gm,
    "declare fastcc $1")
}
export function target({key,op}){
  return ({
    "stellar.refresh_wait:19":"stellar.SfxNumber_for_D1",
    "stellar.sample_delay:33":"stellar.TargetTime_for_RowDue",
    "stellar.sample_delay:37":"stellar.TargetTime_for_WindowEnd",
    "stellar.sample_delay:47":"stellar.RowFlag_for_AllowRow",
    "stellar.sample_delay:52":"stellar.RowFlag_for_BlockRow",
    "stellar.sample_delay:54":"stellar.RowFlag_for_BlockRow"
  })[key]??op
}

export function trace(line,site,allocas){
  const {id,op}=site
  const [,reg,ty]=line.match(/^  (%\w+) = call fastcc (i\d+|\{ [^}]+ \}) /)??[]
  const args=[...line.matchAll(/ptr (%\w+)/g)].map(m=>m[1])
  const dest=line.match(/sret\(\S+\) align 8 (%\w+)/)?.[1]
  const code=[]
  const add=s=>code.push("  "+s)
  const done=(value=0)=>add(`call void @service_done(i32 ${id}, i64 ${value}, i64 0, ptr null)`)
  const wide=(type,v)=>{
    if(type==="i64")return v
    add(`%wide_${id} = zext ${type} ${v} to i64`)
    return `%wide_${id}`
  }
  if(ty?.startsWith("i")&&op!=="std.sys.arg"){
    site.fault="flip-result"
    code.push(line.replace(reg,`%orig_${id}`))
    add(`%mask_${id} = call i64 @service_mask(i32 ${id})`)
    if(ty!=="i64")add(`%bit_${id} = trunc i64 %mask_${id} to ${ty}`)
    const bit=`%${ty==="i64"?"mask":"bit"}_${id}`
    add(`%tested_${id} = xor ${ty} %orig_${id}, ${bit}`)
    done(wide(ty,`%tested_${id}`))
    add(`${reg} = xor ${ty} %tested_${id}, ${bit}`)
  }else{
    if(op==="stellar.request_type")done(2) // nested pipe dispatch
    const text=(p,v,change)=>{assert(p);add(`call void @boundary_string(i32 ${id}, ptr ${p}, i64 ${v}, i32 ${change})`)}
    if(ty==="{ ptr, i64, i64 }"||["stellar.resident_query","std.Map.get_cloned","std.bytes.Bytes.to_str"].includes(op)){
      site.fault="truncate-result"
      allocas.push(`  %buf_${id} = alloca ${ty}, align 8`)
      code.push(line.replace(reg,`%raw_${id}`))
      add(`store ${ty} %raw_${id}, ptr %buf_${id}, align 8`)
      text(`%buf_${id}`,0,1)
      add(`${reg} = load ${ty}, ptr %buf_${id}, align 8`)
    }else{
      add(`%mask_${id} = call i64 @service_mask(i32 ${id})`)
      const spec={
        "std.Map.new":{field:"empty buffer length",offset:8,width:64},
        "std.sys.command":{field:"argument count",offset:112,width:64},
        "std.sys.arg":{field:"argument count",ptr:args[0],offset:112,width:64},
        "std.sys.SpawnOptions.piped":{field:"pipe stdin",offset:81},
        "std.bytes.Bytes.with_capacity":{field:"capacity",offset:16,width:64},
        "stellar.cue_policy":{field:"cue flags",width:32,live:{fn:"boundary_live",op:"xor",amount:256}},
      }[op]??{field:"result tag"}
      const changed=pulse(line,site,allocas,{mask:`%mask_${id}`,ptr:dest,...spec})
      code.push(changed.line)
      if(["std.sys.command","std.sys.arg","std.sys.write_text"].includes(op))text(args.at(-1),changed.value,0)
      else done(changed.value)
    }
  }
  return code.join("\n")
}
