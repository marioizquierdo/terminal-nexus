// The regroup between a battle's (and a run's) Battle Rounds (`src/between-rounds/regroup.ts`): the survivors stay on the battlefield,
// step back from a fight and form up across their march line, worked out from the round's end alone. Rules-layer code
// beside the battle engine, so these are the battle engine's kind of tests: exact states, exact hashes, no screen.

import { test } from "node:test"
import assert from "node:assert/strict"
import { FIXTURE_REGISTRY } from "../src/content/index.ts"
import type { ContentRegistry } from "../src/content/index.ts"
import { tileDistance, tilesOf } from "../src/engine/geometry/coords.ts"
import type { Coord, MapTerrain, TerrainId } from "../src/engine/geometry/types.ts"
import { FRONT_GAP, REGROUP_TICKS, centreTile, openingState, regroup, regroupAt, standDown } from "../src/between-rounds/index.ts"
import type { Force, RegroupResult, BuildingPlacement } from "../src/between-rounds/index.ts"
import { hashState } from "../src/engine/state/serialize.ts"
import type { EntityState, BattlefieldState, RallyArea } from "../src/engine/state/types.ts"
import { BATTLE_ROUND_TICKS, briefOf, beginBattle, playRound, scriptedPlayer } from "../src/battle/index.ts"
import type { BattleState, Side } from "../src/battle/index.ts"
import { createHash } from "node:crypto"

const NEXUS = "building.citizen.nexus"
const TROOPER = "unit.citizen.trooper"
const MARKSMAN = "unit.citizen.marksman"
const VASSE = "unit.citizen.vasse"

function terrainOf(rows: readonly string[]): MapTerrain {
  const ids: Record<string, TerrainId> = { ".": "terrain.plain", "#": "terrain.rock" }
  return { width: rows[0]?.length ?? 0, height: rows.length, tiles: rows.flatMap((row) => [...row].map((character) => ids[character] as TerrainId)) }
}

/** A field 60 wide and 21 tall, open, a Nexus at each end of the middle row. */
const FIELD = terrainOf(Array.from({ length: 21 }, () => ".".repeat(60)))
const NEXUSES: readonly BuildingPlacement[] = [
  { contentId: NEXUS, player: "A", anchor: { x: 2, y: 9 } },
  { contentId: NEXUS, player: "B", anchor: { x: 55, y: 9 } },
]

function stateOf(forces: readonly Force[], buildings: readonly BuildingPlacement[] = NEXUSES): BattlefieldState {
  return openingState({ terrain: FIELD, registry: FIXTURE_REGISTRY, buildings, setup: { seed: 11, pulseTicks: 360, forces } })
}

const definitionOf = (entity: EntityState) => FIXTURE_REGISTRY.get(entity.contentId)
const units = (state: BattlefieldState, player?: Side): EntityState[] =>
  state.entities.filter((entity) => definitionOf(entity).layer !== "obstacles" && (player === undefined || entity.player === player))

/** Every tile a body covers, keyed, for overlap checks. */
function assertNoOverlap(state: BattlefieldState, definition: (entity: EntityState) => { layer: string; footprint: readonly Coord[] }, label: string): void {
  const bodies = state.entities.filter((entity) => definition(entity).layer !== "obstacles")
  const keys = bodies.flatMap((entity) => tilesOf(entity.anchor, definition(entity).footprint).map((tile) => `${tile.x},${tile.y}`))
  assert.equal(new Set(keys).size, keys.length, `${label}: two survivors on one tile`)
  // Nobody on the other side's buildings.
  const built = new Map<string, string>()
  for (const entity of state.entities) {
    if (definition(entity).layer !== "obstacles") continue
    for (const tile of tilesOf(entity.anchor, definition(entity).footprint)) built.set(`${tile.x},${tile.y}`, entity.player)
  }
  for (const entity of bodies) {
    for (const tile of tilesOf(entity.anchor, definition(entity).footprint)) {
      const owner = built.get(`${tile.x},${tile.y}`)
      assert.ok(owner === undefined || owner === entity.player, `${label}: ${entity.id} stands inside the enemy's building at ${tile.x},${tile.y}`)
    }
  }
}

const pathsHash = (result: RegroupResult): string => createHash("sha256").update(JSON.stringify(result.paths)).digest("hex").slice(0, 16)

