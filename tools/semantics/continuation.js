import assert from "node:assert/strict"

// Change a field of the actual result/argument in the disposable LLVM
// build. Volatile access keeps the bad write and readback observable.
// Restore the original before any consumer can dereference a bad handle.
export function pulse(line,site,allocas,{ptr,offset=0,width=8,field,before=false,mask,bit=1,nonzero=false,option=false,live}){
  const {id}=site
  const t=`i${width}`,name=`%pulse_${id}`,code=[]
  const add=s=>code.push("  "+s)
  let reload=""
  if(!ptr){
    const [,r,ty]=line.match(/^  (%\w+) = call (?:fastcc |zeroext )?(i\d+|\{ [^}]+ \}) /)??[]
    assert(ty&&!before,line)
    ptr=name+"_slot"
    allocas.push(`  ${ptr} = alloca ${ty}, align 8`)
    add(line.trim().replace(`${r} =`,`${name}_raw =`))
    add(`store ${ty} ${name}_raw, ptr ${ptr}, align 8`)
    reload=`${r} = load ${ty}, ptr ${ptr}, align 8`
  }else if(!before)code.push(line)
  assert(ptr.startsWith("%")&&field,site.key)
  add(`${name}_p = getelementptr i8, ptr ${ptr}, i64 ${offset}`)
  add(`${name}_old = load volatile ${t}, ptr ${name}_p, align 1`)
  add(`${name}_mask = mul i64 ${mask}, ${bit}`)
  if(width!==64)add(`${name}_narrow = trunc i64 ${name}_mask to ${t}`)
  if(option){
    add(`${name}_absent = icmp eq ${t} ${name}_old, -1`)
    add(`${name}_swap = select i1 ${name}_absent, ${t} 0, ${t} -1`)
    add(`${name}_active = icmp ne i64 ${mask}, 0`)
    add(`${name}_changed = select i1 ${name}_active, ${t} ${name}_swap, ${t} ${name}_old`)
  }else if(nonzero){
    add(`${name}_active = icmp ne i64 ${mask}, 0`)
    add(`${name}_changed = select i1 ${name}_active, ${t} 0, ${t} ${name}_old`)
  }else add(`${name}_changed = xor ${t} ${name}_old, ${name}_${width===64?"mask":"narrow"}`)
  let write=name+"_changed"
  if(live){
    assert(!before&&!option&&!nonzero)
    add(`${name}_enabled = call i64 @${live.fn}(i64 ${mask})`)
    add(`${name}_keep = icmp ne i64 ${name}_enabled, 0`)
    add(`${name}_alt = ${live.op} ${t} ${name}_old, ${live.amount}`)
    add(`${name}_selected = select i1 ${name}_keep, ${t} ${name}_alt, ${t} ${write}`)
    write=name+"_selected"
  }
  add(`store volatile ${t} ${write}, ptr ${name}_p, align 1`)
  add(`${name}_read = load volatile ${t}, ptr ${name}_p, align 1`)
  if(live)add(`${name}_next = select i1 ${name}_keep, ${t} ${name}_read, ${t} ${name}_old`)
  add(`store volatile ${t} ${name}_${live?"next":"old"}, ptr ${name}_p, align 1`)
  if(nonzero||option)add(`${name}_set = icmp ne ${t} ${name}_read, ${option?-1:0}`)
  if(nonzero||option||width!==64)add(`${name}_wide = zext ${nonzero||option?"i1":t} ${name}_${nonzero||option?"set":"read"} to i64`)
  if(reload)add(reload)
  if(before)code.push(line)
  site.field=field
  site.fault=before?"argument-pulse":reload?"result-pulse":"write-pulse"
  return {line:code.join("\n"),value:`${name}_${nonzero||option||width!==64?"wide":"read"}`}
}
