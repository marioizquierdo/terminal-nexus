// Moving in lists (docs/system-design/ui-patterns.md, "Moving in lists"): every list in the Build Phase — the build
// popup, the Nexus powers, the game menu, Settings, the export, the Controls page — stops at its first and last
// row without a flicker; Shift+Up/Down, PageUp/PageDown and Home/End go to either end; a tap is one row,
// and taps and holds move a list by the map cursor's own rules and numbers (taps counted, a hold on the
// game's cadence). Driven through raw bytes into the
// real adapters, with the key times handed in as numbers. The keys' own table is
// `tests/title-menu-list.test.ts`'s.

import { test } from "node:test"
import assert from "node:assert/strict"
import { controlsLineCount } from "../src/build/help.ts"
import { buildKeyboardCommand } from "../src/build/keyboard.ts"
import { popupSpec } from "../src/build/popup.ts"
import { GAME_MENU_ROWS, SETTINGS_EXPORT_ROW } from "../src/build/settings.ts"
import {
  DOWN,
  END,
  ESC,
  HOME,
  PAGE_DOWN,
  PAGE_UP,
  SHIFT_DOWN,
  SHIFT_UP,
  UP,
  buildSide,
  keys,
  placed,
  timed,
} from "./build-helpers.ts"
import { STARTER_BUILD_MENU } from "./starter-fixture.ts"

test("a tap at a list of choices' end comes round, a page that scrolls stops, and the fast move jumps to an end", () => {
  // The owner, 2026-12-05: "Pressing up from the top option on the modal should go to the bottom (cycle), so it is
  // easy to always find the close option."
  const choices: readonly (readonly [string, readonly string[], number])[] = [
    // name, how to open it, its last row. Three dealt and War Chest beside them; the build menu's buildings and Start
    // Battle under them (the owner, 2026-12-18: "you can also just press enter and then go down"). A popup holds only
    // its choices: no Close row.
    ["the Nexus Pulse", ["n"], 3],
    ["the build menu", ["b"], STARTER_BUILD_MENU.length],
    ["the game menu", [ESC], GAME_MENU_ROWS.length - 1],
  ]
  for (const [name, open, last] of choices) {
    const side = buildSide()
    keys(side, ...open, UP)
    assert.equal(side.build.state.popupHighlight, last, `${name}: Up on the first row comes round to the last`)
    keys(side, DOWN)
    assert.equal(side.build.state.popupHighlight, 0, `${name}: Down on the last row comes round to the first`)
    keys(side, PAGE_DOWN)
    assert.equal(side.build.state.popupHighlight, last, `${name}: PageDown`)
    keys(side, SHIFT_UP)
    assert.equal(side.build.state.popupHighlight, 0, `${name}: Shift+Up`)
    keys(side, END)
    assert.equal(side.build.state.popupHighlight, last, `${name}: End`)
    keys(side, HOME)
    assert.equal(side.build.state.popupHighlight, 0, `${name}: Home`)
  }
  // The build menu: Up from its first building is Start Battle, its last row.
  const build = buildSide()
  keys(build, "b", UP)
  const last = placed(build).spec.rows.find((row) => row.kind === "option" && row.highlighted === true)
  assert.equal(last?.kind === "option" ? last.label : undefined, "Start Battle")
  // A page that scrolls stops at its ends: the Controls page.
  const page = buildSide()
  keys(page, "?", UP)
  assert.equal(page.build.state.popupHighlight, 0, "the Controls page: Up on the first line stays")
  keys(page, END, DOWN)
  assert.equal(page.build.state.popupHighlight, controlsLineCount() - 1, "the Controls page: Down on the last line stays")
  // Settings walks its rows in their drawn order, and scrolls: from the first setting, Up stays; End is Export.
  const settings = buildSide()
  keys(settings, ESC, "o")
  assert.equal(settings.build.state.popupHighlight, 0)
  keys(settings, UP)
  assert.equal(settings.build.state.popupHighlight, 0, "Up on the first setting came round to Export")
  keys(settings, END)
  assert.equal(settings.build.state.popupHighlight, SETTINGS_EXPORT_ROW)
  keys(settings, DOWN)
  assert.equal(settings.build.state.popupHighlight, SETTINGS_EXPORT_ROW)
  keys(settings, PAGE_UP)
  assert.equal(settings.build.state.popupHighlight, 0)
  // The export's lines, too.
  const exported = buildSide()
  keys(exported, "d", "e", UP)
  assert.equal(exported.build.state.popupHighlight, 0)
  keys(exported, END)
  const lines = placed(exported).spec.scroll
  assert.ok(lines !== undefined)
  assert.equal(exported.build.state.popupHighlight, lines.to - lines.from - 1)
})

