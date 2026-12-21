// How the Build Phase documents itself: the notice over the map's top-left corner — the last command's answer, typed
// out and gone a few seconds after — the card and the popups beside the cursor, which say what can be done, and a
// Controls and hotkeys page in the game menu. Driven through the real session (raw keys and clicks into the adapters)
// where an adapter is what is being claimed, and through commands where the reducer is.

import { testBase } from "./starter-fixture.ts"
import { test } from "node:test"
import assert from "node:assert/strict"
import { STARTER_START_CURSOR } from "../src/build/build-menu.ts"
import { isGated } from "../src/build/camera.ts"
import { CONTROLS_KEYS_WIDTH, CONTROLS_TITLE, commandAnswer, controlsLineCount, controlsPage } from "../src/build/help.ts"
import { buildKeyboardCommand } from "../src/build/keyboard.ts"
import { MOUSE_WHEEL_DOWN } from "../src/build/mouse.ts"
import { CONTROLS_DESCRIPTION, GAME_MENU_ROWS } from "../src/build/settings.ts"
import { armedPreview } from "../src/build/state.ts"
import { defaultValue } from "../src/build/all-settings.ts"
import { cellAt } from "../src/view/frame.ts"
import { statusStyle } from "../src/view/status.ts"
import {
  DOWN,
  ENTER,
  ESC,
  MAXIMUM,
  MINIMUM,
  ROOMY,
  UP,
  WIDE,
  noticeText,
  buildSide,
  clickCell,
  clickEscLabel,
  clickPopupOption,
  compose,
  goToGameMenuRow,
  keys,
  placed,
  screenText,
  ARM,
} from "./build-helpers.ts"
import type { Side } from "./build-helpers.ts"
import { DEFENCE, at, play } from "./pulse-helpers.ts"

const SIZES = [MINIMUM, MAXIMUM, WIDE, ROOMY]

/** What the notice says now, as a typed message: the last command's answer, or the armed ghost's refusal. */
function answer(side: Side) {
  return commandAnswer(side.build.state, armedPreview(side.context, side.build.state))
}

/** A command that says nothing and changes nothing: whatever the last command answered lapses. */
function silence(side: Side): void {
  side.build.dispatch({ kind: "move-cursor", dx: 0, dy: 0 })
}

// --- The frame -------------------------------------------------------------------------------------

test("the top bar and the frame take four rows, so 80 x 24 shows 49 x 20 tiles of battlefield; the floor stays 80 x 24", () => {
  // The owner's map-first playtest (2026-12-04): "Remove the status bar at the bottom." Its rows went to the battlefield.
  const side = buildSide()
  const { layout } = side
  assert.deepEqual(layout.viewport, { width: 49, height: 20 })
  const lines = screenText(side).split("\n")
  assert.equal(lines.length, 24)
  assert.equal(layout.mapBox.bottom, lines.length - 1, "the battlefield does not run down to the frame's bottom border")
  assert.match(lines[23] as string, /^\+[-+]+\+$/, "the frame's border closes directly under the battlefield")
  // The floor does not move with it: 80 x 23 is still below it.
  assert.equal(isGated({ columns: 80, rows: 24 }, side.context.terrain), false)
  assert.equal(isGated({ columns: 80, rows: 23 }, side.context.terrain), true)
})

// --- The notice ------------------------------------------------------------------------------------

test("the notice shows a command's answer over the map's corner, and after a command that says nothing, nothing", () => {
  const side = buildSide()
  keys(side, ARM(1), ENTER)
  assert.equal(noticeText(side), "Barracks placed (credits: 60) - [u] undo")
  assert.equal(answer(side).tone, "success")
  // Over the map's bottom-left corner, on the row above its bottom border (the owner, 2026-12-18).
  const row = screenText(side).split("\n")[side.layout.mapBox.bottom - 1] ?? ""
  assert.ok(row.slice(side.layout.origin.column + 1).startsWith("Barracks placed"), "the answer is not over the map's bottom-left corner")
  silence(side)
  assert.equal(side.build.state.status.text, "")
  assert.equal(noticeText(side), "")
  // A hint reads quieter than any answer.
  assert.equal(statusStyle("hint").role, "chrome.muted")
})

