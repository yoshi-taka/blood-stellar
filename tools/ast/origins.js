// Compare the original unresolved argument sites against the same sources
// exported with closure and error-edge metadata. Use body+op, never offsets
// from a later build. This is a structural join, not an execution trace.
import assert from "node:assert/strict"
import {join} from "node:path"
const [dir,updated,dest]=process.argv.slice(2)
const rows=async path=>(await Bun.file(path).text()).trimEnd().split("\n").slice(1).map(s=>s.split("\t"))
const [old,now,calls,flow]=await Promise.all(["outside.tsv",updated,"calls.tsv","flow.tsv"]
  .map((f,i)=>rows(i===1?f:join(dir,f))))
const missing=old.filter(r=>r[6].split(",").includes("unresolved"))
assert.equal(missing.length,18)
assert.equal(flow.length,857)
assert.equal(now.length,old.length)
const edges=new Map()
for(const [,from,,,,,status,targets] of calls){
  if(status!=="body"&&status!=="observed")continue
  if(!edges.has(from))edges.set(from,new Set())
  for(const target of targets.split(","))edges.get(from).add(target)
}
const linked=new Set(),summary=new Map()
const report=["body\top\tdeclaration\tprevious roots\tchecked sources\tcallee host rows\tparent host rows\tJSON boundary rows"]
for(const [,body,index,,decl,,,prior] of missing){
  const pair=now.filter(r=>r[1]===body&&r[2]===index&&r[4]===decl)
  assert.equal(pair.length,1)
  const next=pair[0][7]
  assert(!next.includes("unresolved:"))
  const roots=new Set([...prior.matchAll(/unresolved:([lt]\d+)/g)].map(m=>m[1]))
  const json=body==="stellar.Json_for_CheckReport#2"
  const parent=body.split("/closure")[0]
  const labels=[...new Set(next.split(/[;,]/).map(s=>s.replace(/^\d+=/,"")).filter(s=>/^(callback|capture|catch|outer-call|outer-formal):/.test(s)))]
  assert(labels.length)
  for(const root of roots)assert(next.includes(`catch:${root}<-`)||
    next.includes(`capture:${root}<-`)||next.includes(`callback:${root}#`),`${body} ${root}`)
  const reachable=new Set([decl])
  for(const b of reachable)for(const t of edges.get(b)??[])reachable.add(t)
  const direct=[],outer=[],boundary=[]
  for(const [i,row] of flow.entries()){
    // Several nested expressions can start at the same byte.
    const loc=`${i+2}:${row[0]}`
    if(reachable.has(row[4]))direct.push(loc)
    if(!json&&row[4]===parent)outer.push(loc)
    if(json&&row[4]==="stellar.reported_type"&&row[8].split(",").includes("std.json.decode"))boundary.push(loc)
  }
  for(const loc of [...direct,...outer,...boundary])linked.add(loc)
  if(decl==="stellar.update_typed")assert.equal(flow.filter((r,i)=>r[4]==="stellar.drive"&&direct.includes(`${i+2}:${r[0]}`)).length,3)
  summary.set(decl,[direct.length,outer.length,boundary.length])
  const list=a=>[...a].join(",")||"-"
  report.push([body,index,decl,list(roots),list(labels),list(direct),list(outer),list(boundary)].join("\t"))
}
const text=report.join("\n")+"\n"
if(process.argv.includes("--write"))await Bun.write(dest,text)
else assert.equal(text,await Bun.file(dest).text())
console.log({resolved:missing.length,host:flow.length,linked:linked.size,summary:Object.fromEntries(summary)})