test("the ranks follow the priority list front to back - flanker, melee, then ranged by range - and the Commander takes the place her attack gives her", () => {
  const FLANKER = "unit.bench.flanker"
  const MORTAR = "unit.citizen.mortar"
  const forces: Force[] = [{ player: "A", muster: { x: 30, y: 10 }, units: [MORTAR, MARKSMAN, VASSE, TROOPER, FLANKER, MORTAR, MARKSMAN, VASSE, TROOPER, FLANKER] }]
  const result = regroup(stateOf(forces), FIXTURE_REGISTRY)
  const after = units(result.state, "A")
  const column = (contentId: string): number[] => after.filter((entity) => entity.contentId === contentId).map((entity) => entity.anchor.x)
  // East is forward: a flanker ahead of a trooper, a trooper ahead of Vasse (range 4), Vasse ahead of a marksman (6), a
  // marksman ahead of a mortar (10) -- each of one kind wholly in front of every one of the next.
  const order = [FLANKER, TROOPER, VASSE, MARKSMAN, MORTAR]
  for (let index = 1; index < order.length; index += 1) {
    const ahead = column(order[index - 1] as string)
    const behind = column(order[index] as string)
    assert.ok(Math.min(...ahead) >= Math.max(...behind), `${order[index - 1]} at ${ahead} is not ahead of ${order[index]} at ${behind}`)
  }
})

test("the regroup lasts 10 seconds: a 2-second step back, 6 seconds forming up, 2 standing formed", () => {
  assert.equal(REGROUP_TICKS, 120)
  const result = regroup(stateOf([{ player: "A", muster: { x: 30, y: 10 }, units: [TROOPER, TROOPER, MARKSMAN] }]), FIXTURE_REGISTRY)
  assert.equal(result.ticks, 120)
  for (const path of result.paths) for (const step of path.steps) assert.ok(step.tick >= 1 && step.tick <= 120)
})

test("a side forms up across its march line: melee in front, ranged behind, the Commander in the middle of her rank", () => {
  // Out of a fight (no enemy within range), so nobody steps back: the front is where the furthest forward stands.
  const forces: Force[] = [{ player: "A", muster: { x: 30, y: 10 }, units: [MARKSMAN, TROOPER, MARKSMAN, VASSE, TROOPER, TROOPER, MARKSMAN, TROOPER] }]
  const before = stateOf(forces)
  const result = regroup(before, FIXTURE_REGISTRY)
  const after = units(result.state, "A")
  for (const path of result.paths) assert.deepEqual(path.to, path.slot, `${path.contentId} reached its slot`)
  const x = (contentId: string): number[] => after.filter((entity) => entity.contentId === contentId).map((entity) => entity.anchor.x)
  // Every trooper further forward (east, toward B) than every marksman, the Commander between them.
  assert.ok(Math.min(...x(TROOPER)) > Math.max(...x(MARKSMAN)), `troopers ${x(TROOPER)} ahead of marksmen ${x(MARKSMAN)}`)
  // The front rank stands where a rank's worth of the army already stood: the fourth furthest forward of eight (a rank
  // of eight holds four), so one straggler ahead does not pull the rest up to it.
  const forwards = units(before, "A").map((entity) => entity.anchor.x).sort((a, b) => b - a)
  assert.equal(Math.max(...x(TROOPER)), forwards[3], "the front rank stands where the front stood")
  // Ranks across the line: a rank is one column, its units in consecutive rows.
  const ranks = new Map<number, number[]>()
  for (const entity of after) ranks.set(entity.anchor.x, [...(ranks.get(entity.anchor.x) ?? []), entity.anchor.y])
  for (const [column, rows] of ranks) {
    const sorted = [...rows].sort((a, b) => a - b)
    assert.equal(sorted[sorted.length - 1]! - sorted[0]!, sorted.length - 1, `the rank at column ${column} stands in consecutive rows`)
  }
  // The march line runs Nexus to Nexus along row 9/10 (the Nexus is two rows tall, so the line lies between them): the
  // Commander stands in the middle of her rank, on the line.
  const vasse = after.find((entity) => entity.contentId === VASSE) as EntityState
  const her = (ranks.get(vasse.anchor.x) ?? []).sort((a, b) => a - b)
  assert.equal(her[Math.floor(her.length / 2)], vasse.anchor.y, "she is in the middle of her rank")
  // Everyone faces the enemy.
  for (const entity of after) assert.equal(entity.facing, "e")
})

