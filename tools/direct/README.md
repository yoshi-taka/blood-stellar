# Direct Blood type query driver

`bash tools/direct/build.sh` builds the desktop player. It links the
compiler into `stellar` and uses [embedded.blood](embedded.blood) for
the UI and compiler process boundary. The compiler receives one digit
per input and creates each source edit in memory. The line protocol
below is for the separate development and test driver.

To measure the shipped worker directly on two fresh stores:

```sh
bun tools/direct/smoke.js ./stellar idle --verify
bun tools/direct/smoke.js ./stellar moving --verify
```

The timed interval includes the input write and receipt read. It excludes
startup, boot, UI polling and drawing. After each run the stock CLI checks
the 21 returned types using `infer` and `film` expressions. To compare the
external driver, substitute `./blood-direct` and append `--driver`.
`bun tools/direct/compare.js ./old-stellar ./stellar` compares two linked
players against the current `typed/` files. It alternates the order in
two four-run blocks, compares the opening and all 20 turn receipts, and
reports 80 samples per input pattern per executable.

On macOS and Linux, the UI and compiler share one release executable. The build
script compiles the host sources listed in `pkg/ui/package.blood` and
passes them as a static archive at link time. Use `./stellar
--compiler-version` to inspect the linked compiler. The private
`--library-worker` entry point expects a disposable directory containing
the rule files and no `main.blood`; normal startup creates it automatically.

Use `STELLAR_LINT_ONLY=1 bash tools/direct/build.sh` to lint the three
adapter files in their compiler workspace. Run `blood lint --dead` from
the game root and separately in `typed/` for the other two packages.
On a single-function edit the compiler retains definition IDs. The driver
reuses their display names and shares one Blood `ReadScope` across the
edit's store lookups. A full import rebuilds the name index.

`main.blood` is a standalone Blood compiler-library driver for pristine Blood
v0.0.28 (GitHub release commit `c3b7430d145ebedb7248e0b92a86780d14c8c211`). It checks a directory of plain
Blood sources and prints the inferred type of the local binding `result` in
`arcade.main` as one qualified line on stdout. It does not inject a deliberate
type error.

`package.blood` is a manifest fence so this file is not part of the
`blood-stellar` package build. The driver is built inside a temporary copy of
the Blood compiler, not as a `blood-stellar` package.

## Protocol

```sh
blood-direct ABSOLUTE_PATH_TO_TYPED_DIR
```

- No output on startup or EOF.
- Reads stdin lines (LF-terminated). Each line is one request; `check\n` is the
  normal request.
- Each request rereads `DIR/main.blood` from disk. The other `.blood` files in
  `DIR` are read once at startup; `package.blood` is ignored. Keep the file
  set fixed. The fast path handles the game's single `arcade.main` function.
  The multi-definition differential harness still imports the whole package.
- On success, writes one fully qualified type line to stdout, for example:

```
arcade.Output<arcade.Tag<arcade.Running<arcade.Frame<arcade.Board<...>, arcade.Hit>, arcade.Seed<...>>>, ...>
```

- On failure, writes diagnostics to stderr and exactly one `ERROR ...` line to
  stdout. The process stays alive for later requests.

### Measuring uncached turns

`bun tools/direct/measure.js ./blood-direct` compares three scopes after
a full opening check. All three reuse the store session and replace only
`arcade.main` on a normal turn:

- `--workspace`: check the whole workspace incrementally.
- Default: select `main`'s Check and Access products. The compiler
  determines their dependencies. The selection uses the driver's
  disposable image store and does not certify a new workspace.
- `--check-only`: select just Check. This experiment omits ownership
  validation and is unsuitable for live play.

Add `--full` to include full source imports, or `--reverse` to reverse
the three retained-session runs. Use `--moving` for alternating
left and right inputs. Add `--fire` to hold down the trigger.
Each process starts with a new private store. The
opening is excluded from the mean. No process reads the game's
answer cache. All use the same compiler version and incremental checker.
The harness compares complete inferred types with the stock CLI's
`StateReveal` diagnostic, then asks the CLI to check explicit annotations
after the unannotated inference. It also
substitutes a stale answer and tests recovery after rejected edits. A
separate fixture checks that the default driver rejects a use after move.

