// The Nexus Pulse's slot and commit, and its hand as a popup the player opens. For now a dealt Nexus power may
// be left unpicked (the owner, round 5: "Nexus Powers should be optional for now, it's easier for testing if I
// can just start a round"): nothing refuses for want of a pick, the commit included, and an optional popup must
// not nag like a forced screen. Committing asks once — docs/system-design/input.md: "the one action that must not
// fire by accident." — by Start making the cursor the rally point, and Enter placing it.

import { testBase } from "./starter-fixture.ts"
import { test } from "node:test"
import assert from "node:assert/strict"
import { buildLayout, cellForTile, escLabelSpan, escLabel } from "../src/build/layout.ts"
import { popupSpec } from "../src/build/popup.ts"
import { buildKeyboardCommand } from "../src/build/keyboard.ts"
import { MOUSE_LEFT, MOUSE_RIGHT, formatMouseEvent } from "../src/build/mouse.ts"
import { BuildSession } from "../src/view/build-session.ts"
import type { BuildCommand } from "../src/build/types.ts"
import { startPulse } from "../src/cli/starter.ts"
import { starterContext } from "../src/cli/starter.ts"
import { composeBuildFrame } from "../src/view/build.ts"
import { frameToText } from "../src/view/frame.ts"
import { ESC, buildSide, placed, screenText } from "./build-helpers.ts"
import type { BuildSide } from "./build-helpers.ts"


/** A click's raw bytes as a terminal sends them: the press, then the release — a button acts on the release. */
function clickBytes(button: number, column: number, row: number): string {
  const press = formatMouseEvent(button, column, row)
  return `${press}${press.slice(0, -1)}m`
}

/** A Build Phase with the shell's `startPulse`, so a commit starts a real Pulse. */
function session(): BuildSide {
  return buildSide({ startPulse })
}

test("a waiting Nexus power refuses nothing: the round starts without it, and nothing is taken", () => {
  // The draft once refused every edit until the pick was made, which was right for a forced full screen; then
  // only the commit (a dealt power could not be skipped). For now it refuses nothing at all.
  const { build } = session()
  build.dispatch({ kind: "arm", index: 0 })
  assert.equal(build.state.armed, 0, "arming was refused while a pick was waiting")
  build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  assert.equal(build.state.planned.length, 1, "placing was refused while a pick was waiting")
  build.dispatch({ kind: "move-cursor", dx: 4, dy: 0 })
  build.dispatch({ kind: "place" })
  build.dispatch({ kind: "remove" })
  assert.equal(build.state.planned.length, 1, "removing was refused while a pick was waiting")
  build.dispatch({ kind: "undo" })
  assert.equal(build.state.planned.length, 0, "undo was refused while a pick was waiting")

  // Start makes the cursor the rally point, and placing it starts the round without the power.
  build.dispatch({ kind: "open-battle-round" })
  assert.equal(build.state.popup, "rally-point")
  build.dispatch({ kind: "start-pulse" })
  assert.equal(build.state.committed, true)
  assert.ok(build.pulse !== null, "the round did not start")
  assert.equal(build.state.nexusPick, null, "a power was picked for the player")
  assert.equal(build.state.bonusAllotment, 0, "an unpicked power's credits were given")
})

test("moving the cursor is never refused while a pick is waiting", () => {
  const { build } = session()
  build.dispatch({ kind: "move-cursor", dx: 3, dy: 2 })
  assert.deepEqual(build.state.cursor, { x: 21, y: 15 })
  assert.doesNotMatch(build.state.status.text, /Pick a Nexus power first/)
})

test("nothing opens the Nexus Pulse popup but the player", () => {
  // Owner, 2026-09-26: never forced open the instant the Build Phase begins. Not at the start, not
  // after building, and not when the commit refuses for want of a pick — the refusal names the key.
  const { build, layout } = session()
  assert.equal(build.state.popup, null, "the Build Phase opened on the popup")
  build.dispatch({ kind: "arm", index: 0 })
  build.handleData("p", layout)
  assert.equal(build.state.popup, null, "something other than the player opened the popup")
  build.handleData("n", layout)
  assert.equal(build.state.popup, "nexus-powers")
})

