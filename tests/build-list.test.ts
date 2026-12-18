// The build menu in the info panel (docs/system-design/ui-patterns.md, "The build menu"; the owner, 2026-12-18: "the
// build menu should be on the main menu on the left sidebar"). On open ground the panel lists every building — a picture,
// its name and cost, its subtitle — over Start Battle; Enter gives it the keyboard on the building armed last; Up, Down
// and Enter arm one; everything going back goes back to the map. Driven through raw bytes into the real adapters.

import { test } from "node:test"
import assert from "node:assert/strict"
import { LIST_ICON_HEIGHT, LIST_ICON_WIDTH, buildListPlacement, listIcon } from "../src/build/build-list.ts"
import { cardText } from "../src/build/card.ts"
import { OUTSIDE_BASE } from "../src/build/state.ts"
import { LIST_HEADING } from "../src/view/build-list.ts"
import { DOWN, ENTER, ESC, MAXIMUM, OPEN_GROUND, UP, buildSide, clickPanelRow, compose, keys, noticeText, panelLines } from "./build-helpers.ts"
import type { Side } from "./build-helpers.ts"

/** Open ground far outside the starter base. */
const FAR: Readonly<{ x: number; y: number }> = { x: 60, y: 24 }

function panel(side: Side): string {
  return panelLines(side, compose(side)).join("\n")
}

test("on open ground the panel is the build menu: a heading, then each building's picture, name, cost and subtitle, then Start Battle", () => {
  for (const terminal of [undefined, MAXIMUM]) {
    const side = buildSide(terminal === undefined ? {} : { terminal })
    const text = panel(side)
    const lines = text.split("\n")
    assert.match(lines[0] ?? "", new RegExp(`^${LIST_HEADING} +${OPEN_GROUND.x},${OPEN_GROUND.y}$`), "the heading, and the tile at its right")
    const placed = buildListPlacement(side.layout, side.context.buildMenu.length, 0)
    for (const { index } of placed.rows) {
      const item = side.context.buildMenu[index]!
      assert.match(text, new RegExp(`${item.label} +${item.cost}`), `${item.label} and its cost on one line`)
      assert.ok(text.includes(cardText(side.context, item.contentId).subtitle.split(" ")[0]!), `${item.label}'s subtitle`)
    }
    assert.match(lines.at(-1) ?? "", /\[s\] Start Battle/)
    assert.doesNotMatch(text, /\[1\]|\[b\] Build/, "no digits and no Build action: the list is the menu")
  }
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

test("Up from the first building comes round to Start Battle, and Enter there makes the cursor the rally point", () => {
  const side = buildSide()
  keys(side, ENTER, UP)
  assert.equal(side.build.state.popupHighlight, side.context.buildMenu.length)
  keys(side, ENTER)
  assert.equal(side.build.state.popup, "rally-point")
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

test("outside the build range Enter opens nothing: the reason is said beside the cursor, and the list is quiet", () => {
  const side = buildSide({ cursor: FAR })
  assert.match(panel(side).split("\n")[0] ?? "", /outside your base/)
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
  const placed = buildListPlacement(side.layout, side.context.buildMenu.length, 0)
  const second = placed.rows[1]!
  clickPanelRow(side, second.row)
  assert.equal(side.build.state.popup, "build")
  assert.equal(side.build.state.popupHighlight, 1)
  assert.equal(side.build.state.armed, null)
  clickPanelRow(side, second.row + 1)
  assert.equal(side.build.state.armed, 1)
})

test("a picture is the building's art in a fixed box, cut to its middle when it is bigger", () => {
  assert.deepEqual(listIcon(["[b]", "|_|"]).map((part) => part.line), ["[b]", "|_|"])
  assert.deepEqual(listIcon(["/^l^\\", "<*=*>"]).map((part) => part.line), ["^l^", "*=*"])
  const tall = listIcon(["[=]", "|c|", "/_\\"])
  assert.equal(tall.length, LIST_ICON_HEIGHT)
  assert.ok(tall.every((part) => part.line.length <= LIST_ICON_WIDTH))
})
