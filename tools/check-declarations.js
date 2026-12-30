import assert from "node:assert/strict"
import {cpSync,mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync,renameSync} from "node:fs"
import {join} from "node:path"
import {homedir,tmpdir} from "node:os"

const cwd=mkdtempSync(join(tmpdir(),"stellar-declarations-"))
function edit(name,changes){
  const path=join(cwd,"src",name+".blood")
  let src=readFileSync(path,"utf8")
  for(const [old,value] of changes){
    assert.equal(src.split(old).length,2,old)
    src=src.replace(old,()=>value)
  }
  writeFileSync(path,src)
}
const widgets=[
  ["Column",5,"main","v.col(key,box) { mut v => draw_widget<W>(s,mut v) }"],
  ["Row",5,"menu","v.row(key,box) { mut v => draw_widget<W>(s,mut v) }"],
  ["Canvas",5,"logo","v.canvas(key,size) { mut c, _ => PanelArt.paint(Widget<Art> {},s,mut c) }"],
  ["Label",75,"hud","v.text(key,text,style)"],
  ["Button",6,"start","v.button(key,label,msg)"]
]
const pages=["TitleCard","Directions","Ready","Arena","Frozen","FinalScore"]
const boxes=["Main","Card","Menu","Controls","Session"]
// Identify the slots by their constructors, then record only completed
// closes and compiler-generated drops on those exact slots.
function observeDrops(dir){
  let bodies=0
  for(const file of readdirSync(dir).filter(f=>f.endsWith(".ll"))){
    const path=join(dir,file),src=readFileSync(path,"utf8")
    const code=src.replace(/^define hidden fastcc i8 @blood\$stellar_stellar\.probe_case_\w+\$\w+\(i64 noundef .*\n[\s\S]*?^}/gm,body=>{
      bodies++
      for(const [name,ctor,letter] of [["Scene","open","S"],["Window","headless","W"]]){
        const slot=body.match(new RegExp(`@blood\\$ui_ui\\.${name}\\.${ctor}.*?sret\\(.*?\\) align 8 (%slot_\\d+)`))[1]
        for(const [callee,marker] of [[`@blood\\$ui_ui\\.${name}\\.close\\w*\\$\\w+`,letter.toLowerCase()],["@__blood_drop_t_\\w+",letter]]){
          const call=new RegExp(`^  .*call .*${callee}\\(ptr (?:nonnull )?${slot}\\)$`,"gm")
          assert(body.match(call)?.length,callee)
          body=body.replace(call,line=>`${line}\n  call i32 @putchar(i32 ${marker.charCodeAt(0)})`)
        }
      }
      return body
    })
    if(code!==src)writeFileSync(path,code+"\ndeclare i32 @putchar(i32)\n")
  }
  assert.equal(bodies,1)
}

