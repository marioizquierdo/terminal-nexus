// The rally point (the challenge runs, step 11G; made simpler after the owner played it, 2026-11-25 and 2026-11-26, and
// again with map-first controls, 2026-12-04): Start Battle sends the cursor to the rally point at once, with no panel
// and no stance; the notice says the two actions, "[arrows] Set Rally Point. [enter] Start battle.", and nothing else
// is written on the map; it is drawn as the cursor is, lit while it moves and blinking once it rests; Enter places it
// and starts the Battle Round; Esc, `x` and Backspace give the Build Phase back as it was. And the Battle Round sends the
// troops there, and they hold it.

import { test } from "node:test"
import { wrapWords } from "../src/terminal/wrap-words.ts"
import assert from "node:assert/strict"
import { STARTER_START_CURSOR } from "../src/build/build-menu.ts"
import type { BuildContext } from "../src/build/state.ts"
import { marchLine, rallyCandidate, currentRallyPoint, defaultRallyPoint, buildingTilesAt } from "../src/build/rally-point.ts"
import type { BuildCommand } from "../src/build/types.ts"
import type { Coord } from "../src/engine/geometry/types.ts"
import { starterContext } from "../src/cli/starter.ts"
import { startPulse } from "../src/cli/starter.ts"
import { playRound } from "../src/battle/index.ts"
import { battleOf } from "../src/skirmish/save.ts"
import type { SaveFile } from "../src/skirmish/save.ts"
import type { BattlefieldState } from "../src/engine/state/types.ts"
import starterSave from "../saves/starter.save.json" with { type: "json" }
import { noticeText, buildSide, clickPanelRow, clickTile, compose, keys, panelRowWith, screenText } from "./build-helpers.ts"
import type { BuildSide } from "./build-helpers.ts"
import { popupSpec } from "../src/build/popup.ts"
import { cellForTile } from "../src/build/layout.ts"
import { visibleRange } from "../src/build/camera.ts"
import { frameToText, cellAt } from "../src/view/frame.ts"
import { RallyPointClock } from "../src/view/build-live.ts"
import { RALLY_POINT_LINE, rallyPointLine } from "../src/build/help.ts"
import { chromeGlyph } from "../src/view/theme.ts"

const ENTER = "\r"
const RIGHT = "\u001b[C"
const UP = "\u001b[A"
const ESC = "\u001b"

/** The starter map's first round, as the game opens it; `experiments` sets some. */
function rallySide(experiments: BuildContext["experiments"] = {}, context: Partial<BuildContext> = {}): BuildSide {
  const opened: BuildContext = { ...starterContext(), ...context, experiments: { ...experiments } }
  return buildSide({ context: opened, cursor: STARTER_START_CURSOR, startPulse })
}

/** The first rock tile of the map, in reading order. */
function rock(context: BuildContext): Coord {
  const index = context.terrain.tiles.findIndex((tile) => tile === "terrain.rock")
  return { x: index % context.terrain.width, y: Math.floor(index / context.terrain.width) }
}

test("Start Battle makes the cursor the rally point at once: no panel, no stance, the card's Start kept, the notice saying it all", () => {
  const side = rallySide()
  keys(side, "s")
  const { state } = side.build
  assert.equal(state.popup, "rally-point")
  assert.equal(popupSpec(side.build.round, state), null, "a panel opened")
  const planted = currentRallyPoint(side.build.round, state)
  assert.equal(planted.isDefault, true)
  assert.equal(planted.name, "ground in front of your base")
  assert.deepEqual(state.cursor, planted.tile, "the cursor did not go to the rally point")
  const text = screenText(side)
  assert.match(text, /\[s\] Start round 1/, "the card's Start is not kept")
  for (const gone of ["Change Target", "Stance", "Aggressive", "Defensive"]) assert.ok(!text.includes(gone), gone)
  // No words on the map but the notice, which says the two actions and names no place (the owner, 2026-11-26).
  assert.equal(noticeText(side), "[arrows] Set Rally Point. [enter] Start battle.")
  const { origin, viewport } = side.layout
  const noticeLines = wrapWords(noticeText(side), Math.min(40, viewport.width - 2))
  const map = noticeLines.reduce(
    (rest, line) => rest.replace(line, ""),
    text
      .split("\n")
      .slice(origin.row, origin.row + viewport.height + 1)
      .map((row) => row.slice(origin.column, origin.column + viewport.width))
      .join("\n"),
  )
  assert.doesNotMatch(map, /rally point|\[enter\]/i, "words are drawn on the map")
})

