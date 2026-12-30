import assert from "node:assert/strict"

export function declarations(instrument){
  const keys=[7,15,23,31,40,49,58,67,76,85,94,103]
  const bind=instrument("tv_bind","src/typed_view.blood",(u,line)=>{
    const id=Number(u.site.split(":")[1])
    assert(keys.includes(id)&&u.call==="ui.View.key")
    return `if fault != ${id} { ${line}; log.push(v.decl.keys.len()) }`
  })
  const reveal=instrument("reveal","src/bridge.blood",(u,line)=>{
    const id=Number(u.site.split(":")[1])
    assert(u.call==="StrPush"&&line.startsWith("header.push("))
    return `if fault != ${id} { ${line} }; log.push(header.clone())`
  })
  const names=[
    ["pixels","Output<Tag<Raster<RowCons<Row<GunRow,TwoPx<Px<InkEnemy,InkGun>,Px<InkBeam,InkSpawn>>>,NoRows>>>,InkRetreat,Effects<Continue,StepSound,Pulse>>"],
    ["effects","Tag<Effects<Final,Effects<Laser,EndSound,Alarm>,Effects<Halt,Intermission,Pulse>>>"],
    ["film","Film<Still<Steered>,Reel<Z,Z,Z,At<Z,Stop>,Flash<Z,Z>>>"],
    ["stages","Award<InkScore,SetColor25,Explosion13>"],
    ["wave","Celebrate<Explosion13,Z,Z>"],
    ["return","TurnBack<ErasePair<KeepGun>,ClearGun>"],
    ["last","FinalAlarm"],
    ["waits","Reel<Silence,AfterShot,AfterHit,AfterEscape,Stop>"],
    ["names","Tag<Running<Frame<Board<Odd<Z>,Even<Z>,Over,Clear,Hit,Lost,Miss,Walk,Finished<Z>>,Walk>,Seed<RBit<RB1,RBit<RB0,REnd>>>>>"]
  ]
  return `${bind}
${reveal}
test "write evidence diagnostic headers" {
    let input = "pub fn main() {\\n    let _state = result\\n}\\n"
    let header = "@derive(Copy) pub struct StateReveal {}\\npub fn main() {\\n"
    let expected:Vec<str> = []
    for line in [${names.map(([n,t])=>JSON.stringify(`    let _${n} = ${t} {}\n`))}] {
        header.push(line)
        expected.push(header.clone())
    }
    let want = "\${header}    let _state: StateReveal = result\\n}\\n"
    let log:Vec<str> = []
    assert reveal(input) == want && trace_reveal(mut log,0,input) == want && log == expected
    for i in 0u64..9u64 {
        let altered:Vec<str> = []
        assert trace_reveal(mut altered,3+2*i,input) != want
        assert altered.len() == 9 && altered[i] != expected[i]
        for j in 0u64..i { assert altered[j] == expected[j] }
    }
}
test "write evidence key declarations" {
    let ids:Vec<u64> = [${keys}]
    let codes:Vec<ui.KeyIn> = [.Enter,.Space,.Left,.Right,${[97,100,122,99,112,110,109,113].map(ch=>`.Char { ch:${ch} }`)}]
    for menu in [true,false] {
        let enter = if menu { TypedMsg.Start } else { TypedMsg.Wait }
        let space = if menu { TypedMsg.Help } else { TypedMsg.Fire }
        let wanted:Vec<TypedMsg> = [enter,space,.Left,.Right,.Left,.Right,.LeftFire,.RightFire,.Pause,.New,.Mute,.Quit]
        for skip in 0u64..14u64 {
            let v = ui.View.new<TypedMsg>(64,590.0,718.0)
            let log:Vec<u64> = []
            if skip == 13 { tv_bind(mut v,enter,space) }
            else { trace_tv_bind(mut log,if skip == 12 { 0u64 } else { ids[skip] },mut v,enter,space) }
            let n = if skip < 12 { 11u64 } else { 12u64 }
            assert v.decl.keys.len() == n && v.msgs.len() == n
            if skip != 13 { assert log.len() == n }
            for i in 0u64..n {
                let j = if i >= skip { i+1 } else { i }
                let item = v.decl.keys[i]
                assert item.key == codes[j] && item.mods == ui.Mods {}
                assert item.msg.to_u64() == i && v.msgs[i] == wanted[j]
                if skip != 13 { assert log[i] == i+1 }
            }
        }
    }
}`
}
