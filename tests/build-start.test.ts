// `[s] Start Battle` and the rally point it hands the keyboard to (as the owner shaped them over his playtests): a
// quick action on every ground card and the last row but one of every popup beside the cursor, pressed by `s`, by
// Select on its row or by a click; it makes the cursor the rally point, and Enter, Space, `s`, the card's Start row or
// a second click on its tile place it and start the round, while Esc, `x` and Backspace go back. Driven through the
// real session with the shell's `startPulse`, so "starts the Pulse" means a Pulse on screen.

import { test } from "node:test"
import assert from "node:assert/strict"
import { RALLY_POINT_LINE } from "../src/build/help.ts"
import { cellForTile } from "../src/build/layout.ts"
import { cellAt } from "../src/view/frame.ts"
import { BACKSPACE, ESC, noticeText } from "./build-helpers.ts"
import { MINIMUM, click, frameOf, newSession, screenText, warChest } from "./pulse-helpers.ts"

type Session = ReturnType<typeof newSession>

/** A session with a Nexus power picked (the War Chest). */
function ready(size = MINIMUM): Session {
  const session = newSession(size)
  session.build.dispatch({ kind: "pick-nexus", index: warChest(session.build.round) ?? 0 })
  return session
}

/** The frame row the card's `[s] Start Battle` is on, or -1. */
function startRow(session: Session): number {
  const { layout } = session
  return screenText(session)
    .split("\n")
    .findIndex((row) => row.slice(layout.panelColumn, layout.panelColumn + layout.panelLimit).startsWith("[s] Start Battle"))
}

/** Makes the cursor the rally point the quickest way: `s`. */
function placing(session: Session): Session {
  session.build.handleData("s", session.layout)
  assert.equal(session.build.state.popup, "rally-point")
  return session
}

test("Start Battle is on every ground card and at the foot of every popup beside the cursor, and never dim", () => {
  // The owner, round 5: "Nexus Powers should be optional for now, it's easier for testing if I can just start
  // a round." A power still waiting holds nothing back.
  const waiting = newSession()
  const row = startRow(waiting)
  assert.ok(row > 0, "the ground card has no Start Battle")
  assert.notEqual(cellAt(frameOf(waiting), waiting.layout.panelColumn + 4, row).style.dim, true, "the row looks refused with a pick waiting")
  for (const popup of ["n", "b"]) {
    const side = ready()
    side.build.handleData(popup, side.layout)
    assert.match(screenText(side), /\[s\] Start Battle[^]*\[x\] Close/, `${popup}'s popup does not end with Start Battle, then Close`)
  }
})

test("s, p, a click on the card's row and the popups' Start row all make the cursor the rally point, with a pick waiting or made", () => {
  const presses: readonly (readonly [string, (session: Session) => void])[] = [
    ["s", (session) => session.build.handleData("s", session.layout)],
    ["p", (session) => session.build.handleData("p", session.layout)],
    ["a click on the card's row", (session) => click(session, session.layout.panelColumn + 3, startRow(session))],
    ["a click at the row's far end", (session) => click(session, session.layout.panelColumn + session.layout.panelLimit - 1, startRow(session))],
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

test("a click on the map points the rally point there, a second click on it starts; so does a click on the card's Start row", () => {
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
  click(byRow, byRow.layout.panelColumn + 3, startRow(byRow))
  assert.equal(byRow.build.state.committed, true)
  assert.ok(byRow.build.pulse !== null)
})

test("s is still Settings inside the game menu, and pressing Start during a Pulse only says it is committed", () => {
  const menu = ready()
  menu.build.handleData(ESC, menu.layout) // at rest, Esc opens the game menu
  assert.equal(menu.build.state.popup, "game-menu")
  menu.build.handleData("s", menu.layout)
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
  session.build.handleData("1", session.layout) // arm the Barracks: its card takes the panel
  assert.match(screenText(session), /home to it after\./, "the card has no room for what the building does")
})
