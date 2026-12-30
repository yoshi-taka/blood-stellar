import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// CheckReport has one required Vec<str>. These are the generated call
// sites in the checked export. #1 delegates to #2 within the package.
const owner="stellar.Json_for_CheckReport"
const sites=new Map()
for(const line of readFileSync(new URL("../ast/calls.tsv",import.meta.url),"utf8").split("\n")){
  const [,name,index,,kind,,,target]=line.split("\t")
  if(!name?.startsWith(owner+"#")||kind!=="call")continue
  assert(!sites.has(+index))
  sites.set(+index,{name,target:target.replace(/#\d+$/,"")})
}
assert.equal(sites.size,16)
assert.equal(sites.get(3).target,owner)

// Separate the fast prefix, unknown fields, duplicate/missing errors and
// failure inside a vector element. Each report is read twice: once by
// std.json.decode, then by the game's diagnostic filter.
const good=[73,111,124]
const expected=[
  0,2,6,9,...good, // absent, encode, prefix-with-cursor
  ...[
    good,[21,...good],[73,164,180,164,226,164],[...good,164,180,164],
    [...good,164,210,302],[73,164,271,302],[73,111,302],[73,111,302],
    good,good,good,
  ].flatMap(path=>[3,...path,3,...path]),
  21,44,21,44,
]
export function codec(history){
  const calls=history.filter(r=>r.symbol.startsWith("CODEC|"))
  const records=compare(calls)
  for(const index of sites.keys()){
    const i=records.indexOf(index)
    const changed=calls.slice()
    changed.splice(i,1)
    assert.throws(()=>compare(changed),{code:"ERR_ASSERTION"})
    changed.splice(i,0,calls[i],calls[i])
    assert.throws(()=>compare(changed),{code:"ERR_ASSERTION"})
  }
  return {codecSites:sites.size-1,codecCalls:records.filter(i=>i!==3).length,codecControls:2*sites.size}
}
function compare(history){
  const records=[]
  const positions=new Map(),methods=new Map()
  for(const {symbol} of history){
    const [,raw,tag,bb,ip,target]=symbol.split("|")
    const index=Number(tag)-1
    const entry=sites.get(index)
    assert(entry,symbol)
    assert.equal(raw.replace(/^stellar:/,"").split("#")[0],owner)
    assert.equal(target.replace(/^stellar:/,"").split("#")[0],entry.target,symbol)
    assert.equal(methods.get(entry.name)??raw,raw)
    methods.set(entry.name,raw)
    if(index===3)assert.equal(methods.get(owner+"#2"),target)
    const pos=`${raw}:${bb}:${ip}`
    assert.equal(positions.get(pos)??index,index)
    positions.set(pos,index)
    records.push(index)
  }
  assert.deepEqual(records,expected)
  assert.deepEqual(new Set(records),new Set(sites.keys()))
  assert.equal(new Set(methods.values()).size,4)
  return records
}
