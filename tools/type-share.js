// Run from the repo root: bun tools/type-share.js [--write]
// Physical, nonblank code lines grouped by their enclosing declaration.
import {readFileSync, readdirSync, writeFileSync} from "node:fs"
import assert from "node:assert/strict"

const files = dir => readdirSync(dir).filter(f => f.endsWith(".blood") && f !== "package.blood")
  .map(f => `${dir}/${f}`).sort()
const rules = files("typed").filter(f => f !== "typed/main.blood")
const desktop = files("src").filter(f => !f.endsWith("_tests.blood") && f !== "src/standalone.blood")
const bridge = ["embedded","main","version"].map(f => `tools/direct/${f}.blood`)
assert.deepEqual(rules,[...readFileSync("src/play.blood","utf8").split("priv fn rule_files()")[1]
  .split("priv fn rule_dir()")[0].matchAll(/"(\w+\.blood)"/g)].map(m=>"typed/"+m[1]).sort())

function tally(paths) {
  const count = {rules:0,data:0,traits:0,functions:0,methods:0,other:0}
  for (const path of paths) {
    // Top-level declarations start in column zero in this tree. Keep
    // multiline headers and standalone attributes with their declaration.
    const lines = readFileSync(path,"utf8").split(/\r?\n/)
      .map(l => l.replace(/"(?:\\.|[^"\\])*"|\/\/.*/g, m=>m.startsWith("/")?"":'""').trimEnd())
      .filter(Boolean)
    const starts = []
    for (const [i,line] of lines.entries()) {
      if (/^\s|^[>})]/.test(line)) continue
      if (/^@\w+(\([^)]*\))?$/.test(line)) continue
      const match = line.match(/^(?:@\w+(?:\([^)]*\))?\s+)*(?:(?:priv|pub) )?(namespace|struct|enum|trait|impl|fn|extern)\b/)
      assert(match,`${path}: unknown declaration: ${line}`)
      let start=i
      while (start && /^@\w+(\([^)]*\))?$/.test(lines[start-1])) start--
      starts.push([start,match[1]])
    }
    assert.equal(starts[0][0],0,path)
    for (const [i,[start,kind]] of starts.entries()) {
      const block=lines.slice(start,starts[i+1]?.[0])
      const text=block.join(" ")
      assert.equal(text.split("{").length,text.split("}").length,`${path}: ${text.slice(0,60)}`)
      const group=kind==="impl" ? (/\{\s*\}$/.test(text) && !text.includes("fn ") ? "rules":"methods")
        : ({struct:"data",enum:"data",trait:"traits",fn:"functions",namespace:"other",extern:"other"})[kind]
      count[group]+=block.length
    }
  }
  const types=count.rules+count.data+count.traits
  const total=Object.values(count).reduce((a,b)=>a+b,0)
  return {...count,types,total,share:(100*types/total).toFixed(1)+"%"}
}
export const stats=tally([...rules,...desktop,...bridge])
export const game=tally(rules)
export const num=n=>n.toLocaleString("en-US")
// Split by the type share, then by declaration kind inside each column.
// Bloodshot uses even pixel coordinates; round boundaries, not areas.
export function treemap(w,h){
  const even=n=>Math.round(n/2)*2
  const split=even(w*stats.types/stats.total)
  function column(x,width,cells){
    const total=cells.reduce((n,[,v])=>n+v,0)
    let sum=0,y=0
    return cells.map(([label,value,color])=>{
      sum+=value
      const end=even(h*sum/total)
      const cell={label,value,color,x,y,w:width,h:end-y}
      y=end
      return cell
    })
  }
  return [
    ...column(0,split,[["Empty impls",stats.rules,"#60F3CC"],["Structs + enums",stats.data,"#43D6B6"],["Traits",stats.traits,"#32BAA3"]]),
    ...column(split,w-split,[["Functions",stats.functions,"#B6CCF6"],["Methods + other",stats.methods+stats.other,"#89A6D9"]])
  ]
}
function svg(){
  const cells=treemap(1200,500).map(({x,y,w,h,label,value,color})=>{
    const compact=h<90
    return `  <g transform="translate(${x} ${y})">
    <rect width="${w}" height="${h}" fill="${color}" stroke="#0D182B" stroke-width="4"/>
    <text x="22" y="${compact?34:46}" font-size="28">${label}</text>
    <text x="${compact?w-22:22}" y="${compact?34:100}" text-anchor="${compact?"end":"start"}" font-size="${compact?28:48}">${num(value)}</text>
  </g>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1264 660" width="1264" height="660" font-family="Arial, sans-serif" font-weight="bold" fill="#0D182B">
  <title>Stellar Defense: ${num(stats.total)} Blood source lines grouped by declaration</title>
  <rect width="1264" height="660" fill="#0D182B"/>
  <text x="32" y="62" fill="#60F3CC" font-size="33">Types · ${stats.share}</text>
  <text x="${32+treemap(1200,500)[0].w}" y="62" fill="#B6CCF6" font-size="33">Other code · ${(100-parseFloat(stats.share)).toFixed(1)}%</text>
  <g transform="translate(32 90)">
${cells.join("\n")}
  </g>
  <text x="32" y="634" fill="#B6CCF6" font-size="24">Area = nonblank, non-comment lines in the player and game rules</text>
</svg>\n`
}
if(import.meta.main){
  console.table({player:stats,"typed/ rules":game,desktop:tally(desktop),bridge:tally(bridge)})
  if(process.argv.includes("--write"))writeFileSync("media/type-share.svg",svg())
  if(process.argv.includes("--check"))assert.equal(readFileSync("media/type-share.svg","utf8"),svg())
}
