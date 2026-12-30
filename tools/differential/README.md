# Historical differential histories

This harness depended on the removed game-specific solver. Use the
[linked worker checks](../direct/README.md) for current builds.

Run from the repository root with Blood 0.0.26 and a built
[`./blood-direct`](../direct/README.md):

```sh
bun tools/differential.js
```

Set `BLOOD_BIN` to select the stock compiler explicitly. Both oracles are
required. The harness stages the resident source and typed rules in a
disposable package; the long verification is outside the default `blood test`
suite. It checks complete inferred films and checkpoints, including the seed,
with the direct driver and plain `blood check`.
For each output it checks the event prefix, board statistics and both
mute states against independently formatted text. The raw compiler film
provides the expected beam, flash, explosion, celebration or retreat
sequence, including the distinction between normal and final loss.
The harness also checks the final tally, muted and enabled audio actions,
failure behavior and layer order. It reads the inferred layer sequence
as names and compares it with expectations based on wave steps and cells.
These tests do not measure GPU presentation or audio playback.
For each turn the independent controller mapping is compared with both
the resident query and the compiler tags. The harness also checks the
forecast slot and whether prediction stops on defeat.
The loss check converts the original cycle offsets to sample boundaries
using BigInt. It compares all 201 channel writes and the silence before
them, and verifies that the final loss ends after the shared retreat.

`bun tools/check-types.js` and `bun tools/differential.js` share the
synthetic terms in `tools/reel-cases.js`. The first asks stock Blood for
`FilmSignals` witnesses. The second adds a test-only `Evaluate` wrapper
to a private grammar and compares the resident relation and `decode_motion`
with the same expected answers. These include legal edge columns, malformed
rows, misaligned shots, inconsistent erasure and invalid award syntax.
No synthetic term is counted as a reachable play history.

For each unmodified oracle output, the harness also substitutes a different
valid raster without changing the checkpoint, effects or film. The decoder
must reject the result. The stock compiler check uses `Visible` and
`Rasterize` on the opening left and right turns. A separate regression
covers distinct logical positions that intentionally clip to the same cell.

The suite also increments the board score in each oracle reply. It first
checks that the altered reply still decodes and then requires `Verify<Q,O>`
to reject it using the original input and the parent oracle checkpoint
(or the explicit fixture or boot query).
For the 20 reachable hit heights and full misses it also compares the
expanded beam rows, launch cue and absolute nanosecond deadlines with
the emulator offsets in `tools/timing/shots.json`. The harness computes
the expected deadlines independently with integer arithmetic in Bun.
