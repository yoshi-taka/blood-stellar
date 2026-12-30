// Frozen, pre-migration surface locations. Preserve overlapping spans;
// the inventory counts expressions, not distinct decisions.
import assert from "node:assert/strict"
import {join} from "node:path"
const path=name=>join(import.meta.dir,name+".tsv")
const current=(await Bun.file(path("expressions")).text()).trimEnd().split("\n")
const hosts=current.slice(1).filter(r=>r.split("\t")[4].startsWith("host:"))
const baseline=path("host815")
if(process.argv.includes("--freeze")){
  assert.equal(hosts.length,815)
  assert(!await Bun.file(baseline).exists())
  await Bun.write(baseline,[current[0],...hosts].join("\n")+"\n")
}
const original=(await Bun.file(baseline).text()).trimEnd().split("\n").slice(1)
assert.equal(original.length,815)
function review([loc,fn,,,operation,,text],old){
  const file=loc.split(":")[0]
  if(file==="src/bridge.blood"&&(
    fn==="parse_board"&&/^(for i |(if )?i (== 2|< 8)|row_type = |s\[pos\.\.p.next\])/.test(text) ||
    fn==="parse_state_type"&&/board\.len\(\) != 9|^board\[\d\]$/.test(text)))
    return ["game schema","BoardLayout: field count, row type and snapshot positions"]
  if(["predictions","direct_worker"].includes(fn)&&text.includes("frames.len() != 6"))
    return ["game schema","ForecastLayout: complete forecast required"]
  if(fn==="direct_worker"&&text.includes("b.predict"))
    return ["typed projection","ForecastRule: consume prediction flag"]
  if(fn==="direct_worker"&&/^(session\.|next = .Some\(initial)/.test(text))
    return ["typed projection","InputRule: install boot response"]
  if(fn==="query_state"&&text.startsWith("match start"))
    return ["game schema","Initial state vs saved checkpoint"]
  const kind={
    "ground derivation checker":"proof checker",
    "parse marker impls":"solver","unification and work queue":"solver",
    "serialize or load type terms":fn==="load_rules"?"host I/O":"codec",
    "wire grammar and integer bounds":"codec","wire encoding":"codec",
    "decode raster syntax":"codec","compiler request and diagnostic transport":"compiler adapter",
    "compiler process and channel":"compiler adapter","OS timer, worker and file access":"host I/O",
    "OpenAL buffers and playback":"device","stage buffer":"device",
    "merge glyph runs":"device","restore canvas clip":"device","canvas coordinates":"device",
    "POKEY emulation and PCM":"device","PCM oscillator":"device"
  }[operation.slice(5)]
  assert(kind,loc)
  return [kind,operation.slice(5)]
}
for(const [name,rows] of [["review815",original],["host-current",hosts]]){
  const counts={},lines=["location\towner\tkind\tsha256\tcategory\tbasis"]
  for(const row of rows){
    const fields=row.split("\t")
    const [kind,why]=review(fields,name==="review815")
    counts[kind]=(counts[kind]??0)+1
    lines.push([...fields.slice(0,3),fields[5],kind,why].join("\t"))
  }
  const data=lines.join("\n")+"\n"
  if(process.argv.includes("--write"))await Bun.write(path(name),data)
  else assert.equal(await Bun.file(path(name)).text(),data)
  console.log(name,rows.length,counts)
}