test("two sides in contact step back and form up with a gap between their fronts, nobody overlapping", () => {
  const forces: Force[] = [
    { player: "A", muster: { x: 28, y: 10 }, units: [TROOPER, TROOPER, TROOPER, MARKSMAN, MARKSMAN, TROOPER] },
    { player: "B", muster: { x: 31, y: 10 }, units: [TROOPER, TROOPER, TROOPER, MARKSMAN, MARKSMAN, TROOPER] },
  ]
  const result = regroup(stateOf(forces), FIXTURE_REGISTRY)
  assertNoOverlap(result.state, definitionOf, "after the regroup")
  // Everyone in the fight stepped back before forming: each walked first toward its own Nexus.
  for (const path of result.paths) {
    const first = path.steps[0]
    assert.ok(first !== undefined && first.tick <= 24, `${path.contentId} of ${path.player} moved in the step back`)
    assert.ok(path.player === "A" ? first.to.x <= path.from.x : first.to.x >= path.from.x, "its first step is toward home or across")
  }
  const ax = Math.max(...units(result.state, "A").map((entity) => entity.anchor.x))
  const bx = Math.min(...units(result.state, "B").map((entity) => entity.anchor.x))
  assert.ok(bx - ax - 1 >= FRONT_GAP, `the fronts stand ${bx - ax - 1} clear columns apart, at least ${FRONT_GAP}`)
  for (const a of units(result.state, "A")) for (const b of units(result.state, "B")) assert.ok(tileDistance(a.anchor, b.anchor) > FRONT_GAP)
})

test("between rounds a unit outside the main army group walks two seconds toward the nearer of a larger army group or its building, and stands where it gets to", () => {
  // The owner, 2026-12-03 (F344): "pick whichever larger group is closest, or the spawning base, and just keep marching
  // into that direction during the 2-second regroup time ... if they don't make it all the way, that's fine, they can
  // stand in there." Side A's main army group, three troopers on its rally point; a trooper 8 columns behind it (its
  // own group, nearer the main group than any building); a marksman by a Barracks that trained it; a marksman with no
  // building of its own left, far from everything.
  const BARRACKS = "building.bench.barracks"
  const forces: Force[] = [
    { player: "A", muster: { x: 40, y: 10 }, units: [TROOPER, TROOPER, TROOPER] },
    { player: "A", muster: { x: 31, y: 10 }, units: [TROOPER] },
    { player: "A", muster: { x: 10, y: 3 }, units: [MARKSMAN] },
    { player: "A", muster: { x: 10, y: 17 }, units: [MARKSMAN] },
  ]
  const opened = stateOf(forces, [...NEXUSES, { contentId: BARRACKS, player: "A", anchor: { x: 6, y: 2 } }])
  const barracks = opened.entities.find((entity) => entity.contentId === BARRACKS) as EntityState
  const trainedHere = opened.entities.find((entity) => entity.contentId === MARKSMAN && entity.anchor.y < 10) as EntityState
  const orphan = opened.entities.find((entity) => entity.contentId === MARKSMAN && entity.anchor.y > 10) as EntityState
  const state: BattlefieldState = {
    ...opened,
    rallyAreas: { A: { x: 39, y: 9, width: 3, height: 3 } },
    entities: opened.entities.map((entity) => (entity.ordinal === trainedHere.ordinal ? { ...entity, home: barracks.ordinal } : entity)),
  }
  const result = regroup(state, FIXTURE_REGISTRY)
  const at = (ordinal: number): Coord => (result.state.entities.find((entity) => entity.ordinal === ordinal) as EntityState).anchor
  const path = (ordinal: number): RegroupResult["paths"][number] => result.paths.find((each) => each.ordinal === ordinal) as RegroupResult["paths"][number]
  // The near trooper walked up to the main army group and formed up in its ranks: four troopers, one formation.
  const troopers = units(result.state, "A").filter((entity) => entity.contentId === TROOPER)
  assert.ok(troopers.every((entity) => entity.anchor.x >= 36), `troopers at ${troopers.map((entity) => `${entity.anchor.x},${entity.anchor.y}`)}`)
  // The marksman by the Barracks went to it (within 3 tiles of its body).
  const nearBarracks = Math.min(...[0, 1, 2].flatMap((dx) => [0, 1].map((dy) => Math.abs(at(trainedHere.ordinal).x - (6 + dx)) + 2 * Math.abs(at(trainedHere.ordinal).y - (2 + dy)))))
  assert.ok(nearBarracks <= 3, `the marksman trained at the Barracks stands at ${JSON.stringify(at(trainedHere.ordinal))}`)
  // The one with no building walked toward its Nexus for two seconds, nearer than it started, and stopped there.
  const nexus = { x: 3, y: 9 }
  const towardNexus = (tile: Coord): number => Math.abs(tile.x - nexus.x) + 2 * Math.abs(tile.y - nexus.y)
  assert.ok(towardNexus(at(orphan.ordinal)) < towardNexus(orphan.anchor), `the marksman with no building did not head home: ${JSON.stringify(at(orphan.ordinal))}`)
  // Nobody walks after the regroup's time, and the two seconds' walks end on time: every step of a unit that has no
  // slot lands in the first two seconds.
  for (const each of result.paths) assert.ok(each.steps.every((step) => step.tick <= REGROUP_TICKS))
  assert.ok(path(orphan.ordinal).steps.length > 0)
})

