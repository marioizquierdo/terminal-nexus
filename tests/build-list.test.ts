// The info panel's actions and the build menu in it (docs/system-design/ui-patterns.md, "The info panel's actions" and
// "The build menu"; the owner, 2026-12-18 to 2026-12-20). The panel opens with the main actions, `[b] Build`, `[n] Nexus
// powers` and `[s] Start Battle`, a line under them; Enter on the map gives them the keyboard on the default action, and
// the cursor becomes a `<` just right of the panel, level with that row. Build puts the build menu under them:
// each building its picture, its name and cost, and a blank row, the highlighted one's subtitle on that row; Up and Down
// come round inside it; Enter arms one. Esc goes back to the map from either. Driven through raw bytes into the real
// adapters.

import { test } from "node:test"
import assert from "node:assert/strict"
import { LIST_ICON_HEIGHT, LIST_ICON_WIDTH, buildListPlacement, listIcon, panelSplit } from "../src/build/build-list.ts"
import { cardText } from "../src/build/card.ts"
import { OUTSIDE_BASE, mainActions, nearBase, panelActions, panelBuildingActions } from "../src/build/state.ts"
import { cellForTile } from "../src/build/layout.ts"
import { BuildAnimation } from "../src/view/build-live.ts"
import { shownBuildRange } from "../src/view/build-areas.ts"
import { hotkeyLabel } from "../src/view/panel-actions.ts"
import { TUNING } from "../src/build/tuning.ts"
import { cellAt } from "../src/view/frame.ts"
import { ARM, DOWN, ENTER, ESC, MAXIMUM, OPEN_GROUND, UP, buildSide, cardLines, clickPanelRow, compose, keys, noticeText, panelLines, screenText } from "./build-helpers.ts"
import type { Side } from "./build-helpers.ts"

/** Open ground far outside the starter base. */
const FAR: Readonly<{ x: number; y: number }> = { x: 60, y: 24 }

function panel(side: Side): string {
  return panelLines(side, compose(side))
    .map((line) => line.trimEnd())
    .join("\n")
}

/** The frame row of the cursor's `<` beside the panel, if it is drawn there. */
function pointer(side: Side): number | null {
  const frame = compose(side)
  const x = side.layout.mapBox.left + 1
  for (let y = 0; y < frame.height; y += 1) if (cellAt(frame, x, y).glyph === "<") return y
  return null
}

/** What the map shows of the build range now. */
const rangeShown = (side: Side): unknown => shownBuildRange({ context: side.context, state: side.build.state } as never)

test("the panel opens with the main actions, a line under them: [b] Build, [n] Nexus powers, [s] Start Battle, then the card", () => {
  for (const terminal of [undefined, MAXIMUM]) {
    const side = buildSide(terminal === undefined ? {} : { terminal })
    const lines = panel(side).split("\n")
    assert.deepEqual(lines.slice(0, 3), ["[s] Start Battle", "[n] Nexus powers", "[b] Build"])
    assert.match(lines[3] ?? "", /^-+$/u, "a line under them")
    assert.match(lines[4] ?? "", /Open ground/, "the card under it")
    for (const item of side.context.buildMenu) assert.ok(!lines.join("\n").includes(item.label), `no ${item.label}: the list waits for Build`)
  }
  assert.equal(hotkeyLabel("s", "Start Battle").text, "[s] Start Battle")
  assert.equal(hotkeyLabel("z", "Hold production").text, "[z] Hold production", "a key not in the word stands before it")
})

