# Blood surface expression audit

Historical inventory for the retired solver build. Its locked operation
IDs and source hashes do not apply to the compiler-library build.

Run from the game root with the stock 0.0.26 toolchain and its matching
source archive. The development helper builds in a disposable directory.
The game does not invoke it.

```sh
work=$(mktemp -d)
gh api repos/anomalyco/blood/tarball/5e39bf1df33b > "$work/blood.tar.gz"
bun tools/ast/build.js "$work/blood.tar.gz" "$work/ast"
bun tools/ast/audit.js "$work/ast"
```

`main.blood` calls `blood.parse` and emits byte spans from `Surface.exprs`,
format holes, match guards, declaration spans and trait names. The probe
requires an `if`, comparison, two arithmetic operations and an index in a
format hole. Its literal text contains similar punctuation and must yield
no operations. `--inventory` also lists the enclosing items. The default
check rejects a changed report; use `--write` to refresh the TSV and
review its diff after updating the bindings in `link`.

Each entry contains a one-based line and UTF-8 byte column, enclosing
item, expression category, interpolation flag, responsibility, SHA-256 of
the full span and a shortened source excerpt. Operator nodes include
comparisons and short-circuit logic. Lists, repeats, subscripts, slices,
selected lookup calls, calls inside holes, assignments, conditional and
loop expressions and failure handling are included. A nested node can
share a location with a larger expression. Counts are syntax occurrences.

The bindings are review annotations selected from the item, node and
source text. The tool verifies that each referenced trait is declared
and pins the expression text. It cannot establish that the compiler picked
a particular implementation or that a host operation has no gameplay
effect. Ordinary calls outside the selected cases, standalone literals,
implicit lowering and indirect data flow require separate review. For
example, the POKEY oscillator and RGB approximations are host operations.
Use `bun tools/check-stages.js` for stock trait obligations and
`bun tools/differential.js` for independent expected results.

## Checked CFGs

Use the same temporary directory and archive as above. Run from the game
root. The output path for the first command must be new.

```sh
bun tools/ast/checked.js "$work/blood.tar.gz" "$work/game.ir"
bun tools/ast/flow.js "$work/ast" "$work/game.ir"
```

`checked.js` adds an export hook to a disposable copy of the Blood lint
driver. It builds a matching standard library store in the same temporary
tree; the installed release store can have a different compiler identity.
The hook reads `TypedCore` through `lint_k2_decode_member` and records
operation spans, resolved slot names, operand touches, branches, switches
and return operands. The ordinary tests and rejection probes run on the
installed release compiler. The game build does not use this hook.

`flow.js` joins expressions by file and UTF-8 range. It walks backward
through all definitions of each temporary or local root, then follows
named calls through the recorded bodies. `policy inputs` labels selected
upstream calls by hand. `dependencies.js` computes a fixed point of
zero-based formal inputs for each direct return and mutable output,
then substitutes the caller's actual operands. Pattern bindings are
treated as possible aliases of their roots. Explicit edge arguments
feed block parameters. In this compiler the checked branch probe already
uses two writes to a shared temporary; the explicit edge path is tested
with synthetic records. Multiple definitions are candidate joins.

`flow_probe.blood` runs only in a temporary project copy. It checks both
arms, exclusion of an unused argument, a mutable call and a pattern bind.
The probe also checks a trait call selecting constant returns, and a
reconverged branch whose predicate must not affect a later return.
Control dependencies use block postdominators with a virtual exit.
For branches and switches their predicates enter the same backward walk
as value inputs. Divergence and exceptional exits without an explicit
predicate are not modeled precisely. A single non-forwarded `Impl` slot
in the first evidence entry selects the concrete operation. For ordinary
calls the extractor records the callee's generic bound counts and the
caller's evidence IDs. `dependencies.js` groups the proofs by parameter,
substitutes `Bound` references and follows nested implementation evidence.
Each distinct proof tree gets its own dependency summary. Counts include
instances of production definitions requested from tests. They are not
counts of reachable runtime instantiations. Multi-hop paths, missing
proofs and service parameters can remain open. `bun tools/ast/boundaries.js`
classifies the previous 123 sites by namespace; the categories overlap.
The analysis merges fields, bindings and writes to
the same root, ignores execution order and cannot resolve arbitrary
pointer aliases, callbacks or all generic dispatch. Unsummarized calls retain
their operand reads. It can include unrelated writes or miss dependencies. Callee
reachability alone does not establish data flow. Empty defaults are
checked against the source text `[]`. Other unmatched rows fail the run.
`before-flow.tsv` is a historical snapshot from before the award change;
`host987.tsv` records the subsequent review before source routing and seed
width changed. `host977.tsv` adds control dependence and implementation
evidence before the card grid change. `host945.tsv` adds external contracts
and generic evidence before the mixer and color changes. `flow.tsv` is
regenerated for the current tree. `host931.tsv` records the review just
before introducing `PcmRule`.

