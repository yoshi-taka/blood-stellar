// Change the source of the projection in isolation. A hard-coded event
// table could pass the fixed examples but must fail these comparisons.
import assert from "node:assert/strict"
import {mkdtempSync,rmSync,cpSync} from "node:fs"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {pathToFileURL} from "node:url"

const root=mkdtempSync(join(tmpdir(),"stellar-raster-"))
try {
  for(const f of ["tools/raster.js","typed/game.blood","typed/raster.blood","typed/numbers.blood"])
    cpSync(join(import.meta.dir,"..",f),join(root,f),{recursive:true})
  const {rasterWitnesses}=await import(pathToFileURL(join(root,"tools/raster.js")).href)
  const generate=()=>rasterWitnesses(["Walk","Hit","Clear","Lost","Miss"],"Over")
  const file=join(root,"typed/raster.blood")
  const src=await Bun.file(file).text()
  const original=await generate()
  assert(!original.includes("b.y")&&!original.includes("b.row_type"))
  async function mutate(from,to){
    const changed=src.replace(from,to)
    assert.notEqual(changed,src)
    await Bun.write(file,changed)
  }
  await mutate("Pick<InkEnemy, InkSpawn, InkEnemy, Ink>","Pick<InkEnemy, InkBeam, InkEnemy, Ink>")
  assert.equal(await generate(),original.replace("InkSpawn,InkEnemy,InkGun>> for WireWalk","InkBeam,InkEnemy,InkGun>> for WireWalk"))
  await mutate("Clip<X,Even<Even<Odd<Even<Odd<Z>>>>>> for GT","Clip<X,Odd<Z>> for GT")
  const changed=await generate()
  assert.equal(changed,original.replaceAll("Dec<D2,D0>,Dec<D2,D0>>","Dec<D2,D0>,D1>"))
  assert.equal(changed.match(/Dec<D2,D0>,D1>/g).length,3)
  await mutate("Row<Y, Px<Ex, Ink>>","Row<GunRow, Px<Ex, Ink>>")
  await assert.rejects(generate(),{code:"ERR_ASSERTION"})
  await mutate("impl<N> NonZero<GT> for Odd<N>","impl<N> NonZero<EQ> for Odd<N>")
  await assert.rejects(generate(),{code:"ERR_ASSERTION"})
  console.log("Rasterize: changed spawn and overflow propagated; unsupported row and NonZero rejected")
} finally {
  rmSync(root,{recursive:true,force:true})
}