/** Up or Down the way a player moves: three taps, the last quick (still one row), then a
 *  pause, and a key held a moment — a press, the keyboard's repeat delay, and repeats 30 ms apart, which
 *  move on the game's cadence. Fewer rows than any list here has to spare. */
const moving = (key: string): (readonly [string, number])[] => [
  [key, 10_000],
  [key, 10_350],
  [key, 10_600],
  [key, 12_000],
  ...Array.from({ length: 5 }, (_, index) => [key, 12_180 + index * 30] as const),
]

test("Up or Down in a list moves exactly as the map cursor does — a tap one row, a hold on the cadence", () => {
  // The owner: "Use the same timings." and "The same is happening with the menu now."
  // The same presses at the same times move a list as many rows as they move the map cursor tiles, as long
  // as neither reaches an end.
  const tiles = (key: string): number => {
    const map = buildSide({ cursor: { x: 30, y: 15 } })
    timed(map, moving(key))
    return Math.abs(map.build.state.cursor.y - 15)
  }
  // Taps 1, 1, 1 — a quick one too — then a fresh press 1, and its hold's repeats one row each on the
  // cadence (every other repeat).
  assert.equal(tiles(DOWN), 1 + 1 + 1 + 1 + 3, "the taps or the hold moved by other rules than counting and the cadence")
  assert.equal(tiles(UP), tiles(DOWN))
  for (const [name, open] of [["Settings", [ESC, "o"]], ["the Controls page", ["?"]]] as const) {
    for (const [key, from, word] of [[DOWN, HOME, "Down"], [UP, END, "Up"]] as const) {
      const list = buildSide()
      keys(list, ...open, from)
      const start = list.build.state.popupHighlight
      timed(list, moving(key))
      const rows = Math.abs(list.build.state.popupHighlight - start)
      // Settings is shorter than the moves: it stops at its end.
      const room = name === "Settings" ? Math.min(tiles(key), SETTINGS_EXPORT_ROW) : tiles(key)
      assert.equal(rows, room, `${name}: ${word} moves by other numbers than the map cursor`)
    }
  }
  // A tap is one row, so Up and Down reach every row.
  const tap = buildSide()
  keys(tap, ESC, "o")
  const start = tap.build.state.popupHighlight
  timed(tap, [[DOWN, 5_000]])
  assert.equal(tap.build.state.popupHighlight, start + 1, "a timed tap moved more than one row")
  keys(tap, DOWN)
  assert.equal(tap.build.state.popupHighlight, start + 2, "an untimed tap moved more than one row")
})

test("a held key runs to the list's end and stays there; only a tap comes round", () => {
  // The owner: "if I keep down pressed, it should quickly move to the bottom and stay there".
  const held = buildSide()
  keys(held, "b")
  timed(held, [[DOWN, 10_000], ...Array.from({ length: 40 }, (_, index) => [DOWN, 10_180 + index * 30] as const)])
  assert.equal(held.build.state.popupHighlight, STARTER_BUILD_MENU.length, "a held Down came round") // Start Battle, the last row
  // Let go, and a fresh tap comes round to the top.
  timed(held, [[DOWN, 20_000]])
  assert.equal(held.build.state.popupHighlight, 0)
})

test("the keyboard adapter sends a list key as a highlight in a popup, and as a cursor move on the map", () => {
  const side = buildSide()
  keys(side, ESC)
  const inMenu = { itemCount: 3, armed: false, popup: "game-menu" as const, popupSpec: popupSpec(side.context, side.build.state) }
  assert.deepEqual(buildKeyboardCommand(SHIFT_DOWN, inMenu), { kind: "highlight", delta: 1, jump: true })
  assert.deepEqual(buildKeyboardCommand(HOME, inMenu), { kind: "highlight", delta: -1, jump: true })
  assert.equal(buildKeyboardCommand(HOME, { itemCount: 3, armed: false })?.kind, "move-cursor")
})
