// A side's rally area (docs/system-design/pulse.md, perception and intents): the region a story level names for
// the player's troops — the owner: "the story levels should have a target well defined so it is predictable
// where your troops are moving". Its fighting units head for it, engage what comes within their range on the
// way, and stand there. The story is the sandbox `sandboxes/rules/rally-head-engage-stand.save.json`
// (tests/sandboxes.test.ts); here are the rule's edges, and the state that carries a rally area.

import { test } from "node:test"
import assert from "node:assert/strict"
import { FIXTURE_REGISTRY } from "../src/content/index.ts"
import type { ContentDef } from "../src/content/index.ts"
import type { DomainEvent } from "../src/engine/events/types.ts"
import { contextFor, stepTick } from "../src/engine/pulse/index.ts"
import { VISION, visionOf, followsRally } from "../src/engine/pulse/rally-area.ts"
import { openBattle } from "../src/skirmish/opening/index.ts"
import type { PlacementBlock, BattleOpening } from "../src/skirmish/opening/index.ts"
import { OpeningError } from "../src/skirmish/opening/index.ts"
import { hashState, parseState, serializeState } from "../src/engine/state/serialize.ts"
import type { BattlefieldState, PlayerId, RallyArea } from "../src/engine/state/types.ts"

type Placed = readonly [x: number, y: number, content: string]

/** One side's placement block: each content at its tile (a structure by its centre tile, as a map writes it). */
function block(placed: readonly Placed[]): PlacementBlock {
  const symbols = "abcdefghijklmnopqrstuvwxyz"
  const rows: string[][] = []
  const legend: Record<string, { content: string }> = {}
  placed.forEach(([x, y, content], index) => {
    const symbol = symbols[index] as string
    while (rows.length <= y) rows.push([])
    const row = rows[y] as string[]
    while (row.length <= x) row.push(" ")
    row[x] = symbol
    legend[symbol] = { content }
  })
  return { rows: rows.map((row) => row.join("")), legend }
}

/** A 24 x 12 open battlefield with each side placed as given and A's rally area, resolved tick by tick. */
function run(sides: Readonly<Partial<Record<PlayerId, readonly Placed[]>>>, area: RallyArea, ticks: number): Readonly<{ states: BattlefieldState[]; events: DomainEvent[] }> {
  const placements: Partial<Record<PlayerId, PlacementBlock>> = {}
  for (const side of ["A", "B"] as const) {
    const placed = sides[side]
    if (placed !== undefined) placements[side] = block(placed)
  }
  const opening: BattleOpening = {
    id: "rally-area-edges",
    name: "rally area edges",
    size: { preset: "small-wide" },
    seed: 1,
    pulseTicks: ticks,
    terrain: Array.from({ length: 12 }, () => ".".repeat(24)),
    terrainLegend: { ".": "terrain.plain" },
    placements,
    rallyAreas: { A: area },
  }
  const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY })
  const context = contextFor(loaded.state, FIXTURE_REGISTRY, ticks)
  const states: BattlefieldState[] = [loaded.state]
  const events: DomainEvent[] = []
  let state = loaded.state
  while (state.outcome === null && state.tick < ticks) {
    const result = stepTick(state, context)
    state = result.state
    states.push(state)
    events.push(...result.events)
  }
  return { states, events }
}

const TROOPER = "unit.citizen.trooper"
const inside = (area: RallyArea, x: number, y: number): boolean => x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height

test("a unit turns from its side's rally area on what comes within its range, and never less than its own attack's", () => {
  const trooper = FIXTURE_REGISTRY.get(TROOPER)
  assert.equal(visionOf(trooper), VISION)
  assert.equal(VISION, 6)
  const longGun: ContentDef = { ...trooper, attack: { kind: "ranged", range: 10, damage: 5, cooldownTicks: 12 } }
  assert.equal(visionOf(longGun), 10, "a unit would walk past an enemy it could have shot")
  // Only a unit that moves and fights follows a rally area: not a worker that flees, a healer, or a building.
  assert.ok(followsRally(trooper))
  assert.ok(followsRally(FIXTURE_REGISTRY.get("unit.citizen.vasse")))
  assert.ok(!followsRally(FIXTURE_REGISTRY.get("unit.citizen.worker")))
  assert.ok(!followsRally(FIXTURE_REGISTRY.get("unit.bench.medic")))
  assert.ok(!followsRally(FIXTURE_REGISTRY.get("structure.citizen.barracks")))
  assert.ok(!followsRally(FIXTURE_REGISTRY.get("structure.bench.beamturret")))
})

