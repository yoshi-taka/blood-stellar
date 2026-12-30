// macOS: bun tools/film/render.js /path/to/empty-work-dir
// Linked player, Blood 0.0.28, Bloodshot 0.1.1 and FFmpeg with drawtext.
import {cpSync,copyFileSync,mkdirSync,readFileSync,writeFileSync,existsSync} from "node:fs"
import {resolve,join} from "node:path"
import assert from "node:assert/strict"

const cwd=resolve(process.argv[2]), file=f=>join(cwd,f)
const read=f=>readFileSync(file(f),"utf8")
function run(...cmd){
  const p=Bun.spawnSync(cmd,{cwd,stdout:"inherit",stderr:"inherit"})
  assert.equal(p.exitCode,0,cmd.join(" "))
}
// The Bloodshot portrait master has three independent regions. Center the
// captions (offset for TikTok's controls) and preserve the square playfield.
function exportX(){
  run("ffmpeg","-loglevel","error","-y","-i","stellar-defense-tiktok.mp4","-filter_complex",
    "[0:v]split=3[top][game][bottom];"+
    "[top]crop=1028:320:0:86,scale=926:288:flags=lanczos,setsar=1,pad=1080:288:76:0:color=0x090E1C[t];"+
    "[game]crop=1080:1080:0:406,scale=824:824:flags=lanczos,pad=1080:824:128:0:color=0x090E1C[g];"+
    "[bottom]crop=1028:238:0:1486,pad=1080:238:26:0:color=0x090E1C[b];"+
    "[t][g][b]vstack=inputs=3[v]",
    "-map","[v]","-map","0:a","-c:v","libx264","-crf","16","-pix_fmt","yuv420p","-c:a","copy",
    "-movflags","+faststart","stellar-defense-x.mp4")
}
if(process.argv.includes("--x-only")){
  exportX()
  process.exit(0)
}
if(!process.argv.includes("--edit")){
  mkdirSync(cwd,{recursive:true})
  assert(!existsSync(file("src")),"Use a fresh work directory")
  for(const f of ["src","typed","package.blood","package.lock","stellar"])cpSync(f,file(f),{recursive:true})
  writeFileSync(file("src/play.blood"),read("src/play.blood").split("pub fn main()")[0])
  copyFileSync("tools/film/capture.blood",file("src/capture.blood"))
  run("blood","build","--db","db","-o","shoot")
  run("./shoot")
}
const frames=360, events=read("events").trim().split("\n"), receipt=read("receipt0")
assert.equal(events.find(l=>l.startsWith("result")),"result 1 Hit 290 4 14 13")
for(const token of ["InkEnemy","InkGun","InkBeam","Left,Fire","Reel<Laser","Flash<Award",">,Hit>"])
  assert(receipt.includes(token),token)
const turns=events.filter(l=>l.startsWith("result")).map((l,i)=>{
  const [,n,event,points]=l.split(" ")
  const [,axis,key]=read("receipt"+i).match(/,(Left|Right|Stay),(Fire|Wait)>,Film</)
  return {n:+n,event,points,axis,key}
})
const clamp=t=>Math.max(0,Math.min(1,t))
const ease=t=>clamp(t)**2*(3-2*clamp(t))
// Frame, focus in arena pixels, magnification, strength of the type texture.
// Cut on the same orange sprite across the loop; the final camera move
// follows the enemy in frame 135 to the opening close-up.
function camera(i){
  if(i<45)return [1,264,64,13+3*ease(i/40)+2*ease((i-40)/5),ease((i-6)/9)]
  if(i<90)return [1,264,985,16-3*ease((i-45)/35),1-ease((i-76)/12)]
  if(i<112)return [i-89,504,504,1,0]
  if(i<122)return [Math.round(22-14*ease((i-111)/10)),504,504,1,0]
  if(i<174){
    const t=ease((i-122)/14)
    return [8,504-240*t,504-43*t,1+17*t,ease((i-132)/8)]
  }
  if(i<222){
    const t=ease((i-174)/9), n=8+Math.floor((i-174)/4)
    return [n,264,461*(1-t)+t*Math.max(64,461-(n-8)*66),18-12*t,1-t]
  }
  if(i<336)return [i-201,504,504,1,0]
  const t=ease((i-336)/23)
  return [135,504+48*t,504+88*t,1+12*t,0]
}
// Use the game's PCM, including a reversed shot for the rewind.
const mix=new Int32Array(frames*735)
function cue(start,index,rate=1,volume=1){
  const samples=read("pcm"+index).trim().split("\n").map(Number)
  if(rate<0)samples.reverse()
  for(let k=0;k*Math.abs(rate)<samples.length && start*735+k<mix.length;k++)
    mix[start*735+k]+=samples[Math.floor(k*Math.abs(rate))]*volume
}
for(const line of events){
  const [op,n,j]=line.split(" ")
  if(op!=="sound")continue
  if(+n<21)cue(89+Number(n),j)
  if(+n>=21&&+n<=135)cue(201+Number(n),j)
}
cue(0,1,.6);cue(10,2,1.7,.45);cue(45,1,1.4);cue(78,2,-.6,.55)
cue(110,2,-.45);cue(125,2,.29,.65);cue(174,2,1.5);cue(198,7,.52,.8);cue(341,2,-.37,.6)
const peak=mix.reduce((m,v)=>Math.max(m,Math.abs(v)),1)
writeFileSync(file("mix.raw"),Int16Array.from(mix,v=>Math.round(v*24000/peak)))

