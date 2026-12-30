// Independent per-operation expectations. Each group observes only the
// fixture phases with a specified contract, including zero-hit phases.
import assert from "node:assert/strict"
export const bits=x=>new Uint32Array(new Float32Array([x]).buffer)[0]
export function expected(sites,variant=0){
  const range=n=>Array.from({length:n},(_,i)=>i)
  const repeat=(n,v=0)=>Array(n).fill(v)
  const phases=new Map()
  function add(fn,ids,phase,values){
    for(const id of ids){
      const key=`stellar.${fn}:${id}`
      assert(sites.has(key),key)
      if(!phases.has(key))phases.set(key,new Map())
      const table=phases.get(key)
      assert(!table.has(phase),key)
      table.set(phase,values)
    }
  }
  const panel=(fn,ids,n)=>add(fn+"#0",ids,1,repeat(n))
  for(const [box,ids,count] of [
    ["Main",[6,13],48],["Card",[8,15],32],["Menu",[4,13],32],
    ["Controls",[4,13],16],["Session",[4,13],16]
  ])panel("PanelBox_for_"+box+"Box",ids,count)
  const column=[],row=[],canvas=[],button=[],label=[],font=[]
  for(const page of range(6)){
    const totals=[]
    for(const mask of range(8)){
      let nodes=1 // main column
      const text=size=>{label.push(++nodes);font.push(bits(size))}
      const buttons=n=>{for(let i=0;i<n;i++)button.push(++nodes)}
      text(16)
      if(page===3||page===4){
        if(mask&1){text(13);text(13)}
        canvas.push(++nodes)
        text(15)
        for(const n of [5,5]){nodes++;buttons(n);row.push(nodes)}
      }else{
        nodes++
        canvas.push(++nodes)
        text(32)
        for(let i=0;i<[2,6,1,0,0,1][page];i++)text(16)
        buttons([2,1,0,0,0,1][page])
        nodes++;buttons(3);row.push(nodes)
        column.push(nodes)
        text(15)
      }
      column.push(nodes)
      totals.push(nodes)
    }
    add("typed_draw",[5+4*page],1,totals)
  }
  for(const [widget,id,values] of [["Column",5,column],["Row",5,row],["Canvas",5,canvas],
    ["Button",6,button],["Label",9,font],["Label",70,repeat(label.length)],["Label",75,label]])
    add("DrawWidget_for_"+widget+"#0",[id],1,values)
  const words="PanelWords_for_",caption="PanelCaption_for_"
  function format(fn,ids,n,prefix,parts){
    assert.equal(ids.length,parts.length)
    for(const [i,part] of parts.entries()){
      prefix+=part
      add(fn+"#0",[ids[i]],1,repeat(n,"s"+prefix))
    }
  }
  format(words+"BoardCounters",[7,9,12,14,17],24,"SCORE ",[19,"    WAVE ",18,"    GUN ",11])
  format(words+"RecordedTally",[7,9,12],4,"Score  ",[19,"       Wave  ",18])
  format(words+"BoardStats",[7,9,12,14,17,19,23,25,28,30,33],2,"",
    ["case10","HUMANS ",17,"       SHOTS ",14,"/",75,"       HITS ",15,"/",16])
  add(words+"BoardStats#0",[21],1,repeat(2,75))
  format(caption+"AmmoText",[6,8],8,"",[75," shots per wave. Early hits earn more points."])
  format(caption+"RowTypeText",[10,12,15],8,"Enemy row ",[13,"  =  ","Row13"])
  format(caption+"FrameTypeText",range(10).flatMap(i=>[10+5*i,12+5*i]),8,"Frame<Board<",
    [...range(9).flatMap(i=>[11+i,i===8?">, ":","]),"fixture",">"])
  const counters=range(48).map(i=>i%2?"sSCORE 19    WAVE 18    GUN 11":"sSCORE 0    WAVE -    GUN -")
  add(words+"JoinText#0",[10],1,counters)
  add(words+"JoinText#0",[13],1,counters.map((s,i)=>s+(i&2?"   MUTED":"")))

  // 21 columns each of empty, normal and award boards, two cells each.
  for(const [id,n] of [[5,51],[18,55],[22,57]])add("tv_arena",[id],2,repeat(21,n))
  for(const [fn,id] of [["tv_arena",9],["scene_for",5]])add(fn,[id],2,[...repeat(21),...repeat(21,1)])
  add("ArenaLayer_for_AwardLayer#0",[6],2,repeat(21,53))
  add("ArenaLayer_for_CellLayer#0",[3,5],2,repeat(42,2))
  add("ArenaLayer_for_CellLayer#0",[25],2,[51,53].flatMap(n=>range(21).flatMap(()=>[n+1,n+4])))
  add("tv_arena",[14],7,repeat(5,2))
  add("scene_for",[8],7,repeat(5,2))
  add("ArenaLayer_for_CardLayer#0",[8],7,repeat(5,2))
  add("paint_wave_card",[24,28,32,36,40],7,[2])
  add("WaveLayer_for_WaveField#0",[9,21],7,repeat(5))
  add("WaveLayer_for_WaveField#0",[36],7,repeat(5,1))
  add("WaveLayer_for_WaveField#0",[42],7,repeat(5,2))
  add("WaveLayer_for_WaveField#0",[15,29],7,repeat(5,bits(504)))
  add("frame_rect",[12],7,repeat(10)) // canvas size and background per card
  // One spare line at 252; triangle capacity is 128 on each canvas.
  const strokes=[],triangles=[],colors=[]
  for(const used of [252,253,254,255,256]){
    colors.push(...repeat(used,0xffffff))
    let n=used-(variant===18&&used===252?1:0),t=0
    for(let i=0;i<130;i++){
      strokes.push(n)
      if(n<253)n++
      else{
        triangles.push(t)
        if(t===128)continue
        if(!(variant===19&&used===252&&i===1))t++
      }
      colors.push(0x112233)
    }
  }
  add("color",[2],8,colors)
  const bars=x=>[...repeat(252,bits(x)),...repeat(variant===18?2:1,bits(x===2?10:15)),...repeat(253+254+255+256,bits(x))]
  add("bar",[2],8,bars(2))
  add("bar",[7],8,bars(6))
  add("bar",[19],8,[...(variant===18?[0]:[]),...[253,253,254,255,256].flatMap(n=>range(n).map(i=>i+1))])
  add("triangle_slot",[1],8,triangles)
  add("wave_span",[2],8,strokes)
  const submissions=variant===19?641:640
  add("vertices",[14,44],8,repeat(submissions,bits(10)))
  add("vertices",[29],8,repeat(submissions,bits(20)))
  add("TriangleAction_for_ClipSpan#0",[10],8,repeat(submissions,bits(10)))
  add("TriangleAction_for_ClipSpan#0",[11],8,repeat(submissions,bits(10)))
  add("TriangleAction_for_ClipSpan#0",[18],8,[...(variant===19?[0]:[]),...range(640).map(i=>i%128+1)])

  add("sound_row",[13],3,[11,11])
  add("sound_row",[16],3,[2,11])
  add("sfx_description",[3],3,[0])
  const sweep=[600,36,210,240,1100,1200].map(ms=>Math.floor(ms*22050/1000))
  const human=Math.floor(Math.floor(379093*1e13/(599227*29868))*22050/1e9)
  const noise=[17415,5996,6595,human]
  const lengths=[...sweep.slice(0,4),noise[0],...sweep.slice(4),...noise.slice(1)]
  for(const phase of [4,5,6]){
    const put=(fn,ids,values)=>add(fn,ids,phase,values)
    const win=phase===6
    for(const [i,id] of [18,13,4].entries()){
      put("library",[id],i===phase-4?[0]:[])
      put("library",[id+(id===4?3:2)],i===phase-4?[100]:[])
    }
    put("lookup",[5],win?range(12).map(i=>i+1):[])
    put("lookup",[9],win?[]:range(12).map(i=>i+1))
    put("Audio.close",[5,17],[1])
    put("Audio.close",[9],[300])
    put("Audio.close",[29],win?[1]:[])
    put("Audio.close",[34],win?[]:[0])
    const init=(ids,v)=>put("init",ids,v)
    init([12,17,22,28,34,40,45,50,55,60,65,71],[0])
    init([127],[200])
    init([146],[300])
    init([154],[1])
    init([169,171,173],[10])
    init([191,208,210,212,213],lengths)
    init([200,220],range(10).map(i=>600+i))
    init([204,226],range(10).map(i=>700+i))
    init([228],repeat(10))
    init([216,217],repeat(10,22050))
    init([223],range(10).map(i=>600+i))
    init([246],range(10).map(i=>i+1))
    put("sfx_description",[5,7,9,11,19,23],[1])
    put("sfx_description",[13,15,17,21],[2])
    put("samples",[4],sweep)
    put("samples",[7,9],[224,27,22,30])
    put("samples",[10],noise)
    const bank=variant===36?range(9).map(i=>709-i):variant===37?[]:range(10).map(i=>700+i)
    put("source_command",[4],repeat(bank.length))
    put("source_command",[9],range(10).flatMap(cue=>bank.map((_,slot)=>+(cue===slot))))
    put("source_command",[11],repeat(bank.length,1))
    put("source_command",[14],repeat(9*bank.length,2))
    put("Audio.sound",[33,38],bank)
    put("Audio.sound",[34,39],bank)
  }
  assert.equal(phases.size,sites.size)
  for(const [key,table] of phases){
    const site=sites.get(key)
    site.mask=[...table.keys()].reduce((m,p)=>m|(1<<p),0)
    site.expected=[...table].flatMap(([p,values])=>values.map(v=>`${p}:${v}`))
    assert(site.expected.length||variant===37&&/stellar\.(Audio.sound|source_command):/.test(key),key)
  }
}
