import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const file = "src/play.blood"
// Faults change one result at a time. For try_send, keep the real channel
// operation and substitute the payload so its effect can be checked too.
const suites = {
  begin_typed: [
    [5, "stellar.start_panel", "start_panel(s.page,msg)", "Page.Title"],
    [23, "stellar.scheduled", "scheduled(Edge<Ready,Begin> {},now)", "vdrive_value+1"],
    [30, "stellar.reset_op", "reset_op(s.flight)", "WorkerOp.Drain"],
  ],
  drive: [
    [9, "stellar.sample_op", "sample_op(s,token,now)", "SampleOp.Keep"],
    [34, "stellar.timer_message", "timer_message(SendSample {},token)", "TypedMsg.Wait"],
    [42, "stellar.dispatch", "dispatch(s.page,input)", "Command.Skip"],
    [45, "stellar.at_time", "at_time(dispatch(s.page,input),s.deadline,now)", "Command.Skip"],
    [47, "stellar.after_failure", "after_failure(at_time(dispatch(s.page,input),s.deadline,now),s.failed)", "Command.Skip"],
    [64, "stellar.destination", "destination(Edge<TitleCard,Explain> {})", "Page.Title"],
    [76, "stellar.duration", "duration(TitleLoop {})", "vdrive_value+1"],
    [97, "stellar.pending_after", "pending_after(SaveTime {})", "TypedMsg.Left"],
    [116, "stellar.pending_after", "pending_after(ShiftTime {})", "TypedMsg.Left"],
    [136, "stellar.combine_keys", "combine_keys(s.pending,msg)", "TypedMsg.Wait"],
    [152, "stellar.observe_tick", "observe_tick(plan,s,now)", "TickOp.Wait"],
    [160, "std.sync.Channel.try_recv", "results.try_recv()",
      "std.Result<Option<Snapshot>,std.sync.TryRecvError>.Err { error:.Closed }"],
    [198, "stellar.launch_turn", "launch_turn(IssueNew {})", "(TypedMsg.Left,Cue.Fire)"],
    [255, "stellar.at_deadline", "at_deadline(plan.board,s.deadline,now)", "TickOp.Wait"],
    [261, "stellar.reply_time", "reply_time(s,next,now)", "vdrive_value+1"],
    [273, "stellar.at_deadline", "at_deadline(plan.film,s.deadline,now)", "TickOp.Wait"],
    [299, "stellar.destination", "destination(Edge<Ready,Timeout> {})", "Page.Intro"],
    [304, "stellar.scheduled", "scheduled(Edge<Ready,Timeout> {},now)", "vdrive_value+1"],
    [310, "stellar.pending_after", "pending_after(SendKeys {})", "TypedMsg.Left"],
  ],
  submit: [
    [2, "std.sync.Channel.try_send", "jobs.try_send(msg)", null],
    [3, "std.Result.is_ok", "jobs.try_send(msg).is_ok()", "!vdrive_value"],
    [5, "stellar.submitted", "submitted(SentJob {})", "(Flight.Idle,true)"],
    [7, "stellar.submitted", "submitted(FailedJob {})", "(Flight.Waiting,false)"],
  ],
}

export function generate(units, probes) {
  const source = readFileSync(new URL(`../../${file}`, import.meta.url))
  const claimed = []
  let tests = readFileSync(new URL("./unit-vdrive.blood", import.meta.url), "utf8")
  const copies = Object.entries(suites).map(([name, cases]) => {
    const header = `priv fn ${name}(`
    const start = source.indexOf(header)
    const end = source.indexOf("\n}", start) + 2
    assert(start >= 0 && end > start, header)
    const rows = units.filter(u => u.role === "value" && u.site.startsWith(`stellar.${name}:`))
    assert.equal(rows.length, cases.length, name)
    const edits = cases.map(([id, call, code, fault]) => {
      const site = `stellar.${name}:${id}`
      const u = rows.find(row => row.site === site)
      assert(u && u.file === file && u.call === call && u.code === code, site)
      const after = u.offset + Buffer.byteLength(code)
      assert(u.offset >= start && after <= end, site)
      assert.equal(source.subarray(u.offset, after).toString(), code, site)
      claimed.push(u)
      return { id, at: u.offset, after, fault }
    }).sort((a, b) => a.at - b.at || b.after - a.after)

    // The audited timing and is_ok calls enclose other audited calls.
    // Render inner calls into their actual parent expression before tracing it.
    let next = 0
    function vdrive_render(from, to) {
      let text = ""
      while (next < edits.length && edits[next].at < to) {
        const { id, at, after, fault } = edits[next++]
        assert(from <= at && after <= to, `${name}:${id}`)
        text += source.subarray(from, at).toString()
        const expression = vdrive_render(at, after)
        const value = fault === null
          ? expression.replace("(msg)", `(if vdrive_fault == ${id} { TypedMsg.Wait } else { msg })`)
          : expression
        if (fault === null) assert.notEqual(value, expression)
        const result = fault === null
          ? "vdrive_value"
          : `if vdrive_fault == ${id} { ${fault} } else { vdrive_value }`
        text += `{ let vdrive_value = ${value}; vdrive_log.push(${id}); ${result} }`
        from = after
      }
      return text + source.subarray(from, to).toString()
    }

    const inventory = `VDRIVE_SITES_${name}`
    assert(tests.includes(inventory), inventory)
    tests = tests.replace(inventory, cases.map(([id], index) => index === 0 ? `${id}u64` : id).join(","))
    return vdrive_render(start, end).replace(header,
      `priv fn vdrive_${name}(mut vdrive_log:Vec<u64>,vdrive_fault:u64,`)
  })
  for (const u of claimed) probes.set(u.site, "vdrive")
  return [...copies, tests].join("\n")
}