test("the answers players rely on still show right after their command, and lapse at the next silent one", () => {
  /** The Barracks placed, then taken back from its actions: the cursor onto it, Select, `[u] Undo building`. */
  const deleted = (side: Side): void => {
    keys(side, ARM(1), ENTER)
    const barracks = side.build.state.planned[0]
    assert.ok(barracks !== undefined)
    side.build.dispatch({ kind: "look-at", x: barracks.anchor.x, y: barracks.anchor.y })
    keys(side, ENTER, "u")
  }
  const cases: ReadonlyArray<readonly [name: string, drive: (side: Side) => void, text: RegExp, tone?: string]> = [
    ["a placement", (side) => keys(side, ARM(1), ENTER), /^Barracks placed \(credits: 60\) - \[u\] undo$/, "success"],
    ["a pick", (side) => keys(side, "n", ENTER), new RegExp(`^${testBase().nexusDraft[0]!.name} picked\\.$`), "success"],
    ["undo", (side) => keys(side, ARM(1), ENTER, "u"), /^Barracks undone, 40 refunded\.$/],
    ["undo on the building", deleted, /^Barracks undone, 40 refunded\.$/],
    ["cancel", (side) => keys(side, ARM(1), ESC), /^Cancelled\.$/],
    ["restart", (side) => keys(side, ESC, "r"), /^Build Phase restarted with these settings\.$/],
    ["a key refused while a building is armed", (side) => keys(side, ARM(1), "s"), /^Place the Barracks or cancel it first: \[enter\] or \[esc\]\.$/, "warning"],
  ]
  for (const [name, drive, text, tone] of cases) {
    const side = buildSide()
    drive(side)
    assert.match(answer(side).text, text, name)
    assert.match(noticeText(side), text, `${name}: not drawn`)
    assert.equal(answer(side).tone, tone, `${name}: its tone`)
    silence(side)
    assert.equal(side.build.state.status.text, "", `${name}: outlived a command that said nothing`)
  }
})

test("a refused placement is said in red with its tile, then — lapsed — quietly, while the ghost still sits there", () => {
  const side = buildSide()
  keys(side, ARM(1)) // the Barracks armed
  side.build.dispatch({ kind: "look-at", x: STARTER_START_CURSOR.x, y: STARTER_START_CURSOR.y }) // onto the Nexus
  keys(side, ENTER)
  const tried = answer(side)
  assert.match(tried.text, /^Cannot build here: the Citizen Nexus is here at \d+,\d+\.$/)
  assert.equal(tried.tone, "danger")
  assert.deepEqual(side.build.state.status.tile, side.build.state.cursor)
  assert.match(noticeText(side), /^Cannot build here: the Citizen Nexus is here/)
  silence(side)
  const looking = answer(side)
  assert.equal(looking.text, tried.text, "the ghost still sits on a refused tile, so the notice still says why")
  assert.equal(looking.tone, undefined, "a lapsed attempt reads as looking, not trying")
})

// --- The Controls and hotkeys page -------------------------------------------------------------------

test("the game menu lists [c] Controls and hotkeys right after Settings", () => {
  // Activity logs and Save game sit between Controls and Restart.
  assert.deepEqual(GAME_MENU_ROWS, ["start", "settings", "controls", "activity", "save", "replay", "restart", "quit"])
  const side = buildSide()
  keys(side, ESC)
  const text = screenText(side)
  assert.match(text, /\[s\] Start round 1[\s\S]*\[o\] Settings[\s\S]*\[c\] Controls and hotkeys[\s\S]*\[a\] Activity logs[\s\S]*\[v\] Save game[\s\S]*\[w\] Watch last battle[\s\S]*\[r\] Restart/)
  assert.match(text, new RegExp(CONTROLS_DESCRIPTION))
})