`--profile` writes source count and nanosecond intervals to stderr:
session acquisition, source import, ingestion and catalog lookup, compiler
check, then result extraction and session handling. The time measured at
the client includes file I/O and IPC. Phase timings are measured in the
driver, so their sum need not equal the client time.

The `phases` line reports Blood's ledger: verdict root count; root,
frontier, acceptance, replay, reader and proof timings; producer timings
for Expand, Members, Contract, Check and Access; then Check pass count.
Timing fields are nanoseconds and can overlap. Blood counts Access, Link
and Test as verdict roots, so a Check-only request reports zero roots.
The harness reports mean times in milliseconds, excluding the opening
and including the first edit.

`retry` records the Check retry count and the time spent on those
attempts across the query. `deps` records the accepted Check reads of
`arcade.main` and names of member outputs. These are the final dependencies;
the ledger does not attribute individual retries to particular traits.
Profiling reads these records after the compiler check and before sending
the answer, so use the game benchmark for normal, unprofiled latency.

To compare two rule sets, add `--rules=/path/to/previous/random.blood`
to `bun tools/direct/measure.js ./blood-direct`. It runs current, previous,
previous, current with separate stores and checks all answers against the
current stock CLI. `--names` lists the member names. Use the same `--rules`
argument with `bun tools/bench-play.js --direct --latency --both` for
the headless game comparison (previous, current, current, previous).

### Dependency reuse

The linked game enables the equivalent of `--headers`. This keeps both Check
and Access enabled for `main`. The first ordinary turn identifies the
other members whose contracts the compiler should request up front.
The compiler still determines whether their prior results are valid.

`bun tools/direct/measure.js ./blood-direct --prefetch` compares ordinary
selection, `--headers` (Contract only), and `--prefetch` (Contract,
Members, Expand and Check), then repeats in reverse order. In each fresh
process the first turn after boot supplies the provider identities for
the next 19 turns. The driver deduplicates these products and excludes
`main`. Blood checks the requested products at the new revision and
discovers missing dependencies normally. No previous answer is supplied
as a type annotation. `requested` counts extra products, not cache hits.
`warmRetries` excludes the first turn; all 20 queries are distinct.
Add `--moving --mixed` to change direction and fire after the first turn.

For a headless UI run use `bun tools/bench-play.js --latency --both`.

`ResidentState` retains the store session. The adapter in `version.blood`
binds a single replacement function against the previous declarations.
Each request calls `QuerySession.check` in incremental mode.
Only a successful single-function request retains the session for
the next edit. `--full` uses a fresh session on the same private store.

## Building

Use the stock v0.0.28 binary and matching v0.0.28 compiler source. v0.0.28
infers the `blood` batch for non-test files under `compiler/`, so no manifest
edit is needed. The version helper uses the standard CLI route so Blood
can compute its compiler stage identities during a release build.

From the game directory, with `gh` and Blood 0.0.28 installed:

```sh
(
  set -eu
  ROOT=$PWD
  WORK=$(mktemp -d)
  trap 'rm -rf "$WORK"' EXIT
  gh api repos/anomalyco/blood/tarball/c3b7430d145ebedb7248e0b92a86780d14c8c211 > "$WORK/blood.tar.gz"
  tar -xzf "$WORK/blood.tar.gz" --strip-components=1 -C "$WORK"
  mkdir -p "$WORK/compiler/direct"
  cp tools/direct/main.blood "$WORK/compiler/direct/main.blood"
  cp tools/direct/version.blood "$WORK/compiler/drive/stellar_version.blood"
  cd "$WORK"
  ~/.blood/toolchains/v0.0.28/blood build --db "$WORK/db" --release --opt 3 --lto thin blood.direct.main -o "$ROOT/blood-direct"
)
```

Run `./blood-direct --version` to check the embedded compiler version.
The resulting executable takes the writable typed directory as its argument.
Each process keeps its temporary store under that directory. In the game,
this is a private copy removed on exit.

```sh
printf 'check\n' | ./blood-direct "$PWD/typed"
./stellar --direct
bun tools/bench-play.js --input
bun tools/bench-play.js --input --stock
```

The standalone development adapter checks the returned receipt using
a stock CLI annotation. To compare the initial state and all six forecast branches
against stock `blood check`, use a fresh test store:

```sh
(db=$(mktemp -d) && trap 'rm -rf "$db"' EXIT && blood test src/replay_tests.blood --db "$db")
```
