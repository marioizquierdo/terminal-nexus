// The Aid Station: what Vasse's Aid Station Permit adds, a building that heals (commander-armies.md, her Nexus
// powers: "The Aid Station repairs the units beside it each Battle Round"). The story is the sandbox
// `sandboxes/rules/aid-station-repair.save.json`; here are the rule's edges, each on a few units placed to show one thing
// (the battle engine's healer on a building: `behavior: "support"`, a heal attack, its layers), how a heal looks on
// screen, and its card at the 80 x 24 floor.

import { testBase } from "./starter-fixture.ts"
import { test } from "node:test"
import assert from "node:assert/strict"
import { currentCard } from "../src/build/card.ts"
import type { BuildContext } from "../src/build/state.ts"
import { buildTimeline } from "../src/cli/timeline.ts"
import { CONTENT_ART, PLACEMENT_ART } from "../src/content/art.ts"
import { CARD_TEXT } from "../src/content/cards.ts"
import type { ContentDef } from "../src/content/index.ts"
import { createRegistry, FIXTURE_REGISTRY } from "../src/content/index.ts"
import type { DomainEvent } from "../src/engine/events/types.ts"
import { contextFor, resolvePulse, stepTick } from "../src/engine/pulse/index.ts"
import { openBattle } from "../src/skirmish/opening/index.ts"
import type { PlacementBlock, BattleOpening } from "../src/skirmish/opening/index.ts"
import type { BattlefieldState, PlayerId } from "../src/engine/state/types.ts"
import { placementRun } from "../src/view/placement.ts"
import { COLOR_DEPTHS, DEFAULT_PRESENTATION, EFFECT_RECIPES, MEND_GLYPH, STYLE_ROLES, cellAt, mendTile } from "../src/view/index.ts"
import type { EffectContext, EffectInstance, EffectRecipe } from "../src/view/index.ts"
import { battleRoundScreen } from "./battle-round-frame.ts"
import { ARM, MAXIMUM, MINIMUM, buildSide, compose, keys, panelLines, cardLines } from "./build-helpers.ts"
import { loadSandbox, playSandbox } from "./helpers.ts"

const AID = "building.citizen.aidstation"

/** A trooper that stands where it is put: wounded or not, it only takes hits and patches. */
const STANDING: ContentDef = { ...FIXTURE_REGISTRY.get("unit.citizen.trooper"), id: "unit.test.standing", short: "standing", behavior: "static" }

/** A unit that stands where it is put and hits the nearest enemy beside it, every second, for `damage`. */
const striker = (id: string, damage: number): ContentDef => ({
  id,
  short: id.split(".").at(-1) ?? id,
  layer: "units",
  footprint: [{ x: 0, y: 0 }],
  maxHp: 200,
  speedTier: 2,
  attack: { kind: "melee", range: 1, damage, cooldownTicks: 12 },
  collidesWith: ["obstacles", "units"],
  behavior: "static",
  salvage: 0,
})

const REGISTRY = createRegistry([
  ...FIXTURE_REGISTRY.ids().map((id) => FIXTURE_REGISTRY.get(id)),
  STANDING,
  striker("unit.test.striker", 11),
  striker("unit.test.pricker", 1),
])

/** One placement: a content at a tile (a building by its centre tile, as a map writes it), and its health. */
type Placed = readonly [x: number, y: number, content: string, hp?: number]

/** One side's placement block. */
function block(placed: readonly Placed[]): PlacementBlock {
  const symbols = "abcdefghijklmnopqrstuvwxyz"
  const rows: string[][] = []
  const legend: Record<string, { content: string; hp?: number }> = {}
  placed.forEach(([x, y, content, hp], index) => {
    const symbol = symbols[index] as string
    while (rows.length <= y) rows.push([])
    const row = rows[y] as string[]
    while (row.length <= x) row.push(" ")
    row[x] = symbol
    legend[symbol] = hp === undefined ? { content } : { content, hp }
  })
  return { rows: rows.map((row) => row.join("")), legend }
}

