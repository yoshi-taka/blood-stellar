import assert from "node:assert/strict"

export function boundary(name){
  if(name.startsWith("stellar.AudioHost#"))return "audio service"
  if(name.startsWith("ui."))return "UI"
  if(/^std\.(Show|Eq)(#|_)/.test(name))return "standard trait"
  if(/^std\.(sys|sync|test|ffi)\./.test(name))return "system"
  if(name.startsWith("std."))return "standard library"
  return "unresolved"
}

// Count a site once per boundary, even when several calls share it.
export function classify(text){
  const counts={},targets=new Set()
  let sites=0
  for(const line of text.trimEnd().split("\n").slice(1)){
    const names=line.split("\t")[17]
    assert(names)
    if(names==="-")continue
    sites++
    const groups=new Set()
    for(const name of names.split(",")){
      targets.add(name)
      groups.add(boundary(name))
    }
    for(const group of groups)counts[group]=(counts[group]??0)+1
  }
  return {sites,targets:targets.size,counts}
}
if(import.meta.main){
  const old=classify(await Bun.file(import.meta.dir+"/host987.tsv").text())
  assert.equal(old.sites,123)
  assert(!old.counts.unresolved)
  console.log(old)
}