test("an army group that arrives at its rally area forms up on it in ranks facing the enemy, and then nobody presses: no step, no blocked claim", () => {
  // Six troopers and a rally area two tiles wide; B's Nexus, the nearest enemy army group, to the east (and a little north).
  // Their army group's centre comes within 5 tiles of the rally area with no enemy in sight: it has arrived (the owner,
  // 2026-11-26, F338), and each walks to its slot. Ranks of four and two (about twice as wide as deep), the front rank
  // on the rally area's middle column (of its two, the one further back: x 12), the second two columns behind it, facing
  // east; from then on still. This replaced the rule that filled the rally area and gathered the rest beside it.
  const area = { x: 12, y: 5, width: 2, height: 1 }
  const squad: Placed[] = [[2, 3, TROOPER], [2, 4, TROOPER], [2, 5, TROOPER], [2, 6, TROOPER], [2, 7, TROOPER], [3, 5, TROOPER]]
  const { states, events } = run({ A: squad, B: [[22, 0, "structure.ravel.nexus"]] }, area, 240)
  const last = states.at(-1) as BattlefieldState
  const troops = last.entities.filter((entity) => entity.player === "A")
  const columns = troops.map((entity) => entity.anchor.x).sort((a, b) => a - b)
  assert.deepEqual(columns, [10, 10, 12, 12, 12, 12], `not in ranks: ${troops.map((entity) => `${entity.anchor.x},${entity.anchor.y}`)}`)
  // Each rank stands across the line, a row apart, round the rally area's row.
  const front = troops.filter((entity) => entity.anchor.x === 12).map((entity) => entity.anchor.y).sort((a, b) => a - b)
  assert.deepEqual(front, [3, 4, 5, 6])
  const settled = events.filter((event) => event.kind === "entity.moved").reduce((latest, event) => Math.max(latest, event.tick), 0)
  assert.ok(settled < 120, `still moving at tick ${settled}`)
  assert.ok(!events.some((event) => event.kind === "move.blocked" && event.tick > settled), "a formed unit kept pressing on the others")
})

test("a building of the side standing in its rally area is where they gather round, rather than press on it", () => {
  // A Turret on the rally area's only tile: the troopers come up against it and stand round it.
  const area = { x: 12, y: 5, width: 1, height: 1 }
  const { states, events } = run(
    { A: [[2, 4, TROOPER], [2, 5, TROOPER], [2, 6, TROOPER], [12, 5, "structure.bench.beamturret"]], B: [[22, 0, "structure.ravel.nexus"]] },
    area,
    240,
  )
  const troops = (states.at(-1) as BattlefieldState).entities.filter((entity) => entity.player === "A" && entity.contentId === TROOPER)
  assert.equal(troops.length, 3)
  assert.ok(troops.some((entity) => Math.abs(entity.anchor.x - 12) + Math.abs(entity.anchor.y - 5) === 1), "nobody reached the Turret")
  const settled = events.filter((event) => event.kind === "entity.moved").reduce((latest, event) => Math.max(latest, event.tick), 0)
  assert.ok(settled < 120, `still moving at tick ${settled}`)
  assert.ok(!events.some((event) => event.kind === "move.blocked" && event.tick > settled), "a trooper kept pressing on the Turret")
})

test("a state carries a side's rally area only when it has one, round-trips it byte for byte, and refuses a malformed one", () => {
  const { states } = run({ A: [[2, 5, TROOPER]], B: [[22, 0, "structure.ravel.nexus"]] }, { x: 12, y: 5, width: 2, height: 1 }, 2)
  const state = states.at(-1) as BattlefieldState
  assert.deepEqual(state.rallyAreas, { A: { x: 12, y: 5, width: 2, height: 1 } })
  const text = serializeState(state)
  assert.equal(serializeState(parseState(text)), text)
  assert.equal(hashState(parseState(text)), hashState(state))
  // With no rally area the field is not there at all: the state's bytes are a battle's before rallyAreas.
  const { rallyAreas: _rallyAreas, ...bare } = state
  assert.doesNotMatch(serializeState(bare), /rallyAreas/)
  const broken = (rallyAreas: unknown): string => JSON.stringify({ ...JSON.parse(text), rallyAreas })
  assert.throws(() => parseState(broken({})), /state rallyAreas is empty/)
  assert.throws(() => parseState(broken({ C: { x: 1, y: 1, width: 1, height: 1 } })), /unknown side C/)
  assert.throws(() => parseState(broken({ A: { x: 23, y: 1, width: 2, height: 1 } })), /reaches off the 24x12 battlefield/)
  assert.throws(() => parseState(broken({ A: { x: 1, y: 1, width: 0, height: 1 } })), /not a rectangle of whole tiles/)
})

test("a map's rally area is checked when it loads: on the battlefield, whole tiles, and ground its units can stand on", () => {
  const opening = (rallyAreas: BattleOpening["rallyAreas"], terrain = Array.from({ length: 12 }, () => ".".repeat(24))): BattleOpening => ({
    id: "rally-area-load",
    name: "rally area load",
    size: { preset: "small-wide" },
    seed: 1,
    pulseTicks: 12,
    terrain,
    terrainLegend: { ".": "terrain.plain", "#": "terrain.rock" },
    placements: { A: block([[2, 5, TROOPER]]) },
    ...(rallyAreas === undefined ? {} : { rallyAreas }),
  })
  assert.equal(openBattle(opening(undefined)).state.rallyAreas, undefined)
  assert.deepEqual(openBattle(opening({ A: { x: 3, y: 3, width: 2, height: 2 } })).state.rallyAreas, { A: { x: 3, y: 3, width: 2, height: 2 } })
  assert.throws(() => openBattle(opening({ A: { x: 23, y: 3, width: 2, height: 2 } })), (error: unknown) => error instanceof OpeningError && /reaches off the 24x12 battlefield/.test(error.message))
  assert.throws(() => openBattle(opening({ A: { x: 3, y: 3, width: 0, height: 2 } })), /whole tiles, at least one wide and tall/)
  const rocky = Array.from({ length: 12 }, (_, y) => (y === 4 ? "....#..................." : ".".repeat(24)))
  assert.throws(() => openBattle(opening({ A: { x: 3, y: 3, width: 2, height: 2 } }, rocky)), /covers \(4,4\), which is impassable terrain.rock/)
})
