// The info panel on open ground and the build menu in it (docs/system-design/ui-patterns.md, "The build menu"; the
// owner, 2026-12-18 and 2026-12-19). On open ground the panel is its default view — the phase and the round, `[enter]
// Build`, the ground's card, Start Battle; Enter gives the build menu the keyboard on the building armed last, under the
// heading "Select Building", each building its name and cost and its subtitle indented under them, no Start Battle;
// the map shows the highlighted building's grey ghost and no cursor; Up, Down and Enter arm one; everything going back
// goes back to the map. Driven through raw bytes into the real adapters.

import { test } from "node:test"
import assert from "node:assert/strict"
import { LIST_SUBTITLE_INDENT, buildListPlacement } from "../src/build/build-list.ts"
import { cardText } from "../src/build/card.ts"
import { OUTSIDE_BASE, choosingGhost } from "../src/build/state.ts"
import { cellForTile } from "../src/build/layout.ts"
import { BuildAnimation } from "../src/view/build-live.ts"
import { TUNING } from "../src/build/tuning.ts"
import { cellAt } from "../src/view/frame.ts"
import { LIST_HEADING, PHASE_HEADING } from "../src/view/build-list.ts"
import { DOWN, ENTER, ESC, MAXIMUM, OPEN_GROUND, UP, buildSide, clickPanelRow, compose, keys, noticeText, panelLines } from "./build-helpers.ts"
import type { Side } from "./build-helpers.ts"

/** Open ground far outside the starter base. */
const FAR: Readonly<{ x: number; y: number }> = { x: 60, y: 24 }

function panel(side: Side): string {
  return panelLines(side, compose(side))
    .map((line) => line.trimEnd())
    .join("\n")
}

test("on open ground the panel is its default view: the phase and the round, [enter] Build, the ground's card, Start Battle; no list", () => {
  for (const terminal of [undefined, MAXIMUM]) {
    const side = buildSide(terminal === undefined ? {} : { terminal })
    const lines = panel(side).split("\n")
    assert.match(lines[0] ?? "", new RegExp(`^${PHASE_HEADING} +round 1 of 8$`), "the phase, and the round at its right")
    assert.equal(lines[2], "[enter] Build")
    assert.match(lines[4] ?? "", /Open ground/, "the ground's card under it")
    assert.match(lines.at(-1) ?? "", /\[s\] Start Battle/)
    for (const item of side.context.buildMenu) assert.ok(!lines.join("\n").includes(item.label), `no ${item.label}: the list waits for Enter`)
  }
})

test("Enter opens the build menu: the heading is Select Building, each building its name and cost and its subtitle indented, no Start Battle", () => {
  for (const terminal of [undefined, MAXIMUM]) {
    const side = buildSide(terminal === undefined ? {} : { terminal })
    keys(side, ENTER)
    const text = panel(side)
    const lines = text.split("\n")
    assert.match(lines[0] ?? "", new RegExp(`^${PHASE_HEADING} +round 1 of 8$`))
    assert.equal(lines[2], LIST_HEADING)
    const placed = buildListPlacement(side.layout, side.context.buildMenu.length, 0)
    for (const { index, row } of placed.rows) {
      const item = side.context.buildMenu[index]!
      const at = row - side.layout.panelRow
      assert.match(lines[at] ?? "", new RegExp(`^${item.label} +${item.cost}$`), `${item.label} and its cost on one line, no picture`)
      const subtitle = cardText(side.context, item.contentId).subtitle
      assert.ok((lines[at + 1] ?? "").startsWith(" ".repeat(LIST_SUBTITLE_INDENT) + subtitle.split(" ")[0]), `${item.label}'s subtitle, indented`)
    }
    assert.doesNotMatch(text, /Start Battle|\[1\]/, "no Start Battle and no digits while a building is chosen")
  }
})

test("while a building is chosen the map has no cursor, and the highlighted building's grey ghost stands where arming would put it", () => {
  const side = buildSide()
  keys(side, ENTER)
  for (const step of [0, 1]) {
    if (step === 1) keys(side, DOWN)
    const ghost = choosingGhost(side.context, side.build.state)
    assert.ok(ghost !== null)
    assert.equal(ghost.item, side.context.buildMenu[step], "the ghost follows the highlight")
    const frame = compose(side, {}, "truecolor")
    const tile = { x: ghost.anchor.x + ghost.footprint[0]!.x, y: ghost.anchor.y + ghost.footprint[0]!.y }
    const cell = cellForTile(side.layout, side.build.state.camera, tile)
    const drawn = cellAt(frame, cell.x, cell.y)
    assert.equal(drawn.style.fgRole, "chrome.muted", "grey")
    const cursor = cellForTile(side.layout, side.build.state.camera, side.build.state.cursor)
    assert.notEqual(cellAt(frame, cursor.x, cursor.y).style.inverse, true, "no cursor on the map")
  }
  keys(side, ENTER)
  assert.equal(choosingGhost(side.context, side.build.state), null, "armed, the ghost is the building's own preview")
})

