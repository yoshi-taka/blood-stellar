# STELLAR.BAS timing

These are emulator measurements of Mike Colvin’s original tokenized
[STELLAR.BAS](https://www.atarimagazines.com/software/83-02/STELLAR.BAS),
published in [ANTIC vol. 1, no. 6, p. 57](https://www.atarimagazines.com/v1n6/inthepublicdomain.php)
(February 1983). The source file runs unmodified. Its SHA-256 is
`5987b327eaa883571f438be95e19e5949852bb9f32666df8e4d2fc7a96e6845c`.

## Observed timings

All counts are NTSC frames at 59.9227 Hz on a 48 KiB Atari 800 emulated by
Atari800 5.2.0, with Altirra BASIC 1.58 and the Altirra 400/800 OS 3.11.
Fractional frames are raster-clock intervals between BASIC statements.

| Event | Listing interval | Frames |
| --- | --- | ---: |
| Ordinary enemy descent, no joystick | 180 → next 180 | 2.27 median (2.09–2.37) |
| Enemy descent with an actual gun movement | 180 → next 180 | about 2.49 (2.28–2.56) |
| Enemy descent with held direction at a gun boundary | 180 → next 180 | about 2.52 (2.32–2.66) |
| Beam rises one row | 24 → next 24 during the shot | about 0.74 |
| Miss, through all 20 beam rows | 250 → 282, start of final cleanup | about 15.70 |
| Miss, until another input sample | 250 → next 183 | about 17.21 |
| Hit detection at rows 1, 10, 20 (highest to lowest) | 250 → 400 | about 15.69, 8.99, 1.49 |
| Ordinary hit resolution after contact | 400 → next 183 | about 28.0 |
| Hit flash / explosion | 404 → 405 / 405 → 406 | about 8.15 / 16.29 |
| Breach, drop animation per row | 460 → next 460 | about 0.83 |
| Breach, enemy drops and human loss applies | 450 → 506 | about 18.16 |
| Breach, human-loss sound loop alone | 508 → 510 | about 28.5 |
| Nonfinal breach, until another input sample | 450 → next 183 | about 48.7 |
| Wave clear, through next wave's first input sample | 600 → next 183 | about 135 (134.19–136.23) |
| Wave clear, tune block alone | 900 → 910 | about 96.1 |
| Wave clear, extra-human effect alone | 637 → 638 | about 12.8 |
| Game over, until replay polling | 800 → 820 | 11.30–11.74 |
| Game over, volume fade alone | 816 → 818 | 8.52 |
| Initial title draw | 2000 → 2005 | 4.23 |
| Untouched title, until auto-start | 2005 → 2008 | about 1,759 (29.36 s) |
| Untouched title, until first gameplay input sample | 2005 → 183 | about 1,817 (30.32 s) |
| Intro after START, through first gameplay input sample | 2008 → 183 | about 57.5 (0.96 s) |
| Intro sweep alone | 1000 → 1010 | 35.39 |
| New board setup, through first gameplay input sample | 2010 → 183 | about 20.9 |
| Directions screen draw after FIRE on title | 700 → 760 | about 16.3 |
| Directions accepted with FIRE, through first gameplay input sample | 761 → 183 | about 58.1 |

## Timing hypotheses

The keys select alternative ways of transferring published interpreter
benchmarks to the NTSC trace above. The letters are local labels. All
three use Atari BASIC Rev. C as a proxy for the earlier cartridge.

- **1 / A** uses the [Faicuai scores](https://github.com/maurymarkowitz/Atari-BASIC-benchmarks/blob/1627c614c732cdc2698dcf58cc80a5f5a47f218e/RESULTS.md)
  for Altirra BASIC 1.29 and Atari BASIC Rev. C with the Atari math library.
  Higher scores mean more work per second. Approximate a branching ordinary
  turn by GOTO (77/21 times the trace duration), and a loop over beam rows,
  flashes, or other animation steps including recovery by FOR (145/31).
  This assumes control flow dominates each path. It is the default because
  it gives the most time to aim.
- **2 / B** uses the same test suite's overall throughput ratio (91/35)
  for both paths, assuming a similar mix of operations in each.
- **3 / C** uses [display-on sieve times](https://www.atari800xl.eu/docs/kb/kb-software-0005-atari-basic-overview.html)
  on an emulated NTSC 800XL (315 seconds for Atari BASIC Rev. C, 197
  for Altirra BASIC). Use 315/197 for both paths if the sieve's mix of
  computation and control flow is representative.

None of these benchmarks measures the game's screen writes or sound
commands. Interpreter versions and OS math libraries also differ from the
trace. The ratios are alternatives to compare, not bounds or measurements
of a 1983 machine. For example, a full miss uses 513898 NTSC clock slots,
and ordinary post-contact resolution uses 831312. Each exposure and the
recovery delay use the profile captured when the result arrives. This also
scales breach and wave animations. Audio cues start at the corresponding
exposures; sample lengths and pitch stay fixed. Display refresh, title
timeout and startup stay independent of the gameplay profile.

## Listing evidence

- Lines 174–215 advance one enemy row, sample the joystick and trigger at
  183, draw the gun at 190, then take the appropriate branch. There is no
  frame wait in this ordinary movement path. The gun moves at most one column
  per sample; random drift and boundary branches change the interval.
- Line 20 runs the beam from row 20 through row 1. Line 24 tests both column
  and row, and exits early on a hit; line 26 continues a miss through all rows,
  even if the columns differ. Lines 404 and 405 perform 25 color-flash iterations
  and 13 explosion-sound iterations, respectively, before the next invader.
- A breach at row 21 calls 450–510. This redraws through a 21-iteration loop,
  decreases the human count, then runs a 201-iteration sound sweep unless
  the game has ended. The game-over fade at 816 uses a `-0.2` volume step;
  line 820 waits on the trigger, so the replay screen has no timed exit.
- A wave clear enters 600. The tune block at 900 runs 60 × 10 iterations;
  the free-human effect at 637 uses 15 × 10 short delay iterations plus
  its sound commands. Neither block schedules fixed video-frame delays.
- Lines 2005–2007 poll FIRE and START in a 3,000-iteration title loop.
  FIRE leads to directions, where line 760 waits indefinitely for FIRE;
  START or loop exhaustion proceeds to 2008. The intro sweep at 1000 has
  125 iterations (2 through 250 by 2), then 2010 sets up the board.

## Reproduce

From the repository root, with `curl`, `tar`, `shasum`, `make`, a C compiler,
and Bun already on `PATH`:

```sh
bash tools/timing/run.sh
# Recompute the summary from a previously printed work directory:
bun tools/timing/summarize.js /path/to/stellar-timing.XXXXXX
```

`run.sh` downloads the published source release and the archived game, verifies
their digests, and builds only in a fresh directory under `STELLAR_TMPDIR`,
`TMPDIR`, or `/tmp`. It uses the open-source ROM replacements included in
Atari800; it does not look for a proprietary ROM or require an emulator
installation. The headless frontend types `RUN "H1:STELLAR.BAS"` into BASIC
and uses console/joystick input during execution. In the aim traces it reads
the gun and invader coordinates to choose the next frame’s joystick input.

The hook reads the interpreter’s line and statement pointers at the BASIC
dispatch address, before that statement runs. Timestamps use Atari800’s
video frame number and ANTIC raster position (262 scanlines × 114 CPU-clock
slots per frame). The raw CSVs, build logs and executable stay in the printed
temporary directory. The summary reports sample counts and ranges. The tune
is timed as an aggregate interval only. Random paths varied between runs;
the ranges are observed samples rather than bounds on every possible run.

## Limits

This measures the 1983 program on an NTSC Atari 800 with replacement ROMs.
[Altirra BASIC’s manual](https://www.virtualdub.org/downloads/Altirra%20BASIC%20Reference%20Manual.pdf)
describes an independently implemented, optimized interpreter, and the OS
replacement also changes editor, graphics and math timings. The results are
direct measurements of this configuration, not verified cycle counts for a
1983 Atari BASIC cartridge and OS. A single speed multiplier would not
calibrate all paths. Statements such as `POSITION` are trace anchors; a
pixel becomes visible on its raster scan after the following print, so
fractional counts do not indicate subframe input or display updates.

## Statement and presentation comparison

Run `bash tools/timing/run.sh` and `bun tools/timing/window.js --corner`.

### Five-game drift check

`caffeinate -d bun tools/timing/window.js --corner --long` plays five
games in one disposable process. It sends Start when replay is enabled.
`bun tools/timing/drift.js <log>` rechecks the printed log path. It
requires visibility from the first input, five second waves and five
identical sequences of 321 sampled enemy rows. Mark 80 stores the next
display deadline in monotonic nanoseconds. Callback timestamps come
from the mark itself; Metal timestamps come from presented drawables.
Each series compares its own first-to-last elapsed time with
`(samples - 1) / 59.9227`. Positive drift means the intervals took
longer than the reference. The three series need not have equal counts.

Before changing display recovery, 11,806 Metal intervals took 197.180839 s
(59.873972 Hz, +160.3448 ms, peak absolute drift 176.602 ms).
There were 19 gaps over 25 ms and three unpresented drawables.
The 11,807 callback intervals accumulated +138.9085 ms; display
deadlines accumulated +139.1508 ms. Three late updates in game two
reset the deadline origin (+139.157749 ms); integer rounding accounted
for -0.0069 ms. These are display measurements on this Mac. They do
not establish the original ROM's execution time or an equal delay
in joystick polling or gameplay.

### Display recovery

`window.js --corner --stall` injects a 216.66 ms sleep during the
wave transition. Add `--legacy-clock` to `--stall` or `--long` for
the previous display reset and timer in the disposable copy. Mark 81
records the monotonic timestamp on entry to the update. `phase.js`
checks each next deadline against that timestamp and the prior deadline.
It reports the lag on resumption and one, five and sixty updates later.
The new policy keeps one expired slot for recovery and skips the rest.
For example, at 2.4 periods late the new deadline is the old deadline
plus two periods. The timer requests at least half a period from entry
to the next update. Time spent in the callback counts toward this floor.
The skipped slots still count toward elapsed-time drift. Phase is
measured relative to the integer period of 16,688,166 ns.

Run `bun tools/timing/effects.js <trace-directory> <log> --poll --audio
--stall` for the injected run. For a long run use `--all-games` or `--game=1` through
`--game=5` in place of `--stall`. Each game uses the common sound
initialization recorded before the first intro.

| Five games | Metal Hz | Metal drift ms | Deadline drift ms |
| --- | ---: | ---: | ---: |
| KeepSlots, other checks overlapped | 59.889864 | +108.0572 | +66.7457 |
| KeepSlots, isolated | 59.823946 | +324.9547 | +317.0682 |
| Previous clock, isolated | 59.915031 | +25.2374 | -0.0069 |

The isolated KeepSlots run had a 209.47 ms callback gap. It skipped
19 periods within the measured window and had three unpresented
drawables. The old clock had no resets in its measured window. Replaying
the same initial deadline and recorded callback times from the isolated
KeepSlots run gave 335.981 ms extra for reset and 317.075 ms for KeepSlots,
before rounding. Both gave zero on the isolated old-clock trace.
This arithmetic replay cannot predict feedback from UI timers or Metal.
The live runs do not establish an FPS improvement.

All five games in each run matched the input sequence and the beam,
impact and wave schedules. Separately, with a 217.69 ms injected sleep,
callback lag fell from 219.05 ms to 2.74 ms on the next update and
0.86 ms after five updates. All five wave pictures appeared in order.
Pass the printed paths to `bun tools/timing/effects.js <trace-directory> <window.log>`.
The original trace includes three screen bytes centered on the current
column, the cell below, COLOR1/2/4 shadows, and both POKEY channels.
Values at statement entry reflect the preceding statement. The comparison
uses the first complete hit and retreat as reference sequences:

* 460 prints character 16 (screen code 80), 480 clears it and 490 clears
  the row below. At 496 the program sets the divider to ten times the row.
  The final loss skips line 508.
* 403 prints the award. Each of 25 passes over 404 sets registers 1, 2,
  4 and 1; the final write clears 2. During 405 the three digits remain
  in place for 13 pairs of sound commands. The first volume is rounded to
  the nearest integer. The second uses BASIC RND; only its range is checked.

### Shot and wave clocks

`bun tools/timing/impact.js /path/to/traces --check` compares `impact.json`
with the first complete AIM hit. Omit `--check` to record a new fixture,
then run `bun tools/trails.js`. Relative to line 400, the award appears
at 28,121 cycles, the first changed color at 33,635, line 405 at 271,723,
line 406 at 758,423 and the next input at 831,312 (464.48 ms).
`LeadIn` carries the two initial intervals into `PaletteWrite`. Each color
holds until the next observed change. The field clears on entry to 405.
The 13 explosion intervals divide at subsequent loop bodies (offset 33).
The audio starts with silence and follows the separate channel writes,
observed at offsets 71 and 134. `BlastPair` constrains the order and
sample boundaries. The same impact trace is reused for every hit height;
the beam path before contact is height-specific. Wave timing still uses
the separate wave trace. The absolute offsets describe statement sampling,
so they do not resolve individual CPU stores within a statement.

`bun tools/timing/shots.js /path/to/traces` extracts the first full miss
and first hit at each height across FIRE, AIM and EDGE, in that order.
The checked-in `shots.json` records origins as frame, scanline and cycle.
Each path begins at line 250. A preload lasts to the first line 24;
the following intervals hold successive beam positions until the next
check, line 400 on contact, or line 283 after cleanup. A miss recovers
until the next 183. The path is selected by the inferred row stack and
ending. The compiler checks each step's path and predecessor. An emulator
run can omit heights because joystick input and random draws vary; the
extractor requires all twenty.

The wave sample is the complete AIM interval closest to 135 frames.
After the impact and score animation, line 600 starts the card. Lines
610–625 print the title and bonus and grant a human. The interval from
630 through 910 is timed as a single block with the port's substitute
effect. Line 637 has 15 sound-on/off pairs. Board setup lasts to 130
and the remaining delay ends at 183. The 44 intervals and the audio
sample boundaries are generated by `bun tools/trails.js`. The Metal
comparison checks expanded deadlines against these pinned observations
and relates the visible beam rows and card phases to drawable requests.
For the pinned sample the wave interval is 4,032,612 cycle slots
(2,253.14 ms). The miss takes 513,898 slots (287.13 ms) through the
next input. In total the 21 paths contain 230 checks plus a preload
per path. A refresh can span multiple checks. The fire cue selects the
port's existing sweep; the extra-human effect uses the timed POKEY writes.

### Retreat clock

`return.json` pins the first complete idle retreat used for calibration.
`origin` is the line 450 frame, scanline and cycle. Each row records the
row number followed by offsets in ANTIC cycles at entry to lines 460, 480,
490, 496 and 500. `end` is entry to 501. There are 29,868 clock slots per
NTSC frame. To inspect a new run, use:

```sh
bun tools/timing/return.js /path/to/idle.csv
bun tools/timing/loss.js /path/to/idle.csv --check
bun tools/trails.js --check
bun tools/check-stages.js
```

`bun tools/trails.js` generates the Blood declarations from the pinned data.
The setup and 21 groups of five statement intervals last 535,352 clock
slots (17.923932 frames, 299.117562 ms). The first row is already visible
at entry to 450. The screen state at 480 includes the draw, at 490 the first
erase, and at 496 both erases. At 500 the frequency change is observable.
The audio program uses those 21 boundaries and ends its last row at 501
(sample 6,595 at 22,050 Hz). Recovery consumes the remainder of 48.7 frames.
`effects.js` reports drift between the supplied trace and the pinned offsets
separately from checking the generated deadlines. A different ANTIC phase
or interpreter can change these offsets.

`loss.json` uses the same line 450 origin as `return.json`. The ordinary
loss stays silent from sample 6,595 to 6,943. The first observation after
each line 508 SOUND is at token offset 53. The 201 divider settings (10
through 210) last between 2,719 and 5,043 cycles each. The mute after the
last setting is visible at 510:39, cycle 1,413,607 (sample 17,415).
Line 506 diverts the final loss before this sweep. `loss.js` checks the
origin, loop order, register values and final mute. Omit `--check` to
replace the fixture, then regenerate with `bun tools/trails.js`.
These are statement observations from one retreat. They do not measure
the exact CPU store or the latency of the audio device.

The benchmark logs the expanded program and active exposure after each
clock tick. The comparison checks the register bytes and draw/erase rows
associated with the next Metal drawable request. It does not capture the
framebuffer. Multiple BASIC writes can occur between refreshes. The port
uses approximate RGB hues and sprites, synthesized noise, and recorded
statement offsets within the flash and explosion. It does not emulate ANTIC
scanout, the exact POKEY waveform, or the timing of individual CPU writes.

## Native macOS comparison

From the game root run `bun tools/timing/window.js` and leave the window
visible until it closes. The script prints a temporary log path. Recalculate
with `bun tools/timing/presentation.js /path/to/trace.log`. This requires
Blood 0.0.26, Bun, macOS build tools and an interactive Metal display.
`--corner` makes the temporary window float at the lower right and pass
mouse clicks through, to reduce occlusion during the automatic run.
Pass `--poll` to `effects.js` to check that the first board is installed
before entering play and each observed due input actually moves the worker
from idle to waiting. The log must alternate submissions and accepted
replies through defeat. This option needs a log with marks 71–74.

### Delayed presentation regression

Run `bun tools/timing/window.js --corner --stall` and then
`bun tools/timing/effects.js /path/to/effects /path/to/trace.log --stall --audio`.
The test window requests a 216.66 ms pause just before the first update
after the blank wave card. The comparison requires distinct, increasing
Metal presentation times for blank, title, reward, human and reset.
`--audio` checks the sequence of OpenAL play calls against the films,
excluding ordinary movement ticks. This requires an available audio device
and checks API calls, not speaker output.

On the M1 iMac the injected pause lasted 217.72 ms. The five phases had
1, 1, 85, 13 and 20 associated frames. The interval to the next wave input
was 2,254.62 ms. Including the pause, presentation averaged 59.51 FPS
through replay. A Blood test also advances a synthetic clock by exactly
216.66 ms during a short shot and again during the wave transition.
It checks that catching up preserves cue order and the original end time.

The disposable release build links `present.m` only into the benchmark
process. It observes `CAMetalLayer.nextDrawable` and records each drawable's
Metal `presentedTime`, including zero for unpresented frames. FPS counts
positive timestamps over the complete elapsed interval, including stalls.
Spacing statistics describe adjacent positive timestamps; a trailing period
with no presentation affects FPS even when the median spacing is unchanged.
An obscured window can continue processing input without presenting frames.
The row comparison associates each result with the first subsequently
requested drawable presented before the next request group. It does not
inspect pixels or measure the LCD's optical response.

The script presses START on the first tick, ignores manual joystick events, supplies neutral
input for one descent, alternates left and right for the next, then aims at
the previous enemy column until wave two. It stops steering and waits for
game over. Input intervals use the host clock at joystick submission, with
impact, bonus and game-over markers at the corresponding cue dispatch.
The wave transition ends at the next joystick sample. Those measurements
include scheduler jitter and have different anchors from BASIC statements.

### Example run before the beam and wave changes

Apple M1 iMac, internal Retina display, Blood 0.0.26, release O3 full LTO,
`bun tools/timing/window.js --corner`. From first input through the wave
transition, Metal presented 1,488 frames in 24.832 s (59.92 FPS). Median
spacing was 16.67 ms, maximum 33.33 ms, with two gaps over 25 ms and
no unpresented drawables in that interval. Through replay readiness the
total was 2,316 frames in 38.649 s (59.92 FPS). Earlier runs without the
corner option included long stretches of zero presentation timestamps.

| Interval | Samples | Mean to input (ms) | Mean between displayed results (ms) |
| --- | ---: | ---: | ---: |
| Neutral | 20 | 37.52 | 37.72 |
| Alternating movement | 20 | 41.78 | 41.23 |
| Breach | 2 | 808.96 | 808.32 |
| Miss | 40 | 287.40 | 287.08 |
| Impact | 9 | 467.48 | 485.18 |
| Wave clear | 1 | 2253.37 | 2283.29 |

The two movement rows each have 19 display intervals. For the effects,
the display interval ends with the first frame requested after receiving
the next input's result, which can take an extra refresh. START to first
input took 965.26 ms and game over to replay readiness took 200.16 ms.
The comparison found ten matching 113-stage award sequences and eleven
matching 106-interval retreats including 63 draws and erases each. Presented
frames associated with the flash, explosion, retreat sprite and cleared cells
numbered 80, 163, 33 and 154 respectively. Flash to explosion averaged
133.82 ms. Across the eleven retreats, the mean time from joystick sample
to settlement was 300.17 ms. The first drawable requested after each of
these markers gave a mean interval of 301.51 ms (299.99–316.66 ms).
These intervals end before the rest of the loss sound and recovery.

### Beam and wave verification

On the same machine, the updated build presented 2,317 frames in 38.682 s
(59.90 FPS). The mean input intervals were 37.53 ms neutral, 41.74 ms
moving, 288.27 ms on a miss and 2,252.89 ms for the wave transition.
All 970 shot deadlines across 50 shots and all 44 wave intervals matched
the pinned schedules. Metal requests associated with the beam numbered
682. The blank, title, bonus, human and reset phases had 2, 1, 97, 13
and 21 associated frames respectively. In a separate run a 216.66 ms
gap skipped the title-only frame, failing the presentation coverage check
despite matching logical deadlines. The title remains on the bonus card.

### Request and payload decoder measurements

Two `window.js --corner` runs with the typed request and payload rules
measured 59.71 FPS (2,309 frames in 38.671 s, overlapping other build and
test work) and 59.92 FPS (2,317 in 38.668 s, isolated) through replay.
The isolated run through wave change had three presentation gaps above
25 ms, a maximum interval of 33.33 ms and no unpresented drawables.
Neutral and moving input intervals averaged 37.56 and 41.75 ms. Misses
averaged 287.58 ms and the wave change took 2,253.46 ms.

Mark 3 now records the first flash after the two lead-in intervals.
Subtracting each last beam deadline from the shot-to-input interval
estimates 462.34 ms after contact for nine ordinary hits in the isolated
run (464.60 ms in the other run). This estimates the scheduled contact
relative to sampling, without a separate display timestamp for contact.
Both logs passed `effects.js --poll --audio`: 321 alternating requests
and replies, 970 beam deadlines, 1,130 impact deadlines, 44 wave intervals,
201 loss writes plus mute, and 75 ordered OpenAL play calls.
