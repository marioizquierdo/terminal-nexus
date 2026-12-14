// A building's actions (the owner, 2026-10-16: "When a building is selected during build-phase map exploration, it
// should show the available actions, with hotkeys as usual. One of those actions for the barracks is 'Pause
// production'"): the card of a building of the player's that makes units lists Hold production under `z` on its
// card; `z` holds its wave this round and again trains it; and a held building sends no wave in that round's Battle
// Round, while it trains again the round after.

import { test } from "node:test"
import assert from "node:assert/strict"
import { STARTER_START_CURSOR } from "../src/build/build-menu.ts"
import { currentCard } from "../src/build/card.ts"
import type { CardAction } from "../src/build/card.ts"
import { buildLayout } from "../src/build/layout.ts"
import { createBuildState, withoutScene } from "../src/build/state.ts"
import { barracksLevel } from "./starter-fixture.ts"
const DEFAULT_LEVEL = barracksLevel()
import { frameToText } from "../src/view/frame.ts"
import { buildSide, clickCell, compose, keys } from "./build-helpers.ts"

const BARRACKS = "structure.citizen.barracks"

/** The cursor moved onto `tile`. */
function cursorOn(side: ReturnType<typeof buildSide>, tile: Readonly<{ x: number; y: number }>): void {
  const { cursor } = side.build.state
  side.build.run([{ kind: "move-cursor", dx: tile.x - cursor.x, dy: tile.y - cursor.y }])
}

/** PERIMETER's round 1 with the cursor on the Barracks standing on the starter map. */
function onBarracks() {
  const side = buildSide({ cursor: STARTER_START_CURSOR, context: withoutScene(DEFAULT_LEVEL.firstRound()) })
  cursorOn(side, { x: 25, y: 10 })
  return side
}

/** A card's own actions as a player reads them, without Enter's `[enter] Actions` and without their commands. */
function actionRows(card: Readonly<{ actions?: readonly CardAction[] }> | null | undefined): readonly Readonly<Record<string, unknown>>[] {
  return (card?.actions ?? []).filter((action) => action.hotkey !== "enter").map(({ command: _command, ...shown }) => shown)
}

test("the cursor on a Barracks lists Hold production under z; z holds its wave, and z again trains it", () => {
  const side = onBarracks()
  const card = currentCard(side.build.round, side.build.state)
  assert.equal(card?.title, "Barracks")
  // Hold production first, then the Barracks's own upgrade, its production line (`tests/building-upgrades.test.ts`).
  assert.deepEqual(actionRows(card), [{ hotkey: "z", label: "Hold production" }, { hotkey: "c", label: "Production line", value: "15" }])
  keys(side, "z")
  assert.deepEqual(side.build.state.held, ["25,10"])
  assert.equal(side.build.state.status.text, "Barracks holds its wave this round: it trains again the round after.")
  const held = currentCard(side.build.round, side.build.state)
  assert.deepEqual(actionRows(held), [{ hotkey: "z", label: "Resume production" }, { hotkey: "c", label: "Production line", value: "15" }])
  assert.equal(held?.stats.find((stat) => stat.label === "WAVE")?.value, "held this round")
  keys(side, "z")
  assert.deepEqual(side.build.state.held, [])
})

test("z away from a building of the player's that makes units does nothing but say how", () => {
  const side = buildSide({ cursor: STARTER_START_CURSOR, context: withoutScene(DEFAULT_LEVEL.firstRound()) })
  keys(side, "z")
  assert.deepEqual(side.build.state.held, [])
  assert.match(side.build.state.status.text, /onto a building of yours/u)
  // The Nexus makes no units: nothing to hold.
  cursorOn(side, STARTER_START_CURSOR)
  keys(side, "z")
  assert.deepEqual(side.build.state.held, [])
})

test("a held Barracks sends no wave in this round's Battle Round, and trains again the round after", { timeout: 120_000 }, () => {
  const context = withoutScene(DEFAULT_LEVEL.firstRound())
  const viewport = buildLayout({ columns: 80, rows: 24 }, context.terrain).viewport
  const opened = createBuildState(context, STARTER_START_CURSOR, viewport)
  const trainedBy = (resolved: NonNullable<ReturnType<typeof DEFAULT_LEVEL.play.startPulse>>): number =>
    resolved.timeline.events.filter((event) => event.kind === "entity.spawned" && event.trainedBy !== undefined).length
  const free = DEFAULT_LEVEL.play.startPulse(context, opened)
  const held = DEFAULT_LEVEL.play.startPulse(context, { ...opened, held: ["25,10"] })
  assert.ok(free !== null && held !== null)
  assert.equal(trainedBy(free), 4, "the Barracks did not send its wave")
  assert.equal(trainedBy(held), 0, "a held Barracks sent its wave")
  const barracks = held.timeline.states[0]?.entities.find((entity) => entity.contentId === BARRACKS)
  assert.ok(barracks !== undefined)
  // The round after starts with nothing held, and the Barracks trains again.
  const next = DEFAULT_LEVEL.play.nextRound(context, { ...opened, held: ["25,10"] }, held)
  assert.ok(next !== null)
  const again = DEFAULT_LEVEL.play.startPulse(next, createBuildState(withoutScene(next), STARTER_START_CURSOR, viewport))
  assert.ok(again !== null)
  assert.equal(trainedBy(again), 4)
})

test("a click on the card's action row is its key: it holds the building, and a click again trains it", () => {
  const side = onBarracks()
  const rowOf = (label: string): number => {
    const lines = frameToText(compose(side)).split("\n")
    const row = lines.findIndex((line) => line.includes(`[z] ${label}`))
    assert.ok(row >= 0, `no "[z] ${label}" on screen`)
    return row
  }
  clickCell(side, side.layout.panelColumn + 1, rowOf("Hold production"))
  assert.deepEqual(side.build.state.held, ["25,10"])
  clickCell(side, side.layout.panelColumn + 1, rowOf("Resume production"))
  assert.deepEqual(side.build.state.held, [])
})
