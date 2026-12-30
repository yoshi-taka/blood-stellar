// macOS: bun tools/film/render.js /path/to/empty-work-dir
// Requires the linked player, Blood 0.0.28, Bloodshot 0.1.1, ffmpeg and ffprobe.
import {cpSync,copyFileSync,linkSync,mkdirSync,readFileSync,writeFileSync,existsSync,unlinkSync} from "node:fs"
import {resolve,join} from "node:path"
import assert from "node:assert/strict"

const cwd=resolve(process.argv[2]), file=f=>join(cwd,f)
const read=f=>readFileSync(file(f),"utf8")
function run(...cmd){
  const p=Bun.spawnSync(cmd,{cwd,stdout:"inherit",stderr:"inherit"})
  assert.equal(p.exitCode,0,cmd.join(" "))
}
const frames=360
if(!process.argv.includes("--edit")){
  mkdirSync(cwd,{recursive:true})
  assert(!existsSync(file("src")),"Use a fresh work directory")
  for(const f of ["src","typed","package.blood","package.lock","stellar"])cpSync(f,file(f),{recursive:true})
  writeFileSync(file("src/play.blood"),read("src/play.blood").split("pub fn main()")[0])
  copyFileSync("tools/film/capture.blood",file("src/capture.blood"))
  run("blood","build","--db","db","-o","shoot")
  run("./shoot")
}
if(!existsSync(file("board.mp4"))){
  const events=read("events").trim().split("\n")
  assert.deepEqual(events.filter(l=>l.startsWith("result")),["result 25 Miss 0","result 66 Hit 280","result 195 Hit 290"])
  const mix=new Int32Array(22050*12)
  for(const line of events){
    const [op,i,j]=line.split(" ")
    if(op!=="sound")continue
    const samples=read("pcm"+j).trim().split("\n")
    samples.forEach((v,k)=>{mix[i*735+k]+=Number(v)})
  }
  const peak=mix.reduce((m,v)=>Math.max(m,Math.abs(v)),1)
  writeFileSync(file("mix.raw"),Int16Array.from(mix,v=>Math.round(v*21000/peak)))
  let still
  for(let i=0;i<frames;i++){
    if(events.includes("frame "+i))still=file(`frame${i}.png`)
    const dest=file(`plate${i}.png`)
    if(existsSync(dest))unlinkSync(dest)
    linkSync(still,dest)
  }
  run("ffmpeg","-loglevel","error","-y","-framerate","30","-i","plate%d.png","-f","s16le","-ar","22050","-ac","1","-i","mix.raw",
    "-vf","crop=1008:1008:86:198","-pix_fmt","yuv420p","-c:v","libx264","-threads","2","-crf","12","-g","15","-ar","48000","-ac","2","-c:a","aac","board.mp4")
  for(let i=0;i<frames;i++)unlinkSync(file(`plate${i}.png`))
}
const blue="#8CA7CA",white="#F4F8FF",mint="#60F3CC",red="#FF826D",gold="#FFD375",ink="#060C19"
function project(vertical){
  const [w,h]=vertical?[1080,1920]:[1920,1080]
  const p={version:1,size:[w,h],rate:"30",media:{board:"board.mp4"},clips:[]}
  let serial=0
  const add=(source,rect,track,at=0,end=frames,transform={})=>{
    const id="layer"+(++serial)
    if(typeof source!=="string")p.media[id]=source
    p.clips.push({id,src:typeof source==="string"?source:id,rect,track,at,in:0,duration:end-at,transform})
  }
  const x=vertical?76:104, width=vertical?928:758
  const box=(rect,color,n,at,end,transform)=>add({type:"solid",color},rect,n,at,end,transform)
  const line=(y,text,size,color,track,at=0,end=frames,mono=false,slide=false)=>{
    const transform=slide?{ty:[{at:0,value:18,ease:"smooth"},{at:7,value:0}]}:{}
    add({type:"text",text,color,size,align:"left",...(mono?{font:"mono"}:{weight:"bold"})},
      [x,y,width,Math.ceil(size*.78)*2],track,at,end,transform)
  }
  const square=vertical?[80,510,920,920]:[932,98,884,884]
  add({type:"gradient",from:"#142342",to:ink,angle:68},[0,0,w,h],0)
  const [a,b,d]=square
  box([a-4,b-4,d+8,d+8],"#37567B",1)
  add("board",square,2)
  const top=vertical?96:92,headline=vertical?266:336,code=vertical?1494:682
  box([x,top+8,16,32],red,3)
  add({type:"text",text:"STELLAR DEFENSE    /    1983",font:"mono",size:30,color:blue,align:"left"},[x+36,top,width-36,48],4)
  line(top+40,"BLOOD TYPES",vertical?76:88,white,5)
  box([x,code-22,width,2],"#395374",6)
  const version=JSON.parse(read("package.blood").match(/toolchain:\s*("[^"]+")/)[1])
  line(code,`BLOOD ${version}    /    TYPE INFERENCE`,vertical?28:26,blue,7,0,frames,true)
  const scenes=[
    [0,"Hold SPACE.","One key. Two shots.",white,"Stay, Fire","Wave 1    /    75 shots"],
    [62,"First shot misses.","Keep holding.",red,"Stay, Fire","Miss    /    0 points"],
    [102,"Second shot hits.","One row lower.",gold,"Stay, Fire","Hit    /    280 points"],
    [180,"Try again.","Left + Fire  [Z]",white,"Left, Fire","Same opening    /    New input"],
    [233,"Direct hit.","10 more points.",mint,"Left, Fire","Hit    /    290 points"],
    [300,"290 checks out.","291 fails.",mint,"Left, Fire","291    /    type_mismatch"]
  ]
  for(const [i,[at,title,sub,color,key,answer]] of scenes.entries()){
    const end=scenes[i+1]?.[0]??frames
    line(headline,title,vertical?78:70,color,8,at,end,false,true)
    line(headline+(vertical?110:112),sub,vertical?48:48,white,9,at,end)
    line(code+54,`Input<Tag<S>, ${key}>`,vertical?46:40,white,10,at,end,true)
    line(code+136,answer,vertical?34:30,color,11,at,end,true)
  }
  const y=vertical?1776:968
  box([x,y,width,4],"#314463",12)
  box([x,y,width,4],mint,13,0,frames,{anchor_x:x,scale_x:[{at:0,value:.002},{at:frames-1,value:1}]})
  line(y-62,"MIKE COLVIN   /   ATARI BASIC   →   BLOOD",vertical?30:26,blue,14,0,frames,true)
  return p
}
for(const vertical of [false,true]){
  const name=vertical?"stellar-defense-tiktok":"stellar-defense"
  writeFileSync(file(name+".json"),JSON.stringify(project(vertical)))
  run("bloodshot","project","validate",name+".json","--preflight")
  if(process.argv.includes("--preview"))run("bloodshot","project","still",name+".json","--at","f40","-o",name+".png")
  else {
    // Bloodshot 0.1.1's audio mux shifts the video clock with FFmpeg 6.1.
    run("bloodshot","project","render",name+".json","--no-audio","-o",name+"-silent.mp4")
    run("ffmpeg","-loglevel","error","-y","-i",name+"-silent.mp4","-i","board.mp4",
      "-map","0:v","-map","1:a","-c","copy","-movflags","+faststart",name+".mp4")
  }
}