/** The raid's Nexus, alone in the far corner: it keeps a battle going to its last tick and is in nobody's range. */
const FAR_NEXUS: Placed = [16, 8, "building.ravel.nexus"]

/** A small battlefield with each side placed as given, resolved tick by tick for `ticks`: every event, and every state. */
function run(sides: Readonly<Record<PlayerId, readonly Placed[]>>, ticks: number): { events: DomainEvent[]; states: BattlefieldState[] } {
  const opening: BattleOpening = {
    id: "aid-station-edges",
    name: "aid station edges",
    size: { width: 20, height: 10 },
    seed: 1,
    pulseTicks: ticks,
    terrain: Array.from({ length: 10 }, () => ".".repeat(20)),
    terrainLegend: { ".": "terrain.plain" },
    placements: { A: block(sides.A), B: block(sides.B) },
  }
  const loaded = openBattle(opening, { registry: REGISTRY })
  const context = contextFor(loaded.state, REGISTRY, ticks)
  const events: DomainEvent[] = []
  const states: BattlefieldState[] = [loaded.state]
  let state = loaded.state
  while (state.outcome === null && state.tick < ticks) {
    const result = stepTick(state, context)
    state = result.state
    states.push(state)
    events.push(...result.events)
  }
  return { events, states }
}

type Heal = Extract<DomainEvent, { kind: "heal.applied" }>
const healsOf = (events: readonly DomainEvent[]): Heal[] => events.filter((event): event is Heal => event.kind === "heal.applied")
const at = (state: BattlefieldState | undefined, x: number, y: number) => state?.entities.find((entity) => entity.anchor.x === x && entity.anchor.y === y)

// --- The content ---------------------------------------------------------------------------------------

test("the Aid Station is a one-tile building that heals the units of its side, and never moves", () => {
  const station = FIXTURE_REGISTRY.get(AID)
  assert.equal(station.layer, "obstacles")
  assert.equal(station.movementRate, undefined, "a building that heals has no way to move")
  assert.equal(station.behavior, "support", "it seeks wounded allies, never an enemy")
  assert.deepEqual(station.attack, { kind: "heal", range: 2, damage: 4, cooldownTicks: 18 })
  assert.deepEqual(station.targetLayers, ["workers", "units", "air"], "it mends units, never a building")
  assert.deepEqual(CONTENT_ART[AID], ["+"])
  // Its placement frames go up in place, then the finished cross.
  assert.deepEqual(placementRun(AID, station.footprint), PLACEMENT_ART[AID])
  assert.ok((PLACEMENT_ART[AID] ?? []).every((frame) => frame.length === 1 && frame[0]?.length === 1 && frame[0] !== "+"))
})

// --- The rule's edges ----------------------------------------------------------------------------------

test("it mends the wounded units of its side within its range — beside it and two columns either side — nearest first, 4 a patch every second and a half, never past full", () => {
  // A row counts two columns: a range of 2 is the four tiles touching it and two columns either side; its corners are
  // three away.
  const { events, states } = run(
    {
      A: [
        [5, 3, AID],
        [6, 3, "unit.test.standing", 31], // touching, east: the nearest
        [5, 4, "unit.test.standing", 35], // touching, below: two away
        [3, 3, "unit.test.standing", 35], // two columns west
        [6, 4, "unit.test.standing", 30], // its corner: three away
        [8, 3, "unit.test.standing", 30], // three columns east
        [5, 5, "unit.test.standing", 30], // two rows below: four away
      ],
      B: [FAR_NEXUS],
    },
    220,
  )
  const heals = healsOf(events)
  const final = states.at(-1)
  for (const [x, y] of [[6, 3], [5, 4], [3, 3]] as const) {
    assert.equal(at(final, x, y)?.hp, 40, `the unit at ${x},${y}, within its range, was not mended to full`)
  }
  for (const [x, y] of [[6, 4], [8, 3], [5, 5]] as const) {
    assert.equal(at(final, x, y)?.hp, 30, `the unit at ${x},${y}, beyond its range, was mended`)
  }
  // Nearest first: the one touching it is patched to full before any other, the last patch only what was missing.
  const east = at(states[0], 6, 3)?.id
  assert.deepEqual(heals.slice(0, 3).map((heal) => [heal.entity, heal.amount, heal.hpAfter]), [[east, 4, 35], [east, 4, 39], [east, 1, 40]])
  // One patch at a time, a second and a half apart, each at most 4 and never past full.
  heals.forEach((heal, index) => {
    assert.equal(heal.tick, 1 + 18 * index, `patch ${index + 1} came at tick ${heal.tick}`)
    assert.ok(heal.amount >= 1 && heal.amount <= 4 && heal.hpAfter <= 40)
  })
  assert.equal(heals.length, 3 + 2 + 2)
  const launched = events.filter((event) => event.kind === "attack.launched")
  assert.ok(launched.every((event) => event.kind === "attack.launched" && event.attackKind === "heal" && event.damage === 4))
})