test("two armies back to back, each at the other's base, keep their ground: neither is pushed home to hold the fronts apart", () => {
  // Side A's army stands at B's Nexus (its rally point), B's raids A's base: half a map apart, each facing the other's
  // Nexus. The rule that holds two facing fronts 6 columns apart once read them as overlapping and walked A 22 columns
  // back toward home between rounds (found playing round 4 of the Crossing's example save).
  const forces: Force[] = [
    { player: "A", muster: { x: 49, y: 10 }, units: [TROOPER, TROOPER, TROOPER, TROOPER, MARKSMAN, MARKSMAN] },
    { player: "B", muster: { x: 10, y: 10 }, units: [TROOPER, TROOPER, TROOPER, TROOPER, MARKSMAN, MARKSMAN] },
  ]
  const opened = stateOf(forces)
  const result = regroup({ ...opened, rallyAreas: { A: { x: 54, y: 8, width: 5, height: 4 }, B: { x: 1, y: 8, width: 5, height: 4 } } }, FIXTURE_REGISTRY)
  const xs = (player: Side): number[] => units(result.state, player).map((entity) => entity.anchor.x)
  // A stays within a few columns of where it stood (it steps back from B's Nexus, nothing more); B likewise at A's base.
  assert.ok(Math.min(...xs("A")) >= 40, `A walked home: ${xs("A")}`)
  assert.ok(Math.max(...xs("B")) <= 19, `B walked home: ${xs("B")}`)
})

test("the regroup faces the main army group's nearest enemy army group: a lone turret north of the rally point turns the ranks north", () => {
  const TURRET = "building.bench.beamturret"
  const forces: Force[] = [{ player: "A", muster: { x: 30, y: 12 }, units: [TROOPER, TROOPER, TROOPER, MARKSMAN, MARKSMAN, MARKSMAN] }]
  const opened = stateOf(forces, [...NEXUSES, { contentId: TURRET, player: "B", anchor: { x: 30, y: 2 } }])
  const result = regroup({ ...opened, rallyAreas: { A: { x: 29, y: 11, width: 3, height: 3 } } }, FIXTURE_REGISTRY)
  const ys = (contentId: string): number[] => units(result.state, "A").filter((entity) => entity.contentId === contentId).map((entity) => entity.anchor.y)
  // The turret, 8 rows north (16 by the battlefield's distance), is nearer than B's Nexus 25 columns east: north is forward.
  // Ranks four wide: the three troopers and a marksman in front, two marksmen a rank behind; no marksman ahead of a trooper.
  assert.ok(Math.max(...ys(TROOPER)) <= Math.min(...ys(MARKSMAN)) && Math.max(...ys(MARKSMAN)) > Math.max(...ys(TROOPER)), `troopers at rows ${ys(TROOPER)}, marksmen at ${ys(MARKSMAN)}`)
  for (const entity of units(result.state, "A")) assert.equal(entity.facing, "n", `${entity.contentId} faces ${entity.facing}`)
})