test("the Controls page opens from the game menu by c, by Enter on its row and by a click, and from the game by ?", () => {
  const byKey = buildSide()
  keys(byKey, ESC, "c")
  const byEnter = buildSide()
  keys(byEnter, ESC)
  goToGameMenuRow(byEnter, "controls")
  keys(byEnter, ENTER)
  const byClick = buildSide()
  keys(byClick, ESC)
  clickPopupOption(byClick, "c")
  const byDriver = buildSide()
  byDriver.build.run([{ kind: "open-game-menu" }, { kind: "open-controls" }])
  const inMenu = buildSide()
  keys(inMenu, ESC, "?")
  for (const [name, side] of [["c", byKey], ["enter", byEnter], ["a click", byClick], ["a driver", byDriver], ["? in the game menu", inMenu]] as const) {
    assert.equal(side.build.state.popup, "controls", `${name} did not open it`)
    assert.deepEqual(side.build.state.popupUnder.map((level) => level.popup), ["game-menu"], `${name}: not over the game menu`)
    assert.equal(side.build.state.popupHighlight, 0)
  }
  const text = screenText(byKey)
  assert.match(text, new RegExp(CONTROLS_TITLE))
  assert.match(text, /THE MAP/)
  assert.match(text, /close \[esc\]/)

  // `?` from the game, at rest, placing, and while build actions are committed — never from inside another popup.
  for (const before of [[], ["1"], ["n", ENTER, ENTER, "s", "s"]]) {
    const side = buildSide()
    keys(side, ...before, "?")
    assert.equal(side.build.state.popup, "controls", `${JSON.stringify(before)} then ? did not open it`)
    assert.deepEqual(side.build.state.popupUnder, [])
  }
  for (const popup of [["n"], ["d"], ["n", ENTER, ENTER, "s"], ["d", "e"]]) {
    const side = buildSide()
    keys(side, ...popup)
    const open = side.build.state.popup
    keys(side, "?")
    assert.equal(side.build.state.popup, open, `? reached past the ${open} popup`)
  }
})

test("Esc goes back to the game menu on its Controls row, or to the game after ?; c, ? and Enter close it too", () => {
  const fromMenu = buildSide()
  keys(fromMenu, ESC, "c", DOWN, DOWN, ESC)
  assert.equal(fromMenu.build.state.popup, "game-menu")
  assert.equal(GAME_MENU_ROWS[fromMenu.build.state.popupHighlight], "controls")
  keys(fromMenu, ESC)
  assert.equal(fromMenu.build.state.popup, null)

  const fromGame = buildSide()
  keys(fromGame, "?", ESC)
  assert.equal(fromGame.build.state.popup, null)

  for (const close of ["c", "?", ENTER, " ", "x"]) {
    const side = buildSide()
    keys(side, ESC, "c", close)
    assert.equal(side.build.state.popup, "game-menu", `${JSON.stringify(close)} did not go back`)
  }
  // The top bar's "close [esc]" is Esc: one level back.
  const byLabel = buildSide()
  keys(byLabel, ESC, "c")
  clickEscLabel(byLabel)
  assert.equal(byLabel.build.state.popup, "game-menu")
  // A click outside closes it, as every popup does, and nothing more.
  const outside = buildSide()
  keys(outside, "?")
  clickCell(outside, outside.layout.panelColumn + 3, outside.layout.panelRow + 5)
  assert.equal(outside.build.state.popup, null)
  assert.equal(outside.build.state.armed, null)
  // Keys it has no use for do nothing underneath it.
  const held = buildSide()
  keys(held, "?", "1", "u", "n", "b")
  assert.equal(held.build.state.popup, "controls")
  assert.equal(held.build.state.armed, null)
  assert.equal(held.quits(), 0)
})

