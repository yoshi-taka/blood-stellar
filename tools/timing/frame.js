// macOS: compare actual Metal output to fixed geometry in a disposable UI.
import {mkdtempSync,rmSync,cpSync} from "node:fs"
import {join} from "node:path"
import {homedir,tmpdir} from "node:os"
import assert from "node:assert/strict"
const cwd=mkdtempSync(join(tmpdir(),"stellar-frame-"))
const blood=join(homedir(),".blood/bin/blood")
const glyphs=process.argv.includes("--glyphs")
const inks=process.argv.includes("--inks")
assert(!(inks&&glyphs))
function inkFrame(mode){
  // Synthetic sparse raster. The independent reference uses literal
  // screen strokes and a printed 123, never the production paint tags.
  if(mode==="reference"){
    const bars=[]
    const bar=(x,y,w,h,rgb)=>bars.push(`bar(mut c,${x}.0,${y}.0,${w}.0,${h}.0,0x${rgb})`)
    for(const [x,y,color] of [[72,22,"ff925e"],[288,22,"ff4764"],[72,66,"ffd67e"]]){
      for(const [dx,dy,w,h] of [[2,4,4,5],[18,4,4,5],[2,8,20,4],[5,12,14,4],[9,17,6,5]])
        bar(x+dx,y+dy,w,h,color)
    }
    bar(82,91,4,4,"ffd67e")
    bar(298,77,4,17,"ffe890")
    bar(74,126,20,6,"59eece")
    bar(77,121,14,5,"59eece")
    bar(82,114,4,10,"59eece")
    for(const [i,digit] of ["111001111001111","111001111100111","010110010010111"].entries())
      for(let j=0;j<15;j++)if(digit[j]==="1")bar(318-24*i+j%3*4,115+Math.floor(j/3)*3,4,3,"b2b8c7")
    return bars.join("\n        ")
  }
  const row=(y,l,r)=>`Row<${y},TwoPx<Px<Odd<Odd<Z>>,Ink${l}>,Px<Even<Even<Odd<Odd<Z>>>>,Ink${r}>>>`
  const rows=[row("Odd<Z>","Enemy","Retreat"),row("Odd<Odd<Z>>","Spawn","Beam"),row("Odd<Even<Odd<Z>>>","Gun","Score")]
  const list=rows.reduceRight((rest,r)=>`RowCons<${r},${rest}>`,"NoRows")
  return `let cells = decode_pixels("Tag<Raster<${list}>>") ?? []
        for px in cells {
            stamp_cell(px,mut c,Registers { points:123 })
        }`
}
// Independent rows for ATTACK WAVE 23. Use a cell array to draw the
// reference without going through packed glyphs or the game's scan code.
function referenceHeading(){
  const rows={A:[14,17,31,17,17],T:[31,4,4,4,4],C:[15,16,16,16,15],K:[17,18,28,18,17],
    W:[17,17,21,27,17],V:[17,17,17,10,4],E:[31,16,30,16,31]," ":[0,0,0,0,0],
    2:[14,2,14,8,14],3:[14,2,14,2,14]}
  const text="ATTACK WAVE 23",bars=[]
  for(const [i,ch] of [...text].entries()){
    const cells=rows[ch].map(r=>[16,8,4,2,1].map(w=>Boolean(r&w)))
    for(let y=0;y<5;y++)for(let x=0;x<5;x++){
      if(!cells[y][x])continue
      let w=1,h=1
      while(cells[y][x+w])w++
      while(cells[y+h]?.[x])h++
      if(w>=h)h=1
      else w=1
      for(let dx=0;dx<w;dx++)for(let dy=0;dy<h;dy++)cells[y+dy][x+dx]=false
      bars.push(`bar(mut c,${86+i*24+x*4}.0,${175+y*4+h*2}.0,${w*4}.0,${h*4}.0,0x080e1d)`)
    }
  }
  return bars.join("\n        ")
}
const run=args=>{
  const r=Bun.spawnSync(args,{cwd,timeout:90000,stderr:"inherit"})
  assert.equal(r.exitCode,0)
}
try {
  for(const f of ["package.blood","package.lock","src","typed"])cpSync(f,join(cwd,f),{recursive:true})
  cpSync("tools/timing/frame.m",join(cwd,"frame.m"))
  async function edit(file,from,to){
    const src=await Bun.file(file).text()
    assert(src.includes(from))
    await Bun.write(join(cwd,file),src.replace(from,to))
  }
  await edit("package.blood","symbols: [",`macos: Link { c_sources: ["frame.m"], c_flags: ["-fobjc-arc"] }
        symbols: ["stellar_capture", `)
  await edit("src/audio.blood","service AudioHost {",`service AudioHost {
    fn capture() = "stellar_capture"`)
  await edit("src/play.blood","let audio = Audio.open()","AudioHost.capture()\n    let audio = Audio.open()")
  await edit("src/panel_layout.blood","ui.Size { w: 144.0, h: 28.0 }",glyphs?"ui.Size { w:504.0,h:210.0 }":"arena_size()")
  const layout=await Bun.file(join(cwd,"src/panel_layout.blood")).text()
  const pixels=[]
  for(const mode of inks?["reference","typed","wrong-ink","no-flare","wrong-shape","origin","stride"]:glyphs?["reference","typed","wrong-digit","wrong-font","wrong-row","keep-run","bridge-gap","last-only"]:["reference","typed","force-drop"]){
    const ref=mode==="reference"
    // A visible red sentinel distinguishes a library drop from a typed
    // no-op even though neither path produces an extra triangle.
    const body=inks?inkFrame(mode):glyphs?`
        bar(mut c,0.0,185.0,504.0,32.0,0xffffff)
        ${ref?referenceHeading():`let masks = title_masks(WaveHeading {})
        wave_number(mut masks,${mode==="wrong-digit"?28:23})
        wave_line(masks,WaveHeading {},mut c)
        ${mode==="typed"||mode==="keep-run"?`if c.len() != ${1+referenceHeading().split("\n").length} {
            bar(mut c,24.0,145.0,300.0,12.0,0xff0000)
        }`:""}`}
    `:`
        let frame_clip = c.clip
        c.set_clip(ui.Rect.new(0.0,0.0,504.0,80.0))
        ${ref?`bar(mut c,0.0,253.0,504.0,506.0,field_rgb(40))
        bar(mut c,4.0,253.0,496.0,498.0,field_rgb(20))`:
        `award_field(Registers { border:40,field:20 },mut c)`}
        c.clip = frame_clip
        ${ref?`let tl = ui.canvas.Pt.new(0.0,0.0)
        let tr = ui.canvas.Pt.new(504.0,0.0)
        let bl = ui.canvas.Pt.new(0.0,506.0)
        let br = ui.canvas.Pt.new(504.0,506.0)
        c.tri_solid(tl,tr,bl,color(0x080e1d),0)
        c.tri_solid(bl,tr,br,color(0x080e1d),0)`:
        `WaveLayer.paint(ArtTag<WaveField<SkyPaint>> {},WaveNumbers { completed:1,bonus:0 },mut c)`}
        for _ in 0..251 { bar(mut c,10.0,8.0,4.0,4.0,0x123456) }
        for i in 0u64..126u64 {
            let x = 24.0+(i%16).to_f32()*28.0
            let y = 120.0+(i/16).to_f32()*24.0
            ${ref?`let clip = c.clip
            c.set_clip(ui.Rect.new(x,y,18.0,12.0))
            c.tri_solid(ui.canvas.Pt.new(x,y),ui.canvas.Pt.new(x+36.0,y),ui.canvas.Pt.new(x,y+24.0),color(0xff00ff),0)
            c.clip = clip`:`wave_span(CardFont {},mut c,ArtStroke { x,y,w:18.0,h:12.0,ink:0xff00ff })`}
        }
        ${ref?"":`for _ in 0..4 {
            wave_span(CardFont {},mut c,ArtStroke { x:26.0,y:90.0,w:60.0,h:20.0,ink:0xff0000 })
        }
        if c.dropped() != 0 || c.tri_len() != 128 || c.len() != 253 {
            bar(mut c,24.0,100.0,300.0,12.0,0xff0000)
        }`}
        for i in 0u64..3u64 { bar(mut c,24.0,330.0+i.to_f32()*8.0,320.0,4.0,0x00ff00) }
    `
    assert(layout.includes("tv_logo(mut c)"))
    const gaps=[8,19,9,8,7]
    let panel=ref?layout.replaceAll("box_gap(_w)",()=>`${gaps.shift()}.0`):layout
    if(glyphs){
      const styles={HudInk:[16,"9dd4ff"],PromptInk:[15,"9dd4ff"],FailedInk:[15,"ff6b81"],
        PausedInk:[15,"ffd580"],TypeInk:[13,"65efd5"],HeadingInk:[32,"65efd5"],BodyInk:[16,"e0e6fe"]}
      for(const [ink,[pt,rgb]] of Object.entries(styles)){
        if(!ref&&!(mode==="wrong-font"&&ink==="HeadingInk"))continue
        const pos=panel.indexOf(`impl LabelStyle for ${ink} `)
        assert(pos>=0)
        panel=panel.slice(0,pos)+panel.slice(pos).replace("panel_style(w)",`(${pt}.0,0u8,0x${ref?rgb:"ff0000"})`)
      }
    }
    if(ref)assert.equal(gaps.length,0)
    await Bun.write(join(cwd,"src/panel_layout.blood"),panel.replace("tv_logo(mut c)",body))
    if(mode==="wrong-ink")await edit("src/art_scene.blood","Dec<D9,D4>>,EnemyShape> for EnemyPaint","Dec<D9,D5>>,EnemyShape> for EnemyPaint")
    if(mode==="no-flare")await edit("src/art_scene.blood",
      "ArtThen<EnemyShape,ArtBar<ArtNeg<ArtD2>,ArtDec<ArtD1,ArtD4>,ArtD4,ArtD4>>> for SpawnPaint",
      "EnemyShape> for SpawnPaint")
    if(mode==="wrong-shape")await edit("src/art_scene.blood","GunShape> for GunPaint","EnemyShape> for GunPaint")
    if(mode==="origin")await edit("src/art_scene.blood","impl CellGeometry<Dec<D1,D2>","impl CellGeometry<Dec<D1,D3>")
    if(mode==="stride")await edit("src/art_scene.blood","Dec<D2,D4>,Dec<D2,D2>> for ArenaGrid","Dec<D2,D4>,Dec<D2,D3>> for ArenaGrid")
    if(mode==="wrong-row"){
      await edit("src/wave_art.blood","impl GlyphRows<D5,Dec<D1,D4>,Dec<D1,D7>,Dec<D3,D1>",
        "impl GlyphRows<D5,Dec<D1,D5>,Dec<D1,D7>,Dec<D3,D1>")
    }
    if(mode==="keep-run"){
      // edit() always reads the original, so the row mutation is absent.
      await edit("src/wave_art.blood","bits = consume_run(CardFont {},bits,used)","let _ = used")
    }
    if(mode==="bridge-gap"){
      // Restore normal consumption and change only the blank-cell action.
      await edit("src/wave_art.blood","impl RunRule<StopRun,StopRun,ExtendRun>",
        "impl RunRule<StopRun,ExtendRun,ExtendRun>")
    }
    if(mode==="last-only"){
      await edit("src/wave_art.blood","impl DigitRule<StopDigits,HigherFirst>",
        "impl DigitRule<StopDigits,StopDigits>")
    }
    if(mode==="force-drop"){
      await edit("src/wave_art.blood","triangle_slot(CardTriangle {},mut c,s)",
        "TriangleAction.submit(ArtTag<ClipSpan> {},mut c,s)")
    }
    run([blood,"build","--db","./db","--release","--opt","3","-o","stellar"])
    run(["./stellar"])
    const file=join(cwd,"frame.bgra")
    const data=Buffer.from(await Bun.file(file).arrayBuffer())
    rmSync(file)
    pixels.push(data)
  }
  const [a,b,control,fontControl]=pixels
  assert.equal(a.length,b.length)
  assert.equal(a.length,control.length)
  let changed=0,magenta=0,green=0,controlRed=0
  for(let i=0;i<a.length;i+=4){
    if(a.readUInt32LE(i)!==b.readUInt32LE(i))changed++
    if(a[i]>240&&a[i+1]<16&&a[i+2]>240)magenta++
    if(a[i]<16&&a[i+1]>240&&a[i+2]<16)green++
    if(control[i]<16&&control[i+1]<16&&control[i+2]>240&&a[i+2]<128)controlRed++
  }
  console.log({pixels:a.length/4,changed,magenta,green,controlRed})
  if(changed){
    const colors=new Map()
    for(let i=0;i<a.length;i+=4){
      const old=a.readUInt32LE(i),now=b.readUInt32LE(i)
      if(old===now)continue
      const key=`${old.toString(16)} -> ${now.toString(16)}`
      colors.set(key,(colors.get(key)??0)+1)
    }
    console.error("Most frequent pixel changes:",[...colors].sort((x,y)=>y[1]-x[1]).slice(0,6))
  }
  if(inks){
    let inkDiff=0
    for(let i=0;i<a.length;i+=4)if(b.readUInt32LE(i)!==control.readUInt32LE(i))inkDiff++
    const diff=data=>{
      assert.equal(data.length,b.length)
      let count=0
      for(let i=0;i<b.length;i+=4)if(b.readUInt32LE(i)!==data.readUInt32LE(i))count++
      return count
    }
    const flareDiff=diff(pixels[3]),shapeDiff=diff(pixels[4])
    const originDiff=diff(pixels[5]),strideDiff=diff(pixels[6])
    console.log({inkDiff,flareDiff,shapeDiff,originDiff,strideDiff})
    assert(inkDiff>0&&flareDiff>0&&shapeDiff>0&&originDiff>0&&strideDiff>0)
  }else if(glyphs){
    assert.equal(fontControl.length,a.length)
    let digitDiff=0,fontDiff=0,rowDiff=0,keepRed=0
    const row=pixels[4],keep=pixels[5]
    assert.equal(row.length,a.length)
    assert.equal(keep.length,a.length)
    for(let i=0;i<a.length;i+=4){
      if(b.readUInt32LE(i)!==control.readUInt32LE(i))digitDiff++
      if(b.readUInt32LE(i)!==fontControl.readUInt32LE(i))fontDiff++
      if(b.readUInt32LE(i)!==row.readUInt32LE(i))rowDiff++
      if(keep[i]<16&&keep[i+1]<16&&keep[i+2]>240&&b[i+2]<128)keepRed++
    }
    const gap=pixels[6]
    assert.equal(gap.length,a.length)
    let gapDiff=0
    for(let i=0;i<a.length;i+=4)if(b.readUInt32LE(i)!==gap.readUInt32LE(i))gapDiff++
    const last=pixels[7]
    assert.equal(last.length,a.length)
    let prefixDiff=0
    for(let i=0;i<a.length;i+=4)if(b.readUInt32LE(i)!==last.readUInt32LE(i))prefixDiff++
    console.log({digitDiff,fontDiff,rowDiff,keepRed,gapDiff,prefixDiff})
    assert(gapDiff>0&&prefixDiff>0)
    assert(digitDiff>0&&fontDiff>0&&rowDiff>0&&keepRed>1000)
  }else{
    assert(magenta>10000&&green>1000)
    assert(controlRed>1000,"forcing a drop must expose the sentinel")
  }
  assert.equal(changed,0)
} finally {rmSync(cwd,{recursive:true,force:true})}
