import assert from "node:assert/strict"
import {readFileSync,readdirSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {pulse} from "./continuation.js"

const host="open symbol close load proc free device context bind destroy gen upload attach control error".split(" ")
const inline={"ui.View.row":[16,"ui.View.end"],"ui.View.col":[16,"ui.View.end"],"ui.View.canvas":[4,"ui.canvas_finish"]}
const normalize=s=>s.replace(/_[0-9a-f]{12,}$/,"")
function matches(line,{op,key}){
  const callee=normalize(line.match(/ call .*?@blood\$(?:stellar_|ui_)?([\w.]+)\$/)?.[1]??"")
  if(op.startsWith("stellar.AudioHost#"))return line.includes(` @mock_${host[+op.split("#")[1]]}(`)
  if(op==="BufLen")return / = load i64, ptr %r_\d+\.lp,/.test(line)
  if(op==="BufSlice")return / = insertvalue \{ ptr, i64 \} %bslv0_/.test(line)
  if(op==="BufGet")return / = load i32, ptr %bgep_/.test(line)
  if(op==="BufPush")return /store i64 %bpwant_\d+, ptr %bpwh_/.test(line)
  // The u32 -> i32 cast has no separate opcode. Its bits feed attach.
  if(op==="Cast")return key==="stellar.init:223"?/ = load i32, ptr %slot_23,/.test(line):/ = trunc i64 %r_\d+ to i32/.test(line)
  if(op==="StrPush")return /^sp_done_\d+:/.test(line)
  if(op==="std.Show#0")return /^std.Show_for_(str|u64)$/.test(callee)
  if(op==="std.Eq#0")return callee==="stellar.Eq_for_Cue"
  if(op.endsWith("#0"))return callee.startsWith(op.slice(0,-2)+"_for_")
  return callee===(inline[op]?.[1]??op)
}
function outputField(site,line){
  const {op,key}=site
  if(op==="std.ffi.cstr_static")return {field:"CStr tag"}
  if(op==="ui.StyleId.none")return {field:"style id",width:32}
  if(op==="ui.View.style")return {field:"style id high byte",offset:3}
  if(op==="ui.Insets.unset")return {field:"insets present",offset:16}
  if(op==="ui.Font.sized")return {field:"font size bits",width:32,offset:4}
  if(op==="stellar.AudioHost#10")return {field:"generated id",ptr:line.match(/ptr noalias (%\w+)/)[1],width:32}
  if(op==="BufPush")return {field:"source count",ptr:line.match(/ptr (%\w+)/)[1],width:64}
  if(op==="stellar.draw_panel"||op.startsWith("ui.View."))return {field:"declaration length",ptr:"%arg_2",offset:48,width:64}
  const ptr=op==="stellar.WaveLayer#0"?"%arg_3":op==="ui.canvas.Ctx.line"?"%arg_0":
    op==="stellar.render_layers"||key.includes("ClipSpan")?"%arg_1":"%arg_2"
  if(op==="ui.canvas.Ctx.set_clip")return {field:"clip x bits",ptr,offset:36912,width:32}
  const tris=["stellar.WaveLayer#0","stellar.paint_wave_card","ui.canvas.Ctx.tri_solid"].includes(op)||key==="stellar.tv_arena:14"
  assert(tris||["stellar.render_layers","stellar.award_field","stellar.stamp_cell","ui.canvas.Ctx.line"].includes(op),key)
  return {field:tris?"triangle count":"stroke count",ptr,offset:tris?30744:30728,width:64}
}
function trace(line,site,block,allocas){
  const {id,op}=site
  const [,reg]=line.match(/^  (%\w+) = /)??[]
  if(site.key==="stellar.init:223"){
    const attach=block.split("\n").find(l=>l.includes("@mock_attach("))
    assert(attach.endsWith(`i32 ${reg})`),attach)
  }
  let pre="",post="",value="0"
  const emit=s=>post+=`\n  ${s}`
  const scalar=["BufGet","BufLen","Cast","std.Eq#0","stellar.sample_rate","stellar.ammo_limit",
    "stellar.scene_row","stellar.scene_for","stellar.SourceAction#0","stellar.AudioAction#0",
    "ui.canvas.Ctx.len","ui.canvas.Ctx.tri_len"].includes(op)||op.startsWith("stellar.AudioHost#")&&reg
  const text=op==="StrPush"||op==="std.Show#0"
  const point=op==="ui.canvas.Pt.new"||op==="ui.Rect.new"
  const length=op==="BufSlice"||["stellar.samples","stellar.render_sfx","stellar.render_pokey","stellar.cues"].includes(op)
  site.fault=text?"truncate":point?"shift-x":scalar||length||op==="stellar.describe_sfx"?"flip-result":"pending"
  site.observation=text?"destination":point?"x-f32-bits":length||op==="BufPush"?"length":
    op==="stellar.describe_sfx"?"program-tag":op==="ui.Color.from_rgb"?"rgb":scalar?"scalar":"completion"
  const cstr=op==="std.ffi.cstr_static"
  const begin=cstr?`  %choice_${id} = call i64 @out_begin(i32 ${id})
  %fault_${id} = and i64 %choice_${id}, 1`:`  %fault_${id} = call i64 @out_begin(i32 ${id})`
  if(op==="StrPush"){
    const n=line.match(/\d+/)[0]
    const src=block.split(`  %sp_ng_${n} = `)[1].split("\n")[0]
    const dest=src.match(/ptr (%\w+), i64 0, i32 1/)[1]
    return `${line}\n  call void @out_text(i32 ${id}, ptr ${dest}, i64 %fault_${id})`
  }
  pre=begin+"\n"
  if(text){
    const dest=line.match(/ptr (%\w+)\)$/)[1]
    emit(`call void @out_text(i32 ${id}, ptr ${dest}, i64 %fault_${id})`)
  }else if(scalar){
    const ty=op==="Cast"?"i32":line.match(/(?:load |call (?:fastcc |zeroext )?)(i\d+)\b/)[1]
    line=line.replace(`${reg} =`,`%original_${id} =`)
    if(ty!=="i64")emit(`%bit_${id} = trunc i64 %fault_${id} to ${ty}`)
    emit(`${reg} = xor ${ty} %original_${id}, %${ty==="i64"?"fault":"bit"}_${id}`)
    if(ty!=="i64")emit(`%wide_${id} = zext ${ty} ${reg} to i64`)
    value=ty==="i64"?reg:`%wide_${id}`
  }else if(point){
    const ty=line.match(/call fastcc (\{ [^}]+ \})/)[1]
    assert(ty.startsWith("{ <2 x float>"),ty)
    line=line.replace(`${reg} =`,`%original_${id} =`)
    emit(`%xy_${id} = extractvalue ${ty} %original_${id}, 0`)
    emit(`%x_${id} = extractelement <2 x float> %xy_${id}, i32 0`)
    emit(`%change_${id} = uitofp i64 %fault_${id} to float`)
    emit(`%moved_${id} = fadd float %x_${id}, %change_${id}`)
    emit(`%shift_${id} = insertelement <2 x float> %xy_${id}, float %moved_${id}, i32 0`)
    emit(`${reg} = insertvalue ${ty} %original_${id}, <2 x float> %shift_${id}, 0`)
    emit(`%bits_${id} = bitcast float %moved_${id} to i32`)
    emit(`%coord_${id} = zext i32 %bits_${id} to i64`)
    value=`%coord_${id}`
  }else if(length){
    const ty=op==="BufSlice"?"{ ptr, i64 }":"{ i64, i64, i64 }"
    line=line.replace(`${reg} =`,`%original_${id} =`)
    emit(`%len_${id} = extractvalue ${ty} %original_${id}, 1`)
    emit(`%length_${id} = xor i64 %len_${id}, %fault_${id}`)
    emit(`${reg} = insertvalue ${ty} %original_${id}, i64 %length_${id}, 1`)
    value=`%length_${id}`
  }else if(op==="stellar.describe_sfx"){
    const dest=line.match(/sret\(\S+\) align 8 (%\w+)/)[1]
    emit(`%old_${id} = load i8, ptr ${dest}, align 1`)
    emit(`%bit_${id} = trunc i64 %fault_${id} to i8`)
    emit(`%tag_${id} = xor i8 %old_${id}, %bit_${id}`)
    emit(`store i8 %tag_${id}, ptr ${dest}, align 1`)
    emit(`%program_${id} = zext i8 %tag_${id} to i64`)
    value=`%program_${id}`
  }else if(op==="ui.Color.from_rgb"||/^(stellar.AudioHost#(9|11|12|13))$/.test(op)){
    const arg=op==="ui.Color.from_rgb"?line.match(/i32 (%\w+)/)[1]:line.match(/@mock_\w+\(i64 %\w+, i\d+ (%\w+)/)[1]
    const ty=op==="stellar.AudioHost#9"?"i64":"i32"
    if(ty==="i32")pre+=`  %argbit_${id} = trunc i64 %fault_${id} to i32\n`
    pre+=`  %sent_${id} = xor ${ty} ${arg}, %${ty==="i32"?"argbit":"fault"}_${id}\n`
    line=line.replace(`${ty} ${arg},`,`${ty} %sent_${id},`).replace(`${ty} ${arg})`,`${ty} %sent_${id})`)
    assert(line.includes(`%sent_${id}`))
    if(ty==="i32")emit(`%argwide_${id} = zext i32 %sent_${id} to i64`)
    value=ty==="i32"?`%argwide_${id}`:`%sent_${id}`
    site.fault="change-argument"
    site.observation=op.startsWith("ui.")?"rgb":"device id"
  }else{
    const spec=outputField(site,line)
    const live=op==="stellar.AudioHost#10"?{fn:"out_live",op:"add",amount:32}:
      op==="ui.Font.sized"?{fn:"out_live",op:"add",amount:524288}:
      op==="ui.Insets.unset"?{fn:"out_live",op:"xor",amount:1}:
      ["triangle count","stroke count"].includes(spec.field)?{fn:"out_live",op:"sub",amount:1}:
      spec.field==="clip x bits"?{fn:"out_live",op:"add",amount:1048576}:undefined
    const changed=pulse(line,site,allocas,{...spec,live,mask:`%fault_${id}`})
    line=changed.line
    if(cstr){
      // Preserve the CStr tag. Substitute only its static pointer word
      // before any production use of the aggregate.
      const pair="{ i64, i64 }"
      assert(line.includes(`${reg} = load ${pair}`),site.key)
      line=line.replace(`${reg} = load ${pair}`,`%literal_${id} = load ${pair}`)
      emit(`%address_${id} = extractvalue ${pair} %literal_${id}, 1`)
      emit(`%address_next_${id} = call i64 @out_cstr(i64 %address_${id}, i64 %choice_${id})`)
      emit(`${reg} = insertvalue ${pair} %literal_${id}, i64 %address_next_${id}, 1`)
    }
    value=changed.value
    site.observation=site.field
  }
  if(!text)emit(`call void @out_end(i32 ${id}, i64 ${value})`)
  if(op==="stellar.describe_sfx")emit(`store i8 %old_${id}, ptr ${line.match(/sret\(\S+\) align 8 (%\w+)/)[1]}, align 1`)
  if(scalar||point||length){
    // The changed SSA result is observed before the next consumer.
    const ty=op==="Cast"?"i32":line.match(/(?:insertvalue |load |call (?:fastcc |zeroext )?)(i\d+|\{ [^}]+ \})/)[1]
    post=post.replace(new RegExp(reg+"\\b","g"),`%tested_${id}`)
    emit(`${reg} = select i1 true, ${ty} %original_${id}, ${ty} %tested_${id}`)
  }
  return pre+line+post
}