test("it scrolls the export's way: Up/Down, the wheel and the scroll bar, stopping at either end", () => {
  const side = buildSide()
  keys(side, ESC, "c")
  const opening = placed(side)
  assert.ok(opening.window !== null && opening.window.offset === 0)
  assert.ok(opening.scrollBar !== null, "no scroll bar at 80x24, where the page does not fit")
  assert.ok(opening.window.visible < opening.window.count)
  // Up at the top stays at the top.
  keys(side, UP)
  assert.equal(side.build.state.popupHighlight, 0)
  keys(side, ...Array.from({ length: 10 }, () => DOWN))
  assert.equal(side.build.state.popupHighlight, 10)
  assert.ok((placed(side).window?.offset ?? 0) > 0, "ten lines down, the page has not scrolled")
  // Past the end it stops on the last line, which is then in view.
  const last = controlsLineCount() - 1
  keys(side, ...Array.from({ length: last + 5 }, () => DOWN))
  assert.equal(side.build.state.popupHighlight, last)
  const end = placed(side)
  assert.equal((end.window?.offset ?? 0) + (end.window?.visible ?? 0), end.window?.count)
  assert.match(screenText(side), /ctrl\+c +quit at once/)

  // The wheel walks it a line at a time.
  const wheel = buildSide()
  keys(wheel, "?")
  const box = placed(wheel).box
  clickCell(wheel, box.left + 3, box.top + 3, MOUSE_WHEEL_DOWN)
  assert.equal(wheel.build.state.popupHighlight, 1)
  // A click on the scroll bar's lower half brings later lines into view.
  const bar = placed(wheel).scrollBar
  assert.ok(bar !== null)
  clickCell(wheel, bar.column, bar.bottom)
  assert.ok(wheel.build.state.popupHighlight > 1, "the scroll bar's lower half did not scroll down")
  assert.ok((placed(wheel).window?.offset ?? 0) > 0)
  // A driver selects a line directly, clamped to the page.
  wheel.build.dispatch({ kind: "select-row", row: 999 })
  assert.equal(wheel.build.state.popupHighlight, last)
})

test("the page is one table: every situation, every line fits at the floor, and the popup fits the map at every size", () => {
  const sections = controlsPage()
  assert.deepEqual(
    sections.map((section) => section.heading),
    ["THE MAP", "THE GROUND", "PLACING A BUILDING", "THE PANEL", "THE BUILD MENU", "THE NEXUS POWERS", "THE RALLY POINT", "POPUPS", "THE DIALOG", "SAVE GAME", "ANY LIST", "THE MOUSE", "THE BATTLE ROUND", "ANYWHERE"],
  )
  for (const size of SIZES) {
    const side = buildSide({ terminal: size })
    keys(side, "?")
    const popup = placed(side)
    assert.ok(popup.box.top > side.layout.mapBox.top, `the popup covers the top rule at ${size.columns}x${size.rows}`)
    assert.ok(popup.box.bottom + 1 < side.layout.paneBottom, `the popup covers the bottom rule at ${size.columns}x${size.rows}`)
    assert.ok(popup.box.left > side.layout.mapBox.left && popup.box.right + 1 < side.layout.mapBox.right)
    assert.ok((popup.window?.visible ?? 0) >= 12, `only ${popup.window?.visible} lines show at ${size.columns}x${size.rows}`)
    for (const section of sections) {
      for (const entry of section.lines) {
        assert.ok(entry.keys.length < CONTROLS_KEYS_WIDTH, `"${entry.keys}" runs into its text`)
        assert.ok(entry.text.length <= popup.textLimit - CONTROLS_KEYS_WIDTH, `"${entry.text}" is cut at ${size.columns}x${size.rows}`)
      }
    }
  }
  // The Shift jump is the Shift step settings, read rather than copied...
  const jump = `jump ${defaultValue("jumpStep")} across, ${defaultValue("jumpStepDown")} up/down`
  assert.ok(sections.some((section) => section.lines.some((entry) => entry.text === jump)))
  const side = buildSide()
  keys(side, "?")
  assert.ok(screenText(side).includes(jump), `"${jump}" is not on the page`)
  // ...as it is now: changed in Settings, the page says the new distance.
  const moved = buildSide()
  moved.build.dispatch({ kind: "setting-adjust", field: "jumpStep", step: 1 })
  const now = moved.build.state.experiments.jumpStep
  assert.notEqual(now, defaultValue("jumpStep"))
  keys(moved, "?")
  assert.ok(screenText(moved).includes(`jump ${now} across`), "the page still says the default jump")
})