Run `bun tools/ast/contracts.js` to check the 55 reviewed names and
negative fixtures. Contracts describe possible value dependencies, not
execution order or device state transitions. Each mutable output includes
its previous value and all actual arguments. Ambient inputs propagate
through the same fixed point as formal inputs. Column 18 lists uncovered
calls in the local slice, 22 lists contracted calls and 23 lists ambient
sources. Uncovered calls in a selected slice or its propagated inputs
fail the review. A successful run does not verify the external code.

## Complete call inventory

Run `bun tools/ast/calls.js "$work/game.ir"` against a fresh export.
Use `bun tools/ast/calls.js "$work/game.ir" tools/ast --write` to update
the two tables after review. This pass excludes test and probe definitions
before specializing. It enumerates every `Call` and `Intrinsic` in the
exported stellar bodies, including closures and optional step graphs.
Rows use body-local operation indices and UTF-8 byte offsets. `observed`
means all generated instances had targets; `partial` and `open` indicate
missing targets. `contract` with `-` in the target column marks a service
without a concrete implementation. A closure inherits the parent's proof
bindings; its runtime invocation and captured memory are not simulated.

`writes.tsv` includes `Fill` and mutable arguments, including intrinsic
element writes from the compiler registry. Places use `l` for locals,
`t` for temporaries, `.f` for fields, `.v` for variants, `.u` for union
fields, `[tN]` for indexed elements and `.*` for dereferences. Filter column
7 for nonempty binding groups (`!= "-"`). This overapproximates shared
roots across lifetimes and does not infer arbitrary pointer targets.

`bun tools/ast/crosscheck.js "$work/rebuilt"` joins the host inventory to
the production call table by body, file and UTF-8 span containment. A
digest identifies each surface span. Of 3,113 sites, 637 occur inside
724 host spans; 2,476 fall outside. The latter include typed code as well
as calls omitted by the surface selector. This is a syntactic cross-check,
not a data-dependency assertion. The 888-entry baseline had six wave
`Pt.new` sites containing decimal literals; the current check rejects
their reappearance. Historical runs accept explicit flow and calls paths
after the parser argument, from the corresponding source checkout.

For per-argument dependencies run:

```
bun tools/ast/crosscheck.js "$work/ast" tools/ast/flow.tsv tools/ast/calls.tsv "$work/game.ir" tools/ast/outside.tsv
bun tools/ast/decision-paths.js "$work/game.ir" tools/ast
bun tools/ast/state-boundary.js "$work/game.ir"
bun tools/ast/effects.js "$work/game.ir"
bun tools/ast/host-paths.js "$work/game.ir"
bun tools/ast/host-paths.js "$work/game.ir" --semantics
bun tools/ast/host-paths.js "$work/game.ir" --semantics --list | less -S
bun tools/ast/host-paths.js "$work/game.ir" --gaps | less -S
bun tools/check-lifecycle.js "$work/game.ir" --mutation
bun tools/check-cleanup.js "$work/game.ir" --list | less -S
bun tools/check-services.js "$work/game.ir" --list | less -S
bun tools/check-boundaries.js "$work/game.ir" --list | less -S
bun tools/check-output.js "$work/game.ir" --list | less -S
bun tools/check-continuation.js "$work/game.ir" --inventory | less -S
bun tools/check-continuation.js "$work/game.ir" --values | less -S
bun tools/check-continuation.js "$work/game.ir" --list | less -S
bun tools/check-units.js "$work/game.ir"
bun tools/check-units.js "$work/game.ir" --list | less -S
bun tools/check-vm.js "$work/blood.tar.gz" "$work/game.ir"
```

