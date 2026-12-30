# Historical audit: standalone solver

This report and its operation inventories predate the switch to Blood's
compiler library. The solver and derivation checker have been removed.
The old hashes, mutation counts and proof claims do not cover the linked
player. See [current evaluation and verification](README.md#evaluation-and-verification).

Scope: the Blood 0.0.26 game launched by `./stellar`, including the rules
loaded from `typed/`. Paths in the table omit `.blood`. Run
`bun tools/audit-types.js` to check file coverage and list explicit control
flow sites. This is a source review, not a proof that arbitrary code in a
listed file is safe. Arithmetic, lookup tables and trait bodies can express
decisions without a branch.

## Compiler syntax inventory

[The expression inventory](tools/ast/expressions.tsv) uses the Blood 0.0.26
surface parser. It covers 46 files and 24,087 arena expressions. The 2,118
selected entries include 718 binary operations, 211 index expressions and
104 format holes. A hole and its nested operations are separate entries.
999 entries reference declared traits and 1,119 describe host operations.
See [the parser instructions](tools/ast/README.md) for scope and limitations.

`bun tools/ast/host-review.js` checks the [815 original spans](tools/ast/host815.tsv)
and [current classifications](tools/ast/host-current.tsv). The original
review identified 24 game schema spans and four projections of existing
rules, plus 300 solver operations, 260 codecs, 117 compiler adapter
operations, 52 host I/O and 58 device operations. `BoardLayout` fixes
the nine field positions and the row term. `ForecastLayout` fixes batch
width; `QuerySource` separates the opening term from the saved type.
The new compiler modes also add transport, cache and selection logic.
Current counts are 306, 260, 129, 56 and 58 in those last five categories,
plus 281 derivation-checker operations.
Classification follows function roles and selected expressions. It cannot
prove that no game decisions remain in a codec or device implementation.

`VideoStandard` supplies both 59.9227 Hz and 29,868 cycles per frame.
`Recovery` links pairs of `CycleAt` markers for misses, hits, the lead
into a wave card and the return to play. `DigitOrder` fixes the shared
decimal glyph table. `Lettering`, `Baseline` and `LineFit` describe the
four card lines, their positions and the width and scale constraints.
The host converts the selected units, fits the line to its actual length,
and rasterizes the glyphs. Stock probes in `tools/check-stages.js` reject
16 conflicting obligations. The differential suite separately checks 21
time conversions, five glyph sequences and 32 line lengths.

## Checked operation review

The [previous host inventory](tools/ast/before-flow.tsv) has 1,042 entries.
939 matched a checked operation or terminator at the same byte span, 87
matched operations inside the expression, and 16 were empty list defaults
on fields without their own operation. The [second review](tools/ast/host987.tsv)
traced 987 host entries: 888 exact spans, 83 with child operations and 16
empty defaults. Of these, 375 reached direct call summaries, 134 reached
mutable call outputs, 180 reached pattern bindings and 185 reached temps
with multiple definitions. These counts overlap. 123 reached calls with
no summary. Those 123 sites reached 55 targets: 12 sites used audio
services, 52 system operations, 39 standard traits, 59 other standard
library calls and 4 UI operations (overlapping categories).

The [control dependency review](tools/ast/host977.tsv) covers 977 entries
(878 exact spans, 83 with child operations and 16 empty defaults).
888 reached control predicates. With these edges, 576 sites reach a call
without a local summary. All 45 concrete local trait calls in production
CFGs matched checked bodies.

The [contract review](tools/ast/host945.tsv) covers 945 host entries
(848 exact, 81 with child operations and 16 empty defaults). The
[pre-PCM review](tools/ast/host931.tsv) covers 931 (835 exact, 80 with child
operations and 16 empty defaults). In each review, 576 local slices use
explicit contracts for 55 external targets and 165 slices include ambient
inputs. No uncovered calls appeared in these slices. Contracts are manual
assumptions; the audit checks arity and mutable positions against the CFG.
Concrete evidence specializes generic calls, including two regression
cases where the same function returns a value depending on opposite inputs.
This does not establish completeness for every generic instantiation.

The [pre-hue review](tools/ast/host919.tsv) covers 919 host entries (823
exact, 80 with child operations and 16 empty defaults). `PcmRule` supplies
22,050 samples per second and the square wave's 1/2 duty cycle. Three
conflicting obligations are rejected. Six sweeps are checked sample by
sample with independent constants in `src/sfx_tests.blood`.

The [pre-span review](tools/ast/host900.tsv) covers 900 host entries (804
exact, 80 with child operations and 16 empty defaults). `HueOrder` supplies
16 ordered RGB triplets. `NoisePair` assigns gate and voice roles;
`NoiseRule` fixes register widths, feedback taps and seeds. The shift,
XOR and sampling operations execute in Blood. `tools/check-stages.js`
rejects 16 substituted hues, six altered noise parameters and reversed
roles. The stroke test checks the border and field for all 256 register
values. A separate arithmetic simulation compares 34,676 PCM samples
for explosion, loss, final drop and free human using the same stage inputs.
These tests check preservation of the port's RGB and audio approximations.

The [pre-frame review](tools/ast/host888.tsv) covers 888 host entries (792
exact, 80 with child operations and 16 empty defaults). `SpanRule`
reserves three line slots; at or below that many free slots, `SpanPath`
emits a clipped triangle. `MergeRule` selects the longer glyph run,
preferring horizontal ties. `EnvelopeRule` specifies rising gain before
the peak, full gain at and after the peak, linear fade and percent scaling.
Runtime comparisons select the corresponding trait methods.

Stock Blood rejects 12 conflicting obligations. Tests exercise all 257
initial line counts, 25 width/height pairs and 512 small masks against a
cell-based run counter. They compare canvas counts, drops and clip
restoration, without reading GPU pixels or exhausting the triangle buffer.
505 envelope cases include a zero-length attack. The independent
six-sweep reference also compares every emitted PCM sample.

The [current review](tools/ast/flow.tsv) covers 1,119 host entries (979
exact, 121 with child operations and 19 empty defaults). `FrameRule`
sets the arena origin, 504 by 506 dimensions and four-unit inset.
`TriangleRule` supplies six relative coordinates. `CapacityRule` selects
`ClipSpan` when space remains and `SkipSpan` when full. The latter
issues no canvas operations, including for visible spans. The UI drop
counter stays at zero; a forced submission increments it. `Ctx` supplies
capacity and occupancy. `CardAlignment` fixes the half-height offset,
centering and trailing spacing; `BoxGap` supplies five layout gaps.
Stock Blood rejects both wrong capacity actions, three wrong alignment
parameters and five wrong gaps.

`bun tools/timing/frame.js` compares three synthetic Metal drawables on
macOS. A fixed reference and the typed path render a clipped award,
a wave background, 126 clipped spans and three overlays. The typed path
also attempts four visible overflows. On the measured 1180 by 1436 drawable,
0 of 1,694,480 pixels differed; 108,864 magenta and 15,360 green pixels
confirmed that both spans and overlays were visible. A third build forces
submission, exposing 14,400 red sentinel pixels. All use the same UI
renderer. Timing measurements use a separate build.

`PhaseRule` fixes linear interpolation in Hz, initial phase, period and
the three wrap cases. `DutyRule` fixes the signs either side of the duty
threshold and at equality. `DividerRule` supplies the initial countdown,
step, reload offset and initial bit. `VoiceRule` selects toggle, noise,
hold and both signed levels. The renderer assumes positive countdowns
and frequencies below the sample rate. Stock Blood rejects 18 conflicting
arguments. `crosscheck.js` checks the observed dispatch targets.

The six game sweeps compare 74,660 samples to the prior algorithm.
Four POKEY programs compare 34,676 samples using independent arithmetic
on the same register writes. Synthetic tests add 49,408 samples covering
all 256 divider values and 8,379 samples from 19 square waves. The latter
use integer sums of phase increments. On the 7/8 to 1/8 descending ramp,
the old binary64 calculation lands just below one at zero-based samples
245 and 293. The test records both sign exceptions explicitly and passed
against the pre-change renderer as well. These checks compare the port's
PCM, not an analog recording from an Atari.

`ScanRule` selects row-major traversal, high-bit-first packing, first
bit and horizontal/vertical strides for the 5 by 5 card and 3 by 5
decimal grids. Both digit expansion and run discovery use the same
addressing function. `PanelInk` binds seven label roles to point size,
face index and RGB channels. Stock Blood rejects ten scan changes and
35 individual label changes. Tests check all 40 cell positions, 500
letter and space cells, and the seven resolved label styles.

`GlyphRows` fixes width and five rows for ten digits, nineteen letters
and a space. `pack_rows` projects them into a mask. `ConsumeRule` chooses
`ClearRun` to remove only selected live bits. For runs taken from the
current mask this agrees with the former XOR. Repeated removal now
leaves cleared cells off. Tests compare 150 raw digit cells, all 262,144
pairs of nine-bit masks and selections, and each of 25 single-bit
positions. Arbitrary selections and repeated removal are synthetic.
Stock Blood rejected 180 conflicting widths or rows and an alternative
action that keeps every bit. The checked call inventory verifies all
30 paths to `pack_rows` and the observed dispatch to `ClearRun`.

`RunDepth` ties each five-cell axis to five `ProbeRun` steps ending
in `StopRun`. `RunStep` selects unit strides. `RunRule` stops at an
edge or gap and extends on a lit cell. The runtime observes the bounds
before looking up a bit. The checked CFG follows both paths from
`wave_line` through all five steps. Stock Blood rejected six wrong
depths, four stride changes and three action changes. At each of 25
origins the independent test enumerates all 512 assignments to the
nine distinct cells in its row and column, checking both masks and
lengths. It also checks three out-of-grid origins. This covers the
local inputs to one measurement, not all sequences of drawing a glyph.

`bun tools/timing/frame.js --glyphs` compares the Metal title screen
with a test canvas showing ATTACK WAVE 23. The reference builds bars
from independent rows and substitutes fixed label styles. No pixels
differed out of 1,694,480. Changing 23 to 28 changed 148 pixels; changing
the heading color changed 9,285. Changing one row of A changed 226
pixels. Extending across gaps changed 6,767 pixels. Disabling consumption triggered the stroke-count sentinel
(14,400 red pixels). This tests the visible title labels
on this renderer, not every panel or hardware font.

With the typed run scan, Metal presented 1,489 frames over the first
24.850 seconds (59.92 FPS, two gaps over 25 ms, none unpresented).
Through replay it presented 2,315 frames in 38.668 seconds (59.87 FPS).
The timing check matched 970 beam deadlines and 44 wave intervals.

## Wave and bonus numbers

`NumberRule` shares the decimal radix with `CardGrid` and supplies
19 `DigitSlot` steps followed by `LastDigit`. Each step computes the
quotient and remainder at runtime. `DigitRule` selects `StopDigits`
for a zero quotient or `HigherFirst` for a positive quotient. The
current digit always follows the prefix, so zero prints once and
internal zeros survive. After 19 divisions by ten a `u64` is at most
one. The terminal step never needs a twentieth division.

Stock Blood rejected seven alternative lengths, four radices and
three action pairs. Tests use formatted decimal strings and literal
glyphs for 64 distinct values, including the neighbors of 10^0 through
10^19 and the largest `u64`. They compare 681 digits (17,025 cells)
and preserve an existing prefix. Metal readback matched all 1,694,480
reference pixels. Suppressing the higher digits changed 13,555 pixels.

One FPS run had no presentation timestamps and a second window became
occluded. With `caffeinate -d bun tools/timing/window.js --corner`
the window stayed visible. Metal presented 1,490 frames over 24.849 s
(59.96 FPS, one gap over 25 ms, none unpresented) and 2,319 over
38.667 s through replay (59.97 FPS). The replacement-ROM trace check
matched 970 beam deadlines and 44 wave intervals.

## Raster decoding

`InkRule` links six wire tokens to paint types. `RasterSyntax` selects
the eight constructors and markers. `WireArity` constrains their six
non-nullary forms. `RasterOrder` requires a nonempty image, increasing
row numbers and increasing columns within a pair. Repeated or reversed
positions now fail standalone decoding. The game already checks the
serialized image against `RasterWitness` before accepting a board.
String matching, index access, vector construction and enum projection
run at the boundary. The type checker cannot verify spelling or the
contents of a method returning a runtime enum.

Blood rejected 30 incorrect paint bindings, six arities, eight syntax
substitutions and three order or minimum changes. Independent literals
exercise 2,898 single-cell images and 36 ordered ink combinations.

`stamp_cell` maps the runtime enum to its wire tag. `InkRule` and
`CellRule` then select `CellStamp`. Five `SpriteRule` bindings supply
the RGB channels and complete shape, including the extra spawn bar.
Score uses `award_digits` with the current registers. The arena no
longer asks a separate boolean question before dispatch. Stock Blood
rejected 33 conflicting shape, stroke and color bindings. A recorder
compared ordered strokes for all six inks at all 483 positions with
literal geometry and a printed 123. These include synthetic positions.

`bun tools/timing/frame.js --inks` compares a synthetic three-row image
against fixed strokes for all six inks including the award 123. Metal
readback differed at 0 of 1,694,480 pixels. Incrementing enemy blue
by one changed 808 pixels, dropping the spawn bar changed 72 and
substituting the enemy shape for the gun changed 900. Metal presented
2,320 frames through replay in 38.668 s (60.00 FPS). The display rate
differs from the 59.9227 Hz game clock. All 970 beam deadlines and
44 wave intervals matched the replacement-ROM fixtures.

## Cell geometry

`CellGeometry` fixes the first center (12, 11) and steps (24, 22)
for `ArenaGrid`. Sprites and scores share `cell_anchor`. The first
score digit starts 18 units right and six above the center; successive
digits use the cell stride. All 483 centers match the midpoints of an
independent partition of the 504 by 506 field. Stock Blood rejected
12 geometry changes and four award layout changes. The initial Metal
comparison differed at 89,776 pixels for an undetermined reason.
A repeat with display sleep inhibited matched all 1,694,480 pixels;
changing the horizontal origin or vertical step by one changed 1,298
and 4,344 pixels respectively. See `tools/timing/README.md` for the
five-game drift measurement.

## Calls and writes

The [call inventory](tools/ast/calls.tsv) covers 2,411 `Call` operations
and 702 intrinsics across 2,296 checked production CFGs. Of the calls,
1,568 link to a body, 426 have targets in observed generic instances
and 417 rely on external contracts. The latter include 29 service
dispatches without concrete implementation bodies. Closure specialization
recovers the Enter and Space bindings, canvas callback and arena overlay.
The audit cannot guarantee which OS service or function pointer runs.

The [884-entry baseline's outside calls](tools/ast/outside2183.tsv)
include 1,277 direct bodies, 309 observed generic sites, 322 intrinsics,
271 named contracts and four external dispatches. Argument slices reach
formal inputs at 1,624 sites, literal leaves at 534 and ambient sources
at 224 (overlapping sets). The [updated table](tools/ast/outside.tsv)
covers 2,476 sites. The combined review found spacing, centering
and overflow choices. The host iterates over glyphs and cells and
reads the live mask. Source-level numeric constants can be absent from
the checked operands, particularly in default constructors.

The [18-site review](tools/ast/origins18.tsv) uses the pre-LinkRule CFGs.
Six UI callback sites and ten fork sites now use the compiler's explicit
parameter and capture IDs. Worker captures trace to the compiler path,
driver, temporary directory and two channel constructors. The task's
internal allocation is also captured. Two generated JSON sites read
errors defined by four failure edges: two vector decodes, a field read
and a skipped value. No operand root remains unclassified by the
outside-call check. Callback values and external error contents still
come from runtime services.

The structural comparison linked 766 of 857 prior host rows by reachable
callee, enclosing body or JSON boundary. It combines generic targets
and does not establish data flow to every linked row. Three rows in
`drive` involved reply handling. `LinkRule` fixes both queue depths at
one, preserves the outstanding request on empty, and clears it and
marks failure on close. Four conflicting obligations were rejected.
Real channels exercise waiting in both panels and draining in the intro,
before, at and after the deadline. Five malformed diagnostic reports
are rejected even with a valid marker embedded.

The [write inventory](tools/ast/writes.tsv) lists 3,546 fills (including
initialization) and 1,390 potentially mutable arguments. Five share roots
with pattern bindings: `decode_output` installs pixels and passes the
snapshot to `decode_signal`, `parse_output` attaches the animation and
`decode_predictions` records the forecast source and key. Sharing a root
does not establish that a live alias observes the write.

`bun tools/check-writes.js` runs the installed compiler on a new game
and its six forecasts, then disables each write in a separate run of the
same regression in a temporary copy. Each change must fail the specific
assertion for the affected field. The normal test selects LeftFire and
Fire from the same checkpoint, verifies the hit and miss and rejects a
stale selection. This tests observable effects in the compiler forecast
path. It does not establish alias safety for all possible inputs.

`ColorByte` splits the palette register into 16 hues and 16 luminance
levels. `PokeyMix` fixes the approximated 63,921 Hz clock, gain 200,
gate bypass mask 8 and pure-tone mask 2. Stock checks reject six altered
parameters. A separate truth table checks all 128 combinations of
distortion, gate, noise and previous output.

`CardGrid` provides the 5 by 5 wave glyph grid, three-column decimal
digits, one-column inset and base ten. Five stock rejection probes vary
these independently. The drawing test checks all bits for seven numbers
including zero, every decimal digit and the maximum unsigned 64-bit value.

`SeedWidth` supplies the decoder's 24-bit limit. The game register in
`typed/random.blood` remains a separate definition. `SourceOrder` orders
the ten OpenAL sources and `SourceRule` chooses stop, play or skip for
silence, a matching slot or a different slot. Stock checks reject 15
conflicting obligations. Tests cover seed widths 0 through 48 and all
110 cue/slot combinations.
The review distinguishes host processing from use of typed decisions,
including refresh correction, mute state, compiler replies and card scaling.
Reclassifying a consumer does not itself enforce an additional constraint.

`AwardLayout` fixes three decimal digits, cell strides 24 and 22 and origin
offsets 30 and 5. `DigitGrid` fixes a 3 by 5 mask with 4 by 3 strokes.
`check-stages.js` tests each parameter against a conflicting obligation.
The `ArtRecorder` regression compares all strokes before canvas clipping
for 21 columns and 20 hit heights. This includes synthetic edge positions.
It checks order, coordinates, width, height and default ink.

## Runtime branch inventory

`bun tools/audit-types.js --check` compares the current sources with
[the reviewed locations](tools/runtime-branches.tsv). Use `--lines` to
inspect the classifications and `--write` to refresh the table after review.
There are 1,104 lexical tokens in 46 files: 160 game-related, 458 presentation
and 486 device or host operations (including parsing, solver and compiler
transport). Classification uses file and function rules with overrides for
mixed functions. The inventory counts `if`, `else` (including pattern
failure), `match`, arms, loops, `catch`, `?`, `??` and short-circuit
operators separately. These are not 1,104 independent decisions. Strings
and comments are masked; this scanner does not parse interpolation bodies
or infer control flow from calls. The category identifies the purpose of
the surrounding code, not whether a condition is compile-time constant.

`EventRule` selects one action for each of the 14 UI message tags.
Only `DisplayClock` renews the timer. Quit and mute have separate
actions and the remaining eleven messages dispatch without renewal.
`InputWindow` schedules a single early sample after a direct step when
`TickRule` permits sending at the row deadline. Runtime token checks
discard expired callbacks. Pause and restart disarm the sample.
Stock Blood rejected all 42 other tag/action pairs. An exhaustive
enum match still maps runtime messages to tags. The checked graph
tests the observed action for each tag and a Blood test checks the
runtime mapping.

The checked-slice review (`bun tools/ast/turn-review.js`) joined all
834 prior host spans. Three desktop spans reach input, timing and
playback through possible `Runner` callbacks. The motion decoder calls
functions containing 105 host spans; 59 current host slices depend on it.
Counts overlap. The callback edges assume the runner invokes its supplied
closures. Reviewing adjacent trait-linked code identified decisions
previously embedded in conditions. `EngineClock` now selects the direct
timing policy, replacing one host comparison. `SampleRule` specifies what
to do with old, expired, blocked and current samples. `CueRule` supplies
four flags per cue for timing, sampling and late credit with and without
animation. `ExposureRule` distinguishes folding from yielding a frame.
Stock Blood rejected 62 conflicting bindings. Runtime code still measures
time, compares tokens, decodes enum values and executes the chosen actions.

`DeadlineRule` selects the later input delay and requires a target strictly
before refresh. `CreditRule` requires overlap, a rebased clock, an eligible
cue and at least a full elapsed row. `PayloadLayout` ties each recipe to
its field reader. The generated sound dispatch tries only declared
recipes, using a separate copy of the payload for each. The full raw
`ReelShape` must match before expansion. Four `WireArity` witnesses
constrain the reel, flash, award and celebration fields. The checked
dispatch inventory verifies the five readers and both award endings.
Stock Blood rejected 25 additional substitutions. Differential tests
cover 40 deadline cases and 72 credit cases.

The [decision paths](tools/ast/decision-paths.tsv) review started with
2,999 call and intrinsic sites. Two restart submissions supplied `.New`
directly. `LaunchRule` now connects both to the boot query, with the
intro cue only on the initial request. `PendingRule` resets the pending
joystick on start, freeze, resume and submission. `TimerRule` supplies
the display and sample events, including the conversion of an accepted
sample to a clock tick. The stock compiler rejected 29 substitutions.
The checked audit follows the actual message operands of both restart
submissions and both timer calls through single definitions.

Of the current 3,113 sites, 822 have a local domain label and 1,163
more receive labels from callers alone. The other 1,128 are unlabelled.
802 local slices retain a label after cutting at direct trait calls or
proof-bearing calls. These include ordinary device operations and
runtime observations. The labels use selected parameter positions and
source spellings. They can miss decisions and overestimate dependencies,
especially when mutable fields share a root. They do not establish a
global type-coverage percentage.

### Host paths

The [host path audit](tools/ast/host-paths.js) starts from the checked
graphs independently of those labels. Run after `calls.js` and
`decision-paths.js` with the same fresh export:

```sh
bun tools/ast/host-paths.js "$work/game.ir"
bun tools/ast/host-paths.js "$work/game.ir" --list | less -S
bun tools/ast/host-paths-tests.js "$work/game.ir" --runtime
```

There are 8,885 distinct listed operations, including 942 predicates,
41 fallible operations with 42 failure edges, 3,546 fills, 160 aliases
and 1,390 mutable argument positions. Categories overlap. The listing
assigns all 980 multi-successor blocks an owner responsibility and shows
their successor indices. It includes the compiler's generated operations.
All 88 field fills in bodies reachable in the `main` model occur in
backward slices for state, input, timing, presentation or lifecycle.

| Call population | Live in slices | Live outside slices | Outside `main` model |
| --- | ---: | ---: | ---: |
| All calls and intrinsics | 2,911 | 107 | 95 |
| Previously unlabelled | 990 | 88 | 50 |
| Label survives proof cutoff | 751 | 19 | 32 |
| External contracts | 359 | 21 | 37 |

Rows overlap. Subscript slices include nested expression producers when
the export retains only the container root. The 107 live calls outside
slices have separate owner and
callee checks: 56 task operations, 38 unwind operations, nine releases,
and four diagnostics.
All live predicates outside slices belong to audio or lifecycle functions.
The audit rejects an unknown branch owner, uncovered live field fill,
unrecognised outside call, unresolved dispatch or change to the recorded
source, graph, edge or inventory digests. `--candidate` prints a proposed
manifest without checking the existing one. It never updates the lock.
Review changes to the actual source, regenerate the checked export and
tables, and inspect changes in the paths before replacing `host-paths.json`.

The ten negative controls use six source edits and four IR edits.
`--runtime` additionally runs the original and changed Blood tests in a
temporary package for score projection, key submission, the refresh
boundary and film progression. Each original must pass and its edited
counterpart must execute and fail. A compiler refusal is not a passing
negative control.

This checks the inventory and detects changes to a fixed implementation.
It cannot certify the semantics of the recorded code. A slice means
possible influence. The analysis merges field roots and observed generic
instances, connects job and result channels, and models UI callback
arguments, captures and JSON methods. External services, foreign code
and the compiler's CFG export are assumptions. Absence from a slice is
insufficient evidence of independence. The protocol and checkpoint
checks below still apply separately.

### Independent behavior checks

`bun tools/check-semantics.js --stock --mutation` builds disposable
copies. The [executable model](tools/semantics/semantic_tests.blood)
uses literal expectations, arithmetic and separate state transitions.
It calls the production operations only on the actual side. It compares
all 14 `TypedApp` fields including both optional snapshots, the returned
cue and, where applicable, the actual contents of the two channels.
It does not consult the source hashes, decision labels or trait tables.

| Operation | Finite product | Cases |
| --- | --- | ---: |
| Navigation and input | Six pages, 16 messages (three sample tokens), six buffered keys, four deadlines, both failure flags, three flight states. Active clocks and samples tested separately. | 12,672 |
| Sample handling | Six boolean flags, six pages, three flight states, three tokens, three times, five deadlines | 51,840 |
| Clock and worker channels | Intro and arena, three flight states, five boolean flags, empty/closed/missing/valid reply, open/full/closed job channel, six times including both sides of the six-frame tolerance, six keys | 82,944 |
| Film projection | Length 0–3, every fold/hold sequence, every cursor through one past end, 15 times, board present/absent, both scales, all 11 cues | 42,240 |
| Headless key dispatch | 12 bound keys and one unbound key on each of six pages, through `Scene.input_with` | 78 |
| Settlement | Six events, eight modes, two continuations, three sounds and seven clocks; check exact fields on success and no changes on rejection | 2,016 |
| Impact writes | 20 point values × 115 exposures; register values from write position, deadlines from recorded CPU cycles, pixels and delivery | 2,300 |
| Ground terms | All three-node graphs over two constants, references and unary boxes; compare to three rounds of simultaneous expansion | 512 |

For film projection the model uses absolute prefix sums and the first
presentation barrier. The clock cases use a 31 ns synthetic step, and
the model checks the deadline after scaling and late credit. Some
combinations deliberately violate normal UI invariants. These are
exhaustive products of the stated inputs, not all possible event
histories, frame lengths, timestamps, channel interleavings or pixels.

The [stock oracle](tools/semantics/stock.js) asks the installed CLI for
`output(infer(...))` at boot and `film(prepare(infer(...)),...)` for
every one- and two-key history over six controls. It rechecks the 43
complete types with explicit annotations. A separate parser extracts the
checkpoint, event and nine board fields. For each of the 43 × 43 pairs,
the submitted label matches the requested input, even when the payload
comes from another history. Equality of the entire stock output determines
the expected verdict. There are 59 equal pairs including duplicate results
and 1,790 unequal pairs. Every rejection must preserve the prior checkpoint
and the sole cache entry; every acceptance must store the exact receipt and
match the independent projection. This checks the local verifier against
the CLI on those cases. Both use the same installed game declarations.

For every one of the 43 outputs, the test locates the 24 seed digits
in the stock text independently of the game decoder. Flipping each digit
in turn produces 1,032 syntactically valid replies with a changed
checkpoint and an identical visible snapshot. All must be rejected with
the original state and cache entry intact. This covers single-bit changes
to the seed for those histories.

Additional cases exercise cache sizes 1,023, 1,024 and 1,025 on rejection
and success. Wire tests cover all 64 single-bit positions, seed widths
0–25, malformed reports and forecast query generation. Reel tests check
420 gun/row combinations for hit and clear, and 441 gun/enemy pairs for
miss and both retreat modes. The resident worker processes 36 sequences
of boot, first action, invalid input and second action. Its 144 replies
are checked for rejection or the stock event and nine board fields.
The 65 single-edit controls cover input, timing, worker
channels, screen projection, palette, key dispatch, effects, repeated
type variables, term spelling, cache behavior, proof corruption and
receipt verification. Each must reach and fail its
specific Blood test. A compile failure does not count. Temporary builds
and both databases are removed on exit.

### Effect and write checks

`bun tools/ast/effects.js "$work/game.ir"` checks all 3,113 sites without
the hash lock. It computes transitive service access through observed
specializations, nested closures and JSON methods. Local inference,
verification, input encoding and decoding must run without ambient
services. The dispatcher may use channels; the UI event handler may
also use clocks, sound and the window. The compiler adapter may use
process and filesystem services. The audit checks the declared ambient
inputs and operand dependencies of each external contract. It also
checks 173 written formal positions, including eight closures, against
caller permissions, rejects writes through captured roots and checks
that mutable operands have distinct local roots after `Bind` merging.

| Population | No modeled ambient service | May access a service |
| --- | ---: | ---: |
| 802 proof-cutoff candidates | 707 | 95 |
| 417 external contract sites | 306 | 111 |
| Intersection | 115 | 56 |

The five graph controls remove a channel dependency, omit a cache operand,
alias the runner and app, remove a tape write permission and give the
verifier a path to UI services. The checker rejects all five. This is an
effect bound, not a value oracle for each call. Local-only calls can still
make wrong decisions. The analysis trusts the compiler's exported operand
and alias information, the observed specialization set, and the actual
behavior of the standard library, UI runner, foreign code and OS. These
checks do not prove memory separation across native handles or the
correctness of arbitrary external implementations.

### Mapping calls to observations

`bun tools/ast/host-paths.js "$work/game.ir" --semantics --list` streams
the union of the two populations above. The [mapper](tools/ast/semantic-map.js)
starts from 354 observation points, including returned verdicts, UI field
writes, key registrations, palette stages and channel operations. Its
last numeric index is the observed operation in the same checked body;
preceding indices identify controlling predicates along one backwards
path. A link denotes possible influence on an assertion. It does not show
that the test executed that exact path or independently verified every
intermediate result.

| Sites | Local link | Via caller | Service tests | Clock/pipe | Codec I/O | Output tests | Lifecycle CFG | Outside main model |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Proof-cutoff candidates | 374 | 178 | 29 | 48 | 0 | 119 | 22 | 32 |
| External contracts | 99 | 70 | 44 | 34 | 15 | 97 | 21 | 37 |
| Distinct union | 398 | 226 | 62 | 65 | 15 | 176 | 37 | 69 |

#### Per-operation evidence

`bun tools/check-units.js "$work/game.ir" --list` emits one JSON line per
local or caller link after running the tests. The static inventory alone
is available through `host-paths.js "$work/game.ir" --semantics --units`.
It identifies controlling predicates (`guards`), direct definitions of
predicate inputs (`feeds`), failure destinations and mutable operands.
434 sites have guards and 69 feed predicates; these sets can overlap.
The primary role uses failure edges first, then potential writes, then
remaining value operations. Mutable arguments alone do not establish
that the callee wrote anything.

| Primary role | Sites | Source checks | With `--vm` |
| --- | ---: | ---: | ---: |
| Fallible | 7 | 7 | 7 |
| Potential write | 333 | 200 | 333 |
| Value | 284 | 284 | 284 |
| Total | 624 | 491 | 624 |

The [runner](tools/check-units.js) instruments disposable copies of the
reviewed functions. Credit requires an execution record, comparison
against an independent expectation and the untouched function, and
detection of a fault at that site. The controls select one source site
per case within the same build. A null `evidence` earns no credit here.
`writeEvidence` is the write-only subset. `modelOnly` identifies indirect
evidence within the pending count. The generated tests and their compiler
databases are removed after each run.

* 114 award writes: record each appended exposure across 20 hit heights.
  Check the original against cycle deadlines, palette, cue and pixels;
  perturb points at each site and require exactly that exposure to differ.
* 16 signal arms: compare the selected site and resulting snapshot for
  2,016 combinations, including no settlement for invalid input. Invert
  prediction after each accepted arm.
* 11 query writes: compare ordered source and packed-name strings at
  every explicit append for 12 boot/resume, batch and input combinations.
  Inject an extra character at each site. Compiler-generated formatting
  operations within an append receive no credit from the final string.
* [Failure outcomes](tools/semantics/failures.blood): distinguish a write
  into a missing directory from successful file creation followed by
  launch failure. Check command arguments, directory and timeout. Read
  valid rules, a missing file and invalid UTF-8; inject a missing final
  rule file after six successful reads. Compare malformed JSON, schema
  failure, empty diagnostics and a valid report. For a fresh boot, check
  I/O failure, normal rejection, stock acceptance and cache reuse. Exercise
  successful and closed receives in both worker loops, with separate
  discarded-message and erroneous-result-close controls. The tests use
  `/bin/echo` and the installed Blood CLI.
* [Declarations](tools/semantics/declarations.js): check the ordered
  messages, key codes and modifiers of twelve keyboard bindings and
  the growing diagnostic header after each of nine appends.
* [Decisions](tools/semantics/decisions.js): record the results and arm
  identifiers of joystick composition, request selection, cue policy,
  page transitions, failure policy, clock gates and elapsed-time credit.
* The ten value suites cover board and seed parsing (26), application
  decisions (26), CLI request construction and diagnostics (18), timing
  (21), reel decoding (23), proof validation and inference (18), pixel
  parsing (22), worker and cache delivery (19), film projection (25) and
  solver internals (22). Each records values from an instrumented copy
  and compares the original function with an independent fixture. Faults
  replace a selected intermediate result or change the corresponding
  operation. A change in a recorded intermediate value can be detected
  even when the final result is unchanged.
* Additional write checks cover parser rollback and rule indexing (5),
  application state and channels (7), raster decoding (5), cache and
  worker state (3), solver updates (9) and stage buffers (6). The runner
  runs 43 tests, checks for overlapping claims and requires a record or model for every
  site before accepting the disposable test package.

The 133 writes requiring VM observation are generated interpolation operations:
77 `Show` calls and 56 `StrPush` instructions. The [reel tests](tools/semantics/unit-reels.js)
compare explicit expansions and single-site mutations with production
acceptance and an independent grammar. The [template tests](tools/semantics/unit-format.js)
isolate other source literals with fixed arguments. The solver, grammar
and raster tests include their own formatting checks. These records
describe the source-level expansion or its result.

`bun tools/check-units.js "$work/game.ir" --vm "$work/blood.tar.gz" --list`
also builds an isolated [tracing VM](tools/semantics/vm-hook.js) from the
same Blood 0.0.26 archive. Each emitted instruction carries a checked
operation index through lowering and projected-argument rewrites. The VM
captures the destination string before dispatch and after a completed
push or caller writeback. The [comparison](tools/semantics/vm-verify.js)
checks the owner, operation index, destination slot, operation kind,
ordered before/after strings and occurrence count per site. It also
checks agreement with an uncached stock VM run on steps, event count
and test outcome. The combined fixture took 870,518 steps in both VMs.
All 299 writes at the 133 selected sites matched. The recorder limits
each function/operation pair to 64 entries. The verifier requires every
expected count to be strictly below that limit and rejects extra records.
For every site, the verifier replays a truncated and
an extended record and must reject both at that site (266 controls).
These controls alter the trace; the separate expansion tests alter the
modeled operation. Neither modifies the installed compiler.

These are bounded source and VM observations. They do not establish native
instruction coverage, all outcomes of every guard, or semantic coverage
of the other 355 live sites in the mapping table.

`bun tools/ast/host-paths.js "$work/game.ir" --gaps` retains the original
410 entries for comparison. Column five distinguishes `service-link`,
`boundary-link`, `codec-io`, `output-link`, `cleanup-cfg` and `outside-main`. Columns nine and ten give the
original gap group and service observation. Column eight gives a route through
checked call sites to an observation. Traversal enters callees through
return and mutable argument dependencies. It excludes reverse edges to
unrelated callers, synthetic channel edges and unverified external dispatch.
Removing calls into `compiler_check` and adding a spurious dependency from
the worker's send must eliminate its transport link. No additional copy
of the report is stored.

### Evidence for the other 355 sites

`bun tools/check-cleanup.js "$work/game.ir" --list` streams one JSON
record per site after the native cleanup checks pass. `strength` names
the available evidence. Only the 37 native sites have `records` and
`detected` in this run. Run the separate service, boundary, output, VM and semantic suites for
the other categories. The static mapping labels above remain unchanged.

| Evidence | Sites | What is compared |
| --- | ---: | --- |
| Native instruction | 37 | Completed calls or thread-local unwind stores, per-thread order and one fault per site |
| VM dispatch | 15 | Generated JSON calls in order, with separate codec I/O checks |
| Native service calls | 62 | Per-site call records and individual faults in the headless service build |
| Native boundary calls | 51 | Clock and pipe calls in order, selected arguments and results, one fault per site |
| Direct reply framing | 14 | Source-level chunk, clock and pipe scenarios plus a separate Lean model |
| Native output | 176 | Per-site sequences and one isolated fault each, with separate group checks |

Together with the 624 local and caller-linked sites, the suites cover
979 distinct live operation IDs. This count describes site coverage on
the fixtures. The evidence ranges from call completion to exact output
bytes. JSON dispatch records leave the internals of the callee unchecked.

### Continuing after a fault

`bun tools/check-continuation.js "$work/game.ir" --inventory` enumerates
the 127 previous pre-call stops and 159 previous stops immediately after
observing a changed value. The [inventory](tools/check-continuation.js)
pins the former pre-call keys independently of the emitters. `--list`
builds and runs the four native suites and a companion argument fixture sequentially, checks the IDs
against the reviewed inventory and prints the evidence for all 326
native controls. Each run must reach its scenario's own exit status,
including deliberate application errors. A killed process, timeout,
unexpected exit or missing baseline fails the run.

The tests distinguish a changed argument that reaches a callee from a
temporary corruption (`*-pulse`). The [LLVM helper](tools/semantics/continuation.js)
changes an argument slot, a returned aggregate or an actual written field,
reads the changed bits through volatile memory, then restores the original
before normal use. Argument pulses are restored **before dispatch**.
Other controls observe a changed SSA result or shortened destination
and resume with the original value. This permits checking invalid tags,
lengths and handles without passing them to code that assumes valid
inputs. These tests measure the oracle's sensitivity at the selected
operation. They do not establish that the uninstrumented game would
detect such memory corruption or recover if the fault persisted.
Offsets describe the macOS arm64 Blood 0.0.26 ABI and require review
when the toolchain or fixture layout changes.

#### Argument propagation

The nine former argument pulses have two kinds of propagation evidence:

* Five native scope exchanges receive `None` instead of `Some`, or an
  initialized `Some` with a zero token instead of `None`. The recorder
  compares both returned words with the previous thread-local token and
  queries the installed token before repair and again after repair.
  A sixth call receives `Drain` instead of `Cancel` after join. Its unit
  return and the cancellation cell (zero instead of one) are checked.
* Three service probes retain their exact LLVM argument pulses and add
  a separate [Blood fixture](tools/check-arguments.js). In resident mode
  a headless window mock reports the open flag and update count. Closing
  a second channel reverses the two `is_closed` results. Joining a second
  fork first reverses payloads 11 and 22. Both channels are closed and
  released, both tasks joined and the temporary directory checked.
  The mock has an observable return, and the tasks return integers instead
  of unit. These are source-level variants, not the same machine calls.

The combined run matched 6/6 native and 3/3 source cases. These extra
observations do not increase the 326-site denominator.

#### Return values and writes

`bun tools/check-continuation.js "$work/game.ir" --values` runs the
suites and emits 101 unique JSON rows (39 return values and 62 writes).
The classification concerns the particular proposed change in this
fixture. It is independent of the emitter's report of successful propagation.
Unknown operations and missing propagation evidence fail the check.

35 sites have an additional native run which leaves the alternative value
in place. All 35 matched their predicted effects (8 returns and 27 writes).
Another 15 pass alternate C string pointers, 18 have typed source
alternatives for tags, 11 use replacement UI declarations, 7 use
owned containers, 6 use registered styles, 5 use owned paths, 3 use
live task or scope alternatives and 1 changes pipe configuration.
All 101 have downstream evidence. The runner requires exactly one
evidence category per checked key. `restore-only=0` counts sites with
no downstream test; the original unsafe native pulses still restore
their values before use.

| Fixture | Propagated | Downstream checks |
| --- | ---: | --- |
| Output | 25 | Remove an initialized final stroke or triangle, move a clip, change a font size or padding flag, or use different mock device IDs. Check the resulting UI declarations, capacity decisions, geometry, colors, upload, attachment and playback. |
| Services | 8 | Change headless window, callback, timer and quit state. Check the expected failure or extra callback, both cleanup paths, worker join, exit status and empty temporary directory. |
| Scheduler | 1 | Disable sampling for the first eligible step. Expect no timer, then a 1,668,816 ns delay on the next step. |
| Scope | 1 | Carry `Drain` from scope entry through join to exit. Check the exit policy, cancellation cell and both thread traces. |

The figures apply to the instrumented headless scenarios. They do not
imply detection in the shipping binary, all input histories, all
interleavings or hardware drivers.

#### Scope tokens and task handles

`bun tools/check-tasks.js "$work/game.ir"` checks the production
`stellar.main` producer/consumer links and instruments a separate
[nested-scope fixture](tools/semantics/tasks.blood) with four pool
threads. It runs the baseline and three variants with no cancellation,
with cancellation before opening the gate, and with cancellation after
all three results have been published. The timeout is a failure.

* For operations 88 and 103, the LLVM probe selects the outer frame's
  live token for the inner parent context or first job capture. The
  explicit inner cancellation token and the second inner job stay
  unchanged. In the early cancellation case only the selected observer
  loses the cancellation signal. The outer task stays uncancelled.
* For operation 95, the probe swaps two fully assembled sibling handles
  before their first ID read. It preserves each task's outcome box and
  cancellation owner. This tests the completed handle downstream of
  the raw fork result; changing the raw numeric ID alone remains a
  readback-and-restore test. The two distinct payloads reverse join order.
* After publication the payloads stay unchanged even when the parent
  observes cancellation. All twelve runs record three completed joins,
  inner and outer scope exits and one wait flag close. This checks
  resource lifecycle calls, without measuring retained heap bytes.

#### Pipe configuration

`check-boundaries.js --tags` substitutes `StdinMode.Null` in the owned
spawn options before `spawn_io`. A real child reports one byte before
the request. With a pipe it receives the check and returns the expected
boot receipt. With null input it verifies EOF and the parent's write
fails with `BrokenPipe`. The worker leaves the checkpoint and cache
empty, aborts the child and releases both channels. The runner also
checks child disappearance, command and tape drops, absence of a
receive buffer on write failure and an empty temporary root.

#### Owned path alternatives

`check-boundaries.js --tags` runs three baselines and ten alternatives.
`ownedPath` records source-level substitutions of complete Blood strings
in a private workspace. The original native length controls still restore
their changes before use.

For the compiler candidate, executable parent and joined sibling path,
the runner checks both the actual existence-check argument and the
selected path or fallback. These fixtures test lookup only. For the
third rule file, it reads back the copied bytes before temporary cleanup
and compares them with an independent payload. A missing source stops
after two copies. The worker fixture selects a second prepared directory
or an absent child path. The test peer records the directory and boot
query it read. The first directory must remain free of generated queries.
The missing path closes the result channel before launch. The runner
checks the boot checkpoint and frame, child exit, command, buffer and tape
drops on success, channel releases and empty temporary roots. This
worker runs synchronously with a test peer.

#### Owned container alternatives

The `container` rows supplement the native metadata pulses with Blood
source fixtures. `check-boundaries.js --tags` exercises ten alternatives
at six sites. The argument fixture checks direct selection and conflicting
flags. A child records the extra argument at each of three positions,
including embedded spaces. The worker retires the pipe after EOF.

At 1,023 entries the first accepted boot fills the cache; the next cached
boot clears it and reinserts one entry. At 1,024 it clears on the first
accept. A malformed cached boot gives no frame, no pipe read and no
checkpoint change. A 65,535-space buffer consumes a newline and the
result fails receipt verification; 65,536 spaces skip the read entirely.
The separate framing tests below cover oversize reads before append.

LLVM probes recorded 29 completed drops in those ten alternatives:
`A` for arguments, `C` for the command, `B` for each receive buffer
and `T` for the tape containing the cache. The runner also checks child
exit, channel releases and temporary roots. Drop completion does not
measure retained heap bytes.

At the seventh site `check-output.js` replaces the ten initialized audio
IDs after the last push with nine in reverse order or an empty vector.
Both variants run under all three platform selectors. The expected trace
checks cue comparisons, play/stop IDs and context, device and library
cleanup through the mock host.

#### Registered styles

`check-declarations.js` runs six additional baseline/alternative pairs.
Five `PanelBox` implementations return boxes with a default style. The
fixture replaces that field after layout construction and before `View.col`
or `View.row`, where the destination view is available for registration.
The HUD case replaces the returned style before `View.text`. The original
native index mutations still use restoration. The `style` rows report
the separate source-level evidence.

The five magenta backgrounds matched their container rectangles. A
32-point top inset shifted the selected button down 16 points; the
three content-sized rows grew 32 points. At 590 points of width, the
HUD wraps from one to two lines when enlarged from 16 to 29 points.
The independent outline metrics predict a shift of 25.84615 points;
the observed shift was 25.84613. The fixture checks the encoded text
span, size and RGBA, button geometry, hit region and delivery of Start,
New or Left near the bottom of each button. After retiring the tree,
neither a held release nor a fresh click may deliver a message. All
twelve scenes and windows completed their respective drops (24 total).

#### Replacement UI declarations

`bun tools/check-declarations.js` compares eleven baseline/alternative
pairs using Blood's headless `Scene` and `Window`. In a disposable source
copy it substitutes a complete column and button at one call at a time:
the title screen's main column, menu row, logo canvas, HUD text or start
button, or one of the six page dispatches. `View` creates the related
arrays together. The original native length mutations remain restore-only;
`--values` records these additional source cases under `declaration`.

The [runner](tools/check-declarations.js) predicts node, hit and quad
counts, the replacement rectangle from fixed sizes, gaps and outline font
metrics (0.001 point tolerance), and a distinct message for each case.
The [fixture](tools/semantics/declarations.blood) checks the label bytes
and route before or after presentation as appropriate, the rendered quad,
hit rectangle and delivery through pointer down/up. It then retires the
tree during a second press. Neither the pending release nor a new click
may deliver to the old button. A blank frame must have no hits or quads.

All eleven alternatives matched. LLVM probes identify the scene and
window storage by their constructors, then observe return from each close
and generated drop. The 22 runs completed 44 drops, each after the
corresponding close. These observations cover headless presentation and
message delivery to the test handler. They do not measure GPU output,
native OS event routing, heap leaks or every widget specialization.

#### C string alternatives

`check-output.js` additionally exercises three library names and twelve
symbol names. The LLVM probe preserves the `CStr` tag and substitutes the
pointer to a NUL-terminated string with storage lasting through the call.
The original tag flip remains a separate restore-only control. Each
`--values` row with `cstr` records the platform selector and outcomes.

The [headless host](tools/semantics/output.c) maps normal platform paths
to a [private test library](tools/semantics/output-library.c). It passes
an alternate symlink or absent path directly to `dlopen`. For symbols,
`dlsym` resolves real exports of this fixture, including aliases. Each
stub returns an ID for the simulated audio host. Only the macOS arm64
loader is exercised; Linux and Windows are game-side selectors.

The independent JS table checks the names received by the host, lookup
order, result IDs, initialization, playback and cleanup. All 39 aliases
matched the successful trace. Three absent paths produced no lookups or
closes. In 36 missing-symbol cases the game completed all twelve lookups,
skipped device creation and released the library once. `RTLD_NOLOAD`
confirmed the image was absent after `dlclose`. Failed `Audio.open`
returned an empty object and closing it did not repeat cleanup. The
suite checks the unaffected phases and removes the test library and
symlink with the disposable build.

#### Typed alternatives for tag changes

`bun tools/check-boundaries.js "$work/game.ir" --tags` reuses the stock
oracle and peer after the native run. The [source harness](tools/semantics/tags.js)
copies the relevant consumers from `play.blood` and `direct.blood`.
[Blood producers](tools/semantics/tags.blood) construct complete values
or return typed errors. The harness also exercises real environment
lookups, filesystem errors, channel closure, a full channel and a missing
executable. It uses a temporary startup slice through directory preparation;
it does not open a window. The native tag flips are still restored.
`--values` keeps their original risk under `reason` and adds `typedTag`
for a passing companion run. These runs do not add new operation IDs.

Three independent expected traces cover the unchanged paths. Each of
18 alternative traces must differ from its baseline, match the expected
events and finish with the expected resources released:

* Eight startup cases cover the two environment options, two failed
  existence checks, failed executable lookup, invalid temporary directory
  prefix, rejected parent traversal and missing copy source. The harness
  compares the contents of successfully copied files, checks the order of
  partial copies and requires an empty temporary root on exit.
* Ten pipe cases cover startup write and spawn, request write, stdin,
  stdout, receive, request selection, request completion, accepted answer
  and reply delivery. The test inspects the item returned by `Full`,
  both channel release completions and the child abort. It checks that
  each recorded child PID no longer exists after the run. The timeout
  and selected I/O failures are constructed errors; these cases do not
  measure real timeout duration.

The stock oracle supplies the full opaque checkpoint for each expected
state. A mismatched reply leaves the checkpoint and cache unchanged and
the next valid left turn succeeds. Substituting `None` **after** successful
acceptance suppresses delivery of that snapshot but leaves the committed
state and cached answer intact. The second boot uses the cache without a
second pipe request. This distinction matters when diagnosing a lost reply.
The fixture checks observable cleanup; it is not a heap leak detector.

### Clock and pipe observations

`bun tools/check-boundaries.js "$work/game.ir" --list` checks 51 sites on
macOS arm64 using Blood 0.0.26. The disposable driver replaces the game
entry point. The LLVM adapter binds calls by owner, block, callee and
order and removes redundant inline definitions of the six traced functions
from other shards. The clock fixture checks 14 messages, 90 refresh cases
and 2,376 sample cases. A separate JS table predicts the call sequence
and values, including the strict comparison at the sample deadline.

The pipe fixture uses real channels and a child process. Fresh stock
Play/FilmStep inferences are annotation-checked before the peer uses them.
It checks query files and commands and sends scripted replies. Cases cover
a cache hit, a mismatched receipt followed by recovery, malformed text,
a full channel, an invalid key, a missing checkpoint, invalid UTF-8 and
EOF. This run expects each short reply in one read; the separate semantic
matrix also exercises split replies and timeout. The trace compares exact
string bytes for the ASCII fixtures, selected tags, scalar results and
call order. An unused zero field denotes completion only.

Across eight scenarios the audit matched 3,125 completions and seven
dispatches of the nested request function. The 51 controls flip 25 scalar
results, truncate nine returned strings, and change 17 fields including
result tags, command argument counts, buffer capacity and pipe options.
Each complete trace must match the independent table with exactly the
specified change. The cache-hit string is targeted on the first present
value. Arbitrary peer behavior and all scheduling interleavings remain
outside this check.

### Service observations

`bun tools/check-services.js "$work/game.ir" --list` runs the 62 service
sites on macOS arm64. Each output row includes its checked key, emitted
callee and block, observed events and detected fault. The [instrumenter](tools/semantics/service-ir.js)
matches the reviewed operations to stock Blood 0.0.26 bootstrap LLVM by
owner, block, callee and order. The send and next callbacks are identified
by their thunk hashes. The [scenario table](tools/check-services.js)
specifies the expected events independently of the CFG and emitted IR.

The seven scenarios are resident startup, failed initial window send,
stock startup, conflicting flags, missing driver, missing rules and
driver launch failure. In the fixture `--altirra` selects the failed
send. Successful sends exercise Clock, Mute and Quit. The
[headless driver](tools/semantics/service-driver.blood) supplies a window,
command sink and initial frame. The real audio methods operate on an
empty device. Both native clock reads must be positive and nondecreasing;
the game receives fixed times one nanosecond apart. Actual argument
handling, file copies, pool tasks and channels run. The [recorder](tools/semantics/service.c)
compares each copy with its source before cleanup.

The run matched 394 completed calls plus 17 dispatch markers. The latter
distinguish a missing outer call from a missing nested operation.
The oracle checks order per thread, worker completion before join, and
selected arguments and results including paths, diagnostics, timer tags,
deadlines and audio cues. A zero in an unused value field carries no
result evidence. The controls flip 22 results, omit 14 calls, change two
actual channel capacities from one to two, and temporarily change seven
results, 14 written fields and three arguments. The latter include the
channel and task handle checks before close and join. The first discrepancy
must identify the selected operation. The remaining records of both
threads must match, and the temporary directory must be removed.

The original 341 live gaps comprise play (85), audio (68), panels (64),
rendering (44), compiler driver (42), scheduler (23) and JSON (15).
`bun tools/check-semantics.js --stock --mutation` extracts production
bodies into a disposable test package using [services.js](tools/semantics/services.js).
The [expected traces](tools/semantics/services.blood) are independent of
the CFG inventory. The service links are manually scoped to these probes;
they do not propagate into real device implementations.

* The clock probe compares 84 combinations of engine overlap, elapsed
  work and row deadline. It records writes to mute, sampling and refresh,
  the order of clock reads, sound and timer requests, timer arguments,
  and final application state. Eight further cases exercise quit, mute,
  movement and restart. The fake runner checks initial send failure,
  successful callbacks and cleanup order.
* Sixteen launch combinations inject arguments and driver availability.
  A draining task replaces the game worker; real channels, task join,
  temporary storage and file copies run in the test. Check all eight
  copied files against the source bytes and verify directory removal.
  Missing rules and a missing driver also exercise the actual worker
  and a second copy with diagnostic capture.
* The JSON probe injects eleven reports and compares the sequence of
  decode results, diagnostic counts and acceptance decisions. It checks
  exact encoding, the decoder cursor after a prefix and absent-field
  behavior. `--vm` additionally checks the [generated calls](tools/semantics/vm-codec.js)
  on those reports, a prefix read and two invalid starts. The trace
  matches 99 external calls at all 15 sites and 22 internal delegations
  from `from_json` to `from_json_at`. It checks the ordered dispatches
  including the fast prefix, fallback scan, unknown field, duplicate,
  missing field and bad vector value. Dropping or duplicating one call
  per site is detected in 32 controls. This measures entry into the
  callees; their internal branches and return values are not traced.

Of the 85 play sites, 62 have service comparisons. The other 23 comprise
eight generated unwind operations, ten task runtime calls, four generated
temporary-directory cleanup paths and the OS argument read. Observing a
clean directory after return does not identify which cleanup block ran.
The probe records source events in memory; it is not an instruction trace
of the release binary. The lifecycle check below covers these 23 sites.

### Scheduler and driver boundaries

The [clock matrix](tools/semantics/clock.blood) compares production
functions and instrumented copies with independently calculated outputs
and expected branches. It covers 14 event variants, 90 refresh waits
and 2,376 sampling decisions. Time origins include zero and `u64.MAX`
minus 20,000,000 ns. The fixture uses 1,668,816 ns for the sampling
window and 8,344,083 ns for the minimum display interval. This accounts
for 23 scheduler sites within these domains. Arithmetic beyond the
representable range is outside the comparison.

The [pipe test](tools/semantics/pipe.blood) launches a real subprocess
with [a scripted peer](tools/semantics/boundaries.js). Startup checks
the initial source and flags. The peer compares subsequent query bytes
with stock-derived fixtures. Eleven scenarios run with and without trace
writes: cache reuse followed by a wrong label and recovery, split output,
malformed receipt, full result channel, invalid key, missing state, EOF,
partial EOF, invalid UTF-8, 65,536 unterminated bytes and a read timeout.
Traces compare sends, line handling, acceptance, state changes, cache
sizes and cleanup. The direct worker shares a timeout across response reads.
The 28 linked driver sites exclude six generated abort calls and eight
unwind operations. Observing a deferred abort at source level does not
identify which generated cleanup blocks ran. A `boundary-link` records
the test for a site, without claiming exhaustive path coverage.

### Direct reply framing

`request_type` starts a monotonic timer after writing the command. Each
read gets the remaining five-second budget. It checks the clock again
before processing returned data. `append_reply` validates the entire
scratch chunk before copying any of it. With `used < 65536` established
first, `n > 65536 - used` rejects overflow without adding two unchecked
lengths. Bytes 32 through 126 are allowed, plus a single final LF.
The cap applies to the assembled frame including LF, before normalization.
The OS, `IoChild` buffers, transient scratch storage, request writes,
verification time and stock CLI diagnostics are outside these limits.

`lean tools/semantics/Receive.lean` (Lean 4.37.1, Std only) proves by
induction over arbitrary finite read sequences that a completed line
meets the size, alphabet and deadline conditions. An embedded LF, excess
length or expired read retires the receiver; further events cannot revive
it. `finish` takes an arbitrary partial verifier and returns the original
tape on rejection. This model assumes a monotonic elapsed clock, a
single sequential worker and a verifier with no side effects on the
tape. In Blood, `request_type` has no tape argument and `accept_answer`
does not mutate the tape until verification succeeds. The model does
not prove the implementation of the runtime, parser or verifier.

`blood test -k reply` exercises the byte alphabet and append boundaries.
`bun tools/check-transport.js --mutation` uses the production loop with
real child processes, plus a copy with clock and read substitutions for
deadline edges and all 64 partitions of a seven-byte line. A valid
receipt padded to 65,536 bytes passes; one byte more fails. Tests check
the full previous checkpoint and exact cache entry after rejected input,
including partial EOF, invalid bytes, malformed receipts, stale labels,
coalesced lines and a slow reply split across the shared deadline.
On timeout or overflow the queued third job remains unread. A second
line arriving after an earlier complete read cannot be detected at the
time of that first read. Its acceptance requires a fresh proof for the
then-current query; the protocol provides no proof of sender identity
or freshness for an identical query. The 14 `framing-link` entries are
grouped source evidence outside the 326 individual native fault controls.

### Startup and cleanup

`bun tools/check-lifecycle.js "$work/game.ir" --mutation` first checks
the reviewed export. [The CFG checker](tools/ast/lifecycle.js) traverses
successors in the entry point, worker closure, desktop and pipe loop.
It projects each path onto resource operations, checks the operand used
for release, matches unwind tokens and verifies the destination of each
exit. Repeated window polls and successful pipe deliveries return to the
same resource state. The CFG admits two extra argument combinations
because separate branches lose their correlations. Both must clean up.
The model covers terminating paths, assuming ordinary runtime operations
return; it does not establish termination or recovery from traps.

The [native harness](tools/check-lifecycle.js) runs 12 scenarios with
real argument handling, files, worker tasks, channels and subprocesses.
Window and audio calls use recorders. It compares per-thread acquisition
and release traces, verifies worker completion before join returns, checks
temporary directory removal and checks peer disappearance for full
output, EOF and timeout. The six post-launch pipe exits are identified
by their source outcomes. These outcomes select reviewed CFG paths for
the 23 startup/desktop sites and 14 driver sites. Generated task and
unwind operations are inferred from those paths, not individually traced
in machine code. The static `cleanup-cfg` label alone is not a runtime
test result. The harness requires all 37 sites to have a scenario.

The separate [instruction check](tools/check-cleanup.js) runs stock
Blood 0.0.26 `build --emit ir` on a disposable copy of the game for
macOS arm64. The [instrumenter](tools/semantics/cleanup-ir.js) matches
each selected operation by checked function, block, operation kind and
order within the block. It checks that the five task methods map to
distinct symbols consistently across the main function and closure.
Clang links the instrumented shards with the [recorder](tools/semantics/cleanup.c).
The driver supplies channel inputs and selects one of two desktop exits
in place of opening a window. It omits device closes and drops for
objects never constructed. Both generated desktop unwind chains remain.
The executable uses real tasks, channels, temporary directories and a
child process. This is a headless instrumented build; it does not trace
the shipping binary or exercise the actual window event loop.

Across 12 scenarios, 164 completions matched the independent scenario
table. The comparison projects main and worker records separately and
checks the spawn and join barriers. It reads back the unwind depth after
the generated stores, requiring `0 → 1` and `1 → 0`. Calls are recorded
on return. Each of 37 subsequent runs selects one fault:

* Flip the low bit of one of 16 unwind stores. Read back the changed
  value, then restore the original before continuing.
* Omit one of six child aborts or four directory closes. All four
  omitted directory closes also leave an observable directory behind.
* At five sites temporarily change the argument count, initial scope
  policy, cancellation address or task ID. At six sites pass alternative
  arguments as described above. Check both thread projections and barriers.

Each fault must fail the comparison at the selected site. Temporary IR,
objects, databases and the induced directory leaks are removed.

Negative controls include 132 graph edits and 126 deleted or duplicated
release events. Removing temporary directory consumption is rejected
by the compiler. Replacing cleanup with `TempDir.keep` consumes the
handle and emits the same log; the independent directory check detects
the leak. All artifacts live under the disposable harness directory.
This leaves zero unlinked sites among the 979 live candidates. Evidence
strength varies across categories, and the 69 sites outside the `main`
model remain separate.

### Audio, panels and canvas

`bun tools/check-output.js "$work/game.ir" --list` checks the 176 sites
individually on macOS arm64 with Blood 0.0.26. The disposable build uses
the game functions with a test entry point, a simulated platform selector
and [C audio functions](tools/semantics/output.c) in place of OpenAL.
The UI writes real in-memory declarations. The [LLVM instrumenter](tools/semantics/output-ir.js)
matches the checked owner, block, operation and ordinal across generic
instances. The inlined column, row and canvas calls are observed at
`View.end` or `canvas_finish`. The `u32` to `i32` conversion at `init:223`
shares the load feeding `attach`; the emitted IR has no separate cast
instruction there. The recorder observes `StrPush` after the fast and
slow paths rejoin.

The [expectation table](tools/semantics/output-expected.js) specifies
the observed phases and ordered sequence for each site independently
of the emitted code. Phase 1 covers panels, 2 arena fields, 3 silence
and mute policy, 4–6 simulated Linux, macOS and Windows audio, 7 wave
cards and 8 canvas capacity. Records use `phase:value`; `s` prefixes
destination text, and x coordinates use the raw float bits. The table
also predicts UI declaration counts, stroke and triangle counts, clip
coordinates, font sizes, device IDs and C string tags.
The fixture matched 14,566 completions. Each site must also have a
balanced start and finish. Repeated generic instances share one checked
ID; the run does not require every possible specialization to execute.

Each fault runs in a fresh process. Controls flip a result bit (55),
move an x coordinate by one (11), shorten a string by one byte (46),
change an argument passed to color conversion or simulated audio (6),
or temporarily alter a written field (31) or return value (27).
Exactly one completion must change as specified, with all other events
unchanged through normal exit. The runner
deletes the database after emission and the LLVM directory after linking.

The [output comparisons](tools/semantics/output.blood) use in-memory
records. `output-link` identifies 176 sites in 15 groups with pinned
counts. A group links an operation to an observable effect. The count
does not imply that every operation has a unique assertion or that all
paths in the corresponding function executed.

* Audio (68 sites): [instrumented copies](tools/semantics/output.js)
  replace the external OpenAL calls, OS selector and C string arguments.
  Each of three simulated OS selectors runs a success case and 26 failures
  covering library load, twelve symbols, device, context, binding and
  each of ten uploads. Compare call order, buffer and source IDs, format,
  sample counts, playback, stop and cleanup. A separate 44-case table
  checks mute, toggle and cue combinations. The probe checks upload
  lengths; independent PCM comparisons live in `src/sfx_tests.blood`.
* Panels (64 sites): read the actual `ui.View` declaration after drawing
  six pages with all combinations of board presence, mute and failure.
  Check ordered text bytes, font sizes and faces, button messages, box
  gaps and sizing, and the canvas dimensions. The expected board uses
  distinct values for every field.
* Rendering (44 sites including two audio policy calls): compare recorded
  stroke coordinates, widths and colors in empty, ordinary and award
  scenes across 21 columns. Check the background triangles and active
  text bands for five wave cards. At 252–256 occupied line slots, submit
  130 spans and check triangle capacity, vertices, clip and restoration.
  These checks stop at UI commands. Real GPU rasterization, font shaping,
  sound hardware and platform loader behavior remain external contracts.

`Submission` ties each send result to flight and failure state. `ClockOrigin`
sets the base time for unset, in-tolerance and late clocks. On late
display callbacks `KeepSlots<RefreshPeriod,D1>` discards whole expired
periods while keeping one for recovery. `PaceRule` requests at least
half a frame between timer entries, with a one-nanosecond timer if
processing has already consumed that budget. Actual delivery depends
on the UI runtime. The result clock retains its six-frame tolerance.
`FilmRule` maps
cursor position and deadline to wait, show, commit or fail. An out-of-range
cursor fails without installing the pending board. `GridRule` constrains the
decoder dimensions and gun row. `FieldRule` and `TextRule` select luminance
thresholds and shading. `AmmoRule` is generated from the `ShotsFire`
comparison in the engine for both help and counters.

`bun tools/check-stages.js` asks stock Blood to accept each of these rows
and reject 12 conflicting obligations. `bun tools/differential.js` checks
the grid, both send results, two shade functions over 256 register bytes,
54 clock cases and 41,004 cursor decisions (lengths 0–200, index 0 through
length plus one, early and due). The expectations are written separately
from the trait implementations. The palette check uses a fixed base RGB;
it does not compare display hardware.

| Files | Decisions and remaining runtime work |
| --- | --- |
| `typed/numbers`, `typed/random` | Arithmetic, comparisons, seed advancement and roll types. Concrete witnesses are resolved per input. |
| `typed/game`, `typed/engine` | Boot, movement, collision, shooting, quota, humans, score, wave and terminal transitions are trait relations. No numeric board update in the host. |
| `typed/forecast`, `typed/raster`, `typed/film` | Effects, visibility, cells, trails and endings are inferred. `FilmSignals` checks columns, shot rows, column equality for hits, separation for misses, overlap-dependent erasure, and canonical binary award fields. |
| `typed/main` | Standalone compiler example; excluded from the worker's rule list. |
| `src/clauses`, `src/inference` | Runtime parser and first-order solver. Candidate clauses are indexed by trait and receiver, then matched structurally. Ambiguous matches are deferred. The solver enforces resource bounds and does not check full Blood coherence. |
| `src/derivation` | Checks the proposed ground derivation against original parsed declarations and the exact input and output. No search or unification. |
| `src/requests` | `InputRule` selects boot or a turn with an axis, trigger and forecast slot. `ResponseRule` specifies the expected output wrapper. Runtime matches UI messages, formats type names and checks the returned prefix. |
| `src/bridge`, `src/direct` | Checkpoint validation, compiler source formatting, history reset and receipt cache. Forecast and replay helpers remain for tests. Parser knows the board fields and seed width; event labels are generated from `Save` and checked against `Visible`. |
| `src/pixels` | Checks the entire serialized raster against the checkpoint using the generated `RasterWitness` before decoding cells. Validates bounds, distinguishes base/still/reel encodings and checks terminal state consistency. |
| `src/signals`, `src/signal_program` | Generated `Settlement` constraints connect the forecast witnesses to page, sound and clock adapters. `ForecastRule` determines whether to predict the next six outputs. `PayloadRule` connects sound and ending syntax to the allowed reel. `ReelShape` instantiates the `FilmSignals` receiver from decoded values and compares it with the complete serialized reel. |
| `src/film` | Parses laser, retreat, award and celebration payloads. Preserves the palette and explosion names for the generated decoder. Playback interprets `Fold`/`Present`, advances absolute deadlines and commits the settled snapshot. |
| `src/expansion` | `ReelPlan` determines beam, award, celebration and retreat composition. `BeamEnding`, `AfterAward` and `RetreatSound` constrain the possible continuations and sounds. Expansion runs after the inferred `ReelShape` check. |
| `src/beam_program`, `src/return_program` | Generated dispatch by row stack and erasure marker. Stage order, pictures, deadlines and cues are type arguments. |
| `src/stages`, `src/shot_stages`, `src/palette_program`, `src/wave_program`, `src/return_clock` | `LeadIn`, `PaletteWrite` and `BlastPair` fix the order and recorded boundaries of the award, color writes and channel pairs. Typed operations and cursors produce runtime vectors, registers, stage durations and audio samples. The pre-card gap and recovery offsets are generated constants. |
| `src/timing`, `src/scheduler` | Typed cadence, offsets, tolerance, pause edits, replay gates and worker edges. Runtime compares timestamps, applies the grace threshold and selects an edge from the observed worker state. |
| `src/navigation`, `src/joystick` | Typed panel policies, navigation edges and buffered key combinations. Runtime dispatches page, start source, key and joystick tags. |
| `src/poll` | `TickRule` infers early and due operations for each panel and worker, board or film state. `TickSlot` ties each row to its panel and role. Runtime observes channel state, snapshot presence and time, rejecting inconsistent combinations. |
| `src/play` | Executes the selected poll and audio operations. Handles channel readiness and closure, compiler selection, initialization, quit, reset side effects, actual message submission, snapshot installation, and the OS timer. |
| `src/presentation` | `SceneRule` selects field, award or card; `CellRule` selects digits or sprites. `SoundRule` fixes the next mute state, stop, play and idle actions. `FailureRule` gates resolved instructions during failure. Runtime maps observed tags and flags to these rows. |
| `src/panel_layout`, `src/panel_widgets`, `src/panel_text` | `HudEvent` chooses the banner at settlement. `HudBranch` fixes the flag and alternatives for each conditional widget, text, final tally and failure overlay. Runtime observes board availability, failure and mute state and formats numeric fields. |
| `src/typed_view`, `src/art_scene`, `src/art`, `src/window` | `LayerOrder` fixes the layer sequence for each scene and for the empty arena. Runtime dispatches pages, keys, scenes and ink, reads the board and paints the typed geometry. |
| `src/award_art`, `src/wave_art` | Typed colors, digit layout, masks, line fit, run direction, extension, stopping and stroke reserve. Runtime observes live pixels and emits canvas geometry. |
| `src/sfx`, `src/sfx_pokey`, `src/audio` | Typed recipes, envelope phases, noise parameters and sequences. Runtime synthesizes samples and handles OpenAL availability and playback. |
| `src/loss_program` | `SweepWrite` fixes each predecessor, successor, register recipe and absolute end cycle. `RetreatTail` selects the 201-write sweep for ordinary loss and no tail for final loss. Sample conversion happens at runtime. |

The host still observes card presence, zero versus positive points,
board availability, channel errors and the physical mute key. The compiler
checks the policy rows and layer composition. Matching the actual input
to the intended row and interpreting each action remain runtime obligations.
The wire decoder parses coordinates and ending tags at runtime. It compares
the input against a generated canonical representation before expansion.
Its numeric parser supports at most 64 bits; `ReelNumber` specifies canonical
binary syntax without that machine limit.
The generator selects a representative hit trace and computes relative
deadlines. An incorrect constant in a valid trait declaration can still
compile. The differential test recomputes all 115 impact boundaries from
the fixture using integer arithmetic; `impact.js --check` checks the
fixture against an emulator recording.

`bun tools/signals.js --check` compares the native signal declarations with
`Signals` and `FilmSignals` in the forecast, coordinate and trajectory
tables in `typed/film.blood`, checkpoint declarations in `typed/game.blood`
and the `Rasterize` projections in `typed/raster.blood`. `tools/raster.js`
checks the supported `Visible` forms and reads the column, clipping, ink and
row rules. It emits six empty `RasterWitness` implementations selecting
`FieldRows` or `GunOnly`, `ExactColumn` or `ClipAt`, and wire inks.
`ProjectRows` tests the canonical row constructor once for field images.
It ignores the display-only `y`. Conversion of columns, comparison to
the inferred clip limit and string assembly remain runtime operations.
`bun tools/check-raster.js` changes the spawn and overflow rules in a
temporary copy and checks two unsupported changes fail generation.
Stock Blood rejected 36 conflicting witnesses. Of 90 synthetic frames
(six events, three rows, five columns), 69 have a raster independently
checked by stock inference; native tests also reject the other 21 and
all 90 variants with an invalid gun. The checked CFG links each event
to its actual layout, column and ink methods. Metal presented 2,316
frames in 38.665 seconds through replay (59.90 FPS); 970 beam deadlines
and 44 wave intervals matched the replacement-ROM timing fixtures.
A match validates the visible projection only. Logical
columns 29 and 30 can render alike, and a finished board hides the enemy.
`bun tools/check-types.js` independently asks Blood
to infer each of the 16 signatures and checks all 23 forbidden pairings
of five inferred reels with six frame events. The decoder test covers
2,016 combinations of six events, eight modes, two pages, three sounds and
seven clocks. A separate test swaps serialized reels across four outputs.
`tools/reel-cases.js` contains six valid and 26 invalid synthetic reels.
`tools/check-types.js` checks them against stock `FilmSignals`.
`tools/differential.js` checks the same terms against the resident solver
and native decoder, separately from the 465 history outputs.
Each history output also receives a different raster from another valid
output, keeping the original state, effects and film. These synthetic swaps
are checked for rejection separately from the unmodified outputs.
`parse_output` alone has no prior board. Before committing a resident turn,
`verify_response` checks `Verify<Q,O>` with the exact prior checkpoint and
input in `Q` and the entire decoded wire term in `O`. It uses the same
`Evaluate` relation as inference. This checks consistency with the supplied
checkpoint; it cannot establish that a supplied checkpoint was reachable
or detect an error shared by both evaluations. Both strict modes request
`receipt(Q {})` with `Q: Evaluate<V,O>`. The inferred `Receipt<Q,O>` includes
the complete input, checkpoint and result. `read_receipt` compares the
input with the live request before decoding the result, including on
cache hits. The stock CLI and forecast adapters also check explicit
annotations. The direct driver supplies a clean inferred type in one pass.
All three modes require `verified_frame` to discharge `Verify<Q,O>` locally
using rules loaded before contacting the compiler. A matching input label
alone cannot authorize an answer. Verification supplies no substitute output.
The live worker has no fallback to `compile_frame`, `choose` or predictions.
`bun tools/check-transport.js` tests both process interfaces with a false
success, a relabelled output and a single-bit seed substitution that
preserves the decoded snapshot. Both workers reject the substitutions.
The repeated request must reach the compiler and succeed from the original
checkpoint, catching cache or state updates on rejection. The differential
suite also changes a score inside each of 465 otherwise correct receipts.
`bun tools/check-transport.js --mutation` bypasses the closed check in
two disposable builds. The second limits the bypass to Left, preserving
the rejection of the forged Right. The test must fail in both builds.

### Ground derivation check

For every accepted turn, including a cache hit, the required judgment is
`Q: Evaluate<V,O>` for some finite ground witness `V`. Search supplies a
term graph and numbered rule applications. The checker takes the original
parsed declarations, never the lowered plans, search index or work queue.
`crosscheck.js` rejects dependencies from the checker back into search.

The soundness argument for the positive first-order fragment is by
descending induction on ticket number:

1. Graph validation rejects cycles, out-of-range references, nontrivial
   links on constructors and unbound variables. Every referenced term
   denotes a finite constructor tree. Reference sharing does not affect
   structural equality.
2. A checked step matches its receiver, trait head and every premise
   against a single parsed declaration using one fresh substitution.
   Repeated parameters must denote equal ground trees. Each bound has
   exactly one later ticket; duplicate, missing and unreachable tickets
   fail. Thus the last step has no premises. For each earlier step the
   premises have already been justified by induction, so its conclusion
   follows by that declaration.
3. The root must have the `Verify` receiver and `Verified` result and
   exactly one premise. That premise must itself derive `Evaluate`; its
   receiver and output must equal the wrapper's arguments and consume
   the exact bytes of the requested input and received output. A forged
   `Verified` axiom with no such premise cannot authorize a turn.

This is a code-level argument for every accepted certificate, independent
of history depth. It is not a machine-checked proof of the implementation
or equivalence with full Blood. The trusted base includes the rule files,
their parser, the ground checker, the query and projection codecs, memory
and channel semantics. Bounds on depth, graph size and equality work may
reject a valid derivation. They never authorize a partial one. The
`derivation kernel` tests include a deliberately weakened search plan that
produces `Verified` for a missing premise and is rejected on replay.

The scoped invariant is that each committed checkpoint comes from an
accepted output for the current input and prior checkpoint, with boot
starting from `Origin`. It does not protect
against an executable modifying local files or memory. A faulty compiler
can still prevent progress. `tools/ast/state-boundary.js` checks the seven
rule files (482 empty implementations, ten constructor-only functions),
255 worker targets, 15 field-write lists and 31 mutable arguments. It also
scans all production CFGs for assignments to selected state fields. The
source spelling checks are specific to the current code and CFG format.
`crosscheck.js` enumerates all five channel submissions, six success exits
and both checkpoint update paths. These structural checks cover the
commit boundary independently of the heuristic domain labels. They do
not establish general correctness of the verifier or all presentation code.
The checked CFG review traces writes to the strict compiler tape back
to the receipt check. The differential suite wraps 465 oracle results
in synthetic receipts and substitutes all other joystick inputs. An
independent stock test substitutes a real cached answer and checks that
relabeling the input while retaining the other output fails type checking.
Forecast entries carry the checkpoint and key used for selection.
The differential suite raises each of 465 scores by one and requires rejection.
Regression tests also change a seed, award or input and exchange two miss reels.
`tools/trails.js` selects and emits finite tables from measured fixtures.
Those choices are made during generation. Blood checks the emitted constraints;
the emulator comparisons separately check their values. Neither Bun nor a
compiler is needed for ordinary resident play. `package.blood` files are
manifests. Tests, `tools/` (including the optional direct compiler driver)
and the independent `reference/` package are outside the normal play path.

## Scheduler checks

`bun tools/check-scheduler.js` checks valid witnesses first and then 22
invalid obligations in disposable copies. `blood test src/scheduler_tests.blood`
checks equality at the grace limit, one nanosecond beyond, replay before
and at its deadline, pause duration, two resets with a stale failure,
initial installation, missing results and input buffering during a film.
The headless tests exercise the controls; Metal playback uses automatic
joystick input and measures actual presentation timing.