test("it never mends an enemy, a building or itself, and never moves", () => {
  // A wounded raid unit stands beside it and pricks it every second; a wounded Barracks of its own side touches it.
  const { events, states } = run(
    {
      A: [
        [3, 3, "building.citizen.barracks", 50], // its tiles 2..4, 3..4: touching the station
        [5, 3, AID],
        [9, 7, "unit.test.standing"], // the side's one unit, unhurt and far away
      ],
      B: [[6, 3, "unit.test.pricker", 20], FAR_NEXUS],
    },
    150,
  )
  assert.deepEqual(healsOf(events), [], "the station mended something")
  const station = states[0]?.entities.find((entity) => entity.contentId === AID)
  assert.ok(station !== undefined)
  assert.ok(
    !events.some(
      (event) =>
        (event.kind === "target.selected" && event.ordinal === station.ordinal) || (event.kind === "attack.launched" && event.attackerOrdinal === station.ordinal),
    ),
    "it chose something to mend",
  )
  const final = states.at(-1)
  const after = final?.entities.find((entity) => entity.ordinal === station.ordinal)
  assert.ok(after !== undefined && after.hp < 60, "the raid unit never wounded the station")
  assert.equal(final?.entities.find((entity) => entity.contentId === "building.citizen.barracks")?.hp, 50)
  assert.equal(final?.entities.find((entity) => entity.player === "B" && entity.contentId === "unit.test.pricker")?.hp, 20)
  // It stands where it was placed, every tick.
  for (const state of states) assert.deepEqual(state.entities.find((entity) => entity.ordinal === station.ordinal)?.anchor, { x: 5, y: 3 })
  assert.ok(!events.some((event) => (event.kind === "entity.moved" || event.kind === "move.intended") && event.entity === station.id))
})

test("a patch lands after the tick's blows: a unit a blow kills is never saved by it", () => {
  // The trooper beside it has 5 health and a striker beside it: the blow and the patch come in the same tick, the
  // blow first, so the trooper falls and the patch is never made.
  const { events, states } = run({ A: [[5, 3, AID], [6, 3, "unit.test.standing", 5], [9, 7, "unit.test.standing"]], B: [[7, 3, "unit.test.striker"], FAR_NEXUS] }, 30)
  const station = states[0]?.entities.find((entity) => entity.contentId === AID)
  const fell = events.find(
    (event): event is Extract<DomainEvent, { kind: "entity.died" }> => event.kind === "entity.died" && event.contentId === "unit.test.standing",
  )
  assert.equal(fell?.tick, 1, "the trooper beside it did not fall to the first blow")
  // It had chosen the trooper to mend that tick; the blow came first.
  assert.ok(events.some((event) => event.kind === "target.selected" && event.tick === 1 && event.entity === station?.id && event.target === fell?.entity))
  assert.deepEqual(healsOf(events), [], "a patch was made on a unit a blow killed")
})

// --- The sandbox ------------------------------------------------------------------------------------

