import {boot} from "./unit-cache.js"
import {readFileSync} from "node:fs"
const service=readFileSync(new URL("services.blood",import.meta.url),"utf8")
const diagnostics=service.split('test "semantic matrix diagnostics" {')[1].split("\n}")[0]
import {fixture,samples} from "./unit-reels.js"
export const sampleCode=`namespace stellar;
test "vm append evidence" {
    let key = request_for(.Left) ?? { assert false; return }
    let restart = request_for(.New) ?? { assert false; return }
    assert resident_query("Prior",key) == .Some("Input<Prior,Left,Wait>")
    assert resident_query("",restart) == .Some("Boot<Start<Origin>>")
    assert key_types(.Left) == .Some("Tag<Left> {},Tag<Wait> {}")
    assert wire_nat(2) == "Even<Odd<Z>>"
    let _ = query_state(.Some("Saved"),[.Left,.Fire],false)
    let _ = query_state(.None,[],false)
    let _ = query_state(.Some("Saved"),[],true)
    let _ = turn_source("Boot<Start<Origin>>")
    let _ = confirmation_source("let _state = result","Output<X>")
    let grammar = Grammar {}
    assert parse_clauses(mut grammar,"impl Evaluate<Visible,Result> for Sample {}\\n")
    let rules = compile_rules(grammar) ?? { assert false; return }
    assert derive_goal(rules,"Sample") is .Some(_)
    assert verified_frame(rules,"Boot<Start<Origin>>",restart,"${boot.output}") is .None
    ${samples.map(s=>`assert decode_motion("${fixture(s).parts.join("")}") is .Some(_)`).join("\n    ")}
    {${diagnostics}
        for raw in [" []",""] {
            let pos=0u64
            let rejected = try {
                let _report:CheckReport = std.Json.from_json_at(raw,mut pos,0)?
                false
            } catch { std.json.Bad { .. } => true }
            assert rejected
        }
    }
}
`