test("the popup holds the keyboard until a pick or Esc: arrows work its list, and nothing reaches the build actions", () => {
  const { build, layout } = session()
  build.dispatch({ kind: "arm", index: 0 }) // arm a barracks
  build.handleData("n", layout)
  const cursor = build.state.cursor
  build.handleData(`${ESC}[B`, layout)
  assert.equal(build.state.popupHighlight, 1, "Down did not move the popup's own highlight")
  assert.deepEqual(build.state.cursor, cursor, "Down moved the battlefield cursor behind the popup")
  for (const key of ["u", "\t", "2"]) build.handleData(key, layout)
  // No digits in the hand (the owner, round 7): Up, Down and Enter choose.
  assert.equal(build.state.nexusPick, null, "a digit picked")
  build.handleData("\r", layout)
  assert.equal(build.state.nexusPick, 1)
  assert.equal(build.state.planned.length, 0)
  // The hand stays open on the pick, showing it (the owner, round 7); Enter again closes it, and leaves what was
  // behind it as it was.
  assert.equal(build.state.popup, "nexus-powers", "picking closed the hand")
  build.handleData("\r", layout)
  assert.equal(build.state.popup, null, "Enter on the kept power did not close the hand")
  assert.equal(build.state.armed, 0, "the pick disarmed what was armed behind the popup")
  // Esc closes it without a pick, and x closes it as Esc does.
  build.handleData("n", layout)
  build.handleData(ESC, layout)
  assert.equal(build.state.popup, null)
  assert.equal(build.state.armed, 0, "Esc closed the popup and disarmed in the same press")
  build.handleData("n", layout)
  build.handleData("x", layout)
  assert.equal(build.state.popup, null)
})

test("the hand picks by Up/Down and Enter, stays on the pick, and shows it as this round's power when reopened", () => {
  const { build, layout } = session()
  build.handleData("n", layout)
  build.handleData(`${ESC}[B`, layout)
  build.handleData(" ", layout)
  assert.equal(build.state.nexusPick, 1)
  assert.equal(build.state.popup, "nexus-powers")
  build.handleData("\r", layout)
  assert.equal(build.state.popup, null)
  const picked = build.round.nexusDraft[1]!.name
  build.handleData("n", layout)
  const text = frameToText(composeBuildFrame({ context: build.round, state: build.state, layout }, "monochrome"))
  // The hand in the panel: this round's power, Undo power under it; the box beside it says it was added.
  assert.match(text, /ROUND 1 POWER/)
  assert.match(text, /NEXUS/)
  assert.match(text, new RegExp(picked))
  assert.match(text, /\[u\] Undo power/)
  assert.match(text, /Added/)
  assert.match(text, /\[esc\]/)
  // Back closes it, as Enter does.
  build.handleData("x", layout)
  assert.equal(build.state.popup, null)
})

test("an open popup draws no placement ghost behind it, and refuses edits sent by a driver", () => {
  const context = testBase()
  const { build, layout } = session()
  build.dispatch({ kind: "arm", index: 2 })
  build.dispatch({ kind: "open-nexus-powers" })
  build.dispatch({ kind: "place" })
  assert.equal(build.state.planned.length, 0)
  assert.match(build.state.status.text, /Close the popup first/)
  const text = frameToText(composeBuildFrame({ context, state: build.state, layout }, "monochrome"))
  const cursorCell = cellForTile(layout, build.state.camera, build.state.cursor)
  const turretGlyph = text.split("\n")[cursorCell.y]?.[cursorCell.x]
  assert.notEqual(turretGlyph, "x", "an illegal-placement block was drawn behind the popup")
})