export function instrument(dir,ir,sites){
  const owners=new Map()
  let fn,bb
  for(const l of readFileSync(ir,"utf8").split("\n")){
    const [kind,ids,name]=l.split("\t")
    if(kind==="body"){fn=name;bb=0}
    if(kind!=="block")continue
    for(const i of ids.split(",")){
      const site=sites.get(`${fn}:${i}`)
      if(!site)continue
      const owner=fn.slice(8).replace(/#0$/,"")
      if(!owners.has(owner))owners.set(owner,new Map())
      const blocks=owners.get(owner)
      site.checkedBlock=bb
      site.block=inline[site.op]?.[0]??bb
      if(!blocks.has(site.block))blocks.set(site.block,[])
      blocks.get(site.block).push(site)
      site.instances=0
    }
    bb++
  }
  for(const f of readdirSync(dir).filter(f=>f.endsWith(".ll"))){
    const file=join(dir,f),src=readFileSync(file,"utf8")
    if(!src.includes("@blood$stellar_stellar."))continue
    const code=src.replace(/^define (available_externally|hidden|internal) fastcc (.*?@blood\$stellar_stellar\.([\w.]+)\$\w+\(.*\)).*\n[\s\S]*?^}/gm,(body,link,signature,symbol)=>{
      const blocks=owners.get(normalize(symbol))
      if(!blocks)return body
      if(link==="available_externally")return "declare fastcc "+signature
      const allocas=[]
      const patched=body.replace(/^bb_(\d+):\n[\s\S]*?(?=^bb_\d+:|^})/gm,(block,b)=>{
        const rows=blocks.get(+b)
        if(!rows)return block
        let i=0
        let result=block.split("\n").map(line=>{
          if(i===rows.length||!matches(line,rows[i]))return line
          const site=rows[i++]
          site.instances++
          return trace(line,site,block,allocas)
        }).join("\n")
        assert.equal(i,rows.length,`${symbol} bb_${b} ${rows[i]?.key} ${rows[i]?.op}`)
        for(const {op,id} of rows)if(op==="StrPush"){
          const n=result.match(new RegExp(`sp_done_(\\d+):\\n  call void @out_text\\(i32 ${id},`))[1]
          const start=`  %sp_ng_${n} = `
          assert.equal(result.split(start).length,2)
          result=result.replace(start,`  %fault_${id} = call i64 @out_begin(i32 ${id})\n${start}`)
        }
        return result
      })
      return patched.replace("entry_alloca:",["entry_alloca:",...allocas].join("\n"))
    })
    if(code!==src)writeFileSync(file,code+`
declare i64 @out_begin(i32)
declare i64 @out_cstr(i64,i64)
declare i64 @out_live(i64)
declare void @out_end(i32,i64)
declare void @out_text(i32,ptr,i64)
`)
  }
  for(const site of sites.values())assert(site.instances>0,site.key)
}
