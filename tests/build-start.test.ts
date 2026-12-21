// `[s] Start Battle` and the rally point it hands the keyboard to (as the owner shaped them over his playtests): the
// button at the foot of the info panel, always there (the owner, 2026-12-14: "it needs to be in the screen all the
// time"), and the game menu's first row, so Esc, Enter starts a round from the keyboard; no other popup has it. Pressed
// by `s`, by a click on the button or by Select on the menu row, it makes the cursor the rally point, and Enter, Space,
// `s`, the button or a second click on its tile place it and start the round, while Esc, `x` and Backspace go back.
// Driven through the real session with the shell's `startPulse`, so "starts the Pulse" means a Pulse on screen.

import { test } from "node:test"
import assert from "node:assert/strict"
import { RALLY_POINT_LINE } from "../src/build/help.ts"
import { cellForTile } from "../src/build/layout.ts"
import { cellAt } from "../src/view/frame.ts"
import { BACKSPACE, ENTER, ESC, compose, noticeText } from "./build-helpers.ts"
import { MINIMUM, click, frameOf, newSession, screenText, warChest } from "./pulse-helpers.ts"

type Session = ReturnType<typeof newSession>

/** A session with a Nexus power picked (the War Chest). */
function ready(size = MINIMUM): Session {
  const session = newSession(size)
  session.build.dispatch({ kind: "pick-nexus", index: warChest(session.build.round) ?? 0 })
  return session
}

/** The frame row the panel's `[s] Start Battle` is on, or -1. */
function startRow(session: Session): number {
  const { layout } = session
  return screenText(session)
    .split("\n")
    .findIndex((row) => row.slice(layout.panelColumn, layout.panelColumn + layout.panelLimit).trim() === "[s] Start Battle")
}

/** Makes the cursor the rally point the quickest way: `s`. */
function placing(session: Session): Session {
  session.build.handleData("s", session.layout)
  assert.equal(session.build.state.popup, "rally-point")
  return session
}

test("Start Battle is the first of the main actions at the top of the panel, over every card and every part of the panel, never dim; no popup has it, the game menu neither", () => {
  // The owner, round 5: "Nexus Powers should be optional for now, it's easier for testing if I can just start
  // a round." A power still waiting holds nothing back.
  const waiting = newSession()
  const row = startRow(waiting)
  assert.equal(row, waiting.layout.panelRow, "Start Battle is not the panel's first row")
  const label = (screenText(waiting).split("\n")[row] ?? "").indexOf("[S]")
  assert.notEqual(cellAt(frameOf(waiting), label + 4, row).style.dim, true, "the button looks refused with a pick waiting")
  for (const popup of ["n", "b", ESC]) {
    const side = ready()
    side.build.handleData(popup, side.layout)
    // The main actions stay over the build menu and the hand (the owner, round 8: "the top side of the left menu will be
    // the main actions").
    assert.equal(startRow(side), side.layout.panelRow, `${JSON.stringify(popup)}: Start Battle went away over it`)
    const inPopup = screenText(side).split("\n").filter((line) => line.slice(side.layout.panelColumn + side.layout.panelLimit).includes("Start Battle"))
    assert.equal(inPopup.length, 0, `${JSON.stringify(popup)}: Start Battle in the popup`)
    assert.doesNotMatch(screenText(side), /Close/, `${JSON.stringify(popup)}: a Close row`)
  }
  // Held down, the button is drawn pressed.
  const held = ready()
  const at = (screenText(held).split("\n")[startRow(held)] ?? "").indexOf("[S]")
  const up = cellAt(frameOf(held), at + 4, startRow(held)).style
  held.build.handleData(`\u001b[<0;${at + 5};${startRow(held) + 1}M`, held.layout)
  const pressed = held.build.pressedLook(undefined)
  assert.deepEqual(pressed?.command, { kind: "open-battle-round" }, "a mouse button held on it does not press it")
  const down = compose(held, { pressed: { command: pressed.command, label: pressed.label } })
  assert.notDeepEqual(cellAt(down, at + 4, startRow(held)).style, up, "a mouse button held on it does not look pressed")
})

test("s, p, Enter on the map then Up, Up to Start and Enter, and a click on the button all make the cursor the rally point, with a pick waiting or made", () => {
  const presses: readonly (readonly [string, (session: Session) => void])[] = [
    ["s", (session) => session.build.handleData("s", session.layout)],
    ["p", (session) => session.build.handleData("p", session.layout)],
    ["a click on the button's label", (session) => click(session, session.layout.panelColumn + Math.floor(session.layout.panelLimit / 2), startRow(session))],
    ["a click at the button's far end", (session) => click(session, session.layout.panelColumn + session.layout.panelLimit - 1, startRow(session))],
    ["Enter, Up, Up, Enter: up from Build to Start", (session) => [ENTER, "\u001b[A", "\u001b[A", ENTER].forEach((key) => session.build.handleData(key, session.layout))],
    ["s in the Nexus popup", (session) => ["n", "s"].forEach((key) => session.build.handleData(key, session.layout))],
    ["s in the build popup", (session) => ["b", "s"].forEach((key) => session.build.handleData(key, session.layout))],
  ]
  for (const make of [ready, () => newSession()]) {
    for (const [name, press] of presses) {
      const session = make()
      press(session)
      assert.equal(session.build.state.popup, "rally-point", `${name} did not make the cursor the rally point`)
    }
  }
})