test("picking applies its own effect exactly once, and cannot be changed afterward", () => {
  const { build, layout } = session()
  const context = testBase()
  const chest = context.nexusDraft.findIndex((option) => option.name === "War Chest") // beside the dealt hand
  build.dispatch({ kind: "pick-nexus", index: chest }) // War Chest, +2000
  assert.equal(build.state.nexusPick, chest)
  assert.equal(build.state.bonusAllotment, context.nexusDraft[chest]!.bonusAllotment)
  // The owner's number (2026-09-28): enough to place buildings freely in a playtest.
  assert.equal(build.state.bonusAllotment, 2000)
  const text = frameToText(composeBuildFrame({ context, state: build.state, layout }, "monochrome"))
  assert.match(text, /units 5\/12 {2}\* 2100 /, "the top bar's credits, whole, with the War Chest")
  assert.match(build.state.status.text, /War Chest picked/)

  const after = build.state
  build.dispatch({ kind: "pick-nexus", index: chest === 0 ? 1 : 0 })
  assert.equal(build.state.nexusPick, after.nexusPick, "a second pick changed the first")
  assert.equal(build.state.bonusAllotment, after.bonusAllotment)
  assert.match(build.state.status.text, /Already picked/)
})

test("the budget on screen counts the picked power's share in what is left, and a power that gives none leaves it", () => {
  // The panel once read "130 of 100" — more left than there ever was; it now shows no maximum at all, only what is
  // left, with the map's resource symbol. War Chest adds 2000 to a 100-point allotment; a power that does
  // something else adds nothing.
  const context = testBase()
  const chest = context.nexusDraft.findIndex((option) => option.name === "War Chest")
  const { build, layout } = session()
  build.dispatch({ kind: "pick-nexus", index: chest })
  const text = frameToText(composeBuildFrame({ context: build.round, state: build.state, layout }, "monochrome"))
  assert.match(text, /\* 2100 /)
  assert.doesNotMatch(text, / of 2?1[03]0/)
  const other = session()
  other.build.dispatch({ kind: "pick-nexus", index: chest === 0 ? 1 : 0 })
  const plain = frameToText(composeBuildFrame({ context: other.build.round, state: other.build.state, layout: other.layout }, "monochrome"))
  assert.match(plain, /\* 100 /)
})

test("an out-of-range pick is ignored, not a crash and not a partial pick", () => {
  const { build } = session()
  const before = build.state
  build.dispatch({ kind: "pick-nexus", index: 99 })
  assert.deepEqual(build.state, before)
})

test("once picked, the build menu and every other command work exactly as they did before the draft existed", () => {
  const { build } = session()
  build.dispatch({ kind: "pick-nexus", index: 0 })
  build.dispatch({ kind: "arm", index: 0 })
  assert.equal(build.state.armed, 0)
  build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  assert.equal(build.state.planned.length, 1)
})

test("Start makes the cursor the rally point before a pick and after one", () => {
  const { build } = session()
  build.dispatch({ kind: "open-battle-round" })
  assert.equal(build.state.popup, "rally-point", "Start was refused for want of a pick")
  build.dispatch({ kind: "cancel" })

  build.dispatch({ kind: "pick-nexus", index: 0 })
  build.dispatch({ kind: "open-battle-round" })
  assert.equal(build.state.popup, "rally-point")
})

test("nothing but the rally point changes state while it is placed", () => {
  const { build } = session()
  build.dispatch({ kind: "pick-nexus", index: 0 })
  build.dispatch({ kind: "arm", index: 0 })
  build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  const beforeCommit = build.state
  build.dispatch({ kind: "open-battle-round" })

  for (const command of [
    { kind: "arm", index: 1 },
    { kind: "place" },
    { kind: "remove" },
    { kind: "undo" },
    { kind: "pick-nexus", index: 1 },
    { kind: "open-nexus-powers" },
  ] as const) {
    build.dispatch(command)
    assert.equal(build.state.popup, "rally-point", `${command.kind} stopped placing the rally point`)
    assert.deepEqual(build.state.planned, beforeCommit.planned, `${command.kind} changed the build actions`)
  }
  // Start again — the card's row, as `s` is — places it where it stands and starts the round.
  build.dispatch({ kind: "open-battle-round" })
  assert.equal(build.state.committed, true)
  assert.deepEqual(build.state.planned, beforeCommit.planned)
})