test("Enter places it and starts the Battle Round, holding it by default", () => {
  const side = rallySide()
  keys(side, "s", RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, UP, UP)
  const tile = side.build.state.cursor
  keys(side, ENTER)
  const { state } = side.build
  assert.equal(state.committed, true, "the round did not start")
  assert.equal(state.popup, null)
  assert.deepEqual(state.rallyPoint, tile)
})

test("Esc, x, Backspace and a right click go back with nothing changed: the cursor, the camera and the keyboard as they were", () => {
  for (const back of [ESC, "x", "\u007f", "right-click"]) {
    const side = rallySide()
    const before = side.build.state
    keys(side, "s", RIGHT, RIGHT)
    assert.notDeepEqual(side.build.state.cursor, before.cursor)
    if (back === "right-click") side.build.dispatch({ kind: "back" })
    else keys(side, back)
    const after = side.build.state
    assert.equal(after.popup, null, JSON.stringify(back))
    assert.equal(after.committed, false)
    assert.equal(after.rallyPoint, null, "a rally point was placed")
    assert.deepEqual(after.planned, before.planned)
    assert.deepEqual(after.cursor, before.cursor)
    assert.deepEqual(after.camera, before.camera)
  }
})

test("the rally point cannot go where troops cannot: rock is refused in the notice, and nothing starts", () => {
  const side = rallySide()
  const at = rock(side.build.round)
  const refusal = rallyCandidate(side.build.round, side.build.state, at).refusal
  assert.ok(refusal !== null)
  keys(side, "s")
  side.build.dispatch({ kind: "click-tile", x: at.x, y: at.y })
  // Looking at it, the notice says why; trying it says it again, in red.
  assert.equal(refusal, "Rock: no troops can stand there.")
  assert.equal(noticeText(side), "Rock: no troops can stand there.")
  side.build.dispatch({ kind: "click-tile", x: at.x, y: at.y })
  assert.equal(side.build.state.popup, "rally-point", "placed on rock")
  assert.equal(side.build.state.committed, false)
  assert.equal(side.build.state.status.tone, "danger")
  assert.equal(side.build.state.status.text, "Rock: no troops can stand there.")
})

test("keys, clicks, the Start Battle button and a driver place the same rally point and start the round", () => {
  const byKeys = rallySide()
  keys(byKeys, "s", RIGHT, RIGHT, RIGHT, ENTER)
  const tile = byKeys.build.state.rallyPoint as Coord
  assert.ok(tile !== undefined)

  const byClicks = rallySide()
  keys(byClicks, "s")
  clickTile(byClicks, tile)
  clickTile(byClicks, tile)

  const byStartRow = rallySide()
  keys(byStartRow, "s")
  clickTile(byStartRow, tile)
  clickPanelRow(byStartRow, panelRowWith(byStartRow, "[s] Start round 1"))

  const bySecondS = rallySide()
  keys(bySecondS, "s", RIGHT, RIGHT, RIGHT, "s")

  const byDriver = rallySide()
  const script: BuildCommand[] = [{ kind: "open-battle-round" }, { kind: "click-tile", ...tile }, { kind: "place-rally-point" }]
  byDriver.build.run(script)

  for (const side of [byClicks, byStartRow, bySecondS, byDriver]) {
    assert.equal(side.build.state.committed, true)
    assert.deepEqual(side.build.state.rallyPoint, byKeys.build.state.rallyPoint)
  }
})

