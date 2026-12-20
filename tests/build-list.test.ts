// The build menu in the info panel (docs/system-design/ui-patterns.md, "The build menu"; the owner, 2026-12-18 and
// 2026-12-19, twice). On bare ground the panel is the ground's card — its title on top, the round and the battle in one
// line where a description would be, `[b] Build` its quick action; Enter or `b` gives the build menu the keyboard on the
// building armed last, under "Select Building": each building its picture, its name and cost, and a blank row, the
// highlighted one's subtitle on that row; no Start Battle; no cursor and no ghost on the map; a glide to the row that
// flashes it once as it lands; Up, Down and Enter arm one; everything going back goes back to the map. Driven through
// raw bytes into the real adapters.

import { test } from "node:test"
import assert from "node:assert/strict"
import { LIST_ICON_HEIGHT, LIST_ICON_WIDTH, buildListPlacement, listIcon } from "../src/build/build-list.ts"
import { cardText } from "../src/build/card.ts"
import { OUTSIDE_BASE } from "../src/build/state.ts"
import { cellForTile } from "../src/build/layout.ts"
import { BuildAnimation } from "../src/view/build-live.ts"
import { TUNING } from "../src/build/tuning.ts"
import { cellAt } from "../src/view/frame.ts"
import { DOWN, ENTER, ESC, MAXIMUM, OPEN_GROUND, UP, buildSide, clickPanelRow, compose, keys, noticeText, panelLines, screenText } from "./build-helpers.ts"
import type { Side } from "./build-helpers.ts"

/** Open ground far outside the starter base. */
const FAR: Readonly<{ x: number; y: number }> = { x: 60, y: 24 }
/** Ground inside the enemy's build range, beside its Nexus. */
const ENEMY_GROUND: Readonly<{ x: number; y: number }> = { x: 84, y: 26 }

function panel(side: Side): string {
  return panelLines(side, compose(side))
    .map((line) => line.trimEnd())
    .join("\n")
}

/** The panel row (from the panel's first) that `[b] Build` is drawn on, or -1. */
const buildActionRow = (side: Side): number => panel(side).split("\n").findIndex((line) => line.startsWith("[b] Build"))

test("on open ground the panel is the ground's card: its title on top, the round and the battle where a description would be, [b] Build; no list", () => {
  for (const terminal of [undefined, MAXIMUM]) {
    const side = buildSide(terminal === undefined ? {} : { terminal })
    const lines = panel(side).split("\n")
    assert.match(lines[0] ?? "", /Open ground/, "the title on the panel's first row, as on every card")
    assert.match(lines.join(" "), /Build Phase, round 1 of 8\./)
    assert.ok(buildActionRow(side) > 0, "[b] Build, the card's quick action")
    assert.match(lines.at(-1) ?? "", /\[s\] Start Battle/)
    for (const item of side.context.buildMenu) assert.ok(!lines.join("\n").includes(item.label), `no ${item.label}: the list waits for Enter`)
  }
})

test("Enter opens the build menu: the units and credits on top (and off the top bar), each building its picture, name and cost, a blank row under all but the highlighted one", () => {
  for (const terminal of [undefined, MAXIMUM]) {
    const side = buildSide(terminal === undefined ? {} : { terminal })
    keys(side, ENTER)
    const text = panel(side)
    const lines = text.split("\n")
    assert.match(lines[0] ?? "", /^units \d+\/\d+ +\S \d+$/u, "the units at the left, the credits at the right")
    assert.doesNotMatch(screenText(side), /TERMINAL NEXUS.*units/u, "not on the top bar while the list is open")
    const placed = buildListPlacement(side.layout, side.context.buildMenu.length, 0)
    for (const { index, row } of placed.rows) {
      const item = side.context.buildMenu[index]!
      const at = row - side.layout.panelRow
      assert.match(lines[at] ?? "", new RegExp(`^.{${LIST_ICON_WIDTH}} ${item.label} +${item.cost}$`), `${item.label}: its picture, then its name and cost`)
      const subtitle = cardText(side.context, item.contentId).subtitle.split(" ")[0]!
      const second = (lines[at + 1] ?? "").slice(LIST_ICON_WIDTH + 1)
      if (index === 0) assert.ok(second.startsWith(subtitle), `${item.label}, highlighted: its subtitle`)
      else assert.equal(second.trim(), "", `${item.label}: a blank row under it`)
    }
    assert.doesNotMatch(text, /Start Battle|\[1\]/, "no Start Battle and no digits while a building is chosen")
  }
})

