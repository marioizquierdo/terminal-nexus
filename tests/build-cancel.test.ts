// Back (docs/system-design/ui-patterns.md, "The controller"): Esc, Backspace, Delete, `x` and a right click go back one
// level at a time — a popup to the one it was opened from, placing to the map at rest — and at rest Backspace, Delete,
// `x` and a right click stop, while Esc goes on to the game menu. Two commands carry it: `cancel` (Esc, the top bar's
// label) and `back` (the rest). Driven through raw bytes into the real adapters.

import { test } from "node:test"
import assert from "node:assert/strict"
import { escLabel } from "../src/build/layout.ts"
import { closeMarkAt, popupSpec } from "../src/build/popup.ts"
import type { BuildState } from "../src/build/state.ts"
import { BACKSPACE, ENTER, ESC, buildSide, clickCell, clickEscLabel, keys, noticeText, placed, rightClickMap, screenText, ARM } from "./build-helpers.ts"
import type { BuildSide } from "./build-helpers.ts"

const DELETE = "\u001b[3~"

/** The map at rest: nothing open, nothing armed — the state Back always walks back to. */
function atRest(state: BuildState): boolean {
  return state.popup === null && state.armed === null
}

/** Presses `x` until the map is at rest, at most `limit` times, then twice more, and says how many it took: at rest,
 *  `x` must change nothing at all. */
function xToRest(side: BuildSide, limit = 6): number {
  let presses = 0
  while (!atRest(side.build.state) && presses < limit) {
    keys(side, "x")
    presses += 1
  }
  assert.ok(atRest(side.build.state), `x x x did not reach the map: ${JSON.stringify({ popup: side.build.state.popup, armed: side.build.state.armed })}`)
  const settled = side.build.state
  keys(side, "x", "x")
  assert.equal(side.build.state.popup, null, "x at rest opened something")
  assert.deepEqual(side.build.state.cursor, settled.cursor, "x at rest moved the cursor")
  return presses
}

test("at rest x, Backspace, Delete and a right click do nothing at all; Esc, the top bar's label and q open the game menu", () => {
  const side = buildSide()
  const before = side.build.state
  const screen = screenText(side)
  for (const press of [() => keys(side, "x"), () => keys(side, BACKSPACE), () => keys(side, DELETE), () => rightClickMap(side)]) {
    press()
    assert.deepEqual(side.build.state, before, "a way back changed the build actions or opened something at rest")
    assert.equal(screenText(side), screen, "a way back changed the screen at rest")
  }
  // Esc, the top bar's label and q are the ways in; the label says so at rest.
  assert.equal(escLabel(side.build.state), "menu [esc]")
  keys(side, ESC)
  assert.equal(side.build.state.popup, "game-menu")
  const byLabel = buildSide()
  clickEscLabel(byLabel)
  assert.equal(byLabel.build.state.popup, "game-menu")
  const byQ = buildSide()
  keys(byQ, "q")
  assert.equal(byQ.build.state.popup, "game-menu")
})

test("x x x from anywhere lands on the map at rest, and stays", () => {
  const starts: readonly (readonly [string, readonly string[], number])[] = [
    // What is under way, and how many x it takes to walk back from it.
    ["placing, armed by a driver", [ARM(1)], 1],
    ["placing, armed from the build menu", ["b", ENTER], 1],
    ["the build menu", ["b"], 1],
    ["the game menu", [ESC], 1],
    ["Settings over the game menu", [ESC, "o"], 2],
    ["the export over Settings", ["d", "e"], 2],
    ["the Controls page", ["?"], 1],
    ["the Nexus powers", ["n"], 1],
    ["Settings over a building being placed", [ARM(1), "d"], 2],
  ]
  for (const [name, begin, levels] of starts) {
    const side = buildSide()
    keys(side, ...begin)
    assert.ok(!atRest(side.build.state), `${name}: began at rest`)
    assert.equal(xToRest(side), levels, `${name}: x walked back more than one level at a time`)
  }
  // The driver's `back` is the same walk.
  const driver = buildSide()
  driver.build.run([{ kind: "arm", index: 0 }, { kind: "back" }, { kind: "back" }])
  assert.ok(atRest(driver.build.state))
})

test("Esc walks back one level at a time: a popup, then the map, then the game menu", () => {
  const side = buildSide()
  keys(side, "n")
  assert.equal(side.build.state.popup, "nexus-powers")
  keys(side, ESC)
  assert.equal(side.build.state.popup, null)
  keys(side, ESC)
  assert.equal(side.build.state.popup, "game-menu")
  const text = screenText(side)
  assert.match(text, /MENU/)
  assert.match(text, /\[o\] Settings/)
  assert.match(text, /\[q\] Quit/)
  keys(side, ESC)
  assert.equal(side.build.state.popup, null, "Esc on the game menu goes back to the game")
  assert.equal(side.quits(), 0)
})