// Project the actual compiler receipt through the enlarged sprite pixels.
// Stream to the encoder; keep only the current source still in memory.
const d=1008
function pixels(...args){
  const p=Bun.spawnSync(["ffmpeg","-loglevel","error",...args,"-frames:v","1","-pix_fmt","rgba","-f","rawvideo","-"],
    {cwd,stderr:"inherit",maxBuffer:d*d*5})
  assert.equal(p.stdout.length,d*d*4)
  return new Uint32Array(p.stdout.buffer,p.stdout.byteOffset,d*d)
}
async function compose(){
  writeFileSync(file("type.txt"),receipt.repeat(4).match(/.{1,75}/g).join("\n"))
  const letters=pixels("-f","lavfi","-i",`color=black:s=${d}x${d},drawtext=fontfile=/System/Library/Fonts/Menlo.ttc:textfile=type.txt:fontsize=22:line_spacing=5:fontcolor=white`)
  const proc=Bun.spawn(["ffmpeg","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgba","-s",`${d}x${d}`,
    "-r","30","-i","-","-f","s16le","-ar","22050","-ac","1","-i","mix.raw","-pix_fmt","yuv420p",
    "-c:v","libx264","-threads","3","-crf","13","-g","15","-ar","48000","-ac","2","-c:a","aac","board.mp4"],
    {cwd,stdin:"pipe",stderr:"inherit"})
  const stills=[]
  for(let n=0;n<=135;n++)stills.push(events.includes("frame "+n)?n:stills.at(-1))
  let last=-1,src
  const out=new Uint32Array(d*d)
  for(let i=0;i<frames;i++){
    const [n,cx,cy,z,texture]=camera(i)
    if(last!==stills[n]){
      last=stills[n]
      src=pixels("-i",`frame${last}.png`,"-vf","crop=1008:1008:86:198")
    }
    if(z===1)out.set(src)
    else for(let y=0;y<d;y++){
      const row=Math.floor(cy+(y-d/2)/z)*d
      const line=((y+i*3)%d)*d
      for(let x=0;x<d;x++){
        const p=src[row+Math.floor(cx+(x-d/2)/z)]??src[0]
        const r=p&255,g=p>>8&255,b=p>>16&255
        const v=(letters[line+x]&255)/255*texture
        const bright=r>165||g>165
        const k=bright?1-.69*texture+v*.69:1
        const light=bright?v*86:0
        out[y*d+x]=0xff000000|Math.min(255,r*k+light)|(Math.min(255,g*k+light)<<8)|(Math.min(255,b*k+light)<<16)
      }
    }
    proc.stdin.write(new Uint8Array(out.buffer))
    await proc.stdin.flush()
  }
  await proc.stdin.end()
  assert.equal(await proc.exited,0)
}
if(!process.argv.includes("--reuse-board"))await compose()

