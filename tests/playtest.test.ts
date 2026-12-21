// The scripted playtest (`scripts/playtest.mjs`): readable key names become the exact bytes a
// terminal sends, each goes through the real adapters on its own, and every step's frame is kept.
// No Chromium here — the pictures are the script's business; what is tested is that a script does
// what it says.

import { testBase } from "./starter-fixture.ts"
import { STARTER_LEVEL } from "../src/cli/starter.ts"
import { test } from "node:test"
import assert from "node:assert/strict"
import { parseKeyScript } from "../src/playtest/keys.ts"
import { runBuildPlaytest } from "../src/playtest/build.ts"
import { frameToText } from "../src/view/frame.ts"
import { ESC } from "./build-helpers.ts"
import { DEFENCE_KEYS, testLevel } from "./pulse-helpers.ts"


test("key names map to the bytes a real terminal sends", () => {
  const steps = parseKeyScript("Up S-Left M-Right Tab Esc Enter Space Bksp PgDn q 1")
  assert.deepEqual(
    steps.map((step) => (step.kind === "key" ? step.bytes : null)),
    [`${ESC}[A`, `${ESC}[1;2D`, `${ESC}${ESC}[C`, "\t", ESC, "\r", " ", "\u007f", `${ESC}[6~`, "q", "1"],
  )
})

test("a repeat, a comment and a mouse click parse into separate steps", () => {
  const steps = parseKeyScript("Down*3  # three times\nclick:20,13 rclick@4,5")
  assert.equal(steps.length, 5)
  assert.deepEqual(steps[3], { kind: "mouse", label: "click:20,13", button: 0, target: { kind: "tile", tile: { x: 20, y: 13 } } })
  assert.deepEqual(steps[4], { kind: "mouse", label: "rclick@4,5", button: 2, target: { kind: "cell", column: 4, row: 5 } })
})

/** The Build Phase tests' base (a Barracks standing beside the Nexus, a menu of four: tests/starter-fixture.ts), played
 *  as the starter map's Skirmish. */
const BASE = { context: testBase(), play: STARTER_LEVEL.play }

test("an unknown key name fails loudly instead of becoming some other key", () => {
  assert.throws(() => parseKeyScript("Down Dwn"), /unknown key "Dwn"/)
})

test("Select four times builds a building — the actions on Build, the build menu, the first building armed, placed — and a fifth goes to the actions again", () => {
  const run = runBuildPlaytest({ ...BASE, scenes: false, steps: parseKeyScript("Enter*5") })
  assert.equal(run.frames.length, 6, "the opening screen plus one frame per key")
  const states = run.frames.map((frame) => frame.state)
  // Enter on open ground gives the panel's actions the keyboard on Build; Enter on Build opens the build menu; Enter in
  // it arms its highlighted building (the first); Enter on the map places what is armed, and the cursor moves beside it,
  // where the next would go (the owner, 2026-12-20), so Enter again goes to the actions.
  assert.deepEqual(
    states.map((state) => state.popup ?? (state.armed === null ? "map" : "placing")),
    ["map", "actions", "build", "placing", "map", "actions"],
  )
  assert.deepEqual(
    states.map((state) => state.planned.length),
    [0, 0, 0, 0, 1, 1],
  )
  assert.match(frameToText(run.frames[4]!.frame), /Barracks placed \(credits: 60\) - \[u\] undo/)
  assert.match(frameToText(run.frames[5]!.frame), /\* 60\b/u)
  assert.equal(run.ended, null)
})

test("a click on a tile goes through the mouse adapter at wherever that tile is drawn", () => {
  // Pick a Nexus power (which closes its popup), arm Barracks by its digit, then click the same tile twice: the first click moves the cursor
  // there, the second places — south of the standing Barracks, inside the build range. The first power dealt gives
  // no credits (only War Chest does): 100 less the Barracks's 40.
  const run = runBuildPlaytest({ ...BASE, scenes: false, steps: parseKeyScript("n Enter build:1 click:26,13 click:26,13") })
  const last = run.frames[run.frames.length - 1]!
  assert.equal(last.state.planned.length, 1)
  assert.match(frameToText(last.frame), /Barracks placed \(credits: 60\)/)
  assert.match(last.bytes, /^\u001b\[<0;\d+;\d+M\u001b\[<0;\d+;\d+m$/u, "a press and then a release")
})

test("leaving the screen stops the script and says how many steps were not run", () => {
  // q asks "Exit the game?" first; its own q is what leaves.
  const run = runBuildPlaytest({ scenes: false, steps: parseKeyScript("Tab q q Down Down") })
  assert.deepEqual(run.ended, { by: "quit", atStep: 3, skipped: 2 })
  assert.equal(run.frames.length, 4)
})

test("a terminal below the 80x24 floor is refused rather than played", () => {
  assert.throws(() => runBuildPlaytest({ steps: [], columns: 79, rows: 24 }), /below/)
})

test("wait is a step where nothing is pressed and time passes: a second by default, or the milliseconds given", () => {
  const steps = parseKeyScript("wait wait~4000 Wait~250*2 Down")
  assert.deepEqual(
    steps.map((step) => [step.kind, step.label, step.afterMs]),
    [
      ["wait", "wait", undefined],
      ["wait", "wait~4000", 4000],
      ["wait", "Wait~250", 250],
      ["wait", "Wait~250", 250],
      ["key", "Down", undefined],
    ],
  )
})

test("a scripted playtest plays a Battle Round on the script's own clock and shows every phase of its ending", () => {
  // A Nexus power, two Turrets and a Hatchery, the commit and its confirmation; then the script lets it play.
  const buildActions = `${DEFENCE_KEYS} s s`
  // Quarter-second frames, so the half-second cease fire is never stepped over.
  // Next round on manual, so the ending's last phase, the result, stays to be seen (the default goes straight on).
  const run = runBuildPlaytest({ scenes: false, experiments: { nextRound: "key" }, at: { kind: "level", level: testLevel(), round: 1 }, steps: parseKeyScript(`${buildActions} wait~250*104`) })
  const texts = run.frames.map((frame) => frameToText(frame.frame))
  const started = texts.findIndex((text) => text.includes("battle round"))
  assert.ok(started > 0, "the script never reached the Pulse")
  // The frame right after the second `s` is the Pulse's own first moment, already looking at the Nexus. (The clock is
  // how long the test battle runs with these build actions: 17 seconds, its raid beaten by the Turrets and the squads.)
  assert.match(texts[started]!, /^\| BATTLE ROUND 1 +0:17 /m)
  // Centred on the Nexus's own tile (the position readout that once said so is gone).
  const first = run.frames[started]!.state
  assert.deepEqual(first.cursor, { x: 18, y: 10 })
  assert.equal(first.camera.y, first.cursor.y - Math.floor((first.viewport.height - 1) / 2))
  const seen = [/^\| BATTLE ROUND /m, /The battle is about to end\./, /^\| CEASE FIRE /m, /^\| VICTORY /m].map((phase) =>
    texts.findIndex((text) => phase.test(text)),
  )
  assert.ok(seen.every((index) => index >= 0), `a phase never appeared: ${JSON.stringify(seen)}`)
  assert.deepEqual([...seen].sort((a, b) => a - b), seen, "the phases did not come in order")
})