test("one component draws a hotkey: with Unicode symbols the key's letter is underlined in the word, in ASCII it is [b] before it", () => {
  assert.deepEqual(hotkeyLabel("b", "Build", "unicode"), { text: "Build", key: { from: 0, length: 1 }, underlined: true })
  assert.deepEqual(hotkeyLabel("n", "Nexus powers", "unicode").key, { from: 0, length: 1 })
  assert.deepEqual(hotkeyLabel("f", "Upgrade: Fast", "unicode").key, { from: 9, length: 1 }, "a word's first letter first")
  assert.equal(hotkeyLabel("z", "Hold production", "unicode").text, "[z] Hold production", "no z in it: the bracket stays")
  assert.equal(hotkeyLabel("enter", "Place", "unicode").text, "[enter] Place")
  assert.equal(hotkeyLabel("b", "Build", "ascii").text, "[b] Build")
  // On screen: the B underlined, and no bracket anywhere in the main actions.
  const side = buildSide()
  const frame = compose(side, { glyphPack: "unicode" })
  const lines = panelLines(side, frame).map((line) => line.trimEnd())
  assert.deepEqual(lines.slice(0, 3), ["Start Battle", "Nexus powers", "Build"])
  const row = panelSplit(side.layout, 0).actionRows[0]!
  assert.equal(cellAt(frame, side.layout.panelColumn, row).style.underline, true, "the B underlined")
  assert.notEqual(cellAt(frame, side.layout.panelColumn + 1, row).style.underline, true, "and only the B")
})

test("Enter on the map gives the actions the keyboard on Build: the cursor is a < beside its row, and the map lights the build range", () => {
  const side = buildSide()
  assert.equal(pointer(side), null, "no < on the map")
  assert.equal(rangeShown(side), null, "no build range on the map at rest")
  keys(side, ENTER)
  assert.equal(side.build.state.popup, "actions")
  assert.equal(side.build.state.popupHighlight, 2, "Build, the last main action")
  const rows = panelSplit(side.layout, 0).actionRows
  assert.equal(pointer(side), rows[2], "the < level with Build")
  const at = cellForTile(side.layout, side.build.state.camera, side.build.state.cursor)
  assert.notEqual(cellAt(compose(side, {}, "truecolor"), at.x, at.y).style.inverse, true, "the cursor has left its tile")
  assert.notEqual(rangeShown(side), null, "Build hovered: the build range")
  keys(side, UP)
  assert.equal(pointer(side), rows[1], "Up: the < on Nexus powers")
  assert.equal(rangeShown(side), null, "and the build range goes away")
  keys(side, UP, UP)
  assert.equal(side.build.state.popup, "build", "a tap past the top comes round, to the build menu's last building")
  assert.equal(side.build.state.popupHighlight, side.context.buildMenu.length - 1)
  keys(side, ESC)
  assert.equal(side.build.state.popup, null, "Esc: back to the map")
  assert.deepEqual(side.build.state.cursor, OPEN_GROUND, "the cursor where it was")
})

test("Build opens the build menu under the main actions: the units and credits on top, each building its picture, name and cost, a blank row under all but the highlighted one", () => {
  for (const terminal of [undefined, MAXIMUM]) {
    const side = buildSide(terminal === undefined ? {} : { terminal })
    keys(side, ENTER, ENTER)
    assert.equal(side.build.state.popup, "build")
    const text = panel(side)
    const lines = text.split("\n")
    assert.deepEqual(lines.slice(0, 3), ["[s] Start Battle", "[n] Nexus powers", "[b] Build"], "the main actions stay over it")
    assert.match(lines[4] ?? "", /^units \d+\/\d+ +\S \d+$/u, "the units at the left, the credits at the right")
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
    assert.equal(pointer(side), placed.rows[0]!.row, "the < on the highlighted building")
  }
})