const white="#F8FAFF",mint="#62FFD3",orange="#FF915D",gold="#FFE394",blue="#98AFD3",ink="#090E1C"
function project(vertical){
  const [w,h]=vertical?[1080,1920]:[1920,1080]
  const p={version:1,size:[w,h],rate:"30",media:{board:"board.mp4"},clips:[]}
  let serial=0
  function add(source,rect,track,at=0,end=frames,transform={}){
    const id="layer"+(++serial)
    if(typeof source!=="string")p.media[id]=source
    p.clips.push({id,src:typeof source==="string"?source:id,rect,track,at,in:0,duration:end-at,transform})
  }
  add({type:"solid",color:ink},[0,0,w,h],0)
  add("board",vertical?[0,406,1080,1080]:[840,0,1080,1080],1)
  const x=vertical?32:56,width=vertical?964:770
  const title=vertical?142:260,code=vertical?1500:740
  function line(text,y,size,color,track,start,end,mono=false,pop=false){
    add({type:"text",text,color,size,align:vertical?"center":"left",...(mono?{font:"mono"}:{weight:"bold"})},
      [x,y,width,Math.ceil(size*.76)*2],track,start,end,
      pop?{ty:[{at:0,value:26,ease:"smooth"},{at:5,value:0}]}:{})
  }
  function caption(a,b,color,start,end,delay=0,size=98){
    line(a,title,size,white,3,start,end)
    if(b)line(b,title+120,size,color,4,start+delay,end,false,delay>0)
  }
  caption("This alien","is a type.",orange,0,45,6)
  caption("Your ship?","Also a type.",mint,45,90,6)
  caption("Left + Fire","",gold,90,112)
  line("<<  REWIND",title,78,gold,3,112,122,true)
  caption("Even the","laser.",gold,122,174,8)
  caption("The compiler","infers the hit.",mint,174,222,24,88)
  line("100%",vertical?92:128,vertical?146:192,mint,3,222,336,false,true)
  line("of gameplay state transitions",vertical?292:420,vertical?48:46,white,4,222,336)
  line("inferred by Blood",vertical?1478:512,vertical?60:68,white,5,222,336)
  line("in real time.",vertical?1554:604,vertical?60:64,mint,6,222,336)
  for(const [start,end,str,color] of [
    [0,45,"Px<Odd<Even<Odd<Z>>>, InkEnemy>",orange],
    [45,90,"Px<Odd<Even<Odd<Z>>>, InkGun>",mint],
    [90,112,"Input<Tag<S>, Left, Fire>",gold],
    [122,174,"Reel<Laser, …>",gold],
    [174,198,"At<Odd<Z>, At<Even<Odd<Z>>, …>>",blue],
    [198,222,"Flash<Award<…>, …>",mint]
  ])line(str,code,vertical?46:38,color,7,start,end,true)
  if(!vertical)for(const [i,t] of turns.entries()){
    const start=Math.max(222,t.n+201),end=Math.min(336,(turns[i+1]?.n??136)+201)
    if(start<end)line(`${t.axis}, ${t.key}  →  ${t.event}  /  ${t.points}`,code+44,40,blue,7,start,end,true)
  }
  line("STELLAR DEFENSE   /   BLOOD 0.0.28",vertical?1630:946,vertical?30:28,blue,8,0,222,true)
  line("github.com/yoshi-taka/blood-stellar",vertical?1650:946,vertical?34:32,blue,8,222,frames,true)
  if(!vertical)line("Stellar Defense",title,88,orange,3,336,frames)
  return p
}
for(const vertical of [true,false]){
  const name=vertical?"stellar-defense-tiktok":"stellar-defense"
  writeFileSync(file(name+".json"),JSON.stringify(project(vertical)))
  run("bloodshot","project","validate",name+".json","--preflight")
  run("bloodshot","project","render",name+".json","--no-audio","--replace","-o",name+"-silent.mp4")
  run("ffmpeg","-loglevel","error","-y","-i",name+"-silent.mp4","-i","board.mp4",
    "-map","0:v","-map","1:a","-c","copy","-movflags","+faststart",name+".mp4")
  if(vertical)exportX()
  else run("ffmpeg","-loglevel","error","-y","-i",name+".mp4","-filter_complex",
    "fps=10,scale=720:406:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
    "-loop","0",name+".gif")
}