test("going back from the rally point (Esc) changes nothing", () => {
  const { build } = session()
  build.dispatch({ kind: "pick-nexus", index: 0 })
  build.dispatch({ kind: "arm", index: 0 })
  build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  const beforeCommit = build.state
  build.dispatch({ kind: "open-battle-round" })
  build.dispatch({ kind: "cancel" })

  assert.equal(build.state.popup, null)
  assert.equal(build.state.committed, false)
  assert.deepEqual(build.state.planned, beforeCommit.planned)
  assert.deepEqual([build.state.cursor, build.state.camera], [beforeCommit.cursor, beforeCommit.camera])

  // And building can continue exactly as if nothing happened.
  build.dispatch({ kind: "arm", index: 1 })
  assert.equal(build.state.armed, 1)
})

test("accepting the confirmation commits, and locks every state-changing command from then on", () => {
  const { build } = session()
  build.dispatch({ kind: "pick-nexus", index: 0 })
  build.dispatch({ kind: "arm", index: 0 })
  build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  build.dispatch({ kind: "open-battle-round" })
  build.dispatch({ kind: "start-pulse" })

  assert.equal(build.state.committed, true)
  assert.equal(build.state.popup, null)
  assert.match(build.state.status.text, /Build committed/)
  assert.match(build.state.status.text, /1 planned/)

  const committed = build.state
  for (const command of [
    { kind: "arm", index: 1 },
    { kind: "place" },
    { kind: "remove" },
    { kind: "undo" },
    { kind: "pick-nexus", index: 1 },
    { kind: "open-battle-round" },
    { kind: "start-pulse" },
  ] as const) {
    build.dispatch(command)
    assert.deepEqual(build.state.planned, committed.planned, `${command.kind} changed the build actions after commit`)
    assert.equal(build.state.committed, true, `${command.kind} un-committed the Build Phase`)
  }
})

test("starting the Pulse outside the Battle Round screen — a stray y — changes nothing", () => {
  const { build } = session()
  const before = build.state
  build.dispatch({ kind: "start-pulse" })
  assert.deepEqual(build.state, before)
})

test("keyboard: a digit means nothing in the hand or on the map; Enter picks the highlighted power, u gives it back", () => {
  const side = session()
  side.build.dispatch({ kind: "open-nexus-powers" })
  const popupContext = { itemCount: 3, armed: false, popup: "nexus-powers" as const, popupSpec: popupSpec(testBase(), side.build.state) }
  for (const digit of ["1", "2", "3", "4"]) assert.equal(buildKeyboardCommand(digit, popupContext), null, `${digit} picked`)
  assert.deepEqual(buildKeyboardCommand("\r", popupContext), { kind: "pick-nexus", index: 0 })
  assert.deepEqual(buildKeyboardCommand("u", popupContext), { kind: "undo" })

  // On the map a digit arms nothing: the build menu is walked with the arrows (the owner, 2026-12-18).
  const builtContext = { itemCount: 3, armed: false }
  assert.equal(buildKeyboardCommand("1", builtContext), null)
})

test("keyboard: n opens the Nexus Pulse popup, and means nothing while the rally point is placed", () => {
  const idle = { itemCount: 3, armed: false }
  assert.equal(buildKeyboardCommand("y", idle), null)
  assert.deepEqual(buildKeyboardCommand("n", idle), { kind: "open-nexus-powers" })
  assert.deepEqual(buildKeyboardCommand("p", idle), { kind: "open-battle-round" })
  assert.deepEqual(buildKeyboardCommand("n", { ...idle, popup: "nexus-powers" as const }), { kind: "cancel" })

  const placing = { itemCount: 3, armed: false, popup: "rally-point" as const }
  // `y`, the old confirmation's key, means nothing; `n` is not "keep building".
  assert.equal(buildKeyboardCommand("y", placing), null)
  assert.equal(buildKeyboardCommand("n", placing), null)
  // Enter, Space and `s` place it; Esc, `x` and Backspace go back; the arrows move it.
  for (const key of ["\r", " ", "s"]) assert.deepEqual(buildKeyboardCommand(key, placing), { kind: "place-rally-point" }, JSON.stringify(key))
  assert.deepEqual(buildKeyboardCommand("\u001b", placing), { kind: "cancel" })
  assert.deepEqual(buildKeyboardCommand("x", placing), { kind: "back" })
  assert.deepEqual(buildKeyboardCommand("\u007f", placing), { kind: "back" })
  assert.deepEqual(buildKeyboardCommand(`${ESC}[C`, placing), { kind: "move-cursor", dx: 1, dy: 0 })
})