test("the regroup is a pure function of the round's end: the same state gives the same walks and the same state", () => {
  const forces: Force[] = [
    { player: "A", muster: { x: 26, y: 10 }, units: [TROOPER, TROOPER, MARKSMAN, VASSE, TROOPER] },
    { player: "B", muster: { x: 33, y: 10 }, units: [TROOPER, MARKSMAN, TROOPER, TROOPER] },
  ]
  const state = stateOf(forces)
  const first = regroup(state, FIXTURE_REGISTRY)
  const again = regroup(state, FIXTURE_REGISTRY)
  assert.deepEqual(again.paths, first.paths)
  assert.equal(hashState(again.state), hashState(first.state))
  // Between rounds the regroup resets the clock, the outcome, the cooling tiles, the fire, every target.
  assert.equal(first.state.tick, 0)
  assert.equal(first.state.outcome, null)
  for (const entity of first.state.entities) assert.equal(entity.targetOrdinal, null)
  // Each walk ends where the state stands it.
  for (const path of first.paths) {
    assert.deepEqual(regroupAt(path, REGROUP_TICKS), path.to)
    assert.deepEqual(first.state.entities.find((entity) => entity.ordinal === path.ordinal)?.anchor, path.to)
  }
})

/** `state` mirrored west to east, each side's things given to the other. */
function mirrored(state: BattlefieldState, registry: ContentRegistry = FIXTURE_REGISTRY): BattlefieldState {
  const width = state.terrain.width
  return {
    ...state,
    entities: state.entities.map((entity) => {
      const span = Math.max(...registry.get(entity.contentId).footprint.map((offset) => offset.x)) + 1
      return { ...entity, player: entity.player === "A" ? "B" : "A", anchor: { x: width - entity.anchor.x - span, y: entity.anchor.y }, facing: entity.facing === "e" ? "w" : entity.facing === "w" ? "e" : entity.facing }
    }),
  }
}

test("mirror-fair: a mirrored end of round regroups into the mirrored formation", () => {
  const forces: Force[] = [
    { player: "A", muster: { x: 22, y: 8 }, units: [TROOPER, MARKSMAN, VASSE, TROOPER, MARKSMAN, TROOPER] },
    { player: "B", muster: { x: 40, y: 12 }, units: [TROOPER, TROOPER, MARKSMAN, TROOPER] },
  ]
  const state = stateOf(forces)
  const result = regroup(state, FIXTURE_REGISTRY)
  const flipped = regroup(mirrored(state), FIXTURE_REGISTRY)
  const width = state.terrain.width
  for (const path of result.paths) {
    const twin = flipped.paths.find((each) => each.ordinal === path.ordinal) as (typeof flipped.paths)[number]
    assert.deepEqual(twin.to, { x: width - 1 - path.to.x, y: path.to.y }, `${path.contentId} #${path.ordinal} ends mirrored`)
  }
})

// --- F337: the regroup faces the enemy, on the rally point ------------------------------------------------------------

/** Side A's rally point on the open field: the 3 x 3 round 20,10. */
const RALLY: RallyArea = { x: 19, y: 9, width: 3, height: 3 }

/** The middle of a side's units, in tiles. */
function middleOfArmy(state: BattlefieldState, player: Side): Coord {
  const own = units(state, player)
  return { x: own.reduce((sum, entity) => sum + entity.anchor.x, 0) / own.length, y: own.reduce((sum, entity) => sum + entity.anchor.y, 0) / own.length }
}

/** How far side A's units of `contentId` stand from `point`, on average, by the battlefield's distance. */
function meanDistance(state: BattlefieldState, contentId: string, point: Coord): number {
  const these = units(state, "A").filter((entity) => entity.contentId === contentId)
  return these.reduce((sum, entity) => sum + Math.abs(entity.anchor.x - point.x) + 2 * Math.abs(entity.anchor.y - point.y), 0) / these.length
}

/** Side A's army round its Commander at `muster`, its rally point at `RALLY`; side B's army at 45,10. */
function rallied(muster: Coord): BattlefieldState {
  const forces: Force[] = [
    { player: "A", muster, units: [VASSE, TROOPER, TROOPER, TROOPER, TROOPER, MARKSMAN, MARKSMAN, MARKSMAN, MARKSMAN] },
    { player: "B", muster: { x: 45, y: 10 }, units: [TROOPER, TROOPER, TROOPER, MARKSMAN, MARKSMAN] },
  ]
  return { ...stateOf(forces), rallyAreas: { A: RALLY } }
}

