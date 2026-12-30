import {readFileSync} from "node:fs"
import assert from "node:assert/strict"

export function decisions(units,probes){
  function watch(file,name,base,expected,mutation){
    const src=readFileSync(`src/${file}.blood`,"utf8")
    const start=src.indexOf(`priv fn ${name}`)
    assert(start>=0)
    let body=src.slice(start,src.indexOf("\n}",start)+2)
    const rows=units.filter(x=>x.site.startsWith(`stellar.${name}:`))
    assert.equal(rows.length,expected.length)
    for(const [i,u] of rows.entries()){
      const id=Number(u.site.split(":")[1])
      assert.equal(id,expected[i])
      assert.equal(u.role,"value")
      const pos=u.offset-start
      assert.equal(body.slice(pos,pos+u.code.length),u.code)
    }
    for(const u of rows.reverse()){
      const id=base+Number(u.site.split(":")[1])
      const call=u.code.replace("combine_joystick(","watch_combine_joystick(mut trace,fault,")
        .replace("interpret_key(","watch_interpret_key(mut trace,fault,")
        .replace("gated(","watch_gated(mut trace,fault,")
      const pos=u.offset-start
      body=body.slice(0,pos)+`{ let result = ${call}; trace.push(${id}); if fault == ${id} { ${mutation} } else { result } }`+body.slice(pos+u.code.length)
      probes.set(u.site,name)
    }
    return body.replace("fn "+name,"fn watch_"+name).replace("(","(mut trace:Vec<u64>,fault:u64,")
  }
  return `
${watch("joystick","combine_joystick",100,[3,5,7,9,11,13],"TypedMsg.Quit")}
${watch("joystick","combine_keys",200,[4,7,10,13,16,19],"TypedMsg.Quit")}
${watch("scheduler","cue_policy",300,[3,5,7,9,11,13,15,17,19,21,23],"CuePolicy { scale:!result.scale,sample:result.sample,empty:result.empty,animated:result.animated }")}
${watch("requests","request_for",400,[3,6,9,12,15,18,21],'EncodedRequest { op:.Boot,prefix:"bad" }')}
${watch("navigation","interpret_key",500,[4,6,8,10,13],"Command.Arm")}
${watch("navigation","dispatch",600,[4,7,10,13,16,19],"Command.Arm")}
${watch("navigation","start_panel",700,[4,11,17,19,21],"Page.Title")}
${watch("presentation","after_failure",800,[7,9,11,13,15,17],"!result")}
${watch("scheduler","at_time",900,[5,9,13],"Command.Help")}
${watch("scheduler","gated",1000,[4,10,13],"Command.Help")}
${watch("scheduler","credit_due",1100,[20,26,29],"!result")}
${watch("scheduler","corrected",1200,[23,30,34],"result+1")}
test "write evidence timing decisions" {
    let actions:Vec<Command> = [.Begin,.Help,.Arm,.Freeze(.Paused),.Resume(.Playing),.Key]
    let labels = ["start","help","arm","pause","resume","key"]
    for i in 0..actions.len() {
        let id = 807+2*i
        let wanted = if i < 3 { labels[i] } else { "-" }
        assert decision_command(after_failure(actions[i],true)) == wanted
        for fault in [0u64,id] {
            let trace:Vec<u64> = []
            let out = watch_after_failure(mut trace,fault,actions[i],true)
            assert trace == [id] && (decision_command(out) == wanted) == (fault == 0)
        }
    }
    let gates:Vec<Command> = [.Timer,.Replay,.Begin]
    let branches:Vec<u64> = [1004,1010,1013]
    let times:Vec<u64> = [0,11,10]
    let wants = ["arm","-","start","start","-","start","start","start","start"]
    for i in 0u64..3u64 {
        for j in 0u64..3u64 {
            let expected = wants[i*3+j]
            let id = 905+4*i
            assert decision_command(at_time(gates[i],times[j],10)) == expected
            for fault in [0u64,id,branches[j]] {
                let trace:Vec<u64> = []
                let result = watch_at_time(mut trace,fault,gates[i],times[j],10)
                assert trace == [branches[j],id]
                assert decision_command(result) == if fault == 0 { expected } else { "help" }
            }
        }
    }
    let credits:Vec<u64> = [1120,1126,1129]
    let origins:Vec<u64> = [1223,1230,1234]
    let starts:Vec<u64> = [2,0,12]
    let ends:Vec<u64> = [10,0,10]
    let bases:Vec<u64> = [10,0,12]
    for i in 0u64..3u64 {
        assert credit_due(DirectStepClock {},true,true,true,i+9,10) == (i >= 1)
        assert corrected(DirectStepClock {},starts[i],ends[i]) == bases[i]
        for altered in [false,true] {
            let a:Vec<u64> = []
            let b:Vec<u64> = []
            let allowed = watch_credit_due(mut a,if altered { credits[i] } else { 0u64 },DirectStepClock {},true,true,true,i+9,10)
            let time = watch_corrected(mut b,if altered { origins[i] } else { 0u64 },DirectStepClock {},starts[i],ends[i])
            assert a == [credits[i]] && b == [origins[i]]
            assert allowed == ((i >= 1) != altered) && (time == bases[i]) != altered
        }
    }
}
priv fn decision_tick(op:TickOp) -> str {
    match op {
        .Wait => "wait"
        .Fail => "fail"
        .Enter => "enter"
        .Send => "send"
        .Project => "project"
        .Read(missing,valid) => {
            if missing is .Restart && valid is .Restart { return "restart" }
            if missing is .Reject && valid is .Install { return "install" }
            if missing is .Reject && valid is .Launch { return "launch" }
            "invalid"
        }
    }
}
priv fn decision_command(action:Command) -> str {
    match action {
        .Skip => "-"
        .Begin => "start"
        .Help => "help"
        .Timer => "timer"
        .Key => "key"
        .Replay => "replay"
        .Freeze(p) => if p == .Paused { "pause" } else { "invalid" }
        .Resume(p) => if p == .Playing { "resume" } else { "invalid" }
        .Arm => "arm"
        .Check(t) => {
            let words = ""
            for pair in [t.board,t.film,t.waiting,t.draining] {
                words.push(decision_tick(pair.early))
                words.push(decision_tick(pair.due))
            }
            if t.on_failure { words.push("retry") }
            words
        }
    }
}
test "write evidence panel decisions" {
    let pages:Vec<Page> = [.Title,.Help,.Intro,.Playing,.Paused,.Over]
    let keys:Vec<TypedMsg> = [.Start,.Help,.Pause,.Clock,.Left]
    let ids:Vec<u64> = [504,506,508,510,513]
    let expected = ["start","help","-","timer","-",
        "start","-","-","-","-",
        "-","-","-","waitenterfailfailinstallinstallrestartrestart","key",
        "-","-","pause","waitsendwaitprojectlaunchlaunchfailfail","key",
        "-","-","resume","-","-",
        "replay","-","-","-","-"]
    for p in 0u64..6u64 {
        for k in 0u64..5u64 {
            let want = expected[5*p+k]
            assert decision_command(dispatch(pages[p],keys[k])) == want
            let page_id = 604+3*p
            for fault in [0u64,ids[k],page_id] {
                let trace:Vec<u64> = []
                let cmd = watch_dispatch(mut trace,fault,pages[p],keys[k])
                assert trace == [ids[k],page_id]
                assert decision_command(cmd) == if fault == 0 { want } else { "arm" }
            }
        }
    }
    let origins:Vec<Page> = [.Playing,.Title,.Help,.Over,.Title]
    let triggers:Vec<TypedMsg> = [.New,.Clock,.Start,.Start,.Start]
    let sites:Vec<u64> = [704,711,717,719,721]
    for i in 0u64..5u64 {
        assert start_panel(origins[i],triggers[i]) == .Intro
        for fault in [0u64,sites[i]] {
            let trace:Vec<u64> = []
            let result = watch_start_panel(mut trace,fault,origins[i],triggers[i])
            assert trace == [sites[i]] && result == if fault == 0 { Page.Intro } else { Page.Title }
        }
    }
}
priv fn expected_policy(p:CuePolicy,on:bool) -> bool {
    p.scale == on && p.empty == on && p.sample == on && !p.animated
}
priv fn expected_request(r:Option<EncodedRequest>,i:u64) -> bool {
    let .Some(req) = r else { return false }
    if i == 6 { return req.prefix == "Output<" && req.op is .Boot }
    let dir = ["Stay","Left","Right"][i%3]
    let trig = if i < 3 { "Wait" } else { "Fire" }
    req.prefix == "Film<" && req.op is .Turn(d,t,j) && d == dir && t == trig && j == i
}
test "write evidence decision results" {
    let keys:Vec<TypedMsg> = [.Wait,.Left,.Right,.Fire,.LeftFire,.RightFire,.New]
    let prior_ids:Vec<u64> = [219,204,207,210,213,216]
    for i in 0u64..7u64 {
        let req = if i == 6 { 403u64 } else { 406+i*3 }
        assert expected_request(request_for(keys[i]),i)
        for fault in [0u64,req] {
            let trace:Vec<u64> = []
            let result = watch_request_for(mut trace,fault,keys[i])
            assert trace == [req] && expected_request(result,i) == (fault == 0)
        }
        if i >= 6 { continue }
        for j in 0u64..6u64 {
            let axis = if j == 3 { i%3 } else { j%3 }
            let fire = if j >= 3 || i >= 3 { 3u64 } else { 0u64 }
            let want = if j == 0 { TypedMsg.Wait } else { keys[axis+fire] }
            assert combine_keys(keys[i],keys[j]) == want
            for fault in [0u64,103+2*j,prior_ids[i]] {
                let trace:Vec<u64> = []
                let result = watch_combine_keys(mut trace,fault,keys[i],keys[j])
                assert trace == [103+2*j,prior_ids[i]]
                assert result == if fault == 0 { want } else { TypedMsg.Quit }
            }
        }
    }
    let cues:Vec<Cue> = [.Quiet,.Intro,.Step,.Fire,.Hit,.Lost,.Bonus,.End,.Explosion,.LastDrop,.Human]
    for i in 0..cues.len() {
        assert expected_policy(cue_policy(cues[i]),i == 2)
        let id = 303+2*i
        for fault in [0u64,id] {
            let trace:Vec<u64> = []
            let result = watch_cue_policy(mut trace,fault,cues[i])
            assert trace == [id] && expected_policy(result,i == 2) == (fault == 0)
        }
    }
}`
}
