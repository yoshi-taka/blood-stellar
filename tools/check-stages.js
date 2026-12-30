// Probe HUD and expansion constraints, then mutate individual stage links.
import {mkdtempSync,rmSync,cpSync} from "node:fs"
import {join} from "node:path"
import {tmpdir,homedir} from "node:os"
import assert from "node:assert/strict"
const blood=process.env.BLOOD_BIN || join(homedir(),".blood/bin/blood")
const cwd=mkdtempSync(join(tmpdir(),"stellar-stage-check-"))
try {
  for(const f of ["package.blood","package.lock","src"]) cpSync(f,join(cwd,f),{recursive:true})
  const check=()=>Bun.spawnSync([blood,"check","--all-errors","--offline","--db",join(cwd,"db")],{cwd})
  assert.equal(check().exitCode,0)
  const decimal=n=>n<10?`D${n}`:`Dec<${decimal(Math.floor(n/10))},D${n%10}>`
  const hues="282828 48381c 50311b 54271f 502133 46203e 36234e 282457 1d2b59 193658 153e4a 134238 204429 30451e 3b431d 47401a"
    .split(" ").map(hex=>`Hue<${hex.match(/../g).map(c=>decimal(parseInt(c,16)))}>`)
  // Fixed packed masks from the pre-trait renderer. Test width and each
  // individual row without reading the production GlyphRows declarations.
  const masks="7b6f 2c97 73e7 73cf 5bc9 79cf 79ef 7292 7bef 7bcf e8fe31 1e8fa3e f8420f 1e8c63e 1f87a1f 1f87a10 118fe31 1197251 108421f 11dd631 11cd671 e8c62e 1e8fa10 1e8fa51 f8383e 1f21084 118c62e 118c544 118d771 0".split(" ")
  const alphabet="ABCDEFHKLMNOPRSTUVW"
  const clip="ClipAt<Dec<D2,D9>,Dec<D2,D0>,Dec<D2,D0>>"
  const depth=n=>"RunDepth<"+"ProbeRun<".repeat(n)+"StopRun"+">".repeat(n+1)
  const numberRule=(n,base=10)=>`NumberRule<${decimal(base)},${"DigitSlot<".repeat(n-1)}LastDigit${">".repeat(n)}`
  const flare="ArtBar<ArtNeg<ArtD2>,ArtDec<ArtD1,ArtD4>,ArtD4,ArtD4>"
  const beam="ArtBar<ArtNeg<ArtD2>,ArtD0,ArtD4,ArtDec<ArtD1,ArtD7>>"
  const sprites=[
    ["Enemy","ff925e","EnemyShape"],["Retreat","ff4764","EnemyShape"],
    ["Spawn","ffd67e",`ArtThen<EnemyShape,${flare}>`],["Beam","ffe890",beam],["Gun","59eece","GunShape"]
  ]
  const probes=[
    ...sprites.flatMap(([name,hex,shape])=>{
      const rgb=hex.match(/../g).map(c=>parseInt(c,16))
      const rule=(c,s)=>`SpriteRule<Hue<${c.map(decimal)}>,${s}>`
      const alternatives=[...new Set(sprites.map(s=>s[2]))].filter(s=>s!==shape)
      if(name==="Spawn")alternatives.push(`ArtThen<${flare},EnemyShape>`,shape.replace("ArtD1,ArtD4","ArtD1,ArtD3"))
      if(name==="Beam")alternatives.push(beam.replace("ArtD7","ArtD6"))
      return [...alternatives.map(s=>rule(rgb,s)),...rgb.map((v,i)=>rule(rgb.with(i,v^1),shape))]
        .map(bad=>[name+"Paint",rule(rgb,shape),bad])
    }),
    ...[1,2,9,10,18,19,21].map(n=>["CardFont",numberRule(20),numberRule(n)]),
    ...[2,9,11,16].map(b=>["CardFont",numberRule(20),numberRule(20,b)]),
    ...["HigherFirst,HigherFirst","StopDigits,StopDigits","HigherFirst,StopDigits"].map(p=>
      ["CardFont","DigitRule<StopDigits,HigherFirst>",`DigitRule<${p}>`]),
    ...[0,1,2,3,4,6].map(n=>["D5",depth(5),depth(n)]),
    ...["Walk","Hit","Clear","Lost","Miss"].flatMap(event=>{
      const exact=["Hit","Clear"].includes(event)
      const fields=[exact?"ExactColumn":clip,event==="Miss"?"InkEnemy":"InkSpawn",
        event==="Lost"?"InkRetreat":"InkEnemy","InkGun"]
      const rule=f=>`RasterWitness<FieldRows<${f}>>`
      const wrong=[exact?clip:"ExactColumn","InkBeam","InkSpawn","InkScore"].map((v,i)=>fields.with(i,v))
      if(!exact)for(const x of [28,19,18]){
        const axis=[29,20,20].with(x===28?0:x===19?1:2,x)
        wrong.push(fields.with(0,`ClipAt<${axis.map(decimal)}>`))
      }
      return [...wrong.map(rule),"RasterWitness<GunOnly<InkGun>>"].map(bad=>["Wire"+event,rule(fields),bad])
    }),
    ...["GunOnly<InkEnemy>",`FieldRows<${clip},InkSpawn,InkEnemy,InkGun>`].map(bad=>
      ["WireOver","RasterWitness<GunOnly<InkGun>>",`RasterWitness<${bad}>`]),
    ...["Enemy","Retreat","Spawn","Gun","Beam","Score"].flatMap((ink,_,all)=>
      all.filter(other=>other!==ink).map(other=>["Ink"+ink,`InkRule<${ink}Paint>`,`InkRule<${other}Paint>`])),
    ...["Tag","Raster","Cons","Row","Pair","Pixel"].map((name,i)=>
      ["Wire"+name,`WireArity<D${i<2?1:2}>`,`WireArity<D${i<2?2:1}>`]),
    ["CardFont","ConsumeRule<ClearRun>","ConsumeRule<KeepRunProbe>"],
    ...masks.flatMap((hex,i)=>{
      const w=i<10?3:5
      const name=i<10?`D${i}`:`Wave${alphabet[i-10]??"Space"}`
      const fields=[w,...Array.from({length:5},(_,y)=>(parseInt(hex,16)>>>((4-y)*w))&((1<<w)-1))]
      const rule=ns=>`GlyphRows<${ns.map(decimal)}>`
      return fields.map((_,j)=>[name,rule(fields),rule(fields.map((v,k)=>k===j?v^1:v))])
    }),
    ...[["HudInk",16,"9dd4ff"],["PromptInk",15,"9dd4ff"],["FailedInk",15,"ff6b81"],
      ["PausedInk",15,"ffd580"],["TypeInk",13,"65efd5"],["HeadingInk",32,"65efd5"],["BodyInk",16,"e0e6fe"]]
      .flatMap(([name,size,hex])=>{
        const fields=[size,0,...hex.match(/../g).map(c=>parseInt(c,16))]
        const rule=([pt,face,...rgb])=>`PanelInk<${decimal(pt)},${decimal(face)},Hue<${rgb.map(decimal)}>>`
        return fields.map((_,i)=>[name,rule(fields),rule(fields.map((v,j)=>i===j?v^1:v))])
      }),
    ...[
      ...[["CardFont",24,5],["DecimalFont",14,3]].map(([name,top,width])=>
        [name,"ScanRule",["RowFirst","HighBitFirst",decimal(top),"D1",decimal(width)],
          ["HighBitFirst","RowFirst",decimal(top-1),"D2",decimal(width-1)]]),
      ["WorkerLink","LinkRule",["D1","D1","WaitForReply","LoseWorker"],["D2","D2","LoseWorker","WaitForReply"]],
      ["ArenaGrid","RasterOrder",["Increasing","Increasing","D1"],["WireEnd","WireEnd","D0"]],
      ["ArenaGrid","RasterSyntax",["WireTag","WireRaster","WireCons","WireRow","WirePair","WirePixel","WireEnd","WireGunRow"],
        ["WireRaster","WireTag","WireRow","WireCons","WirePixel","WirePair","WireGunRow","WireEnd"]],
      ["SfxSquare","PhaseRule",["LinearHz","D0","D1","KeepPhase","WrapPhase","WrapPhase"],
        ["LinearFade","D1","D2","WrapPhase","KeepPhase","KeepPhase"]],
      ["SfxSquare","DutyRule",["PositiveSample","NegativeSample","NegativeSample"],
        ["NegativeSample","PositiveSample","PositiveSample"]],
      ["AtariSound","DividerRule",["D1","D1","D1","D0"],["D2","D2","D0","D1"]],
      ["AtariSound","VoiceRule",["ToggleBit","NoiseBit","HoldBit","PositiveSample","NegativeSample"],
        ["NoiseBit","ToggleBit","NoiseBit","NegativeSample","PositiveSample"]],
      ["ArenaFrame","FrameRule",["D0","D0",decimal(504),decimal(506),"D4"],["D1","D1",decimal(506),decimal(504),"D3"]],
      ["CardTriangle","TriangleRule",["D0","D0","D2","D0","D0","D2"],Array(6).fill("D1")],
      ["CardTriangle","CapacityRule",["ClipSpan","SkipSpan"],["SkipSpan","ClipSpan"]],
      ["CardFont","CardAlignment",["D1","D2","D1"],["D2","D3","D0"]],
      ...[["MainBox",8],["CardBox",19],["MenuBox",9],["ControlsBox",8],["SessionBox",7]]
        .map(([t,n])=>[t,"BoxGap",[decimal(n)],[decimal(n-1)]]),
      ["CardFont","SpanRule",["D3","CardStroke","CardTriangle","CardTriangle"],["D2","CardTriangle","CardStroke","CardStroke"]],
      ["CardFont","MergeRule",["AcrossRun","AcrossRun","DownRun"],["DownRun","DownRun","AcrossRun"]],
      ["CardFont","RunRule",["StopRun","StopRun","ExtendRun"],["ExtendRun","ExtendRun","StopRun"]],
      ["AcrossRun","RunStep",["D1","D0"],["D0","D1"]],
      ["DownRun","RunStep",["D0","D1"],["D1","D0"]],
      ["SweepEnvelope","EnvelopeRule",["RisingGain","FullGain","FullGain","LinearFade",decimal(100)],
        ["FullGain","RisingGain","RisingGain","FullGain",decimal(10)]]
    ].flatMap(([type,trait,fields,alternatives])=>fields.map((_,i)=>{
      const wrong=fields.slice()
      wrong[i]=alternatives[i]
      return [type,`${trait}<${fields}>`,`${trait}<${wrong}>`]
    })),
    ...hues.map((_,i)=>{
      const wrong=hues.slice()
      wrong[i]=hues[(i+1)%16]
      return ["AwardPalette",`HueOrder<${hues}>`,`HueOrder<${wrong}>`]
    }),
    ["AtariSound","NoisePair<GateNoise,VoiceNoise>","NoisePair<VoiceNoise,GateNoise>"],
    ...[["GateNoise",5,2,31],["VoiceNoise",17,3,131071]].flatMap(([type,...fields])=>
      fields.map((_,i)=>{
        const wrong=fields.slice()
        wrong[i]--
        return [type,`NoiseRule<${fields.map(decimal)}>`,`NoiseRule<${wrong.map(decimal)}>`]
      })),
    ...["Dec<Dec<Dec<Dec<D2,D2>,D0>,D5>,D0>","D2","D1"].map((_,i,fields)=>{
      const wrong=fields.slice()
      wrong[i]=i===0?"Dec<Dec<Dec<Dec<D4,D4>,D1>,D0>,D0>":"D3"
      return ["MonoOutput",`PcmRule<${fields}>`,`PcmRule<${wrong}>`]
    }),
    ...["Dec<Dec<Dec<Dec<D6,D3>,D9>,D2>,D1>","Dec<Dec<D2,D0>,D0>","D8","D2"].map((_,i,fields)=>{
      const wrong=fields.slice()
      wrong[i]="D1"
      return ["AtariSound",`PokeyMix<${fields}>`,`PokeyMix<${wrong}>`]
    }),
    ["AwardPalette","ColorByte<Dec<D1,D6>,Dec<D1,D6>>","ColorByte<D8,Dec<D1,D6>>"],
    ["AwardPalette","ColorByte<Dec<D1,D6>,Dec<D1,D6>>","ColorByte<Dec<D1,D6>,D8>"],
    ...["D5","D5","D3","D1","Dec<D1,D0>"].map((_,i,fields)=>{
      const wrong=fields.slice()
      wrong[i]="D4"
      return ["CardFont",`CardGrid<${fields}>`,`CardGrid<${wrong}>`]
    }),
    ...[23,25].map(n=>["SeedWire","SeedWidth<Dec<D2,D4>>",`SeedWidth<Dec<D2,D${n%10}>>`]),
    ...["PlayCue,PlayCue,NoAudio","StopSources,NoAudio,NoAudio","StopSources,PlayCue,PlayCue"].map(args=>
      ["SourceBank","SourceRule<StopSources,PlayCue,NoAudio>",`SourceRule<${args}>`]),
    ...["SfxIntro","SfxStep","BeamStart","SfxHit","LossStart","BonusStart","SfxEnd","BlastStart","LastStart","HumanStart"].map((_,i,order)=>{
      const wrong=order.slice()
      wrong[i]="StageQuiet"
      return ["SourceBank",`SourceOrder<${order}>`,`SourceOrder<${wrong}>`]
    }),
    ...[12,11,24,22].flatMap((v,i,fields)=>[v-1,v+1,fields[(i+2)%4]].map(wrong=>[
      "ArenaGrid",`CellGeometry<${fields.map(decimal)}>`,`CellGeometry<${fields.with(i,wrong).map(decimal)}>`])),
    ...["D3","Dec<D1,D0>","Dec<D1,D8>","D6"].map((_,i,fields)=>{
      const wrong=fields.slice()
      wrong[i]="D1"
      return ["ScorePaint",`AwardLayout<${fields}>`,`AwardLayout<${wrong}>`]
    }),
    ...["D3","D5","D4","D3"].map((_,i,fields)=>{
      const wrong=fields.slice()
      wrong[i]="D2"
      return ["DecimalFont",`DigitGrid<${fields}>`,`DigitGrid<${wrong}>`]
    }),
    ...[["WaveHeading","ATTACK WAVE "],["WaveCompleted","COMPLETED"],["CardBonusArt","BONUS "],["CardHumanArt","FREE HUMAN"]].map(([type,word])=>{
      const lettering=s=>`Lettering<(${[...s].map(c=>c===" "?"WaveSpace":"Wave"+c).join(",")})>`
      return [type,lettering(word),lettering(word.slice(1)+word[0])]
    }),
    ["AtariNTSC","VideoStandard<Dec<Dec<Dec<Dec<Dec<D5,D9>,D9>,D2>,D2>,D7>,Dec<Dec<Dec<Dec<D2,D9>,D8>,D6>,D8>>","VideoStandard<Dec<Dec<Dec<Dec<Dec<D6,D0>,D0>,D0>,D0>,D0>,Dec<Dec<Dec<Dec<D2,D9>,D8>,D6>,D8>>"],
    ["BeamMiss","Recovery<MissEnd,MissInput>","Recovery<MissEnd,HitInput>"],
    ["FinishAward","Recovery<ImpactEnd,HitInput>","Recovery<ImpactEnd,CardStart>"],
    ["ShowWave","Recovery<ImpactEnd,CardStart>","Recovery<CardStart,ImpactEnd>"],
    ["WaveReset","Recovery<CardEnd,WaveInput>","Recovery<CardEnd,MissInput>"],
    ["ImpactEnd","CycleAt<Dec<Dec<Dec<Dec<Dec<D7,D5>,D8>,D4>,D2>,D3>>","CycleAt<Dec<Dec<Dec<Dec<Dec<D7,D5>,D8>,D4>,D2>,D4>>"],
    ["DecimalFont","DigitOrder<D0,D1,D2,D3,D4,D5,D6,D7,D8,D9>","DigitOrder<D0,D1,D2,D3,D4,D5,D6,D7,D9,D8>"],
    ["CardFont","LineFit<Dec<Dec<D5,D0>,D4>,Dec<Dec<D4,D6>,D4>,D6,D4>","LineFit<Dec<Dec<D5,D0>,D4>,Dec<Dec<D4,D6>,D4>,D4,D6>"],
    ["WaveHeading","Baseline<Dec<Dec<D1,D8>,D5>>","Baseline<Dec<Dec<D2,D2>,D5>>"],
    ["WaveCompleted","Baseline<Dec<Dec<D2,D2>,D5>>","Baseline<Dec<Dec<D1,D8>,D5>>"],
    ["CardBonusArt","Baseline<Dec<Dec<D2,D8>,D1>>","Baseline<Dec<Dec<D3,D2>,D1>>"],
    ["CardHumanArt","Baseline<Dec<Dec<D3,D2>,D1>>","Baseline<Dec<Dec<D2,D8>,D1>>"],
    ["AmmoText","AmmoRule<Dec<D7,D5>>","AmmoRule<Dec<D7,D4>>"],
    ["ArenaGrid","GridRule<Dec<D2,D1>,Dec<D2,D3>,Dec<D2,D2>>","GridRule<Dec<D2,D1>,Dec<D2,D3>,Dec<D2,D1>>"],
    ["AwardPalette","FieldRule<D8,NightInk,PlainInk,BrightInk>","FieldRule<D7,NightInk,PlainInk,BrightInk>"],
    ["AwardPalette","FieldRule<D8,NightInk,PlainInk,BrightInk>","FieldRule<D8,NightInk,BrightInk,PlainInk>"],
    ["AwardPalette","TextRule<Dec<D1,D4>,PlainInk,WhiteInk>","TextRule<Dec<D1,D4>,WhiteInk,PlainInk>"],
    ["MoreFrames","FilmRule<Ignore,AdvanceFilm>","FilmRule<Ignore,CommitFrame>"],
    ["EndOfFilm","FilmRule<Ignore,CommitFrame>","FilmRule<CommitFrame,CommitFrame>"],
    ["PastEnd","FilmRule<InvalidTick,InvalidTick>","FilmRule<Ignore,CommitFrame>"],
    ["SentJob","Submission<AwaitReply>","Submission<NoReply>"],
    ["FailedJob","Submission<NoReply>","Submission<AwaitReply>"],
    ...["FromDue,FromDue,KeepSlots<RefreshPeriod,D1>",
      "FromNow,FromNow,KeepSlots<RefreshPeriod,D1>",
      "FromNow,FromDue,FromNow","FromNow,FromDue,FromDue",
      "FromNow,FromDue,KeepSlots<IdleRow,D1>",
      "FromNow,FromDue,KeepSlots<RefreshPeriod,D0>",
      "FromNow,FromDue,KeepSlots<RefreshPeriod,D2>"].map(bad=>
      ["DisplayClock","ClockOrigin<FromNow,FromDue,KeepSlots<RefreshPeriod,D1>>",`ClockOrigin<${bad}>`]),
    ...["D0,D1","Dec<D5,D0>,D0"].map(bad=>["DisplayClock","PaceRule<Dec<D5,D0>,D1>",`PaceRule<${bad}>`]),
    ["ResultClock","ClockOrigin<FromDue,FromDue,FromNow>","ClockOrigin<FromDue,FromNow,FromNow>"],
    ["Restart","InputRule<BootQuery>","InputRule<TurnQuery<AxisStay,TriggerWait,D0>>"],
    ["JoyWait","InputRule<TurnQuery<AxisStay,TriggerWait,D0>>","InputRule<BootQuery>"],
    ["JoyLeft","InputRule<TurnQuery<AxisLeft,TriggerWait,D1>>","InputRule<TurnQuery<AxisRight,TriggerWait,D1>>"],
    ["JoyRight","InputRule<TurnQuery<AxisRight,TriggerWait,D2>>","InputRule<TurnQuery<AxisRight,TriggerFire,D2>>"],
    ["JoyFire","InputRule<TurnQuery<AxisStay,TriggerFire,D3>>","InputRule<TurnQuery<AxisStay,TriggerFire,D0>>"],
    ["JoyLeftFire","InputRule<TurnQuery<AxisLeft,TriggerFire,D4>>","InputRule<TurnQuery<AxisLeft,TriggerWait,D4>>"],
    ["JoyRightFire","InputRule<TurnQuery<AxisRight,TriggerFire,D5>>","InputRule<TurnQuery<AxisRight,TriggerFire,D4>>"],
    ["BootQuery","ResponseRule<InitialOutput>","ResponseRule<FilmOutput>"],
    ["TurnQuery<AxisStay,TriggerWait,D0>","ResponseRule<FilmOutput>","ResponseRule<InitialOutput>"],
    ["WireContinue","ForecastRule<ForecastSix>","ForecastRule<NoForecast>"],
    ["WireFinal","ForecastRule<NoForecast>","ForecastRule<ForecastSix>"],
    ["PayloadKey<WireLaser,WireStop>","PayloadRule<WirePlaysMiss>","PayloadRule<WirePlaysHit>"],
    ["PayloadKey<WireLaser,WireFlash<WireSetColor25,WireExplosion13>>","PayloadRule<WirePlaysHit>","PayloadRule<WirePlaysClear>"],
    ["PayloadKey<WireLaser,WireFlash<WireSetColor25,WireCelebrate<WireExplosion13>>>","PayloadRule<WirePlaysClear>","PayloadRule<WirePlaysHit>"],
    ["PayloadKey<WireAlarm,WireErasePair>","PayloadRule<WirePlaysLoss>","PayloadRule<WirePlaysLast>"],
    ["PayloadKey<WireFinalAlarm,WireErasePair>","PayloadRule<WirePlaysLast>","PayloadRule<WirePlaysLoss>"],
    ["SfxLost","SfxPreset<PokeyRetreat<LossSweep>>","SfxPreset<PokeyRetreat<PokeyEnd>>"],
    ["SfxLastDrop","SfxPreset<PokeyRetreat<PokeyEnd>>","SfxPreset<PokeyRetreat<LossSweep>>"],
    ["Write<D0>","SweepWrite<SweepStart,Dec<D1,D0>,PokeyMute,Dec<Dec<Dec<Dec<Dec<D5,D6>,D3>,D5>,D9>,D1>>",
      "SweepWrite<SweepStart,Dec<D1,D0>,PokeyMute,Dec<Dec<Dec<Dec<Dec<D5,D6>,D3>,D5>,D9>,D2>>"],
    ["EmptyArena","LayerOrder<SkyLayer>","LayerOrder<CellLayer>"],
    ["DrawField","LayerOrder<ArtThen<SkyLayer,CellLayer>>","LayerOrder<ArtThen<CellLayer,SkyLayer>>"],
    ["DrawAward","LayerOrder<ArtThen<SkyLayer,ArtThen<AwardLayer,CellLayer>>>","LayerOrder<ArtThen<SkyLayer,ArtThen<CellLayer,AwardLayer>>>"],
    ["DrawCard","LayerOrder<CardLayer>","LayerOrder<ArtThen<CardLayer,CellLayer>>"],
    ["FieldView","SceneRule<DrawField,DrawAward>","SceneRule<DrawAward,DrawField>"],
    ["CardView","SceneRule<DrawCard,DrawCard>","SceneRule<DrawCard,DrawAward>"],
    ["ScorePaint","CellRule<DigitCell>","CellRule<SpriteCell>"],
    ...["Enemy","Retreat","Spawn","Gun","Beam"].map(ink=>[ink+"Paint","CellRule<SpriteCell>","CellRule<DigitCell>"]),
    ["FinalTally","HudBranch<HasBoard,RecordedTally,InitialTally>","HudBranch<HasBoard,InitialTally,RecordedTally>"],
    ["SoundOn","SoundRule<SoundOff,StopSources,NoAudio,PlayCue>","SoundRule<SoundOff,NoAudio,NoAudio,PlayCue>"],
    ["SoundOn","SoundRule<SoundOff,StopSources,NoAudio,PlayCue>","SoundRule<SoundOff,StopSources,StopSources,PlayCue>"],
    ["SoundOff","SoundRule<SoundOn,NoAudio,NoAudio,NoAudio>","SoundRule<SoundOn,NoAudio,NoAudio,PlayCue>"],
    ["SoundOff","SoundRule<SoundOn,NoAudio,NoAudio,NoAudio>","SoundRule<SoundOn,PlayCue,NoAudio,NoAudio>"],
    ...["Begin","Explain","ArmTitle"].map(t=>[t,"FailureRule<Allow>","FailureRule<Block>"]),
    ...["Sample","Poll<Ready>","Poll<Arena>","Edge<Arena,Toggle>","Edge<Frozen,Toggle>"].map(t=>[t,"FailureRule<Block>","FailureRule<Allow>"]),
    ["WireWalk","HudEvent<NoText>","HudEvent<HitPrefix>"],
    ["WireHit","HudEvent<HitPrefix>","HudEvent<MissPrefix>"],
    ["WireMiss","HudEvent<MissPrefix>","HudEvent<HitPrefix>"],
    ["WireLost","HudEvent<LostPrefix>","HudEvent<OverPrefix>"],
    ["WireClear","HudEvent<ClearPrefix>","HudEvent<LostPrefix>"],
    ["WireOver","HudEvent<OverPrefix>","HudEvent<ClearPrefix>"],
    ["Counters","HudBranch<HasBoard,BoardCounters,EmptyCounters>","HudBranch<HasBoard,EmptyCounters,BoardCounters>"],
    ["MuteNotice","HudBranch<IsMuted,MutedText,NoText>","HudBranch<HasFailed,MutedText,NoText>"],
    ["SoundControl","HudBranch<IsMuted,Button<UnmuteSound>,Button<MuteSound>>","HudBranch<IsMuted,Button<MuteSound>,Button<UnmuteSound>>"],
    ["ArenaStatus","HudBranch<HasBoard,Prompt<BoardStats>,Prompt<NoBoardPrompt>>","HudBranch<IsMuted,Prompt<BoardStats>,Prompt<NoBoardPrompt>>"],
    ["FailureLayer","HudBranch<HasFailed,FailureMark,NoOverlay>","HudBranch<HasFailed,NoOverlay,FailureMark>"],
    ["PanelStatus<ArenaStatus>","HudBranch<HasFailed,Label<StatusText<FailedText>,FailedInk>,ArenaStatus>","HudBranch<HasBoard,Label<StatusText<FailedText>,FailedInk>,ArenaStatus>"],
    ["WirePlaysMiss","ReelPlan<BeamRun<BeamMiss>>","ReelPlan<BeamRun<BeamAward<FinishAward>>>"],
    ["WirePlaysHit","ReelPlan<BeamRun<BeamAward<FinishAward>>>","ReelPlan<BeamRun<BeamAward<ShowWave>>>"],
    ["WirePlaysClear","ReelPlan<BeamRun<BeamAward<ShowWave>>>","ReelPlan<BeamRun<BeamAward<FinishAward>>>"],
    ["WirePlaysLoss","ReelPlan<RetreatRun<LossStart>>","ReelPlan<RetreatRun<LastStart>>"],
    ["WirePlaysLast","ReelPlan<RetreatRun<LastStart>>","ReelPlan<RetreatRun<LossStart>>"],
    ["ShowWave","AfterAward","BeamEnding"],
    ["BeamStart","StageCue","RetreatSound"],
  ]
  const probe=join(cwd,"src","presentation_probe.blood")
  for(const bad of [false,true]){
    const code=probes.map(([type,yes,no],i)=>`priv fn demand_${i}<T:${bad?no:yes}>(_t:T) {}
priv fn probe_${i}() { demand_${i}(${type} {}) }`).join("\n")
    await Bun.write(probe,`namespace stellar;
@derive(Copy) priv struct KeepRunProbe {}
impl RunAction for KeepRunProbe {
    fn remaining(_t:ArtTag<KeepRunProbe>,bits:u64,_used:u64) -> u64 { bits }
}
`+code+"\n")
    const r=check(),msg=r.stderr.toString()+r.stdout.toString()
    if(!bad)assert.equal(r.exitCode,0,msg)
    else {
      assert.equal(r.exitCode,1,msg)
      for(const [i,[type,,wrong]] of probes.entries()){
        assert(msg.split("\n").some(l=>l.includes(`stellar.probe_${i})`) && /rejected (trait_impl|type_mismatch|trait_bound|type_argument)/.test(l)),msg.slice(0,700))
        console.log(`rejected ${type}: ${wrong}`)
      }
    }
  }
  rmSync(probe)
  for(const [file,cue] of [["beam_program","BeamStart"],["wave_program","BonusStart"],["wave_program","StageQuiet"]]){
    const path=join(cwd,"src",file+".blood")
    const original=await Bun.file(path).text()
    const changed=cue==="StageQuiet" ? original.replace(/WaveTitle,.*?HoldFrame<StageQuiet>/,s=>s.replace("HoldFrame","Fold"))
      : original.replace(`HoldFrame<${cue}>`,`Fold<${cue}>`)
    assert.notEqual(original,changed)
    await Bun.write(path,changed)
    const r=check()
    const msg=r.stderr.toString()+r.stdout.toString()
    assert(r.exitCode===1 && msg.includes(file) && msg.includes("rejected"),msg)
    console.log(`Fold<${cue}> rejected:`,msg.split("\n")[0].slice(0,90))
    await Bun.write(path,original)
  }
  for(const [file,prev,wrong] of [["loss_program",1,0],["loss_program",101,100],["loss_program",201,200],["return_program",52,51],["palette_program",99,98],["palette_program",6,5],["beam_program",1,0],["wave_program",9,8]]){
    const path=join(cwd,"src",file+".blood")
    const original=await Bun.file(path).text()
    const target=file==="palette_program" && prev===6 ? "voice,mut stages," : ","
    const changed=original.replace(`${target}p${prev})`,`${target}p${wrong})`)
    assert.notEqual(original,changed)
    await Bun.write(path,changed)
    const r=check()
    const msg=r.stderr.toString()+r.stdout.toString()
    assert(r.exitCode===1 && msg.includes(file) && msg.includes(`,p${wrong})`) &&
      /rejected (type_argument|type_mismatch|trait_bound)/.test(msg),msg)
    console.log(file+": "+msg.split("\n")[0].slice(0,220))
    await Bun.write(path,original)
  }
  assert.equal(check().exitCode,0)
} finally {rmSync(cwd,{recursive:true,force:true})}
