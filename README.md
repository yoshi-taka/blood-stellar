# Stellar Defense: Blood Types

[![Zoom into the alien, ship and laser to see the types inferred by Blood](media/stellar-defense.gif)](media/stellar-defense.mp4)

[Watch with sound · 12 seconds](media/stellar-defense.mp4) · [X · 4:5](media/stellar-defense-x.mp4) · [TikTok · 9:16](media/stellar-defense-tiktok.mp4)

**[Blood](https://github.com/anomalyco/blood)’s type checker computes 100% of
gameplay state transitions, in real time.**

Press **Left + Fire** on the first turn. The compiler infers a hit worth
**290 points**. That score is part of the type it passes into the next turn.

The [rules](typed/engine.blood) are Blood traits. On each turn, the
[bundled Blood 0.0.28 compiler](tools/direct/embedded.blood) gets the previous
state type and a joystick input. It infers the [next state](typed/film.blood),
including enemy movement, ammunition, score and the next random seed.
The native player samples the controls, schedules frames, draws the screen
and plays sounds. Only the inferred state goes back into the rules.

**Try claiming 291 points.** Run `blood check` in `typed/`. In the final
score argument of `_hit` in [typed/main.blood](typed/main.blood), change
just the outer `Even` to `Odd` and run the check again. The stock compiler
rejects the extra point with `type_mismatch`.

Based on [Mike Colvin’s 1983 Atari BASIC game](https://www.atarimagazines.com/v1n6/inthepublicdomain.php).

The [Bloodshot edit](tools/film/render.js) rewinds the opening shot and
replays the impact at ¼ speed. The text scrolling inside the sprites is the
compiler's answer for that shot. The footage uses scripted inputs at speed C
and the game's own graphics and sounds.

<details>
<summary>Source breakdown: how many lines are type declarations?</summary>

**97.6% of the game rules** (882 of 904 lines) are structs, enums, traits
or empty `impl` blocks. The remaining 22 lines are generic helper functions
and namespace declarations. Across the **whole player**, including the UI,
audio and compiler bridge, the same categories account for **37.5%**
(2,897 of 7,717 lines).

![Treemap of the player: 1,865 lines of empty impls, 746 of structs and enums, 286 of traits, 3,227 of functions and 1,593 of methods and other code.](media/type-share.svg)

Each rectangle represents source lines. For example, `impl<P> BeamPoints<P>
for BeamHit<P> {}` connects a hit to its points without a method body.
The mint area also includes ordinary data types. The percentages describe
source layout; they don't measure how much work the compiler does.

**Counting method**

Run `bun tools/type-share.js` to reproduce the counts or add `--write` to
regenerate the chart. The [counter](tools/type-share.js) groups nonblank,
non-comment lines by top-level declaration, including attributes and
generated tables. Functions and `impl` blocks with methods count in blue,
including their signatures. Blue also includes namespaces and FFI bindings.

The rules are the seven [typed/](typed/) files loaded during play.
The whole player adds the release sources in `src/` and the three Blood
files from `tools/direct/` linked into the executable. Tests, examples,
manifests, development tools, the historical port and third-party sources
(including Blood itself) are excluded.

</details>

## Play with Blood UI

### Run a release build

[Download v0.1.0](https://github.com/yoshi-taka/blood-stellar/releases/tag/v0.1.0)
· [SHA256 checksums](https://github.com/yoshi-taka/blood-stellar/releases/download/v0.1.0/SHA256SUMS.txt)

Extract the entire archive, open a terminal in the extracted folder and
run the command for your platform. Keep `typed/` beside the executable.
Normal play needs neither Bun nor an external compiler.

| Platform | Archive | Launch |
| --- | --- | --- |
| macOS 15+ on Apple Silicon | [stellar-macos-arm64.tar.gz](https://github.com/yoshi-taka/blood-stellar/releases/download/v0.1.0/stellar-macos-arm64.tar.gz) | `./stellar` |
| Linux x86-64 (Ubuntu 24.04 target) | [stellar-linux-x86_64.tar.gz](https://github.com/yoshi-taka/blood-stellar/releases/download/v0.1.0/stellar-linux-x86_64.tar.gz) | `./stellar` |
| Windows x86-64 | [stellar-windows-x86_64.zip](https://github.com/yoshi-taka/blood-stellar/releases/download/v0.1.0/stellar-windows-x86_64.zip) | `.\stellar.exe` in PowerShell |

The macOS build is not notarized. Linux requires a Vulkan driver and
desktop libraries; keep `libwgpu_native.so` next to `stellar`. See
[PLAY.md](PLAY.md) for controls and launch troubleshooting. Source archives
require a [local build](#build-from-source).

### Compiler modes

| Command | Who computes a new turn? |
| --- | --- |
| `./stellar` or `./stellar --direct` | Blood's incremental compiler library bundled in the executable |
| `./stellar --stock` | The installed `blood check` CLI, with a second check of the inferred answer |

The default worker asks the compiler about every turn, including repeats.
Slow checks can delay a row. Failed checks stop play. There is no alternate
implementation of the game rules in the player.

### Build from source

Install [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28)
and native build tools (Xcode Command Line Tools on macOS). The UI and typed
package both pin 0.0.28. Run from this directory:

```sh
bash tools/direct/build.sh
./stellar
```

The script fetches matching compiler sources into a temporary workspace.
The bundled compiler is distributed under [Blood's MIT license](LICENSE.blood.txt).
Set `BLOOD_SOURCE_ARCHIVE` to an absolute path to the source tarball for
an offline build. A bare `blood build` produces the development adapter,
which requires a separate [driver](tools/direct/README.md) and CLI.

Build on the target OS.
The [release workflow](.github/workflows/release.yml) targets Ubuntu 24.04
x86-64 with Clang 19, Wayland or X11, font libraries and wgpu-native
29.0.1.1. Install a Vulkan driver and keep `libwgpu_native.so` next to
`stellar`. Sound uses `libopenal.so.1` when available.

### Difficulty and Atari BASIC timing

Press **Enter** on the title screen to start or **Space** for directions.
The countdown follows the original title timeout (about 29 seconds).

Start with **1 / A (Easy)** for the most time to aim. Click a difficulty
on the title screen or press **1**, **2** or **3** at any time. A mint
button with a check mark shows your choice. During play, look at the HUD.

Each difficulty corresponds to a [timing hypothesis](#clock) about how
fast the game ran on a 1983 Atari. A, B and C are labels for this port.
Faster settings give you less time to react between rows and shots.
The movement rules, scoring, ammunition and wave quotas stay the same.
A shot in flight finishes at its original speed. Your choice survives
a restart until you quit.

### Surviving the first wave

Start on **1** (the slowest setting). Press **Enter**, then tap **Z** during
the wave intro. Your gun moves one column left and fires on the first turn:
**290 points**. Try **N** to restart and hold **Space** during the intro
instead. The first shot misses. The second hits one row lower for **280**.
Release Space as soon as you see the hit.

- **A/D** or **←/→** move one column per turn. Hold a direction to keep
  moving. Add **Space** to fire, or use **Z/C** for left/right plus fire.
- **Watch the next column.** The invader zigzags down one row per turn,
  even when you do nothing. While the beam travels, both the invader and
  your gun stop. Use that time to line up your next input.
- **Fire in short bursts.** You have 75 shots to destroy 9–14 invaders.
  A hit is worth 290 points at the top and 10 fewer per row down to 100.
  Each breach costs a human. Lose the last human or run out of shots
  before reaching the quota and the game ends. Survivors increase the
  wave bonus, then you get one extra human.

**Enter** clears the controls. **P** pauses and resumes, **M** toggles sound,
**N** restarts and **Q** quits. Pause or focus loss clears held keys.
On macOS and Windows the game samples held keys each turn and remembers
brief taps. Linux uses desktop key repeat because Blood UI 0.0.28's Linux
backend does not report key releases.

The line below the compact frame shows the actual inferred type of the
enemy row, e.g. `Odd<Z>` for 1. Pause before switching windows.

## Clock

The [timing experiment](tools/timing/README.md) runs the archived, unmodified
program on an NTSC Atari 800 emulator with replacement Altirra ROMs. This
measures a particular interpreter and OS. We have no cycle measurements
for the original 1983 cartridge. Ordinary descent in BASIC has no fixed wait.

| Key | Difficulty / speed | Timing hypothesis | 20 idle rows | Miss through recovery | Ordinary hit, after contact |
| --- | --- | --- | ---: | ---: | ---: |
| 1 | Easy / Slow (default) | A: branch costs for descent, loop costs for shots | 2.78 s | 1.34 s | 2.17 s |
| 2 | Normal / Medium | B: mixed workload for both | 1.97 s | 0.75 s | 1.21 s |
| 3 | Hard / Fast | C: display-on sieve benchmark for both | 1.21 s | 0.46 s | 0.74 s |

These are scheduled times. Slow compiler replies and display refreshes
can add latency. A, B and C label hypotheses, not cartridge revisions.
See [the benchmark data and assumptions](tools/timing/README.md#timing-hypotheses).

Add `--altirra` to any command to use the measured emulator profile.
The [clock types](src/timing.blood) use hundredths of a 59.9227 Hz video
frame. In this profile a neutral input takes 2.27 frames (~38 ms); a move takes 2.49
(~42 ms). The animation and recovery together take 17.21 frames for a miss
or 48.7 for a nonfinal breach. Absolute deadlines avoid accumulating timer
rounding. A display refresh may cover more than one BASIC beam position.
Physical presentation depends on the host display and compositor.
On macOS, `bun tools/timing/window.js --corner` opens a temporary window
and measures Metal presentation timestamps through wave two and game over.
See [the protocol](tools/timing/README.md#native-macos-comparison) for
input, display and visibility details.

## A game as a type

```blood
Press<Press<Start<Origin>,Left,Wait>,Right,Fire>
```

This type describes a complete two-turn game: move left, then move right
and shoot. Edit [typed/main.blood](typed/main.blood) and run `blood check`
from `typed/` to evaluate it without a window or an executable.

[Play](typed/game.blood) resolves that history to `Running<Frame<Board<…>,Event>,Seed>`
or `Finished<Board<…>>`. [Roll](typed/random.blood) advances the seed in the
type system. Restarting from `Origin` reproduces the same sequence.
`Finished` absorbs every further move, including fire.

`ByteScale` maps each possible byte to the three binary naturals
`floor(byte × m / 256)` for `m` = 51, 33 and 15. `Roll` selects drift
from the low byte, spawn from the middle and quota from the high byte.
The 256 empty implementations replace repeated conversion, multiplication
and shifts. `bun tools/roll-table.js` checks the generated declarations;
`bun tools/check-types.js` exercises every byte in each lane through `Roll`
and checks the resulting seeds with the stock compiler.
Blood 0.0.28 requires [intermediate types](https://github.com/anomalyco/blood/issues/11561)
to appear in the trait arguments. Each `Via` parameter carries an inferred
tuple of those types. It stays out of the input history and saved state.

The board is `Board<Gun,X,Y,Shots,Hits,Quota,Humans,Wave,Score>`.
Its arguments are binary naturals: `Z` is zero, `Even<N>` means `2N`,
and `Odd<N>` means `2N + 1`. For example, `Odd<Odd<Z>>` is three.
The [arithmetic traits](typed/numbers.blood) compute on these types.
The [turn rules](typed/engine.blood) trace the beam through 20 rows when the
gun and invader line up. Other columns miss immediately. A type table gives
the 100–290 point awards. `Wait` skips the entire shot calculation.

The [rasterizer](typed/raster.blood) turns a frame into a sparse 21 × 23
grid of typed cells. Its rows specify the position and ink of each occupied
cell. [FilmStep](typed/film.blood) also captures the positions before the next
spawn. It infers a stack of `At<Row,Rest>` exposures, the fixed raster, the
moving pixel, sound and impact flash. Misses visit rows 20 through 1; hits
stop on the collision row. `TurnBack` includes row 21. Each retreat row
draws, clears the cell and clears the cell below it. `ErasePair` carries
the gun overlap decision. `Award` carries the actual points and selects
the [25 color cycles and 13 explosion stages](src/palette_program.blood).
The [impact trace](tools/timing/impact.json) supplies the award timing,
100 color writes and 26 separate sound writes after contact. See the
[timing notes](tools/timing/README.md) for the sampling boundaries.
The [shot programs](src/beam_program.blood) cover a miss and all twenty
hit rows. Each `BeamWrite` infers the pictured row, sound and deadline.
`ShotPosition<Height,Step>` prevents switching paths mid-shot.
`Celebrate` carries the completed wave and bonus into the
[44 intermission stages](src/wave_program.blood), including the extra
human and the next board setup.
The [return program](src/return_program.blood) uses the 106 measured
statement intervals from BASIC lines 450–501. Blood infers each picture,
cue and deadline from `ReturnWrite` or `PaletteWrite`. Each call also
requires the preceding `Position<N>` and produces the next position.
`bun tools/check-stages.js` verifies that all four programs fail type checking
when an intermediate position is skipped.
It also tests the [reel recipes](src/expansion.blood) and HUD rules.
`ReelPlan` fixes the continuation after each shot and the sound for each
retreat. `HudEvent` binds an event to its status prefix when decoding the
snapshot. `HudBranch` pairs a condition with the two permitted alternatives
for counters, status, sound controls and the failure overlay.
The [presentation rules](src/presentation.blood) also select the scene,
cell renderer, mute behavior and commands available after a worker failure.
`LayerOrder` defines the drawing order in [the view](src/typed_view.blood).
Muting stops active sources. An ordinary quiet tick leaves them playing.
The [playback policy](src/stages.blood) permits `Fold<StageQuiet>` for
silent intermediate rasters. `HoldFrame<C>` yields a UI update for the
picture and cue together. `WavePosition<Index,Panel>` carries the previous
card so `CardTransition` permits folding only if the panel stays the same.
The clock continues to use the original deadlines when catching up.
The [scheduler](src/scheduler.blood) constrains clock correction, pause
and resume, replay and outstanding replies during restart. The
[poll rules](src/poll.blood) determine whether to install the opening
board, begin or advance a film, or send the next buffered input.
`bun tools/check-scheduler.js` tests invalid transitions with stock Blood. See the
[source inventory](TYPE-AUDIT.md) for remaining runtime decisions and checks.
The [sound types](src/sfx_pokey.blood) encode the two-channel explosion
and the retreat with or without the subsequent 201-step loss sweep.
Each [loss sweep write](src/loss_program.blood) uses its own
[recorded offset](tools/timing/loss.json) from the start of the retreat.
`bun tools/trails.js --check` checks the finite
type table. Its checked-in declarations suffice for playing and building.
[Output](typed/forecast.blood) infers the raster and `Effects<Page,Sound,Clock>`
from the same state. `FilmSignals` refines a moving walk's `Pulse` to
`Steered` in the inferred film. For reels it checks the shot or retreat
shape, trail, ending and allowed event. A hit requires the enemy, beam,
award and gun to share a column. A miss requires distinct columns. A
retreat erases the gun exactly when their columns coincide. The native
decoder checks the entire serialized reel against the generated shape,
including literal `GunRow` markers and canonical binary coordinates.
A full miss and a hit without a
wave bonus can both end in ammunition defeat. A celebration requires
`Clear`, an ordinary retreat requires `Lost`, and `FinalAlarm` requires
`Over`. The [native decoder](src/signal_program.blood)
is generated from those declarations, the coordinate and trail tables
in `typed/film.blood`, the checkpoint types in `typed/game.blood` and the
settled board projections in `typed/raster.blood` by `bun tools/signals.js`.
`RasterWitness` checks the returned cells, row order and ink against the
visible board before displaying them. Regenerate and rebuild
`stellar` together when changing these rules. Use
`bun tools/signals.js --check` to detect stale declarations and
`bun tools/check-types.js` to check the inferred effects with stock Blood.
A wave clear gives `Effects<Continue,Silence,Intermission>`
at settlement because the bonus and human cues already played in the film;
game over gives `Effects<Final,EndSound,Halt>`. The host maps these to a window,
audio samples and timer durations. The [joystick table](src/joystick.blood)
resolves all 36 pairs of buffered inputs when the UI is compiled.
The [request rules](src/requests.blood) supply the direction, trigger
and forecast index to the compiler adapters.
Boot expects an `Output`; each joystick turn expects a `Film`. UI-only
messages cannot be used as turn queries.
[Menu transitions](src/navigation.blood) are resolved by `Navigate` when the
UI is compiled. Runtime events select an edge and the UI stores the displayed page.

[Sprite strokes and palettes](src/art_scene.blood), [panel composition](src/panel_layout.blood)
and [sound programs](src/sfx.blood) are generic type descriptions compiled
into the host. Native code samples input, schedules work, decodes and draws
cells, formats labels and synthesizes PCM. Those operations run at runtime.

## Evaluation and verification

The [desktop adapter](tools/direct/embedded.blood) starts a second copy of
the same executable. The UI sends one byte selecting a joystick input or
restart. The child keeps the exact state type, including the seed. It
builds a function containing `let result = receipt(Q {})` and submits it
to [Blood's incremental checker](tools/direct/main.blood). The bound
`Q: Evaluate<V,O>` determines `O`. There is no expected answer in the
query. Only a clean checked body can supply the type `Receipt<Q,O>`.
The adapter looks up the inferred local in the checked control-flow graph.
The next turn uses the compiler's state type inside the child. Neither
screen coordinates nor data returned over stdout enter that query.

The UI checks the echoed input, previous state, response shape and framing
(65,536 bytes including LF, five seconds across reads). It trusts the
bundled compiler, rule files, decoder and local pipe for presentation.
The CLI mode confirms the inferred receipt with a type annotation, including
on cache hits. Compiler stores are private to a run and removed on exit.

Run `bun tools/direct/smoke.js` to check the release worker's 290-point
opening and replay with external compiler lookup disabled.
Run `bun tools/bench-play.js --latency --both --verify` to measure the
headless UI on 20 idle and 20 alternating turns and independently check
the outputs with the stock CLI. This measures application time through
draw callbacks, excluding monitor presentation. Root `blood test` also
requires the [standalone driver](tools/direct/README.md) for integration tests.
The [previous audit](TYPE-AUDIT.md) covers the retired solver architecture.

`blood test src/replay_tests.blood` exercises the installed compiler through
the UI adapter and repeats the same moves after a deliberately failed check.
The optional [type checks](tools/check-types.js) (`bun tools/check-types.js`)
first let Blood infer a turn, then
assign its result to an expected type. Negative cases deliberately claim
the wrong outcome, score, pixel or sound. The tests also exercise each bit of
the 24-bit register.

## Earlier real-time version

The earlier game in [reference/](reference/) is a separate package. It uses runtime counters
and collision detection with selected rules encoded in traits. The instructions
below apply to that earlier version.

### Build and play

Tested on macOS (Apple Silicon) with Blood 0.0.25. Linux and Windows
use the same Blood UI code but have not been verified. Install the
[Blood toolchain](https://github.com/anomalyco/blood/releases/tag/v0.0.25)
and your platform’s native build tools (Command Line Tools for Xcode on macOS).
With `blood` on your `PATH`, run
these commands from the repository root:

```sh
cd reference
blood pkg fetch
blood run
```

Press **Enter** to start or **Space** for instructions. The game starts
automatically if you leave the title screen open.
On Linux, holding a key uses desktop key repeat, so the initial delay
and repeat rate depend on your keyboard settings.

| Action | Keys |
| --- | --- |
| Move | ← / → or A / D |
| Fire | Space (hold to repeat) |
| Pause or resume | P |
| Toggle sound | M |
| Play again after game over | Space |
| Quit | Q |

You start with 10 humans. Each wave gives you 75 shots to destroy 9–14
invaders. Every invader that reaches the bottom costs one human, even if
your gun is out of its path.

The invader moves **before** the trigger is sampled. Try aiming one column
ahead. Once you fire, both the gun and the invader freeze until the shot
resolves. A hit earns 100–290 points depending on altitude. Clearing a wave
awards `humans × wave × hits × 10` points, then adds one human.

### How the desktop rules work

The last shot wins if it meets the quota. In
[`src/rules.blood`](reference/src/rules.blood), `Result<Hit, Quota, Empty>` encodes
the three facts the game needs to resolve a shot:

```blood
impl<E> Transition<Clear> for Result<Yes,Yes,E> {}
impl Transition<Over> for Result<Yes,No,Yes> {}
```

The first rule accepts either ammunition state. The second ends the game
when the last shot hits but leaves the quota unmet. Blood resolves these
trait implementations at compile time. At runtime,
[`src/game.blood`](reference/src/game.blood) tracks positions, timers, random rolls
and counters, then selects the matching case.

[`src/window.blood`](reference/src/window.blood) uses Blood UI for drawing, key presses,
releases and window focus. [`src/audio.blood`](reference/src/audio.blood) synthesizes
effects in Blood and plays them through OpenAL (macOS system framework,
`libopenal.so.1` on Linux, `OpenAL32.dll` in System32 on Windows).
If the library or audio device is unavailable, the game runs silently.

### Desktop verification

Run these commands from `reference/`.

```sh
blood check
blood lint
blood test src/game_tests.blood
```

The [tests](reference/src/game_tests.blood) cover all 20 hit heights, last-shot
outcomes, breaches, replay, drawing and two consecutive waves played
through the normal input loop.

The optional comparison requires [Bun](https://bun.sh/). Run either command:

```sh
bun tools/compare.js                       # Download the archived BASIC file
bun tools/compare.js /path/to/STELLAR.BAS  # Use a local copy
```

The [comparison tool](reference/tools/compare.js) verifies the file’s SHA-256 digest,
interprets selected Atari BASIC expressions and `IF` statements, and checks
1,026 cases against Blood: 33 spawn rolls, 918 enemy moves, 54 gun moves,
20 hit scores and one wave bonus with an extra human.

## Original game

Mike Colvin’s *Stellar Defense* appeared in *ANTIC*, vol. 1, no. 6
(February 1983), p. 57, in the
[“In the Public Domain” column](https://www.atarimagazines.com/v1n6/inthepublicdomain.php).
The port follows the [archived STELLAR.BAS](https://www.atarimagazines.com/software/83-02/STELLAR.BAS)
where the article and listing disagree. For example, the article says four
starting lives; lines 2000 and 830 set the count to ten.

The port keeps the original order of events and the unusual respawn rule
on line 505. It uses new graphics, timing, random numbers and synthesized
effects, including a sound effect in place of the wave-clear tune. It omits
the original jumps to the missing line 9999. The Atari file is not bundled.

## License

The code and documentation for this port are dedicated to the public domain
under [CC0 1.0 Universal](LICENSE). Dependencies retain their own licenses.