/** The click bytes for the popup option whose command matches, or for the top bar's "close [esc]". */
function clickPopupBytes(side: BuildSide, match: (command: BuildCommand) => boolean): string {
  const popup = placed(side)
  const row = popup.rows.find((candidate) => candidate.spec.kind === "option" && match(candidate.spec.command))
  assert.ok(row !== undefined, "no such option in the popup")
  return clickBytes(MOUSE_LEFT, popup.textColumn + 2, row.row + 1)
}
function clickPopupCloseBytes(side: BuildSide): string {
  const hint = escLabelSpan(side.layout, escLabel(side.build.state))
  assert.equal(escLabel(side.build.state), "close [esc]")
  return clickBytes(MOUSE_LEFT, hint.from + 1, hint.row + 1)
}
/** The click bytes for the panel's button that starts with `label` — a quick action, or `[s] Start Battle` at its foot. */
function clickCardRowBytes(side: BuildSide, label: string): string {
  const { layout } = side
  const lines = screenText(side).split("\n")
  const row = lines.findIndex((line) => line.slice(layout.panelColumn, layout.panelColumn + layout.panelLimit).trimStart().startsWith(label))
  assert.ok(row > 0, `the panel has no ${label}`)
  const column = (lines[row] as string).indexOf(label, layout.panelColumn)
  return clickBytes(MOUSE_LEFT, column + 2, row + 1)
}

test("mouse: inside a popup a click picks or closes; outside it, a click closes it and moves the cursor there", () => {
  const side = session()
  side.build.handleData("n", side.layout)
  const popup = placed(side)
  // Any row of a power in the hand — its name or its description — picks it.
  const second = popup.rows.filter((row) => row.spec.kind === "option" && row.spec.command.kind === "pick-nexus" && row.spec.command.index === 1).at(-1)!
  side.build.handleData(clickBytes(MOUSE_LEFT, popup.textColumn + 6, second.row + 1), side.layout)
  assert.equal(side.build.state.nexusPick, 1)
  assert.equal(side.build.state.popup, "nexus-powers", "a pick keeps the hand open on it")
  // A click on the power kept closes it.
  const kept = placed(side).rows.find((row) => row.spec.kind === "option")!
  side.build.handleData(clickBytes(MOUSE_LEFT, placed(side).textColumn + 2, kept.row + 1), side.layout)
  assert.equal(side.build.state.popup, null, "a click on the kept power closes the hand")
  // The top bar's "close [esc]" closes it without a pick.
  side.build.handleData("n", side.layout)
  side.build.handleData(clickPopupCloseBytes(side), side.layout)
  assert.equal(side.build.state.popup, null)

  // A click outside it — here, on the battlefield — closes it and moves the cursor there, and does nothing more
  // (owner, 2026-09-27).
  side.build.handleData("n", side.layout)
  // The map's far corner, clear of the popup beside the cursor.
  const box = placed(side).box
  const corner = { x: side.layout.mapBox.right - 2, y: side.layout.mapBox.bottom - 1 }
  assert.ok(corner.x > box.right || corner.y > box.bottom, "the corner is under the popup")
  const tile = { x: side.build.state.camera.x + (corner.x - side.layout.origin.column), y: side.build.state.camera.y + (corner.y - side.layout.origin.row) }
  side.build.handleData(clickBytes(MOUSE_LEFT, corner.x + 1, corner.y + 1), side.layout)
  assert.equal(side.build.state.popup, null)
  assert.deepEqual(side.build.state.cursor, tile)
  assert.equal(side.build.state.planned.length, 0)

  // A right click closes it, as x does.
  side.build.handleData("n", side.layout)
  side.build.handleData(clickBytes(MOUSE_RIGHT, 10, 10), side.layout)
  assert.equal(side.build.state.popup, null)
})