test("placing it back on the round's own default, is the default again: the round plays as it always did", () => {
  const fallback = defaultRallyPoint(starterContext())
  const side = rallySide({}, { placedRallyPoint: { x: fallback.tile.x - 3, y: fallback.tile.y } })
  keys(side, "s")
  assert.deepEqual(side.build.state.cursor, { x: fallback.tile.x - 3, y: fallback.tile.y }, "Start did not go to where it stood last")
  side.build.run([{ kind: "click-tile", ...fallback.tile }, { kind: "place-rally-point" }])
  assert.equal(side.build.state.committed, true)
  assert.equal(side.build.state.rallyPoint, null)
})

test("one march line, from the Nexus: none from the Commander, none onward", () => {
  const side = rallySide()
  keys(side, "s", RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, UP, UP)
  assert.ok(marchLine(side.build.round, side.build.state, side.build.state.cursor).length > 1)
})

// The second playtest (2026-11-25): the line went round the player's own buildings; the owner: "Like the line just needs
// to go skip buildings ... just obstacles". It walks round rock only, and whether a spot is reachable reads the same.
test("the march line goes round rock only: buildings planned across its way change neither the line nor the range", () => {
  const side = rallySide()
  keys(side, "s", RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, UP, UP)
  const { round, state } = side.build
  const tile = state.cursor
  const before = marchLine(round, state, tile)
  assert.ok(before.length > 4, "no line to build actions across")
  // A Barracks on every few tiles of the line's middle, each where the line runs.
  const barracks = round.buildMenu.find((item) => item.label === "Barracks")
  assert.ok(barracks !== undefined)
  const planned = before.slice(2, -2).filter((_, index) => index % 3 === 0).map((anchor, ordinal) => ({ ordinal, contentId: barracks.contentId, anchor }))
  const walled = { ...state, planned }
  for (const each of planned) assert.ok(buildingTilesAt(round, walled, each.anchor) !== null, `no building on ${each.anchor.x},${each.anchor.y}`)
  assert.deepEqual(marchLine(round, walled, tile), before, "the line went round a building")
  assert.equal(rallyCandidate(round, walled, tile).refusal, null)
  // Rock still turns it: no line onto rock, and none through it.
  assert.ok(rallyCandidate(round, state, rock(round)).refusal !== null)
})

test("a rally point on a building is seen: the building lit, its glyphs kept, and the notice naming no place", () => {
  const side = rallySide()
  keys(side, "s")
  const nexus = side.build.round.standing.find((building) => side.build.round.registry.get(building.contentId).nexus === true)
  assert.ok(nexus !== undefined)
  side.build.dispatch({ kind: "click-tile", ...nexus.anchor })
  const tiles = buildingTilesAt(side.build.round, side.build.state, nexus.anchor)
  assert.ok(tiles !== null && tiles.length > 1)
  const name = rallyCandidate(side.build.round, side.build.state, nexus.anchor).name
  assert.equal(name, "your Nexus")
  const frame = compose(side, {}, "truecolor")
  assert.equal(noticeText(side), RALLY_POINT_LINE, "the line names the place")
  // The same frame with the rally point elsewhere: the building's glyphs are the same, and now unlit.
  const away = compose(side, { state: { ...side.build.state, popup: null } }, "truecolor")
  const range = visibleRange(side.build.state.camera, side.build.state.viewport)
  for (const tile of tiles) {
    if (tile.x < range.firstX || tile.x > range.lastX || tile.y < range.firstY || tile.y > range.lastY) continue
    const cell = cellForTile(side.layout, side.build.state.camera, tile)
    assert.equal(cellAt(frame, cell.x, cell.y).glyph, cellAt(away, cell.x, cell.y).glyph, "the rally point replaced a glyph")
    assert.equal(cellAt(frame, cell.x, cell.y).style.inverse, true, `tile ${tile.x},${tile.y} is not lit`)
  }
})

// --- Moving it: drawn as the cursor is ---------------------------------------------------------------------

