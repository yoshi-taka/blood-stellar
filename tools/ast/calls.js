// Audit every Call and Intrinsic, regardless of surface expression selection.
import assert from "node:assert/strict"
import {basename,join} from "node:path"
import {graph} from "./dependencies.js"

const [ir,out=import.meta.dir,mode]=process.argv.slice(2)
assert(ir,"bun tools/ast/calls.js <checked.ir> [output directory] [--write]")
const text=await Bun.file(ir).text()
// Exclude test roots before instantiation: a test-only call cannot close
// an otherwise open production bound.
const production=text.split(/(?=^body\t)/m).filter(s=>!/^body\t[^\t]*(?:_tests|flow_probe)\.blood\t/.test(s)).join("")
const bodies=graph(production,new Map(),basename)
const instances=new Map()
for(const body of bodies.instances){
  if(!instances.has(body.name))instances.set(body.name,[])
  instances.get(body.name).push(body)
}
const calls=["file\tbody\top\tbyte:length\tkind\tdeclaration\tstatus\tobserved targets\tinstances\tmutable slots\tevidence"]
const writes=["file\tbody\top\tbyte:length\tkind\tplace\tpossible aliases\toperation"]
const tally={}
const count=k=>tally[k]=(tally[k]??0)+1
const list=a=>[...new Set(a)].sort().join(",")||"-"
const root=p=>p.match(/^[lta]\d+/)[0]
for(const body of [...bodies.values()].sort((a,b)=>a.name.localeCompare(b.name,"en"))){
  const bindings=body.ops.filter(o=>o.tag==="alias")
  const related=new Map()
  for(const op of bindings){
    assert(op.origin,"Rebuild export with place paths")
    const key=body.root(root(op.origin))
    if(!related.has(key))related.set(key,[])
    related.get(key).push(`${op.writes[0]}=${op.origin}`)
  }
  for(const op of body.ops){
    const id=[body.path,body.name,op.index,Number.isFinite(op.lo)?`${op.lo}:${op.hi-op.lo}`:"-"]
    function write(kind,path){
      const aliases=related.get(body.root(root(path)))??[]
      count(kind)
      if(aliases.length)count("possible alias")
      if(path.includes(".*"))count("dereference")
      writes.push([...id,kind,path,list(aliases),op.call||op.primitive||"Fill"].join("\t"))
    }
    if(op.origin&&op.tag!=="alias")write("fill",op.origin)
    if(!op.call&&!op.primitive)continue
    const kind=op.primitive?"intrinsic":"call"
    assert.equal(op.paths.length,op.args.length)
    for(const i of op.mut)write("mutable argument",op.paths[i])
    const copies=(instances.get(body.name)??[]).map(b=>b.ops[op.index])
    const resolved=copies.filter(o=>o.target||o.contract)
    const status=op.primitive?"registry":op.target?"body":op.contract?"contract":
      resolved.length===0?"open":resolved.length===copies.length?"observed":"partial"
    const service=op.contract&&op.decl.includes("#")&&!/#\d+$/.test(op.dispatch)
    if(service)count("external dispatch")
    const targets=service?[]:op.primitive?[op.primitive]:[...resolved,...(op.target||op.contract?[op]:[])].map(o=>o.call)
    if(body.name==="stellar.DrawWidget_for_Canvas#0/closure0"&&op.decl==="stellar.PanelArt#1"){
      assert.deepEqual(new Set(targets),new Set(["stellar.PanelArt_for_ArenaArt#1","stellar.PanelArt_for_Logo#1"]))
      count("checked canvas callback")
    }
    count(status)
    calls.push([...id,kind,op.decl||op.primitive,status,list(targets),copies.length,list(op.mut),op.dispatch||(service?"external":"-")].join("\t"))
  }
}
assert.equal(calls.length-1,production.split("\n").filter(line=>{
  const fields=line.split("\t")
  return fields[0]==="op"&&(fields[2]||fields[11])
}).length)
assert(tally.registry>0&&tally.body>0&&tally["mutable argument"]>0)
assert.equal(tally["checked canvas callback"],1)
console.log({bodies:bodies.size,instances:bodies.instances.length,sites:calls.length-1,...tally})
for(const [name,rows] of [["calls",calls],["writes",writes]]){
  const path=join(out,name+".tsv"),result=rows.join("\n")+"\n"
  if(mode==="--write")await Bun.write(path,result)
  else assert(result===await Bun.file(path).text(),`Stale ${name} inventory`)
}