`effects.js` uses the current decision table for the population counts.
`check-cleanup.js` requires macOS arm64, the stock 0.0.26 toolchain and
Clang. It runs 12 headless scenarios and 37 individual faults in generated
LLVM code. `--list` classifies the 355 service, boundary, framing, output, JSON and
cleanup sites and attaches native records to the 37 cleanup sites.
`check-services.js` uses the same toolchain to check 62 service sites
across seven scenarios and one injected fault per site. `--list` emits
their call records as JSON lines after all controls pass.
`check-boundaries.js` checks 23 clock/input and 28 pipe operations with
the same LLVM instrumentation framework and fresh stock oracle values.
`check-output.js` checks all 176 audio, panel and canvas sites on macOS
arm64. It uses simulated OpenAL calls and in-memory UI declarations.
`--list` streams the individual records after all fault checks pass.
`check-continuation.js` runs the four native suites sequentially and
reconciles all 326 controls. `--inventory` only lists the previous
forced exits. See [fault handling](../../TYPE-AUDIT.md#continuing-after-a-fault)
for which values are restored before use.
`--values` runs the same suites and reports the 101 return/write sites,
including downstream checks and the reason for any original pulse restoration.
`typedTag` identifies the 18 source-level alternatives for unsafe native
tag flips. Run `bun tools/check-boundaries.js "$work/game.ir" --tags`
to exercise those cases with the boundary suite and shared stock oracle.
`cstr` records the 15 library and symbol name alternatives exercised by
`check-output.js` with a temporary native test library.
`declaration` records the eleven replacement trees, headless layout,
rendering, pointer routing and generated drops from `bun tools/check-declarations.js`.
`style` records six paired runs with registered box and HUD styles from
the same headless fixture, including predicted and observed layout changes.
`container` records owned replacements at seven sites, including drop
traces from `check-boundaries.js --tags` and mock playback from `check-output.js`.
`ownedPath` records existing and missing path alternatives at five sites,
including file lookup, rule copying and worker directory selection.
`task` records the three cancellation and join variants from
`bun tools/check-tasks.js "$work/game.ir"`. `pipe` compares normal stdin
with null input through the boundary suite's child process.

The VM audit builds a temporary instrumented compiler with its own
standard library store. It compares the writes made by 77 `Show` and
56 `StrPush` sites and the call order at 15 generated JSON sites.
Use the same trusted source archive used to
export the checked CFG. `check-units.js` accepts `--vm "$work/blood.tar.gz"`
to require both runs in one report. The normal unit check keeps model-only
formatting evidence separate.

The host inventory checks every call, independent of the `host-paths.json` freeze.
`bun tools/check-semantics.js --stock --mutation` runs the separate
[finite behavioral checks](../../TYPE-AUDIT.md#independent-behavior-checks)
without the CFG exporter or the audit tables.

Append `--write` to the table generators after review. Each argument unions backward slices of
observed production specializations, falling back to the template when
none were observed. Categories overlap. `literal` identifies source text
of a zero-read definition; `other-leaf` includes constructors, generated
values and unrecognized constants. `unresolved` indicates a root with
neither a definition nor a formal. Control dependence, alias merging
and all writes to a root may include later writes or mutually exclusive
paths. These are possible sources, not exact reaching definitions.

For `decode_rows` and `decode_cell`, `flow.js` traces the same operation
index in all observed specializations. `crosscheck.js` checks name and
paint together in each `read_ink` instance and constructor and arity
together in each `wire_fields` instance. It also checks both axis calls.
For each `expected_raster` arm it follows the observed `RasterWitness`
binding through `project_raster` to the row shape, column operation,
zero and positive inks where applicable, and the common gun tail.
For `wave_line` it checks the two unit strides and follows the actual
specializations through five probes on each axis, checking the edge,
gap and lit actions at every step and the terminal `StopRun`.
For `wave_number` it follows the decimal radix and all 19 quotient
steps to `LastDigit`. Each step must select `StopDigits` and
`HigherFirst` in order and call `card_digit` once.
From the arena cell layer it follows all six `stamp_ink` calls to
the canvas implementations, checking the sprite shape, `Hue` dispatch,
spawn stroke order and score path through `award_digits`.
The two `cell_anchor` callers must share the same `CellGeometry`
specialization for sprite centers and the score origin.

`closure` records parameter and capture local IDs from `CfgClosure`.
`capture` pairs each captured local with its `Op.Closure` creation operand.
`callback:l15#1` means local 15 is supplied by callback argument 1.
`outer-*` follows capture roots in the parent CFG. `failure` identifies
the error temporary and target of each `Fallible` failure edge. Its source
is the block's final operation, with all input operands conservatively
included. The audit does not simulate runtime closure invocations.

`origins18.tsv` is historical. From the matching pre-LinkRule source,
use `crosscheck.js` with the original flow and calls tables and a new
checked export to produce `traced.tsv`. Run `bun tools/ast/origins.js
<old-table-directory> traced.tsv tools/ast/origins18.tsv` to compare the
original `outside.tsv` to that trace. Host references start with the
old `flow.tsv` line number. The three columns distinguish reachable
callee bodies, the closure's parent and `std.json.decode` boundary use.
