#!/usr/bin/env bash
set -euo pipefail

tools=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d "${STELLAR_TMPDIR:-${TMPDIR:-/tmp}}/stellar-timing.XXXXXX")
cd "$work"
printf 'Timing work directory: %s\n' "$work"
release=https://github.com/atari800/atari800/releases/download/ATARI800_5_2_0/atari800-5.2.0-src.tgz
curl -fsSL "$release" -o atari800.tgz
printf '%s  atari800.tgz\n' 3874d02b89d83c8089f75391a4c91ecb4e94001da2020c2617be088eba1f461f |
	shasum -a 256 -c
tar xzf atari800.tgz
curl -fsSL https://www.atarimagazines.com/software/83-02/STELLAR.BAS -o STELLAR.BAS
printf '%s  STELLAR.BAS\n' 5987b327eaa883571f438be95e19e5949852bb9f32666df8e4d2fc7a96e6845c |
	shasum -a 256 -c
printf 'Atari800 timing harness\nSOUND_ENABLED=0\n' > atari800.cfg

cd atari800-5.2.0
bun - <<'JS'
const basic = await Bun.file("src/roms/altirra_basic.c").text()
const rom = Buffer.from([...basic.matchAll(/0x([0-9a-f]{2})\b/g)].map(m => parseInt(m[1], 16)))
// emuos/src_basic/exec.s: the statement token in A and offset saved in
// $92, just before TAX and JSR dispatch. The ROM is mapped at $A000.
const pattern = Buffer.from("b18a8593c8b18ac88492aa20", "hex")
const start = rom.indexOf(pattern)
if (start < 0 || rom.indexOf(pattern, start + 1) !== -1)
	throw Error("Cannot identify the BASIC statement dispatch")
const pc = (0xa000 + start + 10).toString(16)
const cpuPath = "src/cpu.c"
const cpu = await Bun.file(cpuPath).text()
const loop = "\twhile (ANTIC_xpos < ANTIC_xpos_limit) {"
if (cpu.split(loop).length !== 2)
	throw Error("Cannot identify the Atari800 CPU loop")
await Bun.write(cpuPath, cpu.replace(loop, `${loop}
		extern void stellar_trace(void);
		if (GET_PC() == 0x${pc})
			stellar_trace();`))
const header = "src/libatari800/init.h"
const init = await Bun.file(header).text()
await Bun.write(header, init.replace("int LIBATARI800_Initialise(void);",
	"int LIBATARI800_ReadConfig(char *option, char *parameters);\nint LIBATARI800_Initialise(void);"))
JS
# Use the cycle-exact ANTIC implementation also used by the standard build.
# The libatari800 configure branch does not itself emit this define.
CPPFLAGS=-DNEW_CYCLE_EXACT ./configure --target=libatari800 > ../configure.log 2>&1
make -C src -j "${JOBS:-4}" libatari800.a > ../make.log 2>&1
"${CC:-cc}" -O2 -Isrc "$tools/trace.c" src/libatari800.a -lm -o ../trace

cd "$work"
trace() {
	local name=$1
	shift
	./trace "$@" STELLAR.BAS | awk '/^frame,scanline,cycle,/{csv=1} csv' > "$name.csv"
}
trace idle START IDLE 1700
trace left START LEFT 1700
trace right START RIGHT 1700
trace fire START FIRE 5300
trace aim START AIM 14000
trace edge START EDGE 90000
trace instructions INSTRUCTIONS IDLE 900
trace timeout TIMEOUT IDLE 3400
printf 'Traces: %s/*.csv\n' "$work"
bun "$tools/summarize.js" "$work"
