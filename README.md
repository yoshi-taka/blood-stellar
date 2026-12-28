# Stellar Defense: Blood Types

This macOS port of Mike Colvin’s 1983 Atari BASIC shooter encodes game rules
in [Blood](https://github.com/anomalyco/blood)’s type system. What happens
if you clear a wave with your last shot? The compiler resolves that question
with a single trait implementation.

## Build and play

Tested on Apple Silicon with Blood 0.0.25. Install the
[Blood toolchain](https://github.com/anomalyco/blood/releases/tag/v0.0.25)
and Apple’s Command Line Tools for Xcode. With `blood` on your `PATH`, run
these commands from the repository root:

```sh
blood pkg fetch
blood build -o stellar
./stellar
```

Press **Enter** to start or **Space** for instructions. The game starts
automatically if you leave the title screen open.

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

## How the rules work

The last shot wins if it meets the quota. In
[`src/rules.blood`](src/rules.blood), `Result<Hit, Quota, Empty>` encodes
the three facts the game needs to resolve a shot:

```blood
impl<E> Transition<Clear> for Result<Yes,Yes,E> {}
impl Transition<Over> for Result<Yes,No,Yes> {}
```

The first rule accepts either ammunition state. The second ends the game
when the last shot hits but leaves the quota unmet. Blood resolves these
trait implementations at compile time. At runtime,
[`src/game.blood`](src/game.blood) tracks positions, timers, random rolls
and counters, then selects the matching case.

[`src/window.blood`](src/window.blood) draws the game with Blood UI.
[`macos/host.m`](macos/host.m) synthesizes sound effects and checks held
controls while the game window has focus.

## Verification

```sh
blood check
blood lint
blood test src/game_tests.blood
```

The [tests](src/game_tests.blood) cover all 20 hit heights, last-shot
outcomes, breaches, replay, drawing and two consecutive waves played
through the normal input loop.

The optional comparison requires [Bun](https://bun.sh/). Run either command:

```sh
bun tools/compare.js                       # Download the archived BASIC file
bun tools/compare.js /path/to/STELLAR.BAS  # Use a local copy
```

The [comparison tool](tools/compare.js) verifies the file’s SHA-256 digest,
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