test("the cursor glides from the map to the highlighted row as the list opens, and back to the building as Enter arms it", () => {
  const side = buildSide()
  const animation = new BuildAnimation(TUNING)
  animation.frame(side.build.state, 0)
  keys(side, ENTER)
  const opening = animation.frame(side.build.state, 1000)
  assert.equal(opening.buildGlide?.toward, "list")
  assert.equal(opening.buildGlide?.elapsedMs, 0)
  // Halfway, one inverse cell between the map and the panel's row, and no ghost yet.
  const half = animation.frame(side.build.state, 1000 + TUNING.buildGlideMs / 2)
  const frame = compose(side, { buildGlide: half.buildGlide! }, "truecolor")
  const ghost = choosingGhost(side.context, side.build.state)!
  const ghostCell = cellForTile(side.layout, side.build.state.camera, { x: ghost.anchor.x + ghost.footprint[0]!.x, y: ghost.anchor.y + ghost.footprint[0]!.y })
  assert.notEqual(cellAt(frame, ghostCell.x, ghostCell.y).style.fgRole, "chrome.muted", "the ghost waits for the glide to land")
  const heads = [...Array(frame.height).keys()].flatMap((y) => [...Array(frame.width).keys()].filter((x) => cellAt(frame, x, y).style.inverse === true && cellAt(frame, x, y).style.bold === true && x > side.layout.panelColumn + 2 && x < cellForTile(side.layout, side.build.state.camera, side.build.state.cursor).x))
  assert.ok(heads.length > 0, "the glide's head is on its way, between the panel's row and the map")
  assert.equal(animation.frame(side.build.state, 1000 + TUNING.buildGlideMs).buildGlide, undefined, "landed")
  // Enter arms: the glide goes back to the map.
  keys(side, ENTER)
  assert.equal(animation.frame(side.build.state, 2000).buildGlide?.toward, "map")
  // Esc from the list: no glide, the cursor is simply back.
  keys(side, ESC, ENTER)
  animation.frame(side.build.state, 3000)
  keys(side, ESC)
  assert.equal(animation.frame(side.build.state, 3010).buildGlide, undefined)
  // Reduced motion: none.
  keys(side, ENTER)
  assert.equal(animation.frame(side.build.state, 4000, { reducedMotion: true }).buildGlide, undefined)
})

test("Enter on open ground gives the list the keyboard; Down and Enter arm a building, and the cursor stays where it was", () => {
  const side = buildSide()
  keys(side, ENTER)
  assert.equal(side.build.state.popup, "build")
  assert.equal(side.build.state.popupHighlight, 0, "the first building, the first time")
  keys(side, DOWN, ENTER)
  assert.equal(side.build.state.popup, null)
  assert.equal(side.build.state.armed, 1)
  assert.deepEqual(side.build.state.cursor, OPEN_GROUND)
  // Armed, the panel is the building's full card.
  assert.match(panel(side), new RegExp(side.context.buildMenu[1]!.label))
})

test("the list opens on the building armed last", () => {
  const side = buildSide()
  keys(side, ENTER, DOWN, DOWN, ENTER, ESC)
  assert.equal(side.build.state.armed, null)
  keys(side, ENTER)
  assert.equal(side.build.state.popupHighlight, 2)
})

test("everything going back goes back to the map: Esc leaves the list, Esc cancels what is armed, and Esc on the map is the game menu", () => {
  const side = buildSide()
  keys(side, ENTER, ESC)
  assert.equal(side.build.state.popup, null)
  keys(side, ENTER, ENTER, ESC)
  assert.equal(side.build.state.armed, null)
  assert.equal(side.build.state.popup, null)
  keys(side, ESC)
  assert.equal(side.build.state.popup, "game-menu")
})

test("Up from the first building comes round to the last; s still starts the battle from the list, and b closes it", () => {
  const side = buildSide()
  keys(side, ENTER, UP)
  assert.equal(side.build.state.popupHighlight, side.context.buildMenu.length - 1)
  keys(side, "s")
  assert.equal(side.build.state.popup, "rally-point")
  const other = buildSide()
  keys(other, "b", "b")
  assert.equal(other.build.state.popup, null)
})

test("no digit arms a building", () => {
  const side = buildSide()
  keys(side, "1", "2", "3")
  assert.equal(side.build.state.armed, null)
  assert.equal(side.build.state.popup, null)
})

test("after a placement the cursor stays on the building just placed, and Enter opens its popup", () => {
  const side = buildSide()
  keys(side, ENTER, ENTER, ENTER)
  assert.equal(side.build.state.planned.length, 1)
  assert.equal(side.build.state.armed, null)
  assert.deepEqual(side.build.state.cursor, OPEN_GROUND)
  keys(side, ENTER)
  assert.equal(side.build.state.popup, "building-actions")
})

test("outside the build range Enter opens nothing: the reason is said beside the cursor, and [enter] Build is quiet", () => {
  const side = buildSide({ cursor: FAR })
  const lines = panel(side).split("\n")
  assert.equal(lines[2], "[enter] Build", "still shown")
  const frame = compose(side, {}, "truecolor")
  assert.equal(cellAt(frame, side.layout.panelColumn, side.layout.panelRow + 2).style.fgRole, "chrome.muted", "quiet")
  keys(side, ENTER)
  assert.equal(side.build.state.popup, null)
  assert.equal(side.build.state.status.text, OUTSIDE_BASE)
  assert.ok(noticeText(side).includes(OUTSIDE_BASE))
})

test("b off open ground moves the cursor to the nearest open ground and opens the list", () => {
  const side = buildSide({ cursor: { x: 18, y: 11 } })
  keys(side, "n", ESC) // onto the Nexus
  keys(side, "b")
  assert.equal(side.build.state.popup, "build")
})

test("the first click on a row points at it, the second arms it", () => {
  const side = buildSide()
  // A click on [enter] Build opens the list.
  clickPanelRow(side, side.layout.panelRow + 2)
  assert.equal(side.build.state.popup, "build")
  const placed = buildListPlacement(side.layout, side.context.buildMenu.length, 0)
  const second = placed.rows[1]!
  clickPanelRow(side, second.row)
  assert.equal(side.build.state.popup, "build")
  assert.equal(side.build.state.popupHighlight, 1)
  assert.equal(side.build.state.armed, null)
  clickPanelRow(side, second.row + 1)
  assert.equal(side.build.state.armed, 1)
})