test("aid-station-repair: the trooper beside the station wins its battle and is mended to full; the same battle beyond its range is a mutual kill", async () => {
  const { run: battle } = await playSandbox("aid-station-repair.save.json")
  const opening = battle.initialState.entities
  const station = opening.find((entity) => entity.contentId === AID)
  const barracks = opening.find((entity) => entity.contentId === "building.bench.barracks")
  assert.ok(station !== undefined && barracks !== undefined)
  const heals = healsOf(battle.events)
  assert.ok(heals.length > 0, "the station mended nobody")
  // Every patch lands on the trooper beside it, from it, 4 at a time and never past full; the last only what was missing.
  for (const heal of heals) {
    assert.deepEqual([heal.entity, heal.source], ["A:trooper#3", station.id], `a patch at tick ${heal.tick} went elsewhere`)
    assert.ok(heal.amount <= 4 && heal.hpAfter <= 40)
  }
  assert.deepEqual([heals.at(-1)?.amount, heals.at(-1)?.hpAfter], [2, 40], "the last patch was not only what was missing")
  // The battle beside it is won; the same battle five rows below, beyond its range, ends with both down at once.
  const fell = (entity: string): number | undefined => battle.events.find((event) => event.kind === "entity.died" && event.entity === entity)?.tick
  assert.equal(fell("A:trooper#3"), undefined, "the trooper beside the station fell")
  assert.equal(fell("B:trooper#4"), fell("A:trooper#5"))
  assert.equal(fell("A:trooper#5"), fell("B:trooper#6"))
  const final = battle.finalState.entities
  assert.equal(final.find((entity) => entity.id === "A:trooper#3")?.hp, 40, "the trooper beside it was not mended to full")
  // Never the raid's wounded trooper inside its range, never the wounded Barracks beside it, and it never moves.
  assert.ok(battle.events.some((event) => event.kind === "damage.applied" && event.entity === "B:trooper#4"))
  assert.equal(final.find((entity) => entity.id === barracks.id)?.hp, 60)
  assert.deepEqual(final.find((entity) => entity.id === station.id)?.anchor, station.anchor)
  assert.deepEqual([battle.finalState.outcome?.winner, battle.finalState.outcome?.reason], [null, "tick-limit"])
})

test("the Aid Station's battle hashes the same every run, and it is pinned: a change to it is a change on purpose", async () => {
  const runs = await Promise.all([1, 2, 3].map(() => playSandbox("aid-station-repair.save.json")))
  for (const { run: battle } of runs) assert.deepEqual([battle.stateHash, battle.eventsHash], PINNED_AID_STATION)
  // One call and tick by tick agree.
  const opening = await loadSandbox("aid-station-repair.save.json")
  const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY })
  const whole = resolvePulse({ initialState: loaded.state, registry: loaded.registry, pulseTicks: opening.pulseTicks, seed: opening.seed })
  assert.deepEqual([whole.stateHash, whole.eventsHash], PINNED_AID_STATION)
})

test("the bench medic, the one healer before buildings could heal, heals exactly as it did: its battle is the one it always was", async () => {
  // A healer's wounded allies are now narrowed by its layers (`perception.ts`); the medic names none, so nothing it
  // does may move by that rule. These are its battle's hashes, pinned again when units came to walk by routes.
  const { run: battle } = await playSandbox("bench-medic-support.save.json")
  assert.deepEqual([battle.stateHash, battle.eventsHash], PINNED_MEDIC)
})

