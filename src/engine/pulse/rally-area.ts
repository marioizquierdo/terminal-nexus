// A side's rally area (pulse.md, perception and intents): the region its troops head for and hold, so where they move
// can be read before the battle. A side with no rally area heads for the enemy's Nexus in the same way, the Nexus
// standing in for the area (`headsForNexus`, `perception.ts`).
//
// A side's **fighting units** (on the move, `advance` behaviour: not a worker that flees, not a healer, not
// a building) follow it:
//
// - **they engage what comes within range on the way**: the nearest enemy within `vision` of them, by
//   the ordinary scoring (`perception.ts`);
// - **with nothing within range they head for the rally area**: for its nearest tile they could stand on, by the
//   ordinary step rule, so the ones who come later fill it rather than queue at its edge (`intents.ts`);
// - **and they stand there**: inside it — or, once nothing brings them closer, beside the ones already
//   standing there (`gatheredAt`), so a rally area with no room left gathers its troops round it rather than
//   leaving them pressing on each other.
//
// Read from the state the tick began with, like every phase before the moves settle; the battle engine never
// changes a rally area (`BattlefieldState.rallyAreas`). The nearest tile is nearest by the battlefield's own distance (`tileDistance`:
// a row counts two columns), and "beside" is touching along a side (`stepsBetween`); integers, reading and
// ordinal order: nothing here can make two runs differ.

import type { ContentDef } from "../../content/types.ts"
import { areaContains, areaTiles, footprintDistance, footprintSteps, tilesOf } from "../geometry/coords.ts"
import { wholeRows } from "../geometry/range.ts"
import type { CollisionMask } from "../geometry/occupancy.ts"
import type { Coord, Footprint } from "../geometry/types.ts"

const ONE_TILE: Footprint = [{ x: 0, y: 0 }]
import type { PlayerId, RallyArea } from "../state/types.ts"
import type { Actor, TickContext } from "./shared.ts"
import { stepsBetween } from "./shared.ts"
import { isBuilding } from "../../content/types.ts"

/**
 * How near an enemy must come before a unit heading for its side's rally area turns to fight it,
 * measured as range is (`within`): 6 columns either side, 3 rows up and down. One value for every unit but a Commander
 * who charges (`ContentDef.vision`), and never
 * less than a unit's own attack range, so nothing walks past an enemy it could have shot. Six, a marksman's range:
 * a squad turns on what comes at it from the next few tiles, not on what stands half the map away.
 */
export const VISION = 6

/** How near an enemy must come before `definition` turns from its side's rally area to fight it: `VISION` (or the
 *  content's own `vision`, a charging Commander's), or its own attack's range when that is longer, in whole rows
 *  (`wholeRows`) whatever the content says. */
export function visionOf(definition: ContentDef): number {
  return wholeRows(Math.max(definition.vision ?? VISION, definition.attack?.range ?? 0))
}

/** Whether a unit of this content follows its side's rally area: one that moves and fights (`advance`), not a
 *  worker that flees, a healer or a building. */
export function followsRally(definition: ContentDef): boolean {
  return definition.behavior === "advance" && !isBuilding(definition)
}

/** The rally area `actor` heads for, or `null` when its side has none or it is not a unit that follows one. */
export function rallyAreaFor(context: TickContext, actor: Actor): RallyArea | null {
  if (!followsRally(actor.definition)) return null
  return context.rallyAreas[actor.player] ?? null
}

/** Whether an actor stands inside an area: any tile of its footprint on it. */
export function insideArea(actor: Actor, area: RallyArea): boolean {
  return tilesOf(actor.anchor, actor.definition.footprint).some((tile) => areaContains(area, tile))
}

/**
 * The tile of the area a mover walks toward: the nearest one its own mask leaves clear — no building, no
 * unit it would bump, no rock — the first in reading order on a tie; and when none is clear, the nearest of
 * all, nearest by the battlefield's own distance (`tileDistance`). A mover aims at it as it aims at the nearest tile of
 * an enemy's footprint (`movementGoal`).
 */
export function areaGoal(anchor: Coord, footprint: Footprint, area: RallyArea, mask: CollisionMask): Coord {
  let clear: Coord | null = null
  let clearDistance = Number.POSITIVE_INFINITY
  let nearest: Coord = { x: area.x, y: area.y }
  let nearestDistance = Number.POSITIVE_INFINITY
  for (const tile of areaTiles(area)) {
    const distance = footprintDistance(anchor, footprint, tile, ONE_TILE)
    if (distance < nearestDistance) {
      nearest = tile
      nearestDistance = distance
    }
    if (distance < clearDistance && mask.blockerAt(tile) === null) {
      clear = tile
      clearDistance = distance
    }
  }
  return clear ?? nearest
}

/**
 * The fighting units of `player` gathered at its rally area this tick, by ordinal: every one inside it or beside
 * a building of its own side that stands in it, and — outward from them — every one beside one already
 * gathered. Beside is touching along a side, footprint to footprint (`stepsBetween`), a row above as much as a
 * column across. Worked out as a whole from where everyone stood as the tick began, so the answer is the
 * same whichever unit asks first. A unit in it that nothing brings closer stands, rather than pressing on its
 * own.
 */
export function gatheredAt(context: TickContext, player: PlayerId, area: RallyArea): ReadonlySet<number> {
  const followers = context.actors.filter((actor) => actor.player === player && !actor.pendingDead && rallyAreaFor(context, actor) !== null)
  const buildings = context.actors.filter((actor) => actor.player === player && !actor.pendingDead && isBuilding(actor.definition) && insideArea(actor, area))
  const gathered = new Set<number>()
  const queue: Actor[] = []
  for (const follower of followers) {
    const beside = (building: Actor): boolean =>
      footprintSteps(building.anchor, building.definition.footprint, follower.anchor, follower.definition.footprint) === 1
    if (insideArea(follower, area) || buildings.some(beside)) {
      gathered.add(follower.ordinal)
      queue.push(follower)
    }
  }
  for (let next = 0; next < queue.length; next += 1) {
    const standing = queue[next] as Actor
    for (const follower of followers) {
      if (gathered.has(follower.ordinal) || stepsBetween(standing, follower) !== 1) continue
      gathered.add(follower.ordinal)
      queue.push(follower)
    }
  }
  return gathered
}