test("while a building is chosen the map has no cursor and no ghost", () => {
  const side = buildSide()
  const before = compose(side, {}, "truecolor")
  keys(side, ENTER)
  const frame = compose(side, {}, "truecolor")
  const cursor = cellForTile(side.layout, side.build.state.camera, side.build.state.cursor)
  assert.equal(cellAt(before, cursor.x, cursor.y).style.inverse, true, "the cursor, before")
  assert.notEqual(cellAt(frame, cursor.x, cursor.y).style.inverse, true, "no cursor on the map")
  // Round the cursor's tile, the same glyphs as before but the build range's dots: no ghost standing in for the
  // building highlighted.
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const now = cellAt(frame, cursor.x + dx, cursor.y + dy).glyph
      if (now !== cellAt(before, cursor.x + dx, cursor.y + dy).glyph) assert.equal(now, ".", `a ghost's glyph at ${dx},${dy}`)
    }
  }
})

test("the cursor glides to the highlighted row as the list opens and flashes it once; moving first lands without the flash; Enter glides back", () => {
  const side = buildSide()
  const animation = new BuildAnimation(TUNING)
  animation.frame(side.build.state, 0)
  keys(side, ENTER)
  const opening = animation.frame(side.build.state, 1000)
  assert.equal(opening.buildGlide?.toward, "list")
  assert.equal(TUNING.buildGlideListMs, 220)
  // Halfway, the glide's head between the panel's row and the map.
  const half = animation.frame(side.build.state, 1000 + TUNING.buildGlideListMs / 2)
  const frame = compose(side, { buildGlide: half.buildGlide! }, "truecolor")
  const mapX = cellForTile(side.layout, side.build.state.camera, side.build.state.cursor).x
  const heads = [...Array(frame.height).keys()].flatMap((y) =>
    [...Array(frame.width).keys()].filter((x) => cellAt(frame, x, y).style.inverse === true && cellAt(frame, x, y).style.bold === true && x > side.layout.panelColumn + LIST_ICON_WIDTH && x < mapX),
  )
  assert.ok(heads.length > 0, "the glide's head is on its way")
  // Landed: the row flashes once, then nothing.
  const landed = animation.frame(side.build.state, 1000 + TUNING.buildGlideListMs + 1)
  assert.equal(landed.buildGlide, undefined)
  assert.equal(landed.listFlash, true)
  assert.equal(animation.frame(side.build.state, 1000 + TUNING.buildGlideListMs + TUNING.buildFlashMs + 1).listFlash, undefined)
  // Enter arms: the glide goes back to the map, at its own speed.
  keys(side, ENTER)
  const back = animation.frame(side.build.state, 2000)
  assert.equal(back.buildGlide?.toward, "map")
  assert.equal(back.buildGlide?.lengthMs, TUNING.buildGlideMapMs)
  // Down before the glide lands: the keyboard has moved at once, and the glide lands without the flash.
  keys(side, ESC)
  const moving = new BuildAnimation(TUNING)
  moving.frame(side.build.state, 0)
  keys(side, ENTER)
  moving.frame(side.build.state, 3000)
  keys(side, DOWN)
  assert.equal(side.build.state.popupHighlight, 1, "the keyboard never waits for the glide")
  assert.equal(moving.frame(side.build.state, 3000 + 50).buildGlide?.row, 0, "it still flies to the row it set out for")
  assert.equal(moving.frame(side.build.state, 3000 + TUNING.buildGlideListMs + 1).listFlash, undefined, "no flash")
  // Esc from the list: no glide. Reduced motion: none.
  keys(side, ESC)
  assert.equal(moving.frame(side.build.state, 4000).buildGlide, undefined)
  keys(side, ENTER)
  assert.equal(moving.frame(side.build.state, 5000, { reducedMotion: true }).buildGlide, undefined)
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

test("after a placement the cursor moves beside the building, where the next would go: Enter, Enter, Enter places another", () => {
  const side = buildSide()
  keys(side, ENTER, ENTER, ENTER)
  assert.equal(side.build.state.planned.length, 1)
  assert.equal(side.build.state.armed, null)
  assert.notDeepEqual(side.build.state.cursor, OPEN_GROUND, "off the building just placed")
  keys(side, ENTER)
  assert.equal(side.build.state.popup, "build", "Enter opens the build menu again")
  assert.equal(side.build.state.popupHighlight, 0, "on the building just placed")
  keys(side, ENTER, ENTER)
  assert.equal(side.build.state.planned.length, 2, "and the next goes down where the cursor was sent")
})

test("outside the build range Enter opens nothing: Can't build here beside the cursor, Enter again takes it away, and [b] Build is quiet", () => {
  const side = buildSide({ cursor: FAR })
  const row = buildActionRow(side)
  assert.ok(row > 0, "still shown")
  const frame = compose(side, {}, "truecolor")
  assert.equal(cellAt(frame, side.layout.panelColumn + 4, side.layout.panelRow + row).style.fgRole, "chrome.muted", "quiet")
  keys(side, ENTER)
  assert.equal(side.build.state.popup, null)
  assert.equal(side.build.state.status.text, OUTSIDE_BASE)
  assert.equal(OUTSIDE_BASE, "Can't build here.")
  assert.ok(noticeText(side).includes(OUTSIDE_BASE))
  keys(side, ENTER)
  assert.equal(side.build.state.status.text, "", "Enter again: gone")
  keys(side, ENTER)
  assert.equal(side.build.state.status.text, OUTSIDE_BASE, "and once more: back")
})

test("on the enemy's ground Enter says nothing: the cursor's blink is the answer", () => {
  const side = buildSide({ cursor: ENEMY_GROUND })
  keys(side, ENTER)
  assert.equal(side.build.state.popup, null)
  assert.equal(side.build.state.status.text, "")
})

test("Enter blinks the cursor: out while it is pressed, back as it is let go, wherever it is pressed", () => {
  for (const cursor of [OPEN_GROUND, FAR, ENEMY_GROUND]) {
    const side = buildSide({ cursor })
    const at = cellForTile(side.layout, side.build.state.camera, side.build.state.cursor)
    assert.equal(cellAt(compose(side, {}, "truecolor"), at.x, at.y).style.inverse, true, "the cursor")
    const pressed = compose(side, { pressed: { command: { kind: "select" }, label: "enter" } }, "truecolor")
    assert.notEqual(cellAt(pressed, at.x, at.y).style.inverse, true, "out while Enter is down")
  }
})

test("b off open ground moves the cursor to the nearest open ground and opens the list", () => {
  const side = buildSide({ cursor: { x: 18, y: 11 } })
  keys(side, "n", ESC) // onto the Nexus
  keys(side, "b")
  assert.equal(side.build.state.popup, "build")
})

test("the first click on a row points at it, the second arms it", () => {
  const side = buildSide()
  // A click on the card's [b] Build opens the list.
  clickPanelRow(side, side.layout.panelRow + buildActionRow(side))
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

test("a picture is the building's art in a fixed box, cut to its middle when it is bigger", () => {
  assert.deepEqual(listIcon(["[b]", "|_|"]).map((part) => part.line), ["[b]", "|_|"])
  assert.deepEqual(listIcon(["/^l^\\", "<*=*>"]).map((part) => part.line), ["^l^", "*=*"])
  const tall = listIcon(["[=]", "|c|", "/_\\"])
  assert.equal(tall.length, LIST_ICON_HEIGHT)
  assert.ok(tall.every((part) => part.line.length <= LIST_ICON_WIDTH))
})