test("the page says what the arrows and Shift do in the build being played: the arrow's step, and Shift as the slow move", () => {
  const mapLines = (numbers: Parameters<typeof controlsPage>[0]): Record<string, string> =>
    Object.fromEntries((controlsPage(numbers).find((section) => section.heading === "THE MAP")?.lines ?? []).map((entry) => [entry.keys, entry.text]))
  const base = { arrowStep: 1, shiftStep: 9, shiftStepDown: 6 } as const
  // The default: an arrow one tile, held or not, and Shift ten.
  assert.deepEqual([mapLines(base)["arrows"], mapLines(base)["shift+arrow"]], ["move 1 tile; hold repeats", "jump 9 across, 6 up/down"])
  assert.equal(mapLines(undefined)["arrows"], "move 1 tile; hold repeats", "the page without numbers is the build's defaults")
  // The arrow's step and Shift's, whichever is further: Shift can be the slow, exact move.
  assert.equal(mapLines({ ...base, arrowStep: 5 })["arrows"], "move 5 tiles; hold repeats")
  assert.equal(mapLines({ ...base, arrowStep: 5, shiftStep: 1, shiftStepDown: 1 })["shift+arrow"], "slow: 1 tile")
  assert.equal(mapLines({ ...base, arrowStep: 3, shiftStep: 3, shiftStepDown: 3 })["shift+arrow"], "3 tiles")
  // Every wording fits the 28 columns the page leaves at the 80-column floor.
  for (const [arrowStep, shiftStep, shiftStepDown] of [[1, 20, 12], [10, 1, 1], [10, 10, 12], [4, 4, 6], [1, 20, 10]] as const) {
    for (const text of Object.values(mapLines({ arrowStep, shiftStep, shiftStepDown }))) assert.ok(text.length <= 28, `"${text}" is cut`)
  }
  // And the open page follows Settings.
  const side = buildSide()
  side.build.dispatch({ kind: "setting-adjust", field: "tapStep", step: 1 })
  keys(side, "?")
  assert.ok(screenText(side).includes("move 2 tiles; hold repeats"), "the page still says one tile")
})

test("the page names only keys the adapters bind, and every command key they bind is on it", () => {
  const page = controlsPage()
  const keysOf = (heading: string): string[] => page.find((section) => section.heading === heading)?.lines.map((entry) => entry.keys) ?? []
  const text = page.flatMap((section) => section.lines.map((entry) => `${entry.keys} ${entry.text}`)).join("\n")
  // The letters the map and "anywhere" name are commands on the map.
  for (const key of [...keysOf("THE MAP"), ...keysOf("ANYWHERE")].filter((entry) => entry.length === 1)) {
    assert.notEqual(buildKeyboardCommand(key, { itemCount: 3, armed: false }), null, `${key} is on the page but not bound`)
  }
  // The Pulse's keys, while a Pulse is on screen.
  for (const key of [" ", "[", "]", ".", ",", "r"]) {
    assert.equal(buildKeyboardCommand(key, { itemCount: 3, armed: false, pulse: true })?.kind, "pulse", JSON.stringify(key))
  }
  assert.match(text, /space pause or resume/)
  assert.match(text, /\[ and \] slower, faster/)
  assert.match(text, /\. and , step a frame, a tick/)
  // Every command letter the keyboard adapter answers on the Build Phase screen is named somewhere.
  const bound = ["b", "n", "g", "s", "p", "u", "q", "d", "?", "x"].filter(
    (key) => buildKeyboardCommand(key, { itemCount: 3, armed: false }) !== null,
  )
  for (const key of bound) {
    assert.ok(new RegExp(`(^|[\\s/(])${key.replace("?", "\\?")}([\\s/)]|$)`, "m").test(text), `${key} is bound but not on the page`)
  }
  // And the fast move's modifier-free forms, which nothing else on screen names.
  for (const name of ["shift+arrow", "option+arrow", "pgup/pgdn", "home/end", "bksp/delete", "ctrl+c", "wheel", "right click"]) {
    assert.ok(text.includes(name), `${name} is not on the page`)
  }
})