test("Esc while the rally point is placed goes back to the map at rest, the cursor where it was", () => {
  const session = ready()
  const was = session.build.state.cursor
  placing(session)
  session.build.handleData(ESC, session.layout)
  assert.equal(session.build.state.popup, null)
  assert.deepEqual(session.build.state.cursor, was)
})

test("while the rally point is placed the notice says its two actions, and stays", () => {
  const session = placing(ready())
  assert.equal(noticeText(session), RALLY_POINT_LINE)
  assert.equal(RALLY_POINT_LINE, "[arrows] Set Rally Point. [enter] Start battle.")
  assert.match(screenText(session), /back \[esc\]/)
})

test("Enter, Space and s place the rally point and start the Pulse; Esc, x and Backspace go back with nothing changed; y and n do nothing", () => {
  for (const key of ["\r", " ", "s"]) {
    const session = placing(ready())
    session.build.handleData(key, session.layout)
    assert.equal(session.build.state.committed, true, `${JSON.stringify(key)} did not start the Pulse`)
    assert.ok(session.build.pulse !== null, `${JSON.stringify(key)} committed but no Pulse is playing`)
  }
  for (const key of [ESC, "x", BACKSPACE]) {
    const session = ready()
    const before = session.build.state
    placing(session)
    session.build.handleData("\u001b[C", session.layout) // moved, then given up
    session.build.handleData(key, session.layout)
    assert.equal(session.build.state.committed, false, `${JSON.stringify(key)} started the Pulse`)
    assert.equal(session.build.state.popup, null, `${JSON.stringify(key)} left the rally point being placed`)
    assert.equal(session.build.pulse, null)
    const { cursor, camera, planned, rallyPoint } = session.build.state
    assert.deepEqual({ cursor, camera, planned, rallyPoint }, { cursor: before.cursor, camera: before.camera, planned: before.planned, rallyPoint: before.rallyPoint }, `${JSON.stringify(key)} changed the Build Phase`)
  }
  for (const key of ["y", "n"]) {
    const stays = placing(ready())
    stays.build.handleData(key, stays.layout)
    assert.equal(stays.build.state.popup, "rally-point", `${key} stopped placing the rally point, or opened a popup over it`)
    assert.equal(stays.build.state.committed, false)
  }
})

test("a click on the map points the rally point there, a second click on it starts; so does a click on Start Battle", () => {
  const moved = placing(ready())
  const was = moved.build.state.cursor
  const tile = { x: was.x + 2, y: was.y + 1 }
  const cell = cellForTile(moved.layout, moved.build.state.camera, tile)
  click(moved, cell.x, cell.y)
  assert.equal(moved.build.state.committed, false)
  assert.equal(moved.build.state.popup, "rally-point")
  assert.deepEqual(moved.build.state.cursor, tile, "the first click did not point the rally point at its tile")
  click(moved, cell.x, cell.y)
  assert.equal(moved.build.state.committed, true, "a second click on the pointed tile did not start")
  assert.ok(moved.build.pulse !== null)

  const byRow = placing(ready())
  click(byRow, byRow.layout.panelColumn + Math.floor(byRow.layout.panelLimit / 2), startRow(byRow))
  assert.equal(byRow.build.state.committed, true)
  assert.ok(byRow.build.pulse !== null)
})

test("in the game menu s does nothing and o is Settings, and pressing Start during a Pulse only says it is committed", () => {
  const menu = ready()
  menu.build.handleData(ESC, menu.layout) // at rest, Esc opens the game menu
  assert.equal(menu.build.state.popup, "game-menu")
  assert.equal(menu.build.state.popupHighlight, 0, "the game menu does not open on Settings")
  menu.build.handleData("s", menu.layout)
  assert.equal(menu.build.state.popup, "game-menu", "s left the game menu: Start is not in it")
  menu.build.handleData("o", menu.layout)
  assert.equal(menu.build.state.popup, "settings")

  const playing = placing(ready())
  playing.build.handleData("s", playing.layout)
  assert.ok(playing.build.pulse !== null)
  playing.build.handleData("s", playing.layout)
  assert.equal(playing.build.state.popup, null)
  assert.match(playing.build.state.status.text, /locked in/)
})

test("at the floor the armed building's card has room for what it does", () => {
  const session = ready()
  session.build.dispatch({ kind: "arm", index: 0 }) // arm the Barracks: its card takes the panel
  assert.match(screenText(session), /home to it after\./, "the card has no room for what the building does")
})