test("Back while placing disarms and says so, onto the map at rest — however the building was armed", () => {
  for (const arm of [[ARM(1)], ["b", ENTER]]) {
    for (const back of [ESC, "x", BACKSPACE]) {
      const side = buildSide()
      keys(side, ...arm)
      assert.equal(side.build.state.armed, 0)
      keys(side, back)
      const name = `${JSON.stringify(arm)} then ${JSON.stringify(back)}`
      assert.ok(atRest(side.build.state), `${name} did not go back to the map`)
      assert.equal(noticeText(side), "Cancelled.", name)
    }
  }
  // From there Esc goes on, and the others stop.
  const side = buildSide()
  keys(side, ARM(1), ESC, ESC)
  assert.equal(side.build.state.popup, "game-menu")
})

test("a right click walks back as x does, and never opens a menu", () => {
  const side = buildSide()
  rightClickMap(side)
  assert.equal(side.build.state.popup, null, "a right click at rest opened the game menu")
  keys(side, ARM(1))
  rightClickMap(side)
  assert.ok(atRest(side.build.state))
  keys(side, ESC, "o")
  rightClickMap(side)
  assert.equal(side.build.state.popup, "game-menu", "a right click in Settings did not go back one popup")
  rightClickMap(side)
  assert.equal(side.build.state.popup, null)
  rightClickMap(side)
  assert.equal(side.build.state.popup, null)
})

test("on a committed build actions x, Backspace and a right click do nothing; Esc, q and the top bar's label open the game menu", () => {
  const side = buildSide()
  keys(side, "n", ENTER, ENTER, "s", "s")
  assert.equal(side.build.state.committed, true)
  assert.equal(escLabel(side.build.state), "menu [esc]")
  // Nothing changes but the notice: the commit's own answer lapses, as it does at any command that says nothing.
  const before = { ...side.build.state, status: null }
  keys(side, "x", BACKSPACE)
  rightClickMap(side)
  assert.deepEqual({ ...side.build.state, status: null }, before)
  keys(side, ESC)
  assert.equal(side.build.state.popup, "game-menu")
  keys(side, "x")
  assert.equal(side.build.state.popup, null, "x did not close the game menu over a committed build actions")
  keys(side, "q")
  assert.equal(side.build.state.popup, "game-menu")
  keys(side, ESC)
  clickEscLabel(side)
  assert.equal(side.build.state.popup, "game-menu")
})

test("x and Backspace close every popup as Esc does, back to the one it was opened from", () => {
  // The message popup, which no key opens today, is `tests/build-popups.test.ts`'s.
  for (const [begin, after] of [
    [["n"], null],
    [["b"], null],
    [[ESC], null],
    [[ESC, "o"], "game-menu"],
    [[ESC, "c"], "game-menu"],
    [[ESC, "a"], "game-menu"],
    [["d", "e"], "settings"],
    [["?"], null],
  ] as const) {
    const byEsc = buildSide()
    keys(byEsc, ...begin, ESC)
    for (const back of ["x", BACKSPACE]) {
      const side = buildSide()
      keys(side, ...begin, back)
      assert.equal(side.build.state.popup, after, `${JSON.stringify(begin)} then ${JSON.stringify(back)}`)
      assert.deepEqual(side.build.state, byEsc.build.state, `${JSON.stringify(begin)}: ${JSON.stringify(back)} and Esc differ inside a popup`)
    }
  }
})

test("no popup has a row that only goes back: every popup carries [x] in its title bar, and a click on it goes back as Esc does", () => {
  const optionsOf = (begin: readonly string[]) => {
    const side = buildSide()
    keys(side, ...begin)
    const spec = popupSpec(side.context, side.build.state)
    assert.ok(spec !== null, `${JSON.stringify(begin)} opened nothing`)
    return spec.rows.flatMap((row) => (row.kind === "option" ? [row] : []))
  }
  // Start Battle leads the game menu; then Settings, Controls, Activity logs, Save game, Watch last battle.
  assert.deepEqual(optionsOf([ESC]).map((option) => option.hotkey), ["s", "o", "c", "a", "v", "w", "r", "q"])
  for (const begin of [["d", "e"], ["?"]]) assert.deepEqual(optionsOf(begin), [], JSON.stringify(begin))
  // The export is its text, to its last row.
  const exported = buildSide()
  keys(exported, "d", "e")
  const spec = popupSpec(exported.context, exported.build.state)
  assert.equal(spec?.scroll?.to, spec?.rows.length, "the text is not the export's last rows")
  const goesBack = (option: { command: { kind: string } }): boolean => ["cancel", "back"].includes(option.command.kind)
  // The build menu, the hand and the actions are the info panel, no box: they have no [x] (tests/build-list.test.ts
  // holds their way back).
  for (const begin of [[ESC], [ESC, "o"], [ESC, "a"], ["?"]]) {
    for (const option of optionsOf(begin)) assert.ok(!goesBack(option), `${JSON.stringify(begin)}: [${option.hotkey}] only goes back`)
    // The [x] in the title bar: drawn, and a click on it is Esc.
    const byEsc = buildSide()
    keys(byEsc, ...begin, ESC)
    const side = buildSide()
    keys(side, ...begin)
    const mark = closeMarkAt(placed(side))
    assert.equal(screenText(side).split("\n")[mark.row]?.slice(mark.from, mark.to + 1), "[x]", `${JSON.stringify(begin)}: no [x] in the title bar`)
    clickCell(side, mark.from + 1, mark.row)
    assert.deepEqual(side.build.state, byEsc.build.state, `${JSON.stringify(begin)}: a click on [x] and Esc differ`)
  }
})
