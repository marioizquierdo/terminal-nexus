// The regroup — what every survivor does between two Battle Rounds, in a story's mission, a battle and a run alike
// (the owner, 2026-10-26: "Keep units on the map after a fight. If they are in battle, they stop targeting, move back
// for 2 seconds, and self-arrange in formation for 6 seconds (10 seconds total)"; and, the same day, "no more sending
// troops back to their origin base anywhere": it replaced Recall, which walked every survivor home onto its roof).
// When the Nexus announces the pause, troops respect it: they disengage, step back, and form up to start again.
//
// Like Recall was, it is a pure function of the state a Battle Round ended in and the content, worked out **beside the
// engine's tick and never inside it** — `stepTick` does not call it, no Pulse's hash moves, and nothing the player
// does in the Build Phase reaches it — so a scripted battle and a battle play the same on every machine. It returns the
// state the next round opens from and every survivor's walk, tick by tick, which the Build Phase plays over its first
// ten seconds (presentation only: the state is already where the walk ends).
//
// The rule, in the terms the state can express:
//
// - **Everything stays on the battlefield.** Structures stand where they stand; a survivor walks, a step at a time at its own
//   pace (movement credit, `src/engine/pulse/movement.ts`), downhill on a distance field (`src/engine/routing/`), never onto rock, an
//   enemy's building or another body. Nothing attacks, trains or shoots: the battle engine does not run.
// - **Why** (the owner, 2026-12-03, F345): the regroup breaks the battle's rhythm into a rest and a wait. It reads as
//   real troops do, it sets each army up for the next head-to-head, and an army group broken up in the fight gathers its
//   strength again in a better formation.
// - **Two seconds moving** (`STEP_BACK_TICKS`; F343, F344). Army groups are read as the round ended (`armyGroupsOf`,
//   `src/engine/pulse/army-groups.ts`), and each unit goes one way by what its army group was doing. An army group
//   **fighting** (a unit of it within `FIGHT_REACH` of anything of the enemy's) walks away from the fight, toward its own
//   Nexus: a side whose rally point is in the enemy's base steps back out of it, never further in. The side's **main
//   army group** (the one nearest its rally point, `mainGroupOf`), not fighting, holds. Any other army group, and a unit in
//   none, walks toward whichever is nearer: a larger army group of its side, or the building that trained it
//   (`EntityState.home`), else its own Nexus. A straggler ahead walks back to its army, one behind to its building. One
//   that does not get there stands where the two seconds end.
// - **The formation, 6 seconds** (`FORM_TICKS`), then **2 seconds standing formed** (`STAND_TICKS`), in which the
//   slowest still walk in. The army groups are worked out again where everyone stands, so a straggler that reached its
//   army forms up in its ranks, and **each forms up where it is, facing its nearest enemy army group**
//   (`nearestEnemyGroup`; a Nexus, or a lone building that shoots, is one): ranks across the line from the group's middle
//   toward that group's centre, along the line's main axis, the front rank where its first rank's worth of units stands
//   (so a unit left forward does not pull the rest up to it), centred across on where the group stands. Nothing walks to
//   the rally point between rounds: the next round marches there. The ranks are the engine's own (`formationPlaces`,
//   `src/engine/pulse/formation.ts`), the ones an army group that arrives forms mid-round: the formation's priority list
//   front to back, units with no attack behind, the Commander in the middle of her rank. A unit in no army group (a
//   worker) stands. Each slot is claimed on free ground (`nearestFit`), never within `KEEP_APART` of a slot the enemy
//   claimed, each side's largest group first; two army groups that are each the other's nearest enemy, their fronts
//   facing along one axis, are held `FRONT_GAP` columns apart; a slot is given to the unit whose place across the line is
//   nearest it, so the ranks form without crossing. The regroup's time is the whole of it: a walk not done when it ends
//   stops where it is.
// - **Mirror-fair**: every tie goes by what a side faces (forward, back, north, south), never by a compass order or an
//   ordinal read in reading order; the sides claim slots and step in turns that alternate.
// - What a round's end resets, the regroup resets: every entity's transient fields (`freshEntityFields`), a structure that
//   `mends` mends, the clock, the outcome, the cooling tiles and the fire.