test("one group has no keys: THE GROUND says rows count double, for range and movement, in the text's column", () => {
  const page = controlsPage()
  // Every other line is a key and what it does; only THE GROUND's lines have no key.
  for (const section of page) {
    for (const entry of section.lines) {
      assert.equal(entry.keys === "", section.heading === "THE GROUND", `${section.heading}: "${entry.text}"`)
    }
  }
  // Right after the map's keys, its lines read as one passage: a row up or down counts as two tiles of range or
  // movement — the rule every range is drawn by, which a card's one number leaves to the map.
  const headings = page.map((section) => section.heading)
  assert.equal(headings.indexOf("THE GROUND"), headings.indexOf("THE MAP") + 1)
  const passage = page.find((section) => section.heading === "THE GROUND")?.lines.map((entry) => entry.text).join(" ") ?? ""
  assert.match(passage, /^rows count double: a row up or down is 2 tiles of range or movement, so range 6 reaches 3 rows up and down$/)
  // On the page at 80 x 24, scrolled to it: each line whole, in the column the keys' words are in.
  const side = buildSide()
  keys(side, "?", ...Array.from({ length: 13 }, () => DOWN))
  const screen = screenText(side)
  for (const entry of page.find((section) => section.heading === "THE GROUND")?.lines ?? []) {
    assert.ok(screen.includes(` ${entry.text} `), `"${entry.text}" is not drawn whole`)
  }
  assert.match(screen, /THE GROUND/)
})

test("the Controls page says the controller's four actions, where Back stops, how placing is cancelled, and how lists move", () => {
  const page = controlsPage()
  const section = (heading: string) => page.find((entry) => entry.heading === heading)?.lines ?? []
  const map = (keys: string) => section("THE MAP").find((line) => line.keys === keys)?.text ?? ""
  // Move, Select, Back — and every shortcut its own line.
  assert.match(map("arrows"), /^move/)
  assert.match(map("enter/space"), /^select/)
  assert.match(map("bksp/delete/x"), /^back; stops at the map$/)
  assert.equal(map("esc"), "back, then the game menu")
  const mouse = (keys: string) => section("THE MOUSE").find((line) => line.keys === keys)?.text ?? ""
  assert.match(mouse("click a tile"), /^point at it/)
  assert.match(mouse("click again"), /^select it/)
  assert.match(mouse("click a [key]"), /^do it at once/)
  assert.ok(section("PLACING A BUILDING").some((line) => /place or cancel first/.test(line.text)))
  assert.deepEqual(section("PLACING A BUILDING").filter((line) => line.keys === "esc/x").map((line) => line.text), ["cancel"])
  // The build menu: walked with Up, Down and Enter, and left back to the map.
  assert.equal(section("THE BUILD MENU").find((line) => line.keys === "esc/x")?.text, "back to the map")
  assert.deepEqual(
    section("ANY LIST").map((line) => line.keys),
    ["up/down", "hold up/down", "shift+up/down", "pgup/home", "pgdn/end"],
  )
  assert.match(section("ANYWHERE").find((line) => line.keys === "x")?.text ?? "", /stops at the map/)
  assert.match(section("THE MOUSE").find((line) => line.keys === "right click")?.text ?? "", /like x/)
})

// --- The Battle Round ----------------------------------------------------------------------------------

test("during a Battle Round ? opens the Controls page over it, and Esc goes back to the fight", () => {
  const played = play({ buildActions: DEFENCE })
  at(played, 0)
  played.build.handleData("?", played.layout)
  assert.equal(played.build.state.popup, "controls")
  played.build.handleData(ESC, played.layout, { now: 10 })
  assert.equal(played.build.state.popup, null)
  assert.ok(played.build.pulse !== null)
})