for (const [where, muster] of [["beside", { x: 20, y: 17 }], ["past", { x: 33, y: 10 }]] as const) {
  test(`a side whose Commander stands ${where} its rally point forms up with its front rank toward the enemy, not the map's edge`, () => {
    const result = regroup(rallied(muster), FIXTURE_REGISTRY)
    assertNoOverlap(result.state, definitionOf, "after the regroup")
    const enemy = middleOfArmy(result.state, "B")
    // The count: the front rank (troopers, melee) stands nearer the enemy army than the back rank (marksmen).
    const front = meanDistance(result.state, TROOPER, enemy)
    const back = meanDistance(result.state, MARKSMAN, enemy)
    assert.ok(front < back, `the front rank stands ${front} from the enemy, the back rank ${back}`)
    // The second count: everyone faces east, toward side B.
    for (const entity of units(result.state, "A")) assert.equal(entity.facing, "e", `${entity.contentId} #${entity.ordinal} faces ${entity.facing}`)
  })
}

test("a side that fought past its rally point steps back two seconds from the fight and forms up there, facing the enemy: it does not walk back to the rally point", () => {
  // The owner, 2026-12-03 (F343, F344): every army group in a fight steps back from it toward its Nexus and forms up where
  // that leaves it; the next round marches to the rally point (columns 19-21) again.
  const result = regroup(rallied({ x: 33, y: 10 }), FIXTURE_REGISTRY)
  const xs = (contentId: string): number[] => units(result.state, "A").filter((entity) => entity.contentId === contentId).map((entity) => entity.anchor.x)
  assert.ok(Math.max(...xs(TROOPER)) < 33 && Math.min(...xs(TROOPER)) > 21, `the front stands at ${xs(TROOPER)}: not stepped back, or walked to the rally point`)
  assert.ok(Math.min(...xs(TROOPER)) >= Math.max(...xs(MARKSMAN)), `troopers ${xs(TROOPER)}, marksmen ${xs(MARKSMAN)}`)
  for (const entity of units(result.state, "A")) assert.equal(entity.facing, "e", `${entity.contentId} #${entity.ordinal} faces ${entity.facing}`)
})

test("a side short of its rally point forms up where it stands, facing the enemy: it marches on next round", () => {
  const result = regroup(rallied({ x: 10, y: 10 }), FIXTURE_REGISTRY)
  const xs = units(result.state, "A").map((entity) => entity.anchor.x)
  assert.ok(Math.max(...xs) < 19, `the army walked up to the rally point: ${xs}`)
  for (const entity of units(result.state, "A")) assert.equal(entity.facing, "e")
})

test("mirror-fair with a rally point: a mirrored end of round regroups into the mirrored formation", () => {
  const state = rallied({ x: 33, y: 7 })
  const width = state.terrain.width
  const flipped = regroup({ ...mirrored(state), rallyAreas: { B: { ...RALLY, x: width - RALLY.x - RALLY.width } } }, FIXTURE_REGISTRY)
  const result = regroup(state, FIXTURE_REGISTRY)
  for (const path of result.paths) {
    const twin = flipped.paths.find((each) => each.ordinal === path.ordinal) as (typeof flipped.paths)[number]
    assert.deepEqual(twin.to, { x: width - 1 - path.to.x, y: path.to.y }, `${path.contentId} #${path.ordinal} ends mirrored`)
  }
})

/** A battle played round by round, the regroup of each round kept. */
function pairingRounds(rounds: number, commanders: Readonly<Record<Side, string>>, players: Readonly<Record<Side, string>>, seed = 2) {
  let battle: BattleState = beginBattle({ map: "crossing", seed, rounds: 8, pulseTicks: BATTLE_ROUND_TICKS, commanders })
  const played: Array<Readonly<{ battle: BattleState; regroup: RegroupResult | null; ticks: number; sides: Readonly<Record<Side, ContentRegistry>> | null }>> = []
  for (let round = 0; round < rounds && battle.result === null; round += 1) {
    let sides: Readonly<Record<Side, ContentRegistry>> | null = null
    const buildActions = { A: (scriptedPlayer(players.A) as NonNullable<ReturnType<typeof scriptedPlayer>>)(briefOf(battle, "A").data), B: (scriptedPlayer(players.B) as NonNullable<ReturnType<typeof scriptedPlayer>>)(briefOf(battle, "B").data) }
    const next = playRound(battle, buildActions, (_battle, _events, _registry, each) => {
      sides ??= each
    })
    played.push({ battle: next.state, regroup: next.regroup, ticks: next.report.ticks, sides })
    battle = next.state
  }
  return played
}