import type { ContentDef, ContentRegistry } from "../content/index.ts"
import { freshEntityFields } from "../content/index.ts"
import { DIRECTIONS, footprintDistance, step, tilesOf } from "../engine/geometry/coords.ts"
import { tilesWithin } from "../engine/geometry/reach.ts"
import type { Coord, Direction, Footprint } from "../engine/geometry/types.ts"
import { TERRAIN } from "../engine/geometry/types.ts"
import { accrueCredit, stepCost } from "../engine/pulse/movement.ts"
import type { DistanceField } from "../engine/routing/index.ts"
import { DistanceField as Field, UNREACHABLE, addWall, bodyKey, goalsNear, groundFor, wallsOf } from "../engine/routing/index.ts"
import type { EntityState, MatchState, PlayerId } from "../engine/state/types.ts"
import type { ArmyGroup, Body } from "../engine/pulse/army-groups.ts"
import { armyGroupsOf, centreMiddle, nearestEnemyGroup } from "../engine/pulse/army-groups.ts"
import type { Line } from "../engine/pulse/formation.ts"
import { acrossOf, formationPlaces, forwardOf, lineBetween, middleOf, rankWidth } from "../engine/pulse/formation.ts"
import { centreTile, nearestFit } from "./placement.ts"
import type { RegroupPath, RegroupResult, RegroupStep } from "./types.ts"
import { REGROUP_TICKS, STEP_BACK_TICKS } from "./types.ts"

/** A survivor with an enemy unit or building this near (the battlefield's distance, a row counting two columns) is in a fight
 *  and steps back: the march's own "near" (movement.md, closing). */
export const FIGHT_REACH = 12
/** The fewest columns left clear between two fronts that face each other across the march line. */
export const FRONT_GAP = 6
/** No slot is claimed this near (the battlefield's distance) a slot the enemy claimed. */
export const KEEP_APART = 4
/** How far around its place a slot is looked for before the unit is left where it stands. */
const SLOT_RADIUS = 24

type Definitions = (entity: EntityState) => ContentDef

function definitionsOf(state: MatchState, registry: ContentRegistry, sides?: Readonly<Partial<Record<PlayerId, ContentRegistry>>>): Definitions {
  const definitions = new Map<number, ContentDef>()
  for (const entity of state.entities) definitions.set(entity.ordinal, (sides?.[entity.player] ?? registry).get(entity.contentId))
  return (entity) => definitions.get(entity.ordinal) as ContentDef
}

/** The state between rounds with every survivor at `anchors` (or where it stands), facing as `facing` says: every
 *  entity's transient fields fresh (a producer's waves start afresh, nobody holds a target), a structure that `mends`
 *  mended, the clock, the outcome, the cooling tiles and the fire cleared. The gameplay stream carries on. */
function settled(state: MatchState, definitionOf: Definitions, anchors: ReadonlyMap<number, Coord>, facing: ReadonlyMap<number, Direction> = new Map()): MatchState {
  const entities: EntityState[] = state.entities.map((entity) => {
    const definition = definitionOf(entity)
    return {
      ...entity,
      anchor: anchors.get(entity.ordinal) ?? entity.anchor,
      facing: facing.get(entity.ordinal) ?? entity.facing,
      ...freshEntityFields(definition),
      hp: definition.mends === undefined ? entity.hp : Math.min(definition.maxHp, entity.hp + definition.mends),
    }
  })
  const { burning: _burning, ...rest } = state
  return { ...rest, tick: 0, outcome: null, vacatedTiles: [], entities }
}

/**
 * **The round's end, settled where everyone stands**: the regroup's first frame — every survivor where the fight left
 * it, what the regroup resets reset — as a regroup in which nobody walks (`ticks` 0). What a match that is over keeps:
 * nothing regroups after its last round.
 */
export function standDown(state: MatchState, registry: ContentRegistry, sides?: Readonly<Partial<Record<PlayerId, ContentRegistry>>>): RegroupResult {
  const definitionOf = definitionsOf(state, registry, sides)
  const paths: RegroupPath[] = state.entities
    .filter((entity) => definitionOf(entity).layer !== "obstacles")
    .map((entity) => ({ ordinal: entity.ordinal, player: entity.player, contentId: entity.contentId, from: entity.anchor, to: entity.anchor, steps: [], slot: null }))
  return { state: settled(state, definitionOf, new Map()), paths, ticks: 0 }
}

/** The army groups at the round's end, every survivor and building where it stands (`armyGroupsOf`). */
type Groups = readonly ArmyGroup<Body & { entity: EntityState }>[]