// OutlineText uses a 16 point line at size 13. The card centers seven
// children separated by six 19 point gaps; the root has two 8 point gaps.
function rectangle(n){
  const width=80+4*n
  if(n===1||n>=6)return [0,0,width,32]
  const line=pt=>16*pt/13
  const hud=n===4?32:line(16)
  const top=(718-hud-506-line(15)-16)/2
  const heights=[28,line(32),line(16),line(16),24,24,24]
  const index={2:6,3:0,5:4}[n]
  let y=top
  if(index!==undefined){
    heights[index]=32
    const sum=a=>a.reduce((s,h)=>s+h,0)
    y+=hud+8+(506-sum(heights)-6*19)/2+sum(heights.slice(0,index))+19*index
  }
  return [(590-width)/2,y,width,32]
}
function hudHeight(pt){
  const fit=Math.floor(590*13/(7*pt))
  let lines=1,used=0
  for(const [chunk,word] of "SCORE 0    WAVE -    GUN -".matchAll(/ *(\S+)/g)){
    if(used+chunk.length>fit){lines++;used=word.length}
    else used+=chunk.length
  }
  return lines*16*pt/13
}
function compare(text){
  const lines=text.split("\n")
  const keys=[...widgets.map(([kind,id])=>`DrawWidget_for_${kind}#0:${id}`),...pages.map((_,i)=>`typed_draw:${5+4*i}`)]
  const observations=[]
  for(const [i,key] of keys.entries()){
    const n=i+1
    const [nodes,hits]=[[14,5],[17,4],[11,3],[16,10],[16,10],[12,4]][Math.max(0,n-6)]
    const [newNodes,newHits]=({2:[12,3],3:[15,6],4:[15,6],5:[15,5]})[n]??[2,1]
    assert.equal(lines.shift(),`tree:${n}:false:${nodes}:${hits}:${hits}`)
    assert.equal(lines.shift(),"closed")
    assert.notEqual(nodes,newNodes)
    assert.equal(lines.shift(),`tree:${n}:true:${newNodes}:${newHits}:${newHits}`)
    const [label,...coords]=lines.shift().split(":")
    assert.equal(label,"rect")
    assert.equal(coords.length,4)
    for(const [j,v] of rectangle(n).entries())assert(Math.abs(Number(coords[j])-v)<0.001,`${key} ${coords[j]} vs ${v}`)
    assert.equal(lines.shift(),`delivered:${n}`)
    assert.equal(lines.shift(),"closed")
    observations.push({key:"stellar."+key,declaration:{nodes,newNodes,hits,newHits,rect:coords.map(Number),message:n,drops:2}})
  }
  const styles=[...boxes.map((name,i)=>`PanelBox_for_${name}Box#0:${[6,8,4,4,4][i]}`),"DrawWidget_for_Label#0:70"]
  for(const [i,key] of styles.entries()){
    const n=i+12,playing=n===15||n===16
    const hits=playing?10:5,message=[101,101,102,103,102,101][i]
    const pair=[false,true].map(changed=>{
      const quad=Number(changed&&n!==17)
      assert.equal(lines.shift(),`tree:${n}:${changed}:${playing?16:14}:${hits}:${hits+quad}`)
      const [label,y,h,markers,buttons]=lines.shift().split(":")
      assert.equal(label,"style")
      assert.equal(+markers,quad)
      assert.equal(+buttons,1)
      assert.equal(lines.shift(),`delivered:${message}`)
      assert.equal(lines.shift(),"closed")
      return {y:+y,h:+h}
    })
    // Centered stack: added top padding advances the child by half
    // the inset. The HUD can wrap, shifting the card by half its growth.
    if(n===17)for(const [j,pt] of [16,29].entries())assert(Math.abs(pair[j].h-hudHeight(pt))<0.001)
    const dh=[0,0,32,32,32,hudHeight(29)-hudHeight(16)][i],dy=n===17?dh/2:16
    assert(Math.abs(pair[1].y-pair[0].y-dy)<0.001,`${key}: ${JSON.stringify(pair)}`)
    assert(Math.abs(pair[1].h-pair[0].h-dh)<0.001,key)
    observations.push({key:"stellar."+key,style:{pair,dy,dh,message,drops:4}})
  }
  assert.deepEqual(lines,[])
  for(const row of observations)console.log(JSON.stringify(row))
  console.error("UI declarations: 11/11 alternatives, 11/11 baselines, 44 completed drops")
  console.error("UI styles: 6/6 alternatives, 6/6 baselines, 24 completed drops")
}
try{
  for(const f of ["src","package.blood","package.lock"])cpSync(f,join(cwd,f),{recursive:true})
  edit("play",[["pub fn main()","pub fn original_main()"]])
  cpSync("tools/semantics/declarations.blood",join(cwd,"src/driver.blood"))
  edit("panel_widgets",widgets.map(([, ,key,call],i)=>[call,
    `if ${key==="start"?"_s":"s"}.exposure == ${i+1} && key == "${key}" { substitute(mut v,${i+1}) } else { ${call} }`]))
  const bg="bg:.Some(ui.Color.from_rgb(0xff00ff,1.0))"
  edit("panel_widgets",[
    ...widgets.slice(0,2).map(([, , ,call],i)=>{
      const guard=boxes.flatMap((name,j)=>(j<2)===(i===0)?[`(s.exposure == ${12+j} && key == "${name.toLowerCase()}")`]:[]).join(" || ")
      return [call,`if ${guard} {
            box.style = v.style(ui.Style { ${bg},pad:ui.Insets { left:0.0,top:32.0,right:0.0,bottom:0.0,specified:true } })
        }
        ${call}`]
    }),
    ["v.text(key,text,style)",`if s.exposure == 17 && key == "hud" {
            style = v.style(ui.Style { color:.Some(ui.Color.from_rgb(0xff00ff,1.0)),font:ui.Font.sized(29.0,0) })
        }
        v.text(key,text,style)`]
  ])
  edit("typed_view",pages.map((page,i)=>{
    const call=`draw_panel(Panel<${page}> {},s,mut v)`
    return [call,`if s.exposure == ${i+6} { substitute(mut v,${i+6}) } else { ${call} }`]
  }))
  const build=Bun.spawnSync([join(homedir(),".blood/bin/blood"),"build","--db","db","--emit","ir","-o","llvm"],{cwd,timeout:180000})
  rmSync(join(cwd,"db"),{recursive:true,force:true})
  assert.equal(build.exitCode,0,build.stderr.toString().slice(0,1800))
  const dir=join(cwd,"llvm")
  observeDrops(dir)
  const script=readFileSync(join(dir,"bootstrap.sh"),"utf8").replace(".obj/*.o -lm",
    ".obj/*.o -lm -framework AppKit -framework Carbon -framework Metal -framework QuartzCore -framework CoreVideo -framework CoreText -framework CoreGraphics -framework IOSurface -framework ImageIO -framework UniformTypeIdentifiers")
  writeFileSync(join(dir,"link.sh"),script)
  const link=Bun.spawnSync(["sh","link.sh"],{cwd:dir,timeout:180000})
  assert.equal(link.exitCode,0,link.stderr.toString().slice(-1200))
  renameSync(join(dir,"blood0"),join(cwd,"probe"))
  rmSync(dir,{recursive:true})
  const result=Bun.spawnSync([join(cwd,"probe")],{cwd,timeout:30000})
  const text=result.stderr.toString().trimEnd()
  assert.equal(result.exitCode,0,text.slice(-1200))
  // Last-use drops may run before the next object's close. Require
  // exactly one drop per object after its own close in each case.
  const lifetime=result.stdout.toString()
  assert.equal(lifetime.length,34*4)
  for(let i=0;i<lifetime.length;i+=4){
    const events=lifetime.slice(i,i+4)
    assert.equal(events.replace(/[wW]/g,""),"sS")
    assert.equal(events.replace(/[sS]/g,""),"wW")
    assert(events.indexOf("s")<events.indexOf("w"))
  }
  compare(text)
}finally{rmSync(cwd,{recursive:true,force:true})}
