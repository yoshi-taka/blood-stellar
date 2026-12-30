// Synthetic serialized terms shared by stock Blood, the resident solver
// and the native decoder. Do not derive expected results from the generator.
const n=x=>x===0?"Z":`${x%2?"Odd":"Even"}<${n(x>>1)}>`
const path=y=>y>20?"Stop":`At<${n(y)},${path(y+1)}>`
const gun=(g,row="GunRow")=>`RowCons<Row<${row},Px<${n(g)},InkGun>>,NoRows>`
const raster=(x,y,g,ink,row)=>`Raster<RowCons<Row<${n(y)},Px<${n(x)},${ink}>>,${gun(g,row)}>>`
function shot({x=5,g=5,y=20,target=y,score=g,scoreY=y,row,miss=false,beam=g}={}){
  const fixed=raster(x,y,g,"InkEnemy",row)
  const flash=`Flash<Award<${n(100)},SetColor25,Explosion13>,${raster(score,scoreY,g,"InkScore")}>`
  return `Reel<Laser,${fixed},Px<${n(beam)},InkBeam>,${path(miss?1:target)},${miss?"Stop":flash}>`
}
function retreat(x,mode,row){
  return `Reel<Alarm,Raster<${gun(5,row)}>,Px<${n(x)},InkRetreat>,TurnBack<${n(21)},${path(1)}>,ErasePair<${mode}>>`
}
const hit=shot()
const clear=hit.replace("Explosion13",`Celebrate<Explosion13,${n(1)},${n(900)}>`)
export const reels=[
  ["hit","Hit",true,hit],
  ["clear","Clear",true,clear],
  ["award_in_alarm","Lost",false,hit.replace("Laser","Alarm")],
  ["alarm_in_laser","Lost",false,retreat(4,"KeepGun").replace("Alarm","Laser")],
  ["nested_celebration","Clear",false,clear.replace("Explosion13","Celebrate<Explosion13,Z,Z>")],
  ["bad_wave_number","Clear",false,clear.replace("Explosion13,Odd<Z>","Explosion13,InkGun")],
  ["award_without_flash","Hit",false,hit.replace("Flash<","TurnBack<")],
  ["miss","Miss",true,shot({x:20,y:1,miss:true})],
  ["overlap","Lost",true,retreat(5,"ClearGun")],
  ["apart","Lost",true,retreat(4,"KeepGun")],
  ["final","Over",true,retreat(6,"KeepGun").replace("Alarm","FinalAlarm")],
  ["gun_row_alias","Hit",false,shot({row:n(22)})],
  ["off_axis_hit","Hit",false,shot({x:4})],
  ["off_axis_beam","Hit",false,shot({beam:6})],
  ["score_column","Hit",false,shot({score:6})],
  ["score_row","Hit",false,shot({scoreY:19})],
  ["wrong_trail","Hit",false,shot({target:19})],
  ["column_21","Hit",false,shot({g:21,x:21})],
  ["aligned_miss","Miss",false,shot({miss:true})],
  ["row_zero","Miss",false,shot({miss:true,x:4,y:0})],
  ["row_21","Miss",false,shot({miss:true,x:4,y:21})],
  ["incorrect_ink","Hit",false,hit.replace("InkEnemy","InkScore")],
  ["nested_pixels","Hit",false,hit.replace(`Px<${n(5)},InkEnemy>`,`TwoPx<Px<Z,InkGun>,Px<${n(5)},InkEnemy>>`)],
  ["wrong_palette","Hit",false,hit.replace("SetColor25","Explosion13")],
  ["wrong_explosion","Clear",false,clear.replace("Explosion13","SetColor25")],
  ["noncanonical_points","Hit",false,hit.replace(`Award<${n(100)},`,"Award<Even<Z>,")],
  ["wrong_bonus","Clear",false,clear.replace(n(900),"InkGun")],
  ["erase_apart","Lost",false,retreat(6,"ClearGun")],
  ["keep_overlap","Lost",false,retreat(5,"KeepGun")],
  ["retreat_row","Lost",false,retreat(6,"KeepGun",n(21))],
  ["retreat_column","Lost",false,retreat(21,"KeepGun")],
  ["short_return","Lost",false,retreat(4,"KeepGun").replace(path(1),path(2))],
]