function groupsOf(state: MatchState, definitionOf: Definitions, at?: ReadonlyMap<number, Coord>): Groups {
  return armyGroupsOf(state.entities.map((entity) => ({ ordinal: entity.ordinal, player: entity.player, anchor: at?.get(entity.ordinal) ?? entity.anchor, definition: definitionOf(entity), entity })))
}

/**
 * **A side's main army group**: of its army groups with a unit that walks, the one whose centre is nearest its rally
 * point (in half tiles, a row counting two columns), the larger of two as near; with no rally point, the one its
 * Commander is in, else the largest. `undefined` for a side with no such group. Every other army group's units are its
 * **reinforcement units** (the owner, 2026-11-26).
 */
function mainGroupOf(groups: Groups, player: PlayerId, rally: Coord | null): Groups[number] | undefined {
  const own = groups.filter((group) => group.player === player && !group.nexus && group.members.some((member) => member.definition.movementRate !== undefined && member.definition.layer !== "obstacles"))
  if (own.length === 0) return undefined
  if (rally === null) {
    return own.find((group) => group.members.some((member) => member.definition.commander === true)) ?? [...own].sort((a, b) => b.members.length - a.members.length)[0]
  }
  const distance = (group: Groups[number]): number => halfDistance(centreMiddle(group), rally)
  return [...own].sort((a, b) => distance(a) - distance(b) || b.members.length - a.members.length)[0]
}

/** The battlefield's distance between two points in half tiles, doubled: a row counts two columns. */
const halfDistance = (a: Coord, b: Coord): number => Math.abs(a.x - b.x) + 2 * Math.abs(a.y - b.y)

/** Where a group's front rank stands along its line: where its first rank's worth of units already stands — the
 *  furthest forward of them all but a few stragglers ahead, so one unit left forward does not pull the whole group
 *  back up to it. */
function frontOf(forwards: readonly number[]): number {
  const sorted = [...forwards].sort((a, b) => b - a)
  return sorted[Math.min(sorted.length, rankWidth(sorted.length)) - 1] as number
}

/** The tiles a side's direction words name: forward and back along its line, then north and south — a step order the
 *  same for either side of a mirrored map. */
function stepOrder(line: Line | null): readonly Direction[] {
  if (line === null) return DIRECTIONS
  const forward: Direction = line.axis === "x" ? (line.way === 1 ? "e" : "w") : line.way === 1 ? "s" : "n"
  const back: Direction = forward === "e" ? "w" : forward === "w" ? "e" : forward === "s" ? "n" : "s"
  const rest = DIRECTIONS.filter((direction) => direction !== forward && direction !== back)
  return [forward, back, ...rest]
}

/**
 * **The regroup.** Every survivor's walk between two Battle Rounds and the state it leaves; see the head of this file.
 * Deterministic: the same state and content give the same walks and the same state, on every machine.
 */
