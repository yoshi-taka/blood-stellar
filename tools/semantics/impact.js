// The fixture supplies CPU cycle observations only. Compute each register
// directly from the write number (no state shared with the stage generator).
import trace from "../timing/impact.json"
import assert from "node:assert/strict"
const deadlines=[trace.score,...trace.colors,trace.blast,...trace.pairs.slice(1).map(p=>p[0]),trace.end]
assert.equal(deadlines.length,115)
const ns=deadlines.map(n=>BigInt(n)*10000000000000n/(29868n*599227n))
export const impactTest=`namespace stellar;
test "semantic matrix impact writes" {
    let ends:Vec<u64> = [${ns}]
    let contact = Cell { col:7,row:4,ink:.Beam }
    let tally = Cell { col:6,row:8,ink:.Score }
    for height in 0u64..20u64 {
        let points = 290-height*10
        let prior = Exposure { pixels:[contact],play:.Present(.Fire),span:19 }
        let frames:Vec<Exposure> = [prior.clone()]
        award_stages(mut frames,[tally],points)
        assert frames.len() == 116 && frames[0] == prior
        let elapsed = 0u64
        for i in 0u64..115u64 {
            let observed = frames[i+1]
            elapsed += observed.span
            assert elapsed == ends[i]
            let color = Registers { text:14,field:0,border:6,stage:0,points:0 }
            let delivery = Playback.Fold
            if i > 0 { color.points = points }
            if i >= 2 {
                let j = i-2
                color.stage = j+1
                if j < 100 {
                    let hue = j/4+1
                    let phase = j%4
                    let old = (hue-1)%16*16
                    let new_color = hue%16*16
                    if phase < 3 { color.text = new_color+4 }
                    color.field = if phase != 0 { new_color+4 } else if hue == 1 { 0u64 } else { old+4 }
                    color.border = if phase >= 2 { new_color+8 } else if hue == 1 { 6u64 } else { old+8 }
                } else { color.border = 152 }
                if j == 0 { delivery = .Present(.Quiet) }
                if j == 100 { delivery = .Present(.Explosion) }
            }
            assert observed.palette == color && observed.play == delivery
            assert observed.pixels.len() == 1
            assert observed.pixels[0] == if i == 0 { contact } else { tally }
        }
    }
}\n`
