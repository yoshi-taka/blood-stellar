// Check concrete trait obligations in an isolated copy with stock Blood.
import {mkdtempSync,rmSync,cpSync} from "node:fs"
import {join} from "node:path"
import {tmpdir,homedir} from "node:os"
import assert from "node:assert/strict"
const blood=process.env.BLOOD_BIN || join(homedir(),".blood/bin/blood")
const cwd=mkdtempSync(join(tmpdir(),"stellar-scheduler-"))
try {
  for(const f of ["package.blood","package.lock","src"]) cpSync(f,join(cwd,f),{recursive:true})
  const path=join(cwd,"src","obligation.blood")
  const cases=[
    ["ReceiptFields","WireArity<D2>","WireArity<D1>"],
    ["ReceiptFields","WireArity<D2>","WireArity<D3>"],
    ...["Begin","SaveTime","ShiftTime","SendKeys"].flatMap(k=>
      ["Left","Right","Fire","LeftFire","RightFire"].map(v=>[k,"PendingRule<JoyWait>",`PendingRule<Joy${v}>`])),
    ...["DisplayClock","InputWindow","SendSample"].map((k,i)=>[k,
      `TimerRule<${i===1?"InputWindow":"DisplayClock"}>`,`TimerRule<${i===1?"DisplayClock":"InputWindow"}>`]),
    ...["Begin","IssueNew"].flatMap((k,i)=>{
      const cue=i?"StageQuiet":"SfxIntro"
      return ["JoyWait","JoyFire"].map(v=>[k,`LaunchRule<Restart,${cue}>`,`LaunchRule<${v},${cue}>`])
        .concat([[k,`LaunchRule<Restart,${cue}>`,`LaunchRule<Restart,${i?"SfxIntro":"StageQuiet"}>`]])
    }),
    ...[
      ["InputWindow","DeadlineRule",["WindowEnd","RowDue","AllowRow","BlockRow","BlockRow"]],
      ["DirectStepClock","CreditRule",["AllowRow","AllowRow","AllowRow","BlockRow","AllowRow","AllowRow"]]
    ].flatMap(([type,rule,row])=>row.map((v,i)=>{
      const other={WindowEnd:"RowDue",RowDue:"WindowEnd",AllowRow:"BlockRow",BlockRow:"AllowRow"}[v]
      return [type,`${rule}<${row}>`,`${rule}<${row.with(i,other)}>`]
    })),
    ...["ReelFields","FlashFields","AwardFields","WaveFields"].map((type,i)=>
      [type,`WireArity<D${[5,2,3,3][i]}>`,"WireArity<D1>"]),
    ...["BeamRun<BeamMiss>","RetreatRun<LossStart>","RetreatRun<LastStart>",
      "BeamRun<BeamAward<FinishAward>>","BeamRun<BeamAward<ShowWave>>"].flatMap((type,i)=>{
      const fields=["PlainPayload","ScoredPayload<FinishAward>","ScoredPayload<ShowWave>"]
      const correct=fields[Math.max(0,i-2)]
      return fields.filter(f=>f!==correct).map(f=>[type,`PayloadLayout<${correct}>`,`PayloadLayout<${f}>`])
    }),
    ["CommandMode","EngineClock<BlockRow>","EngineClock<AllowRow>"],
    ["LibraryMode","EngineClock<AllowRow>","EngineClock<BlockRow>"],
    ...["Quiet","Intro","Step","Fire","Hit","Lost","Bonus","End","Explosion","LastDrop","Human"].flatMap(c=>{
      const row=[0,1,2,3].map(i=>c==="Step"&&i<3?"AllowRow":"BlockRow")
      return row.map((v,i)=>["Sfx"+c,`CueRule<${row}>`,`CueRule<${row.with(i,v==="AllowRow"?"BlockRow":"AllowRow")}>`])
    }),
    ...["OldSample","CurrentSample"].flatMap((name,n)=>{
      const actions=["KeepSample","DropSample","SendSample"]
      const row=n?[1,1,2]:[0,0,0]
      const rule=r=>`SampleRule<${r.map(i=>actions[i])}>`
      return row.flatMap((v,i)=>[1,2].map(d=>[name,rule(row),rule(row.with(i,(v+d)%3))]))
    }),
    ["Fold<StageQuiet>","ExposureRule<ContinueReel>","ExposureRule<YieldReel>"],
    ["HoldFrame<StageQuiet>","ExposureRule<YieldReel>","ExposureRule<ContinueReel>"],
    ["HoldFrame<BlastStart>","ExposureRule<YieldReel>","ExposureRule<ContinueReel>"],
    ["InputWindow","Cadence<Dec<D1,D0>>","Cadence<Dec<D2,D5>>"],
    ["DirectStepClock","ClockRule<D0,D0>","ClockRule<D0,D1>"],
    ["DirectStepClock","ClockOrigin<FromDue,FromDue,FromNow>","ClockOrigin<FromDue,FromDue,FromDue>"],
    ["BranchCost","RowScale<Dec<D7,D7>,Dec<D2,D1>>","RowScale<D1,D1>"],
    ["LoopCost","RowScale<Dec<Dec<D1,D4>,D5>,Dec<D3,D1>>","RowScale<D1,D1>"],
    ["MixedCost","RowScale<Dec<D9,D1>,Dec<D3,D5>>","RowScale<D1,D1>"],
    ["SieveCost","RowScale<Dec<Dec<D3,D1>,D5>,Dec<Dec<D1,D9>,D7>>","RowScale<D1,D1>"],
    ["SelectSpeed","EventRule<DispatchOnly>","EventRule<ToggleAudio>"],
    ["MeasuredBasic","RowScale<D1,D1>","RowScale<D4,D1>"],
    ...Array.from({length:10},(_,i)=>{
      const valid=["D9","D0","D1","D2","D3","D4","D5","D6","D7","D8"]
      return ["BoardWire",`BoardLayout<${valid}>`,`BoardLayout<${valid.with(i,valid[(i+1)%10])}>`]
    }),
    ...["D5","D7"].map(n=>["ForecastBatch","ForecastLayout<D6>",`ForecastLayout<${n}>`]),
    ["BootQuery","QuerySource<StartOrigin>","QuerySource<SavedTerm>"],
    ["ResumeQuery","QuerySource<SavedTerm>","QuerySource<StartOrigin>"],
    ...["QuitGame","MuteSound","DisplayClock","Begin","Explain","Toggle","Restart",
      "JoyLeft","JoyRight","JoyWait","JoyFire","JoyLeftFire","JoyRightFire","InputWindow"].flatMap((name,i)=>{
      const actions=["ExitWindow","ToggleAudio","Renew<DisplayClock>","DispatchOnly"]
      const expected=actions[Math.min(i,3)]
      return actions.filter(a=>a!==expected).map(a=>[name,`EventRule<${expected}>`,`EventRule<${a}>`])
    }),
    ["ResultClock","ClockRule<Dec<Dec<D6,D0>,D0>,D0>","ClockRule<Dec<Dec<D1,D0>,D0>,D0>"],
    ["DisplayClock","ClockRule<Dec<Dec<D1,D0>,D0>,Dec<Dec<D1,D0>,D0>>","ClockRule<Dec<Dec<D1,D0>,D0>,D0>"],
    ["Edge<Arena,Toggle>","PauseRule<Frozen,SaveTime>","PauseRule<Frozen,ShiftTime>"],
    ["Edge<Frozen,Toggle>","PauseRule<Arena,ShiftTime>","PauseRule<Arena,SaveTime>"],
    ["Edge<AwaitReply,Restart>","WorkerRule<DiscardNext>","WorkerRule<IssueNew>"],
    ["Poll<Ready>","ClockInput<Ready>","ClockInput<Arena>"],
    ["Poll<Arena>","ClockInput<Arena>","ClockInput<Frozen>"],
    ["Tick<Ready,AwaitReply>","TickSlot<Ready,AwaitReply>","TickSlot<Arena,AwaitReply>"],
    ["Tick<Arena,BoardShown>","TickSlot<Arena,BoardShown>","TickSlot<Arena,FilmShown>"],
    ["InstallBoard","ValidAction","MissingAction"],
    ["StartFilm","ValidAction","MissingAction"],
    ["Tick<Ready,BoardShown>","TickRule<Ignore,EnterArena>","TickRule<Ignore,SendKeys>"],
    ["Tick<Arena,BoardShown>","TickRule<Ignore,SendKeys>","TickRule<SendKeys,SendKeys>"],
    ["Tick<Arena,FilmShown>","TickRule<Ignore,AdvanceFilm>","TickRule<Ignore,SendKeys>"],
    ["Tick<Ready,FilmShown>","TickRule<InvalidTick,InvalidTick>","TickRule<Ignore,AdvanceFilm>"],
    ["Tick<Arena,DrainReply>","TickRule<InvalidTick,InvalidTick>","TickRule<Ignore,SendKeys>"],
    ...[
      ["Ready,AwaitReply","RejectReply,InstallBoard","RejectReply,StartFilm"],
      ["Arena,AwaitReply","RejectReply,StartFilm","RejectReply,InstallBoard"],
      ["Ready,DrainReply","IssueNew,IssueNew","RejectReply,InstallBoard"],
      ["Arena,AwaitReply","RejectReply,StartFilm","StartFilm,StartFilm"]
    ].map(([key,ok,bad])=>[`Tick<${key}>`,`TickRule<ReadReply<${ok}>,ReadReply<${ok}>>`,`TickRule<ReadReply<${bad}>,ReadReply<${bad}>>`]),
    ["Tick<Arena,AwaitReply>","TickRule<ReadReply<RejectReply,StartFilm>,ReadReply<RejectReply,StartFilm>>","TickRule<Ignore,SendKeys>"],
    ["Replay","Gate<Begin,Ignore,Begin>","Gate<Begin,Begin,Begin>"]
  ]
  for(let bad=-1;bad<cases.length;bad++){
    const code=cases.map(([type,valid,invalid],i)=>`priv fn require_${i}<T:${bad===i?invalid:valid}>(_t:T) {}
priv fn witness_${i}() { require_${i}(${type} {}) }`).join("\n")
    await Bun.write(path,"namespace stellar;\n"+code+"\n")
    const r=Bun.spawnSync([blood,"check","--all-errors","--offline","--db",join(cwd,"db")],{cwd})
    const msg=r.stderr.toString()+r.stdout.toString()
    if(bad<0){assert.equal(r.exitCode,0,msg);continue}
    assert(r.exitCode===1 && msg.includes("obligation.blood") && msg.includes(`witness_${bad}`) &&
      /rejected (trait_impl|type_mismatch|trait_bound|type_argument)/.test(msg),msg)
    console.log(`rejected ${cases[bad][0]}: ${cases[bad][2]}`)
  }
} finally {rmSync(cwd,{recursive:true,force:true})}