// Pinned again when the Nexus came to fight back: its shots are among the battle's.
// Pinned again when a unit came to keep the target it holds until it falls, or goes 30 ticks unable to strike it
// (commitment), the healer to keep its patient while it is wounded, and a building to take only what its attack reaches.
// Its state's hash pinned again when every map came to give each side that fights a goal: the raid now has a rally area
// of its own, where the station's side stands, carried in the state; its events are the same battle's.
// Pinned again when a building in a sandbox came to train as its card says: the sandbox's Barracks became the bench's Practice Barracks, which trains nothing, so the battle is the same one under another content id.
// Pinned again when the state's grid field came to be named terrain: the same battle, hashed under the new name.
// Pinned again when army groups came: the half-speed rule within an army group, ahead meaning nearer its nearest enemy army group, and an army group that arrives at its rally point forming up there: the raid's walk to the station's side moved.
// Both state hashes pinned again when the state's targets field came to be named rallyAreas: the same battles (events
// unchanged), hashed under the new name.
// Pinned again, state and events, because content ids came to say building instead of structure: the same battle, hashed under the new ids.
const PINNED_AID_STATION = [
  "7aa4a5eef0a0e6c478f555e54be60101f5ef3851ebf50ee5c38013b3ab206a17",
  "fce48976bf4e31aac60b58e73e5fb535e23af4eaf1b6cba697d3cfd609382c1c",
]
// Its state's hash was the one from before the Aid Station, its events' pinned again when a unit among equally near
// enemies came to keep the one it holds, then take the weakest (no side wins by where it stands): the same battle,
// told with other target events. Both pinned again when units came to walk by routes: the battle's walks changed,
// not what the medic heals.
// Pinned again when a unit came to keep the target it holds until it falls, or goes 30 ticks unable to strike it
// (commitment), the healer to keep its patient while it is wounded, and a building to take only what its attack reaches.
// Both pinned again when every map came to give each side that fights a goal: each side heads for where the other
// stands rather than for the nearest enemy anywhere, so the walks changed, not what the medic heals.
// Pinned again when the state's grid field came to be named terrain: the same battle, hashed under the new name.
// Pinned again when army groups came: the half-speed rule within an army group, ahead meaning nearer its nearest enemy army group, and an army group that arrives at its rally point forming up there: the walks changed, not what the medic heals.
const PINNED_MEDIC = [
  "a880c0d09b9ec6efee98c1828e2d3ec9bca659d20f66dcea5c304e7b8d3ac69f",
  "568183d507c428223a18968ca6b7d3502f0c5cb721642e2fefab0c73f180b4f9",
]

// --- How a heal looks ----------------------------------------------------------------------------------

test("a heal shows on screen: a cross of light beside the mended unit, then risen a row and dim — never on a unit, never as bold as the station; reduced motion holds it", async () => {
  const opening = await loadSandbox("aid-station-repair.save.json")
  const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY, seed: opening.seed })
  const timeline = buildTimeline(opening, loaded.state, loaded.registry, opening.pulseTicks, opening.seed)
  // A patch with nothing else happening: the battles are over, the trooper beside the station stands at the line.
  const patch = timeline.events.find((event) => event.kind === "heal.applied" && event.tick > 70)
  assert.ok(patch !== undefined && patch.kind === "heal.applied")
  const mended = timeline.states[patch.tick]?.entities.find((entity) => entity.ordinal === patch.ordinal)
  assert.ok(mended !== undefined)
  const tickMs = 1000 / timeline.ticksPerSecond
  const screen = battleRoundScreen(timeline)
  const above = screen.cellOf({ x: mended.anchor.x, y: mended.anchor.y - 1 })
  const higher = screen.cellOf({ x: mended.anchor.x, y: mended.anchor.y - 2 })
  const own = screen.cellOf(mended.anchor)
  for (const colors of ["monochrome", "truecolor"] as const) {
    const landing = screen.frameAt((patch.tick + 1) * tickMs, colors)
    assert.equal(cellAt(landing, above.x, above.y).glyph, MEND_GLYPH, `${colors}: no cross above the mended unit`)
    assert.deepEqual(cellAt(landing, above.x, above.y).style, { fgRole: "fx.flash" })
    assert.equal(cellAt(landing, own.x, own.y).glyph, "t", "the mended unit's own glyph was replaced")
    const rising = screen.frameAt((patch.tick + 3) * tickMs, colors)
    assert.equal(cellAt(rising, higher.x, higher.y).glyph, MEND_GLYPH, `${colors}: the cross did not rise`)
    assert.deepEqual(cellAt(rising, higher.x, higher.y).style, { fgRole: "fx.flash", dim: true })
    // Reduced motion: the cross held where it landed, no rise.
    const still = battleRoundScreen(timeline, { presentation: { ...DEFAULT_PRESENTATION, reducedMotion: true } })
    const held = still.frameAt((patch.tick + 3) * tickMs, colors)
    assert.equal(cellAt(held, above.x, above.y).glyph, MEND_GLYPH, `${colors}: reduced motion dropped the cross`)
    assert.notEqual(cellAt(held, higher.x, higher.y).glyph, MEND_GLYPH, `${colors}: reduced motion still rose`)
  }
  // With effects off, the same moment shows nothing there: the cross is the heal's, and only presentation's.
  const off = battleRoundScreen(timeline, { presentation: { ...DEFAULT_PRESENTATION, effects: false } })
  assert.notEqual(cellAt(off.frameAt((patch.tick + 1) * tickMs, "monochrome"), above.x, above.y).glyph, MEND_GLYPH)
})

