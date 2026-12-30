import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// The offsets are byte offsets into production. The fixture tests the return
// values of these calls as well as whether each call was reached.
const vclock_specs = {
  sample_op: {
    sites: [
      [7, "stellar.sample_row", "sample_row(CurrentSample {},s,now)", "sample", "sample_row(OldSample {},s,now)"],
      [12, "stellar.sample_row", "sample_row(OldSample {},s,now)", "sample", "sample_row(CurrentSample {},s,now)"],
    ],
  },
  sample_row: {
    sites: [
      [4, "stellar.SampleAction#0", "SampleAction.op(Panel<E> {})", "sample", "SampleOp.Keep"],
      [7, "stellar.sample_ready", "sample_ready(s)", "scalar", "!vclock_value"],
      [10, "stellar.SampleAction#0", "SampleAction.op(Panel<B> {})", "sample", "SampleOp.Keep"],
      [13, "stellar.SampleAction#0", "SampleAction.op(Panel<R> {})", "sample", "SampleOp.Keep"],
    ],
  },
  sample_ready: {
    sites: [
      [6, "stellar.timer_message", "timer_message(SendSample {},s.refresh)", "message", "TypedMsg.Sample(s.refresh)"],
      [10, "stellar.after_failure", "after_failure(dispatch(s.page,timer_message(SendSample {},s.refresh)),s.failed)", "command", "Command.Skip"],
      [16, "stellar.observe_tick", "observe_tick(plan,s,s.deadline)", "tick", "observe_tick(plan,s,s.deadline-1)"],
    ],
  },
  timer_message: {
    sites: [
      [2, "stellar.TimerMessage#0", "TimerMessage.emit(Panel<M> {},token)", "message", "TypedMsg.Sample(token+1)"],
    ],
  },
  reply_time: {
    sites: [
      [3, "stellar.corrected", "corrected(ResultClock {},s.deadline,now)", "scalar", "s.deadline"],
      [13, "stellar.cue_policy", "cue_policy(frame.cue)", "policy", "CuePolicy { scale:true,sample:true,empty:false,animated:false }"],
      [16, "std.Vec.is_empty", "frame.animation.is_empty()", "scalar", "!vclock_value"],
      [23, "stellar.play_span", "play_span(s.speed,frame.cue,frame.delay_ns)", "scalar", "vclock_value+1"],
      [35, "stellar.credit_due", "credit_due(DirectStepClock {},s.direct,base != s.deadline,credit,now-s.deadline,span)", "scalar", "!vclock_value"],
      [41, "stellar.corrected", "corrected(DirectStepClock {},s.deadline,now-span)", "scalar", "vclock_value+1"],
    ],
  },
  OriginTime_for_KeepSlots_RefreshPeriod_F: {
    method: "base",
    sites: [
      [6, "stellar.duration", "duration(RefreshPeriod {})", "scalar", "vclock_value+1"],
      [15, "stellar.SfxNumber#0", "SfxNumber.value(SfxType<F> {})", "scalar", "vclock_value+1"],
    ],
  },
  observe_tick: {
    file: "src/poll.blood",
    sites: [
      [39, "stellar.at_deadline", "at_deadline(pair,s.deadline,now)", "tick", "at_deadline(pair,s.deadline,s.deadline-1)"],
    ],
  },
  play_span: {
    file: "src/timing.blood",
    sites: [
      [6, "stellar.row_span", "row_span(BranchCost {},span)", "scalar", "row_span(MeasuredBasic {},span)"],
      [10, "stellar.row_span", "row_span(MeasuredBasic {},span)", "scalar", "row_span(BranchCost {},span)"],
    ],
  },
}

function vclock_render(source, start, end, edits) {
  let cursor = start
  let code = ""
  for (const edit of edits.sort((a, b) => a.start-b.start)) {
    assert(edit.start >= cursor && edit.end <= end, edit.label)
    code += source.subarray(cursor, edit.start).toString()
    const expression = vclock_render(source, edit.start, edit.end, edit.children)
    const value = edit.kind === "scalar" ? '"$vclock_value"' : `vclock_${edit.kind}(vclock_value)`
    code += `{ let vclock_value = ${expression}
      let vclock_value = if fault == "${edit.label}" { ${edit.fault} } else { vclock_value }
      log.push(("${edit.label}",${value}))
      vclock_value }`
    cursor = edit.end
  }
  return code + source.subarray(cursor, end).toString()
}

export function generate(units, probes) {
  const claimed = []
  const copies = Object.entries(vclock_specs).map(([name, spec]) => {
    const {file = "src/scheduler.blood", method, sites} = spec
    const rows = units.filter(u => u.role === "value" && u.site.startsWith(
      method ? `stellar.${name}#` : `stellar.${name}:`
    ))
    assert.equal(rows.length, sites.length, name)
    const source = readFileSync(new URL(`../../${file}`, import.meta.url))
    const impl = method ? source.indexOf("impl<F:SfxNumber> OriginTime for KeepSlots<RefreshPeriod,F> {") : 0
    assert(impl >= 0, name)
    const header = method ? `fn ${method}(` : `priv fn ${name}`
    const start = source.indexOf(header, impl)
    const closing = method ? "\n    }\n}" : "\n}"
    const end = source.indexOf(closing, start) + closing.length - (method ? 2 : 0)
    assert(start >= 0 && end > start, name)
    const edits = sites.map(([id, call, code, kind, fault]) => {
      const site = `stellar.${name}${method ? "#0" : ""}:${id}`
      const u = rows.find(row => row.site === site)
      assert(u, site)
      assert.deepEqual([u.file, u.call, u.code], [file, call, code], site)
      const end = u.offset + Buffer.byteLength(code)
      assert.equal(source.subarray(u.offset, end).toString(), code, site)
      claimed.push(u)
      return {start:u.offset, end, label:site.slice("stellar.".length), kind, fault, children:[]}
    })
    const roots = []
    for (const edit of edits) {
      const parent = edits.find(other => other !== edit && other.start <= edit.start && edit.end <= other.end)
      const siblings = parent?.children ?? roots
      siblings.push(edit)
    }
    const copy = vclock_render(source, start, end, roots)
    const parameters = "mut log:Vec<(str,str)>,fault:str,"
    if (method) {
      return copy.replace(header, `priv fn vclock_keep_slots<F:SfxNumber>(${parameters}`)
    }
    const open = copy.indexOf("(")
    return copy.slice(0, open).replace(`fn ${name}`, `fn vclock_${name}`) + `(${parameters}` + copy.slice(open+1)
  })
  const fixture = readFileSync(new URL("./unit-vclock.blood", import.meta.url), "utf8")
  const labels = claimed.map(u => JSON.stringify(u.site.slice("stellar.".length)))
  for (const u of claimed) probes.set(u.site, "vclock")
  return [...copies, fixture.replace("VCLOCK_EXPECTED_SITES", `[${labels.join(",")}]`)].join("\n")
}
