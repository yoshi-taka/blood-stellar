import { join } from "node:path"

const directory = process.argv[2]
if (!directory) throw Error("Usage: bun summarize.js <timing work directory>")

const cyclesPerFrame = 262 * 114
function elapsed(start, end) {
	return (end.clock - start.clock) / cyclesPerFrame
}

function describe(label, samples) {
	if (!samples.length) {
		console.log(`${label}: no observations`)
		return
	}
	const sorted = [...samples].sort((a, b) => a - b)
	const middle = (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
	const compact = [sorted[0], middle, sorted.at(-1)].map(x => x.toFixed(2))
	console.log(`${label}: ${compact.join(" / ")} frames (min / median / max, n=${samples.length})`)
}

function firstStatement(event, line) {
	return event.line === line && event.offset === 5
}

function between(events, start, end) {
	const samples = []
	let from
	for (const event of events) {
		if (from && end(event)) {
			samples.push(elapsed(from, event))
			from = undefined
		}
		if (start(event)) from = event
	}
	return samples
}

const dataset = {}
for (const name of ["idle", "left", "right", "fire", "aim", "edge", "instructions", "timeout"]) {
	const text = await Bun.file(join(directory, `${name}.csv`)).text()
	dataset[name] = text.split("\n").filter(line => /^\d+,/.test(line)).map(row => {
		const [frame, scanline, cycle, line, offset, token, gun, x, y, shots, hits, humans] =
			row.split(",").map(Number)
		return { clock: (frame * 262 + scanline) * 114 + cycle,
			line, offset, token, gun, x, y, shots, hits, humans }
	})
	if (!dataset[name].length) throw Error(`No BASIC statements in ${name}.csv`)
}

function span(events, label, start, end) {
	describe(label, between(events, e => firstStatement(e, start), e => firstStatement(e, end)))
}

for (const name of ["idle", "left", "right"]) {
	const same = []
	const moved = []
	let row
	let gunAtDraw
	let interrupted = false
	for (const event of dataset[name]) {
		if (firstStatement(event, 180)) {
			if (row && gunAtDraw !== undefined && !interrupted && event.y === row.y + 1) {
				const bucket = gunAtDraw === row.gun ? same : moved
				bucket.push(elapsed(row, event))
			}
			row = event
			gunAtDraw = undefined
			interrupted = false
		}
		if (firstStatement(event, 190)) gunAtDraw = event.gun
		if ([250, 450, 800].includes(event.line)) interrupted = true
	}
	describe(`${name}: row cadence with gun stationary (180→180)`, same)
	if (name !== "idle") describe(`${name}: row cadence with gun moved (180→180)`, moved)
}

const shots = [...dataset.fire, ...dataset.aim, ...dataset.edge]
const miss = []
const hit = new Map()
const beam = []
const missRecovery = []
const normalHitRecovery = []
let lastShot
let beamRow
let lastMiss
let lastHit
for (const event of shots) {
	if (firstStatement(event, 1)) {
		lastShot = beamRow = lastMiss = lastHit = undefined
	}
	if (firstStatement(event, 250)) {
		lastShot = event
		beamRow = undefined
	}
	if (lastShot && firstStatement(event, 24)) {
		if (beamRow) beam.push(elapsed(beamRow, event))
		beamRow = event
	}
	if (lastShot && firstStatement(event, 282)) {
		miss.push(elapsed(lastShot, event))
		lastMiss = lastShot
		lastShot = undefined
	}
	if (lastShot && firstStatement(event, 400)) {
		const durations = hit.get(event.y) ?? []
		durations.push(elapsed(lastShot, event))
		hit.set(event.y, durations)
		lastHit = event
		lastShot = undefined
	}
	if (firstStatement(event, 600) || firstStatement(event, 800)) {
		lastShot = lastMiss = lastHit = undefined
	}
	if (firstStatement(event, 183)) {
		if (lastMiss) missRecovery.push(elapsed(lastMiss, event))
		if (lastHit) normalHitRecovery.push(elapsed(lastHit, event))
		lastMiss = lastHit = undefined
	}
}
describe("Beam row cadence (24→24, same shot)", beam)
describe("Miss, shot entry to final cleanup (250→282)", miss)
describe("Miss, shot entry to next input sample (250→183)", missRecovery)
for (const [row, samples] of [...hit].sort(([a], [b]) => a - b))
	describe(`Hit at row ${row}, shot entry to hit handler (250→400)`, samples)
describe("Ordinary hit, hit handler to next input sample (400→183)", normalHitRecovery)

const idle = dataset.idle
span(dataset.aim, "Hit colour flash (404→405)", 404, 405)
span(dataset.aim, "Hit explosion (405→406)", 405, 406)
const drop = idle.filter(e => firstStatement(e, 460))
const dropSteps = []
for (let i = 1; i < drop.length; ++i) {
	if (drop[i].y === drop[i - 1].y - 1)
		dropSteps.push(elapsed(drop[i - 1], drop[i]))
}
describe("Breach drop row cadence (460→460)", dropSteps)
span(idle, "Breach drop to human loss (450→506)", 450, 506)
span(idle, "Breach loss sound loop (508→510)", 508, 510)
const gameOver = idle.findIndex(e => firstStatement(e, 800))
describe("Breach, nonfinal: next input sample (450→183)",
	between(gameOver < 0 ? idle : idle.slice(0, gameOver),
		e => firstStatement(e, 450), e => firstStatement(e, 183)))
span(idle, "Game over entry to replay prompt loop (800→820)", 800, 820)
span(idle, "Game over fade (816→818)", 816, 818)
span(dataset.aim, "Wave clear tune aggregate (900→910)", 900, 910)
span(dataset.aim, "Wave clear extra-human effect (637→638)", 637, 638)
span(dataset.aim, "Wave clear to next wave setup (600→2010)", 600, 2010)
span(dataset.aim, "Wave clear to next input sample (600→183)", 600, 183)
span(idle, "First title screen setup (2000→2005)", 2000, 2005)
span(idle, "START path: intro sweep (1000→1010)", 1000, 1010)
span(idle, "START path: accepted to first input sample (2008→183)", 2008, 183)
span(idle, "Board setup to first input sample (2010→183)", 2010, 183)
span(dataset.instructions, "FIRE path: directions draw (700→760)", 700, 760)
span(dataset.instructions, "FIRE path: accepted to first input sample (761→183)", 761, 183)
span(dataset.timeout, "Untouched title loop until auto-start (2005→2008)", 2005, 2008)
span(dataset.timeout, "Untouched title loop until first input sample (2005→183)", 2005, 183)