test("a heal's mark keeps the effect contract: a pure function of time, one ASCII cell in a declared role, all three forms at the impact beat", () => {
  const found = EFFECT_RECIPES["fx.impact.burst"]
  assert.ok(found !== undefined)
  const recipe: EffectRecipe = found
  const instance: EffectInstance = {
    recipe: "fx.impact.burst",
    band: "effects",
    startMs: 1000,
    durationMs: 360,
    origin: { x: 10, y: 5 },
    family: "citizen",
    params: { amount: 4, heal: 1 },
  }
  const context = (overrides: Partial<EffectContext> = {}): EffectContext => ({ timeMs: 1000, cosmeticSeed: 0x0c05e7, reducedMotion: false, colors: "color256", ...overrides })
  const times = [1000, 1090, 1179, 1180, 1270, 1359]
  const forwards = times.map((timeMs) => JSON.stringify(recipe(instance, context({ timeMs }))))
  const backwards = [...times].reverse().map((timeMs) => JSON.stringify(recipe(instance, context({ timeMs })))).reverse()
  assert.deepEqual(backwards, forwards)
  for (const colors of COLOR_DEPTHS) {
    for (const reducedMotion of [false, true]) {
      for (let timeMs = instance.startMs; timeMs < instance.startMs + instance.durationMs; timeMs += 11) {
        const cells = recipe(instance, context({ timeMs, colors, reducedMotion }))
        assert.equal(cells.length, 1)
        for (const cell of cells) {
          assert.equal(cell.glyph, MEND_GLYPH)
          assert.ok(cell.role !== undefined && (STYLE_ROLES as readonly string[]).includes(cell.role))
          assert.equal(cell.role, "fx.flash", "a heal is drawn as light, in no side's colour")
          assert.notEqual(cell.bold, true, "a heal's cross took a building's weight, as the Aid Station beside it is drawn")
          assert.equal(cell.fade, undefined, "a heal's mark thins, it does not fade")
        }
      }
    }
  }
  const impact = instance.startMs + instance.durationMs * 0.25
  for (const ctx of [context({ timeMs: impact, colors: "truecolor" }), context({ timeMs: impact, reducedMotion: true }), context({ timeMs: impact, colors: "monochrome" })]) {
    assert.deepEqual(recipe(instance, ctx), [{ tile: { x: 10, y: 5 }, glyph: MEND_GLYPH, role: "fx.flash" }])
  }
  // A hit is still a hit: without the heal form, the burst is the impact it always was.
  const { heal: _heal, ...hit } = instance.params
  assert.notEqual(recipe({ ...instance, params: hit }, context({ timeMs: impact }))[0]?.glyph, undefined)
  assert.notDeepEqual(recipe({ ...instance, params: hit }, context({ timeMs: impact })), recipe(instance, context({ timeMs: impact })))
})