test("moving it, the rally point is drawn as the cursor is: lit while it moves, blinking once it rests, with no arrows round it", () => {
  // The owner, 2026-12-04: "instead of having ugly arrows like it does now, it would be better if it follows the same
  // cursor pattern".
  const side = rallySide()
  keys(side, "s")
  const tile = side.build.state.cursor
  const cell = cellForTile(side.layout, side.build.state.camera, tile)
  const moving = compose(side, { cursorIdle: { elapsedMs: 0 } }, "truecolor")
  assert.equal(cellAt(moving, cell.x, cell.y).glyph, chromeGlyph("ascii", "banner"))
  assert.equal(cellAt(moving, cell.x, cell.y).style.inverse, true, "the rally point is not lit while it moves")
  // Rested: some instant of its blink is off — the same blink as the cursor's.
  const blinks = [2000, 2200, 2400, 2600, 2800].map((elapsedMs) => cellAt(compose(side, { cursorIdle: { elapsedMs } }, "truecolor"), cell.x, cell.y).style.inverse === true)
  assert.ok(blinks.includes(false) && blinks.includes(true), `the rested rally point does not blink: ${blinks.join(" ")}`)
  // Nothing drawn round it.
  const rows = frameToText(moving).split("\n")
  const around = [rows[cell.y]?.[cell.x - 1], rows[cell.y]?.[cell.x + 1], rows[cell.y - 1]?.[cell.x], rows[cell.y + 1]?.[cell.x]]
  for (const glyph of ["<", ">", "^", "v"]) assert.ok(!around.includes(glyph), `an arrow ${glyph} round the rally point`)
})

test("the rally point's clock runs from the frame it became the cursor, for its march line; gone with it, and still under reduced motion", () => {
  const side = rallySide()
  keys(side, "s")
  const clock = new RallyPointClock()
  assert.deepEqual(clock.at(side.build.state, 1000, false), { pulseMs: 0 })
  keys(side, RIGHT)
  assert.deepEqual(clock.at(side.build.state, 1600, false), { pulseMs: 600 }, "a move restarted the line's clock")
  keys(side, ESC)
  assert.deepEqual(clock.at(side.build.state, 2000, false), {})
  keys(side, "s")
  assert.deepEqual(clock.at(side.build.state, 3000, true), {}, "a clock under reduced motion")
})

test("the rally point's notice is its two actions, or why not, and fits the 80-column floor", () => {
  assert.equal(RALLY_POINT_LINE, "[arrows] Set Rally Point. [enter] Start battle.")
  assert.ok(RALLY_POINT_LINE.length <= 76)
  assert.equal(rallyPointLine({ refusal: null }), RALLY_POINT_LINE)
  assert.equal(rallyPointLine({ refusal: "Unreachable: no way there from your Nexus." }), "Unreachable: no way there from your Nexus.")
  // The flag is the map's: Unicode symbols draw it as the map does.
  assert.equal(chromeGlyph("unicode", "banner"), "⚑")
})

// --- The battle: the banner drives the battle ----------------------------------------------------------

/** The starter map's first Battle Round, nothing built, side A's rally point the 3 x 3 round `tile` or the default:
 *  every state of it, and the last. */
function starterRound(tile?: Readonly<{ x: number; y: number }>) {
  const states: BattlefieldState[] = []
  playRound(battleOf(starterSave as unknown as SaveFile), { A: { build: [], ...(tile === undefined ? {} : { rally: tile }) }, B: { build: [] } }, (state) => {
    states.push(state)
  })
  return { states, final: states[states.length - 1] as BattlefieldState }
}

const NORTH_EAST_AREA = { x: 29, y: 6, width: 3, height: 3 }

test("a rally point is the side's rally area for the whole round, in place of the default: nothing releases it", () => {
  const without = starterRound()
  const held = starterRound({ x: 30, y: 7 })
  assert.deepEqual(held.states[0]?.rallyAreas?.A, NORTH_EAST_AREA)
  assert.deepEqual(held.final.rallyAreas?.A, NORTH_EAST_AREA)
  assert.ok(held.states.every((state) => state.rallyAreas?.A !== undefined && state.rallyAreas.A.x === NORTH_EAST_AREA.x && state.rallyAreas.A.y === NORTH_EAST_AREA.y), "the rally point was let go mid-round")
  assert.notDeepEqual(without.states[0]?.rallyAreas?.A, NORTH_EAST_AREA)
  // Twice the same: deterministic.
  assert.deepEqual(starterRound({ x: 30, y: 7 }).final, held.final)
})