test("while a building is chosen the map has no cursor and no ghost", () => {
  const side = buildSide()
  const before = compose(side, {}, "truecolor")
  keys(side, ENTER, ENTER)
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

test("the cursor glides to the panel and flashes the row it lands on, glides from row to row, and glides back to the map as a building is armed", () => {
  const side = buildSide()
  const animation = new BuildAnimation(TUNING)
  animation.frame(side.build.state, 0)
  keys(side, ENTER)
  const opening = animation.frame(side.build.state, 1000)
  assert.equal(opening.buildGlide?.from.kind, "map")
  assert.equal(opening.buildGlide?.to.kind, "panel")
  assert.equal(opening.buildGlide?.lengthMs, TUNING.buildGlideListMs)
  // Halfway, the glide's head between the map and the panel.
  const half = animation.frame(side.build.state, 1000 + TUNING.buildGlideListMs / 2)
  const frame = compose(side, { buildGlide: half.buildGlide! }, "truecolor")
  const mapX = cellForTile(side.layout, side.build.state.camera, side.build.state.cursor).x
  const heads = [...Array(frame.height).keys()].flatMap((y) =>
    [...Array(frame.width).keys()].filter((x) => cellAt(frame, x, y).style.inverse === true && cellAt(frame, x, y).style.bold === true && x > side.layout.mapBox.left && x < mapX),
  )
  assert.ok(heads.length > 0, "the glide's head is on its way")
  // Landed: the row flashes once, then nothing.
  const landed = animation.frame(side.build.state, 1000 + TUNING.buildGlideListMs + 1)
  assert.equal(landed.buildGlide, undefined)
  assert.equal(landed.listFlash, true)
  assert.equal(animation.frame(side.build.state, 1000 + TUNING.buildGlideListMs + TUNING.buildFlashMs + 1).listFlash, undefined)
  // Up: a short glide to the next row, no flash.
  keys(side, UP)
  const row = animation.frame(side.build.state, 2000)
  assert.equal(row.buildGlide?.lengthMs, TUNING.panelGlideRowMs)
  assert.equal(animation.frame(side.build.state, 2000 + TUNING.panelGlideRowMs + 1).listFlash, undefined, "no flash from row to row")
  // Down and Enter: the build menu, another part — a glide there, and its row flashes.
  keys(side, DOWN, ENTER)
  animation.frame(side.build.state, 3000)
  assert.equal(animation.frame(side.build.state, 3000 + TUNING.panelGlideRowMs + 1).listFlash, true)
  // Enter arms: the glide goes back to the map, at its own speed.
  keys(side, ENTER)
  const back = animation.frame(side.build.state, 4000)
  assert.equal(back.buildGlide?.to.kind, "map")
  assert.equal(back.buildGlide?.lengthMs, TUNING.buildGlideMapMs)
  // Reduced motion: none.
  keys(side, ESC, ENTER)
  assert.equal(animation.frame(side.build.state, 5000, { reducedMotion: true }).buildGlide, undefined)
})

test("Enter, Enter, Down, Enter arms a building, and the cursor stays where it was", () => {
  const side = buildSide()
  keys(side, ENTER, ENTER)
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
  keys(side, "b", DOWN, DOWN, ENTER, ESC)
  assert.equal(side.build.state.armed, null)
  keys(side, "b")
  assert.equal(side.build.state.popupHighlight, 2)
})

test("everything going back goes back to the map: Esc leaves the actions and the list, Esc cancels what is armed, and Esc on the map is the game menu", () => {
  const side = buildSide()
  keys(side, ENTER, ESC)
  assert.equal(side.build.state.popup, null)
  keys(side, ENTER, ENTER, ESC)
  assert.equal(side.build.state.popup, null, "from the list straight to the map")
  keys(side, ENTER, ENTER, ENTER, ESC)
  assert.equal(side.build.state.armed, null)
  assert.equal(side.build.state.popup, null)
  keys(side, ESC)
  assert.equal(side.build.state.popup, "game-menu")
})

test("the actions and the build menu are one menu: Build shows the list, Down walks into it, Up out; a tap past the last building comes round to Start; s still starts the battle from it, and b closes it", () => {
  // The owner, round 9: "having the build selected should already show the buildings below. If the player presses
  // down, that will move into the next selection ... if the player keeps pressing up, it will get back to the options".
  const side = buildSide()
  keys(side, ENTER)
  assert.equal(panelActions(side.context, side.build.state)[side.build.state.popupHighlight]?.label, "Build")
  const preview = panel(side)
  for (const item of side.context.buildMenu.slice(0, 3)) assert.ok(preview.includes(item.label), `${item.label}: the list shows under Build`)
  assert.equal(pointer(side), panelSplit(side.layout, 0).actionRows[2], "no building highlighted yet: the < on Build")
  keys(side, DOWN)
  assert.equal(side.build.state.popup, "build")
  assert.equal(side.build.state.popupHighlight, 0, "Down: the first building")
  keys(side, UP)
  assert.equal(side.build.state.popup, "actions")
  assert.equal(panelActions(side.context, side.build.state)[side.build.state.popupHighlight]?.label, "Build", "Up: back on Build")
  keys(side, "b", UP)
  assert.equal(side.build.state.popup, "actions", "Up from the first building, opened by b, is Build too")
  keys(side, "b")
  for (let step = 1; step < side.context.buildMenu.length; step += 1) keys(side, DOWN)
  keys(side, DOWN)
  assert.equal(side.build.state.popup, "actions")
  assert.equal(side.build.state.popupHighlight, 0, "a tap past the last building comes round to Start Battle")
  keys(side, "b")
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

test("after a placement the cursor moves beside the building, where the next would go: Enter four times places another", () => {
  const side = buildSide()
  keys(side, ENTER, ENTER, ENTER, ENTER)
  assert.equal(side.build.state.planned.length, 1)
  assert.equal(side.build.state.armed, null)
  assert.notDeepEqual(side.build.state.cursor, OPEN_GROUND, "off the building just placed")
  keys(side, ENTER)
  assert.equal(side.build.state.popup, "actions", "Enter: the actions, on Build")
  assert.equal(panelActions(side.context, side.build.state)[side.build.state.popupHighlight]?.label, "Build")
  keys(side, ENTER)
  assert.equal(side.build.state.popupHighlight, 0, "the list on the building just placed")
  keys(side, ENTER, ENTER)
  assert.equal(side.build.state.planned.length, 2, "and the next goes down where the cursor was sent")
})

test("away from the base Build is not grey, and still taken: the build menu opens, and choosing a building moves the cursor into the base", () => {
  const side = buildSide({ cursor: FAR })
  assert.equal(mainActions(side.context, side.build.state)[2]?.dim, undefined, "not grey: where the cursor stands greys nothing")
  keys(side, ENTER)
  assert.equal(side.build.state.popup, "actions")
  keys(side, ENTER)
  assert.equal(side.build.state.popup, "build", "the build menu opens")
  keys(side, ENTER)
  assert.notEqual(side.build.state.armed, null)
  assert.ok(nearBase(side.context, side.build.state, side.build.state.cursor), "the cursor in the base")
})

test("Build is grey once nothing can be bought, still opens the build menu, and lights again when u gives the credits back", () => {
  const side = buildSide({ context: { ...buildSide().context, allotment: 0 } })
  assert.equal(mainActions(side.context, side.build.state)[2]?.dim, true, "grey: nothing affordable")
  const row = panelSplit(side.layout, 0).actionRows[2]!
  assert.equal(cellAt(compose(side, {}, "truecolor"), side.layout.panelColumn + 4, row).style.fgRole, "chrome.muted")
  keys(side, "b")
  assert.equal(side.build.state.popup, "build", "b still opens it, every row grey")
  // Spent to the last building, then one undone.
  const rich = buildSide()
  const cheapest = Math.min(...rich.context.buildMenu.map((item) => item.cost))
  const spending = buildSide({ context: { ...rich.context, allotment: cheapest } })
  const index = spending.context.buildMenu.findIndex((item) => item.cost === cheapest)
  keys(spending, "b", ...Array.from({ length: index }, () => DOWN), ENTER, ENTER)
  assert.equal(spending.build.state.planned.length, 1, "placed")
  assert.equal(mainActions(spending.context, spending.build.state)[2]?.dim, true, "nothing left: grey")
  keys(spending, "u")
  assert.equal(spending.build.state.planned.length, 0)
  assert.equal(mainActions(spending.context, spending.build.state)[2]?.dim, undefined, "undone: Build lights again")
})

test("an armed building's action is Place under the main actions, Build grey; b goes back to the build menu on the same building", () => {
  const side = buildSide()
  keys(side, "b", DOWN, ENTER)
  const armed = side.build.state.armed
  assert.notEqual(armed, null)
  assert.deepEqual(panelBuildingActions(side.context, side.build.state).map((row) => `${row.hotkey} ${row.label}`), ["enter Place"])
  const lines = panel(side).split("\n")
  assert.deepEqual(lines.slice(0, 3), ["[s] Start Battle", "[n] Nexus powers", "[b] Build"])
  assert.equal(lines[4], "[enter] Place", "Place under the main actions and their line")
  assert.match(lines[5] ?? "", /^-+$/u, "a line under it")
  assert.ok(!lines.join("\n").includes("Cancel"), "no Cancel row: Esc cancels")
  assert.equal(mainActions(side.context, side.build.state)[2]?.dim, true, "Build grey while armed")
  keys(side, "b")
  assert.equal(side.build.state.armed, null, "the placement cancelled")
  assert.equal(side.build.state.popup, "build")
  assert.equal(side.build.state.popupHighlight, armed, "on the same building")
  assert.ok(!noticeText(side).includes("first"), "no refusal")
})

test("Enter on a Barracks lands on Production line, its first upgrade; Enter takes it and the keyboard goes back to the map, the card saying the new wave; Enter again lands there still", () => {
  // The owner, round 8: "You press enter, and it goes back to the barracks, which is still showing the barracks
  // information. So you will see the updated value."
  const side = buildSide()
  keys(side, ARM(1)) // the Barracks
  side.build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  const barracks = side.build.state.planned[0]!
  const { cursor } = side.build.state
  side.build.run([{ kind: "move-cursor", dx: barracks.anchor.x - cursor.x, dy: barracks.anchor.y - cursor.y }])
  assert.match(cardLines(side, compose(side)).join("\n"), /^WAVE +4 troopers at 5s$/m)
  keys(side, ENTER)
  const rows = panelActions(side.context, side.build.state)
  assert.equal(rows[side.build.state.popupHighlight]?.label, "Production line", "the default action is its upgrade")
  keys(side, ENTER)
  assert.equal(side.build.state.popup, null, "back to the map")
  assert.deepEqual(side.build.state.cursor, barracks.anchor, "on the Barracks still")
  assert.match(cardLines(side, compose(side)).join("\n"), /^WAVE +5 troopers at 5s$/m, "the card says the new wave")
  // Bought, it is still the default, to look or undo (the owner, round 9: "it will keep sending me to the barracks
  // action"); it is listed first, under the main actions.
  keys(side, ENTER)
  assert.equal(side.build.state.popupHighlight, 3)
  assert.equal(panelActions(side.context, side.build.state)[3]?.label, "Production line")
})

test("placing outside the build range says Can't build here beside the cursor, and nothing is placed", () => {
  const side = buildSide()
  keys(side, "b", ENTER)
  for (let step = 0; step < 6; step += 1) keys(side, "\u001b[1;2C")
  keys(side, ENTER)
  assert.equal(side.build.state.planned.length, 0)
  assert.equal(OUTSIDE_BASE, "Can't build here.")
  assert.equal(side.build.state.status.text, OUTSIDE_BASE)
  assert.deepEqual(side.build.state.status.tile, side.build.state.cursor, "about the cursor's tile, so it is said beside it")
  assert.ok(noticeText(side).includes(OUTSIDE_BASE))
})

test("Enter blinks the cursor: out while it is pressed, back as it is let go — on the map, and the < beside the panel", () => {
  for (const cursor of [OPEN_GROUND, FAR]) {
    const side = buildSide({ cursor })
    const at = cellForTile(side.layout, side.build.state.camera, side.build.state.cursor)
    assert.equal(cellAt(compose(side, {}, "truecolor"), at.x, at.y).style.inverse, true, "the cursor")
    const pressed = compose(side, { pressed: { command: { kind: "select" }, label: "enter" } }, "truecolor")
    assert.notEqual(cellAt(pressed, at.x, at.y).style.inverse, true, "out while Enter is down")
  }
  const side = buildSide()
  keys(side, ENTER)
  const row = pointer(side)!
  const pressed = compose(side, { pressed: { command: { kind: "open-build" }, label: "enter" } })
  assert.notEqual(cellAt(pressed, side.layout.mapBox.left + 1, row).glyph, "<", "the < blinks too")
})

test("a click on [b] Build opens the build menu; there, the first click on a row points at it, the second arms it", () => {
  const side = buildSide()
  clickPanelRow(side, panelSplit(side.layout, 0).actionRows[2]!)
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