test("a Nexus power is picked only in its own popup, or with none open: every other popup refuses a driver's pick", () => {
  for (const open of [["q"], ["d"], ["d", "e"], ["?"], ["q", "c"]]) {
    const side = session()
    for (const key of open) side.build.handleData(key, side.layout)
    const popup = side.build.state.popup
    assert.notEqual(popup, null)
    side.build.dispatch({ kind: "pick-nexus", index: 0 })
    assert.equal(side.build.state.nexusPick, null, `${open.join(" ")}: a pick went through with ${popup} open`)
    assert.equal(side.build.state.popup, popup)
    assert.equal(side.build.state.status.text, "Close the popup first: [esc].")
  }
  const bare = session()
  bare.build.dispatch({ kind: "pick-nexus", index: 0 })
  assert.equal(bare.build.state.nexusPick, 0)
})

test("while the rally point is placed, a click on the map moves it, the panel offers only Start round, and Back goes back", () => {
  const side = session()
  side.build.dispatch({ kind: "pick-nexus", index: 0 })
  const before = side.build.state
  side.build.handleData("s", side.layout)
  assert.equal(side.build.state.popup, "rally-point")
  const tile = { x: side.build.state.camera.x + 2, y: side.build.state.camera.y + 1 }
  const cell = cellForTile(side.layout, side.build.state.camera, tile)
  side.build.handleData(clickBytes(MOUSE_LEFT, cell.x + 1, cell.y + 1), side.layout)
  assert.equal(side.build.state.popup, "rally-point", "a click on the map stopped placing it")
  assert.deepEqual(side.build.state.cursor, tile)
  // Every other key waits while the rally point is placed, so the panel has nothing else to click.
  const { layout } = side
  const card = screenText(side).split("\n").map((row) => row.slice(layout.panelColumn, layout.panelColumn + layout.panelLimit).trim())
  assert.deepEqual(card.filter((row) => /^\[[A-Za-z]+\]/.test(row)), ["[s] Start round 1"])
  side.build.handleData(ESC, side.layout)
  assert.equal(side.build.state.popup, null)
  assert.equal(side.build.state.committed, false)
  assert.deepEqual([side.build.state.cursor, side.build.state.camera], [before.cursor, before.camera])
})

test("mouse: the rally point is placed and the round starts by a click on Start round, or a second click on its tile", () => {
  const yes = session()
  yes.build.dispatch({ kind: "pick-nexus", index: 0 })
  yes.build.handleData("p", yes.layout)
  yes.build.handleData(clickCardRowBytes(yes, "[s] Start round 1"), yes.layout)
  assert.equal(yes.build.state.committed, true)

  const again = session()
  again.build.dispatch({ kind: "pick-nexus", index: 0 })
  again.build.handleData("p", again.layout)
  again.build.handleData(clickTileBytes(again.layout, again.build, again.build.state.cursor), again.layout)
  assert.equal(again.build.state.committed, true)

  const outside = session()
  outside.build.dispatch({ kind: "pick-nexus", index: 0 })
  outside.build.handleData("p", outside.layout)
  outside.build.handleData(clickBytes(MOUSE_RIGHT, 10, 10), outside.layout)
  assert.equal(outside.build.state.popup, null, "a right click did not go back")
  assert.equal(outside.build.state.committed, false)
})

/** The raw bytes a left click on this tile sends, from the composer's own `cellForTile`. */
function clickTileBytes(
  layout: ReturnType<typeof buildLayout>,
  build: BuildSession,
  tile: { x: number; y: number },
): string {
  const cell = cellForTile(layout, build.state.camera, tile)
  return clickBytes(MOUSE_LEFT, cell.x + 1, cell.y + 1)
}