export function regroup(state: MatchState, registry: ContentRegistry, sides?: Readonly<Partial<Record<PlayerId, ContentRegistry>>>): RegroupResult {
  const definitionOf = definitionsOf(state, registry, sides)
  const terrain = state.terrain
  const key = (tile: Coord): number => tile.y * terrain.width + tile.x
  const inside = (tile: Coord): boolean => tile.x >= 0 && tile.y >= 0 && tile.x < terrain.width && tile.y < terrain.height
  const rock = (tile: Coord): boolean => TERRAIN[terrain.tiles[key(tile)] as keyof typeof TERRAIN].impassable

  const structures = state.entities.filter((entity) => definitionOf(entity).layer === "obstacles")
  const survivors = state.entities.filter((entity) => definitionOf(entity).layer !== "obstacles")
  const walkers = survivors.filter((entity) => definitionOf(entity).movementRate !== undefined)
  const players: readonly PlayerId[] = ["A", "B"]

  // Who owns each tile a building stands on.
  const builtOn = new Map<number, PlayerId>()
  for (const structure of structures) for (const tile of tilesOf(structure.anchor, definitionOf(structure).footprint)) builtOn.set(key(tile), structure.player)
  // Where every survivor stands, tile by tile: a tile may hold two at the round's end (a flyer over a trooper), never
  // after anyone steps onto it.
  const at = new Map<number, Coord>()
  const bodies = new Map<number, number[]>()
  const occupy = (ordinal: number, anchor: Coord, footprint: Footprint): void => {
    for (const tile of tilesOf(anchor, footprint)) {
      const here = bodies.get(key(tile))
      if (here === undefined) bodies.set(key(tile), [ordinal])
      else here.push(ordinal)
    }
  }
  const vacate = (ordinal: number, anchor: Coord, footprint: Footprint): void => {
    for (const tile of tilesOf(anchor, footprint)) {
      const here = bodies.get(key(tile))
      if (here === undefined) continue
      const left = here.filter((each) => each !== ordinal)
      if (left.length === 0) bodies.delete(key(tile))
      else bodies.set(key(tile), left)
    }
  }
  for (const survivor of survivors) {
    at.set(survivor.ordinal, survivor.anchor)
    occupy(survivor.ordinal, survivor.anchor, definitionOf(survivor).footprint)
  }

  /** Whether `entity` may stand at `anchor` now: on the battlefield, off rock (on the ground), off an enemy's building (its
   *  own side's roof it may cross, as a unit leaves a roof in a Battle Round), and on no other body. */
  const free = (entity: EntityState, anchor: Coord): boolean => {
    const definition = definitionOf(entity)
    for (const tile of tilesOf(anchor, definition.footprint)) {
      if (!inside(tile)) return false
      if (definition.layer !== "air" && rock(tile)) return false
      const owner = builtOn.get(key(tile))
      if (owner !== undefined && definition.layer !== "air" && owner !== entity.player) return false
      const here = bodies.get(key(tile))
      if (here !== undefined && here.some((other) => other !== entity.ordinal)) return false
    }
    return true
  }

  // The ground each body walks on: rock (on the ground) and the enemy's buildings are walls; its own side's are open.
  // Worked out once per side, body and layer.
  const groundCache = new Map<string, ReturnType<typeof groundFor>>()
  const groundOf = (entity: EntityState, extraWalls: readonly Readonly<{ anchor: Coord; footprint: Footprint }>[] = []) => {
    const definition = definitionOf(entity)
    const air = definition.layer === "air"
    const name = `${entity.player}|${air ? "air" : "ground"}|${bodyKey(definition.footprint)}`
    if (extraWalls.length === 0) {
      const cached = groundCache.get(name)
      if (cached !== undefined) return cached
    }
    const walls = wallsOf(terrain, air ? "ignore" : "impassable")
    if (!air) for (const structure of structures) if (structure.player !== entity.player) addWall(walls, structure.anchor, definitionOf(structure).footprint)
    for (const wall of extraWalls) addWall(walls, wall.anchor, wall.footprint)
    const ground = groundFor(walls, definition.footprint)
    if (extraWalls.length === 0) groundCache.set(name, ground)
    return ground
  }

  // The army groups as the round ended, and each side's line from its own Nexus toward the enemy's: the order the walk
  // breaks its ties by, the same from either end of a mirrored map.
  const endGroups = groupsOf(state, definitionOf)
  const nexusOf = (player: PlayerId): EntityState | undefined => structures.find((entity) => entity.player === player && definitionOf(entity).nexus === true)
  const sideLineOf = (player: PlayerId): Line | null => {
    const own = nexusOf(player)
    const enemy = structures.find((entity) => entity.player !== player && definitionOf(entity).nexus === true)
    if (own === undefined || enemy === undefined) return null
    return lineBetween(middleOf(own.anchor, definitionOf(own).footprint), middleOf(enemy.anchor, definitionOf(enemy).footprint))
  }
  const lines = new Map<PlayerId, Line | null>(players.map((player) => [player, sideLineOf(player)]))
  const orderOf = new Map<PlayerId, readonly Direction[]>(players.map((player) => [player, stepOrder(lines.get(player) ?? null)]))

  const credit = new Map<number, number>(walkers.map((walker) => [walker.ordinal, 0]))
  const steps = new Map<number, RegroupStep[]>(survivors.map((survivor) => [survivor.ordinal, []]))
  const facing = new Map<number, Direction>()

  /**
   * Walks every walker `fieldOf` gives a field, from tick `first` to tick `last`: each tick each gains its credit and,
   * nearest its goal first (the sides in turn on a tie, alternating each tick), takes the best step downhill whose
   * ground is free, once it can pay for it. One held up three ticks running looks for a way round the bodies that stand
   * (the battle engine's detour), on a field of its own until it next steps.
   */
  const walk = (first: number, last: number, fieldOf: (walker: EntityState) => DistanceField | null, detourOf: (walker: EntityState, standing: readonly Readonly<{ anchor: Coord; footprint: Footprint }>[]) => DistanceField | null): void => {
    const held = new Map<number, number>()
    const detours = new Map<number, DistanceField>()
    for (let tick = first; tick <= last; tick += 1) {
      const moving: Array<Readonly<{ walker: EntityState; field: DistanceField; distance: number }>> = []
      for (const walker of walkers) {
        const field = detours.get(walker.ordinal) ?? fieldOf(walker)
        if (field === null) continue
        const rate = definitionOf(walker).movementRate
        if (rate === undefined) continue
        credit.set(walker.ordinal, accrueCredit(credit.get(walker.ordinal) ?? 0, rate))
        const distance = field.distanceAt(at.get(walker.ordinal) as Coord)
        if (distance === 0 || distance === UNREACHABLE) continue
        moving.push({ walker, field, distance })
      }
      const sideTurn = (player: PlayerId): number => (player === (tick % 2 === 0 ? "A" : "B") ? 0 : 1)
      moving.sort((a, b) => {
        const lineA = lines.get(a.walker.player) ?? null
        const lineB = lines.get(b.walker.player) ?? null
        const hereA = at.get(a.walker.ordinal) as Coord
        const hereB = at.get(b.walker.ordinal) as Coord
        return (
          a.distance - b.distance ||
          sideTurn(a.walker.player) - sideTurn(b.walker.player) ||
          (lineB === null ? 0 : forwardOf(lineB, hereB)) - (lineA === null ? 0 : forwardOf(lineA, hereA)) ||
          (lineA === null ? hereA.y : acrossOf(lineA, hereA)) - (lineB === null ? hereB.y : acrossOf(lineB, hereB)) ||
          a.walker.ordinal - b.walker.ordinal
        )
      })
      for (const { walker, field, distance } of moving) {
        const definition = definitionOf(walker)
        const rate = definition.movementRate as NonNullable<ContentDef["movementRate"]>
        const here = at.get(walker.ordinal) as Coord
        const order = orderOf.get(walker.player) ?? DIRECTIONS
        const options = order
          .map((direction, rank) => {
            const to = step(here, direction)
            const weight = inside(to) && definition.layer !== "air" ? TERRAIN[terrain.tiles[key(to)] as keyof typeof TERRAIN].stepWeight : 1
            return { direction, to, rank, after: field.distanceAt(to), cost: stepCost(rate, direction, weight) }
          })
          .filter((option) => option.after < distance)
          .sort((a, b) => a.after + a.cost - (b.after + b.cost) || a.rank - b.rank)
        const open = options.find((option) => free(walker, option.to))
        if (open === undefined) {
          const waited = (held.get(walker.ordinal) ?? 0) + 1
          held.set(walker.ordinal, waited)
          if (waited >= 3) {
            const standing = survivors
              .filter((other) => other.ordinal !== walker.ordinal)
              .map((other) => ({ anchor: at.get(other.ordinal) as Coord, footprint: definitionOf(other).footprint }))
            const detour = detourOf(walker, standing)
            if (detour !== null && detour.distanceAt(here) !== UNREACHABLE) detours.set(walker.ordinal, detour)
            held.set(walker.ordinal, 0)
          }
          continue
        }
        // Not yet able to pay for the best free step: it saves up for it.
        if ((credit.get(walker.ordinal) ?? 0) < open.cost) continue
        credit.set(walker.ordinal, (credit.get(walker.ordinal) ?? 0) - open.cost)
        vacate(walker.ordinal, here, definition.footprint)
        occupy(walker.ordinal, open.to, definition.footprint)
        at.set(walker.ordinal, open.to)
        facing.set(walker.ordinal, open.direction)
        held.delete(walker.ordinal)
        ;(steps.get(walker.ordinal) as RegroupStep[]).push({ tick, to: open.to })
      }
    }
  }

  // 1. Two seconds moving (`STEP_BACK_TICKS`; the owner, 2026-12-03, F344). Each unit goes one way, by what its army
  // group was doing as the round ended:
  // - **fighting** (a unit of it within `FIGHT_REACH` of anything of the enemy's): away from the fight, toward its own
  //   Nexus;
  // - **the main army group, not fighting**: it holds;
  // - **any other army group, and a unit in none**: toward whichever is nearer, a larger army group of its side or the
  //   building that trained it (its own Nexus when that is gone); a straggler ahead of its army walks back to it, one
  //   behind it to its building. One that does not get there stands where the two seconds end.
  const enemies = (player: PlayerId): EntityState[] => state.entities.filter((entity) => entity.player !== player)
  const fighting = (entity: EntityState): boolean =>
    enemies(entity.player).some((enemy) => footprintDistance(entity.anchor, definitionOf(entity).footprint, enemy.anchor, definitionOf(enemy).footprint) <= FIGHT_REACH)
  const ownGroupOf = new Map<number, Groups[number]>()
  for (const group of endGroups) if (!group.nexus) for (const member of group.members) ownGroupOf.set(member.ordinal, group)
  const groupFighting = new Map<Groups[number], boolean>()
  const isFighting = (walker: EntityState): boolean => {
    const group = ownGroupOf.get(walker.ordinal)
    if (group === undefined) return fighting(walker)
    if (!groupFighting.has(group)) groupFighting.set(group, group.members.some((member) => member.definition.layer !== "obstacles" && fighting(member.entity)))
    return groupFighting.get(group) === true
  }
  const rallyOf = (player: PlayerId): Coord | null => {
    const area = state.targets?.[player]
    return area === undefined ? null : { x: 2 * area.x + area.width - 1, y: 2 * area.y + area.height - 1 }
  }
  const mains = new Map(players.map((player) => [player, mainGroupOf(endGroups, player, rallyOf(player))] as const))
  /** Where a walker that neither fights nor holds goes: the body it walks to (a larger army group's centre, or its
   *  building, else its Nexus), or `undefined` to stand. */
  const destinationOf = (walker: EntityState): Readonly<{ anchor: Coord; footprint: Footprint }> | undefined => {
    const definition = definitionOf(walker)
    const own = ownGroupOf.get(walker.ordinal)
    const size = own?.members.length ?? 1
    let best: Readonly<{ anchor: Coord; footprint: Footprint }> | undefined
    let bestDistance = Number.POSITIVE_INFINITY
    for (const group of endGroups) {
      if (group.player !== walker.player || group.nexus || group === own || group.members.length <= size) continue
      const gap = Math.min(...group.members.map((member) => footprintDistance(walker.anchor, definition.footprint, member.anchor, member.definition.footprint)))
      if (gap < bestDistance) {
        best = { anchor: group.centre.anchor, footprint: group.centre.definition.footprint }
        bestDistance = gap
      }
    }
    const home = (walker.home === undefined ? undefined : structures.find((structure) => structure.ordinal === walker.home)) ?? nexusOf(walker.player)
    if (home !== undefined) {
      const distance = footprintDistance(walker.anchor, definition.footprint, home.anchor, definitionOf(home).footprint)
      if (distance < bestDistance) best = { anchor: home.anchor, footprint: definitionOf(home).footprint }
    }
    return best
  }
  const homeFields = new Map<string, DistanceField | null>()
  const homeField = (walker: EntityState, extraWalls: readonly Readonly<{ anchor: Coord; footprint: Footprint }>[] = []): DistanceField | null => {
    const nexus = nexusOf(walker.player)
    if (nexus === undefined) return null
    const definition = definitionOf(walker)
    const name = `${walker.player}|${definition.layer === "air" ? "air" : "ground"}|${bodyKey(definition.footprint)}`
    if (extraWalls.length === 0 && homeFields.has(name)) return homeFields.get(name) ?? null
    const ground = groundOf(walker, extraWalls)
    const field = new Field(ground, goalsNear(ground, definition.footprint, nexus.anchor, definitionOf(nexus).footprint, { kind: "touch", steps: 1 }))
    if (extraWalls.length === 0) homeFields.set(name, field)
    return field
  }
  const moveFields = new Map<number, DistanceField | null>()
  const moveField = (walker: EntityState, extraWalls: readonly Readonly<{ anchor: Coord; footprint: Footprint }>[] = []): DistanceField | null => {
    if (isFighting(walker)) return homeField(walker, extraWalls)
    const own = ownGroupOf.get(walker.ordinal)
    if (own !== undefined && own === mains.get(walker.player)) return null
    if (extraWalls.length === 0 && moveFields.has(walker.ordinal)) return moveFields.get(walker.ordinal) ?? null
    const to = destinationOf(walker)
    let field: DistanceField | null = null
    if (to !== undefined) {
      const ground = groundOf(walker, extraWalls)
      field = new Field(ground, goalsNear(ground, definitionOf(walker).footprint, to.anchor, to.footprint, { kind: "touch", steps: 1 }))
    }
    if (extraWalls.length === 0) moveFields.set(walker.ordinal, field)
    return field
  }
  walk(1, STEP_BACK_TICKS, (walker) => moveField(walker), (walker, standing) => moveField(walker, standing))

  // 2. The formation (F343, F344): the army groups worked out again where everyone stands after moving, each formed up
  // where it is, facing its nearest enemy army group: ranks across the line from its middle toward that group's centre,
  // the front rank where its first rank's worth of units stands, centred across on where it stands. Nothing walks to
  // the rally point between rounds; the next round marches there. A unit in no army group stands.
  type Group = Readonly<{ player: PlayerId; line: Line; front: number; across: number; members: readonly EntityState[]; size: number; faced: Groups[number] | null; own: Groups[number] }>
  const formed = groupsOf(state, definitionOf, at)
  const groups: Group[] = []
  for (const group of formed) {
    if (group.nexus) continue
    const members = group.members.filter((member) => member.definition.layer !== "obstacles" && member.definition.movementRate !== undefined).map((member) => member.entity)
    if (members.length === 0) continue
    const middles = members.map((member) => middleOf(at.get(member.ordinal) as Coord, definitionOf(member).footprint))
    const middle = { x: middles.reduce((sum, each) => sum + each.x, 0) / middles.length, y: middles.reduce((sum, each) => sum + each.y, 0) / middles.length }
    const faced = nearestEnemyGroup(group, formed)
    const line = (faced === null ? null : lineBetween(middle, centreMiddle(faced))) ?? lines.get(group.player) ?? null
    if (line === null) continue
    const here = (member: EntityState): Coord => centreTile(at.get(member.ordinal) as Coord, definitionOf(member).footprint)
    const acrosses = members.map((member) => acrossOf(line, here(member)))
    groups.push({
      player: group.player,
      line,
      front: frontOf(members.map((member) => forwardOf(line, here(member)))),
      across: Math.floor((Math.min(...acrosses) + Math.max(...acrosses)) / 2 + 0.5),
      members,
      size: members.length,
      faced,
      own: group,
    })
  }
  // Two fronts that face each other along one axis are held `FRONT_GAP` clear columns apart, each giving back half:
  // two army groups each the other's nearest enemy, their lines opposite.
  for (const first of groups) {
    for (const second of groups) {
      if (first.player !== "A" || second.player !== "B" || first.faced !== second.own || second.faced !== first.own) continue
      if (first.line.axis !== second.line.axis || first.line.way !== -second.line.way) continue
      const between = -(first.front + second.front) - 1
      if (between >= FRONT_GAP) continue
      const back = Math.ceil((FRONT_GAP - between) / 2)
      groups[groups.indexOf(first)] = { ...first, front: first.front - back }
      groups[groups.indexOf(second)] = { ...second, front: second.front - back }
    }
  }

  /** A group's places: each member and the tile it should stand on, in the order they are claimed — rank by rank,
   *  the middle of each rank first. */
  const placesOf = (group: Group): Array<Readonly<{ member: EntityState; tile: Coord; order: number }>> =>
    formationPlaces(
      group.members.map((member) => ({ member, ordinal: member.ordinal, definition: definitionOf(member), here: centreTile(at.get(member.ordinal) as Coord, definitionOf(member).footprint) })),
      group.line,
      group.front,
      group.across,
    )

  // Slots are claimed in turns, a side at a time, the side going first alternating each turn; each side's largest
  // group first.
  const queues = [...groups]
    .sort((a, b) => b.size - a.size || Math.min(...a.members.map((member) => member.ordinal)) - Math.min(...b.members.map((member) => member.ordinal)))
    .map((group) => ({ group, places: placesOf(group) }))
  const claimed = new Map<number, PlayerId>()
  const fixed = new Set<number>()
  for (const survivor of survivors) {
    if (definitionOf(survivor).movementRate !== undefined) continue
    for (const tile of tilesOf(at.get(survivor.ordinal) as Coord, definitionOf(survivor).footprint)) fixed.add(key(tile))
  }
  const slots = new Map<number, Coord>()
  const lineOfUnit = new Map<number, Line>()
  // The field each unit walks to its slot by, found while its slot is claimed: only a slot it can reach is given.
  const slotFields = new Map<number, DistanceField>()
  /** The tiles too near a slot the other side claimed, for each side. */
  const keepOut = new Map<PlayerId, Set<number>>(players.map((player) => [player, new Set<number>()]))
  const claim = (member: EntityState, tile: Coord, line: Line): void => {
    const definition = definitionOf(member)
    const nexus = nexusOf(member.player)
    const home = nexus === undefined ? undefined : centreTile(nexus.anchor, definitionOf(nexus).footprint)
    const away = keepOut.get(member.player) as Set<number>
    const mask = {
      footprintFits: (anchor: Coord, footprint: Footprint): boolean =>
        tilesOf(anchor, footprint).every(
          (each) =>
            inside(each) &&
            (definition.layer === "air" || !rock(each)) &&
            !builtOn.has(key(each)) &&
            !claimed.has(key(each)) &&
            !fixed.has(key(each)) &&
            !away.has(key(each)),
        ),
    }
    const anchor = nearestFit(mask, definition.footprint, tile, SLOT_RADIUS, tile, home)
    if (anchor === null) return
    const field = new Field(groundOf(member), [anchor])
    if (field.distanceAt(at.get(member.ordinal) as Coord) === UNREACHABLE) return
    for (const each of tilesOf(anchor, definition.footprint)) claimed.set(key(each), member.player)
    for (const player of players) {
      if (player === member.player) continue
      const theirs = keepOut.get(player) as Set<number>
      for (const each of tilesWithin(anchor, definition.footprint, KEEP_APART)) if (inside(each)) theirs.add(key(each))
    }
    slots.set(member.ordinal, anchor)
    lineOfUnit.set(member.ordinal, line)
    slotFields.set(member.ordinal, field)
  }
  const bySide = players.map((player) => queues.filter((queue) => queue.group.player === player))
  for (let groupIndex = 0; groupIndex < Math.max(0, ...bySide.map((list) => list.length)); groupIndex += 1) {
    // Each side's largest group, then each side's next.
    const pair = bySide.map((list) => list[groupIndex]).filter((queue) => queue !== undefined)
    const longest = Math.max(0, ...pair.map((queue) => queue.places.length))
    for (let turn = 0; turn < longest; turn += 1) {
      const order = turn % 2 === 0 ? pair : [...pair].reverse()
      for (const queue of order) {
        const place = queue.places[turn]
        if (place !== undefined) claim(place.member, place.tile, queue.group.line)
      }
    }
  }


  // 3. Forming up, and standing formed: each walks to its slot, the slowest still on their way in the last 2 seconds.
  const slotField = (walker: EntityState, extraWalls: readonly Readonly<{ anchor: Coord; footprint: Footprint }>[] = []): DistanceField | null => {
    const slot = slots.get(walker.ordinal)
    if (slot === undefined) return null
    if (extraWalls.length === 0) {
      const cached = slotFields.get(walker.ordinal)
      if (cached !== undefined) return cached
    }
    const field = new Field(groundOf(walker, extraWalls), [slot])
    if (extraWalls.length === 0) slotFields.set(walker.ordinal, field)
    return field
  }
  walk(STEP_BACK_TICKS + 1, REGROUP_TICKS, (walker) => slotField(walker), (walker, standing) => slotField(walker, standing))

  // Formed up, each faces the enemy its army group faces.
  const facingOf = new Map<number, Direction>()
  for (const survivor of survivors) {
    const line = lineOfUnit.get(survivor.ordinal) ?? null
    const toward = line === null ? undefined : stepOrder(line)[0]
    const last = facing.get(survivor.ordinal)
    if (slots.has(survivor.ordinal) && toward !== undefined) facingOf.set(survivor.ordinal, toward)
    else if (last !== undefined) facingOf.set(survivor.ordinal, last)
  }
  const paths: RegroupPath[] = survivors.map((survivor) => ({
    ordinal: survivor.ordinal,
    player: survivor.player,
    contentId: survivor.contentId,
    from: survivor.anchor,
    to: at.get(survivor.ordinal) as Coord,
    steps: steps.get(survivor.ordinal) ?? [],
    slot: slots.get(survivor.ordinal) ?? null,
  }))
  return { state: settled(state, definitionOf, at, facingOf), paths, ticks: REGROUP_TICKS }
}