test("a heal's mark goes on the first open tile beside the mended unit: above, right, left, then below — never on a unit, rock or off the battlefield", () => {
  const opening: BattleOpening = {
    id: "mend-tile",
    name: "mend tile",
    size: { width: 8, height: 6 },
    seed: 1,
    pulseTicks: 1,
    terrain: ["........", "...#....", "........", "........", "........", "........"],
    terrainLegend: { ".": "terrain.plain", "#": "terrain.rock" },
    placements: {
      A: block([[3, 2, "unit.test.standing"], [4, 2, "unit.test.standing"], [2, 2, "unit.test.standing"], [0, 0, "unit.test.standing"], [5, 4, "unit.citizen.hauler"]]),
    },
  }
  const { state } = openBattle(opening, { registry: REGISTRY })
  const footprint = REGISTRY.get("unit.test.standing").footprint
  // Rock above, a unit on either side: below.
  assert.deepEqual(mendTile(state, REGISTRY, { x: 3, y: 2 }, footprint), { x: 3, y: 3 })
  // Open above.
  assert.deepEqual(mendTile(state, REGISTRY, { x: 4, y: 2 }, footprint), { x: 4, y: 1 })
  // In the corner: off the battlefield above and to the left, so to the right.
  assert.deepEqual(mendTile(state, REGISTRY, { x: 0, y: 0 }, footprint), { x: 1, y: 0 })
  // A three-tile hauler (anchored at 4,4): above the middle of it.
  assert.deepEqual(mendTile(state, REGISTRY, { x: 4, y: 4 }, REGISTRY.get("unit.citizen.hauler").footprint), { x: 5, y: 3 })
  // Every side taken: nowhere.
  const boxed: BattleOpening = { ...opening, terrain: ["........", "........", "........", "........", "........", "........"], placements: { A: block([[3, 2, "unit.test.standing"], [3, 1, "unit.test.standing"], [4, 2, "unit.test.standing"], [2, 2, "unit.test.standing"], [3, 3, "unit.test.standing"]]) } }
  assert.equal(mendTile(openBattle(boxed, { registry: REGISTRY }).state, REGISTRY, { x: 3, y: 2 }, footprint), null)
})

// --- Its card --------------------------------------------------------------------------------------------

/** PERIMETER's Build Phase with the Aid Station on its build menu, as Aid Station Permit puts it: the fourth
 *  row, after the buildings already there. */
function withAidStation(): BuildContext {
  const context = testBase()
  const hotkey = String(context.buildMenu.length + 1)
  return { ...context, buildMenu: [...context.buildMenu, { hotkey, contentId: AID, label: CARD_TEXT[AID]?.title ?? AID, cost: 25 }] }
}

test("the Aid Station's card fits the panel whole — its subtitle on one line, its description never cut, Place under the main actions — at 80x24 and 104x32, in ASCII and Unicode", () => {
  for (const terminal of [MINIMUM, MAXIMUM]) {
    for (const pack of ["ascii", "unicode"] as const) {
      const where = `${terminal.columns}x${terminal.rows}, ${pack}`
      const context = withAidStation()
      const side = buildSide({ context, terminal })
      keys(side, ARM(context.buildMenu.length))
      const card = currentCard(side.context, side.build.state)
      assert.ok(card !== null && card.icon.kind === "entity" && card.icon.contentId === AID, `${where}: the Aid Station's card is not showing`)
      assert.equal(card.title, "Aid Station")
      const lines = cardLines(side, compose(side, { glyphPack: pack }))
      assert.match(lines[0] as string, /^\+ +Aid Station/, `${where}: the icon and title`)
      assert.equal(lines[1]?.trim().endsWith(card.subtitle), true, `${where}: the subtitle is not on one line under the title`)
      const body = lines.slice(2).map((line) => line.trim()).filter((line) => line !== "")
      assert.ok(body.join(" ").startsWith(card.description), `${where}: the description is cut`)
      for (const stat of card.stats) {
        assert.ok(body.some((line) => line.startsWith(stat.label) && line.endsWith(stat.value)), `${where}: ${stat.label} is missing`)
      }
      for (const label of ["COST", "HEALTH", "SIZE", "RANGE", "BUILD RANGE"]) {
        assert.ok(card.stats.some((stat) => stat.label === label), `${where}: no ${label} row`)
      }
      // Its Place is the context's action, under the main actions.
      assert.ok(panelLines(side, compose(side, { glyphPack: pack })).some((line) => line.trim() === "[enter] Place"), `${where}: no Place`)
      assert.ok(!body.includes("[esc] Cancel"), `${where}: a Cancel row: Esc cancels, with no row`)
    }
  }
})