test("the same pick-build-commit script produces an identical state by hotkeys, by clicks, and from a driver script", () => {
  // An armed click scrolls inside the view's edge zones and an arrow scrolls at the margin: the
  // parity here is the build actions and the camera, so every tile clicked is clear of both, and neither scrolls.
  const byKeyboard = session()
  byKeyboard.build.handleData("n", byKeyboard.layout) // open the Nexus Powers
  byKeyboard.build.handleData("\r", byKeyboard.layout) // pick the first power, the hand staying open on it
  byKeyboard.build.handleData("\r", byKeyboard.layout) // and close it
  byKeyboard.build.dispatch({ kind: "arm", index: 0 }) // arm Barracks
  // Eight tiles east, clear of the scroll margin and of the click's edge zones.
  for (let step = 0; step < 8; step += 1) byKeyboard.build.handleData(`${ESC}[C`, byKeyboard.layout)
  const first = byKeyboard.build.state.cursor
  byKeyboard.build.handleData("\r", byKeyboard.layout)
  // Arming another moves the cursor to the nearest spot in the build range with room for it, and Enter places it there.
  byKeyboard.build.dispatch({ kind: "arm", index: 0 })
  const second = byKeyboard.build.state.cursor
  byKeyboard.build.handleData("\r", byKeyboard.layout)
  byKeyboard.build.handleData("p", byKeyboard.layout)
  byKeyboard.build.handleData("\r", byKeyboard.layout)

  const byMouse = session()
  // The Nexus powers open by their shortcut, which both players share; a pick is a click in the popup.
  byMouse.build.handleData("n", byMouse.layout)
  byMouse.build.handleData(clickPopupBytes(byMouse, (c) => c.kind === "pick-nexus" && c.index === 0), byMouse.layout)
  byMouse.build.handleData(clickPopupBytes(byMouse, (c) => c.kind === "cancel"), byMouse.layout)
  // Digits are the hotkey path both players share; the rest is clicks.
  byMouse.build.dispatch({ kind: "arm", index: 0 })
  // A click only arms the preview at a tile; a second click on that same tile places it.
  // Recomputed fresh each time, since the camera can move between clicks.
  const clickTile = (tile: { x: number; y: number }): void => {
    byMouse.build.handleData(clickTileBytes(byMouse.layout, byMouse.build, tile), byMouse.layout)
  }
  // The first click points at the tile, the second selects it: placed.
  clickTile(first)
  clickTile(first)
  byMouse.build.dispatch({ kind: "arm", index: 0 })
  // Arming already put the cursor where the keyboard placed the second, so one click there selects it.
  assert.deepEqual(byMouse.build.state.cursor, second)
  clickTile(second)
  byMouse.build.handleData("p", byMouse.layout)
  byMouse.build.handleData(clickCardRowBytes(byMouse, "[s] Start round 1"), byMouse.layout)

  const script: readonly BuildCommand[] = [
    { kind: "open-nexus-powers" },
    { kind: "pick-nexus", index: 0 },
    { kind: "cancel" },
    { kind: "arm", index: 0 },
    { kind: "move-cursor", dx: 8, dy: 0 },
    { kind: "place" },
    { kind: "arm", index: 0 },
    { kind: "place" },
    { kind: "open-battle-round" },
    { kind: "start-pulse" },
  ]
  const byDriver = session()
  byDriver.build.run(script)

  assert.equal(byKeyboard.build.state.committed, true, "the test did not actually reach committed")
  assert.equal(byKeyboard.build.state.planned.length, 2)
  assert.deepEqual(byMouse.build.state, byKeyboard.build.state)
  assert.deepEqual(byDriver.build.state, byKeyboard.build.state)
  const frame = (side: BuildSide): string =>
    frameToText(composeBuildFrame({ context: testBase(), state: side.build.state, layout: side.layout }, "monochrome"))
  assert.equal(frame(byMouse), frame(byKeyboard))
  assert.equal(frame(byDriver), frame(byKeyboard))

  // The commit starts a Battle Round, and whichever adapter started it, it is the same Pulse —
  // the battle engine's own two hashes, the ending's regroup, and what each of them shows at the same instant.
  const pulseOf = (side: BuildSide) => {
    assert.ok(side.build.pulse !== null, "the commit did not start a Pulse")
    return side.build.pulse.resolved
  }
  for (const side of [byKeyboard, byMouse, byDriver]) side.build.advance(0)
  for (const other of [byMouse, byDriver]) {
    assert.equal(pulseOf(other).timeline.stateHash, pulseOf(byKeyboard).timeline.stateHash)
    assert.equal(pulseOf(other).timeline.eventsHash, pulseOf(byKeyboard).timeline.eventsHash)
    assert.deepEqual(pulseOf(other).regroup.paths, pulseOf(byKeyboard).regroup.paths)
    assert.deepEqual(other.build.pulseFrame()?.sample.state, byKeyboard.build.pulseFrame()?.sample.state)
  }
})