test("a battle keeps its front: rounds of 30 seconds, the survivors regrouped where they fought, no two on a tile", { timeout: 120_000 }, () => {
  assert.equal(BATTLE_ROUND_TICKS, 360, "a Battle Round of a battle lasts 30 seconds")
  const rounds = pairingRounds(3, { A: "vasse", B: "dob" }, { A: "rush", B: "rush" })
  assert.equal(rounds.length, 3)
  for (const [index, round] of rounds.entries()) {
    assert.ok(round.ticks <= 360)
    if (round.battle.result !== null) continue
    const carried = round.battle.carried as BattlefieldState
    const sides = round.sides as Readonly<Record<Side, ContentRegistry>>
    const definition = (entity: EntityState) => sides[entity.player].get(entity.contentId)
    assertNoOverlap(carried, definition, `after round ${index + 1}`)
    assert.ok(round.regroup !== null, "the battle goes on, so its survivors regrouped")
    assert.equal(hashState(carried), hashState(round.regroup.state))
  }
  // By the end of the second round the rushing armies stand well out of their bases: the front is kept.
  const second = rounds[1]?.battle.carried as BattlefieldState
  const sides = rounds[1]?.sides as Readonly<Record<Side, ContentRegistry>>
  const nexusOf = (player: Side): Coord => {
    const nexus = second.entities.find((entity) => entity.player === player && sides[player].get(entity.contentId).nexus === true) as EntityState
    return centreTile(nexus.anchor, sides[player].get(nexus.contentId).footprint)
  }
  const furthest = (player: Side): number =>
    Math.max(...second.entities.filter((entity) => entity.player === player && sides[player].get(entity.contentId).layer !== "obstacles").map((entity) => tileDistance(entity.anchor, nexusOf(player))))
  assert.ok(furthest("A") > 16 || furthest("B") > 16, `a front stands out on the map (A ${furthest("A")}, B ${furthest("B")} from home)`)
})

test("the regroup of a played battle round is pinned, on Node and on Bun", { timeout: 120_000 }, () => {
  const [first] = pairingRounds(1, { A: "vasse", B: "averno" }, { A: "balanced", B: "rush" }, 5)
  const result = first?.regroup as RegroupResult
  // Pinned: the same end of round regroups into the same walks and the same state on every runtime; a change to the
  // regroup, the battle engine, the scripts or the armies moves it, and says so. (Moved when an army came to sort itself on the
  // march by half speed, the Commander a regular troop, and the regroup's ranks went by the same priority list; and again when a unit came to keep the target it holds
  // until it falls: commitment; and when the stance gave way to the rally point: balanced holds round its own Nexus; and
  // when the regroup came to form up on the rally point, or fall back to it, facing the enemy army: F337; and when army
  // groups came: the main army group forms up facing its nearest enemy army group, reinforcement units join it or fall
  // back to their building, and the round before played by army groups; and when the regroup came to step a fighting
  // group back for two seconds and form each army group where it stands, facing its nearest enemy group, and army
  // groups to answer a fight in their alert range: F343-F346; and when the build range came to be 8 tiles, so the scripts
  // build farther from their Nexus.)
  assert.equal(pathsHash(result), "25462070a77d4bee")
  // Pinned again when the state's grid field came to be named terrain: the same battle, hashed under the new name.
  // And again when the stance gave way to the rally point, when the regroup came to face the enemy, and when army groups
  // came, and again with the regroup by army group and the alert range (the paths hash above says why). And when the
  // state's targets field came to be named rallyAreas: the same regroup, hashed under the new name.
  // And because content ids came to say building instead of structure: the same battle, hashed under the new ids. And
  // when the build range came to be 8 tiles (the paths hash above says why).
  assert.equal(hashState(result.state), "8d827e6174dc783acb1e34931dad9283d022e72e4f9f793421be3941bc7d29ca")
})

test("the round's end settled where everyone stands: the regroup's first frame, what a battle that is over keeps", () => {
  const state = stateOf([{ player: "A", muster: { x: 30, y: 10 }, units: [TROOPER, MARKSMAN] }])
  const settled = standDown(state, FIXTURE_REGISTRY)
  assert.equal(settled.ticks, 0)
  for (const path of settled.paths) {
    assert.deepEqual(path.to, path.from)
    assert.deepEqual(path.steps, [])
  }
  const result = regroup(state, FIXTURE_REGISTRY)
  for (const path of result.paths) assert.deepEqual(regroupAt(path, 0), settled.state.entities.find((entity) => entity.ordinal === path.ordinal)?.anchor)
})
