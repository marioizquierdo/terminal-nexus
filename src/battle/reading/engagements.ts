// Where and when the two sides fought in a Battle Round: each engagement starts at a hit of one side on the other, takes
// in every later hit within `ENGAGEMENT_DISTANCE` tiles of one already in it, and ends once `ENGAGEMENT_QUIET` ticks pass
// with no hit in it — so two or three fights on one map are told apart. Each says when, where (the first hit's tile)
// and how wide, and for each side the damage it dealt there, the units and buildings that took part (a composition with
// its value) and what it lost there. Public.

import type { DomainEvent } from "../../engine/events/types.ts"
import { tileDistance } from "../../engine/geometry/coords.ts"
import { ARMY_GROUP_DISTANCE } from "../../engine/pulse/army-groups.ts"
import type { Coord } from "../../engine/geometry/types.ts"
import type { BattlefieldState } from "../../engine/state/types.ts"
import type { Side } from "../types.ts"
import type { Composition, RoundContext } from "./context.ts"
import type { Tracker } from "./index.ts"

/** How near a hit must be to one already in an engagement to belong to it, in tiles (a row counting two): an army
 *  group's range (`ARMY_GROUP_DISTANCE`), so the round's report and the troops' aiming share one rule. */
export const ENGAGEMENT_DISTANCE = ARMY_GROUP_DISTANCE
/** How long an engagement lasts with no hit in it before it is over: 5 seconds, at 12 ticks a second. */
export const ENGAGEMENT_QUIET = 60

export type EngagementSide = Readonly<{ dealt: number; engaged: Composition; lost: Composition }>

export type Engagement = Readonly<{
  start: number
  end: number
  /** The first hit's tile. */
  at: Coord
  /** How far from it the furthest hit landed, in tiles. */
  radius: number
  sides: Readonly<Record<Side, EngagementSide>>
}>

type Open = {
  start: number
  last: number
  at: Coord
  tiles: Coord[]
  dealt: Record<Side, number>
  engaged: Record<Side, Map<string, string>>
  lost: Record<Side, string[]>
}

export function readEngagements(context: RoundContext, start: Pick<BattlefieldState, "entities">): Tracker<readonly Engagement[]> {
  const open: Open[] = []
  // Where each entity last stood: a unit killed by a hit is gone from the state the tick ends on, and its killing blow
  // still lands where it stood.
  const seen = new Map(start.entities.map((entity) => [entity.id, entity.anchor] as const))
  const closed: Open[] = []
  const near = (engagement: Open, at: Coord): boolean => engagement.tiles.some((tile) => tileDistance(tile, at) <= ENGAGEMENT_DISTANCE)
  const finish = (engagement: Open): Engagement => {
    const side = (which: Side): EngagementSide => ({
      dealt: engagement.dealt[which],
      engaged: context.composition(which, [...engagement.engaged[which].values()]),
      lost: context.composition(which, engagement.lost[which]),
    })
    return {
      start: engagement.start,
      end: engagement.last,
      at: engagement.at,
      radius: Math.max(0, ...engagement.tiles.map((tile) => tileDistance(tile, engagement.at))),
      sides: { A: side("A"), B: side("B") },
    }
  }
  return {
    step(state: BattlefieldState, events: readonly DomainEvent[]) {
      for (let index = open.length - 1; index >= 0; index -= 1) {
        if (state.tick - (open[index] as Open).last > ENGAGEMENT_QUIET) closed.push(...open.splice(index, 1))
      }
      const position = new Map(state.entities.map((entity) => [entity.id, entity.anchor] as const))
      for (const [id, at] of position) if (!seen.has(id)) seen.set(id, at)
      for (const event of events) if (event.kind === "entity.spawned" && !seen.has(event.entity)) seen.set(event.entity, event.at)
      for (const event of events) {
        if (event.kind === "damage.applied") {
          const victim = context.owner(event.entity)
          const attacker = context.owner(event.source)
          const at = position.get(event.entity) ?? seen.get(event.entity)
          if (victim === undefined || attacker === undefined || attacker === victim || at === undefined) continue
          let engagement = open.find((candidate) => near(candidate, at))
          if (engagement === undefined) {
            engagement = { start: state.tick, last: state.tick, at, tiles: [], dealt: { A: 0, B: 0 }, engaged: { A: new Map(), B: new Map() }, lost: { A: [], B: [] } }
            open.push(engagement)
          }
          engagement.last = state.tick
          if (!engagement.tiles.some((tile) => tile.x === at.x && tile.y === at.y)) engagement.tiles.push(at)
          engagement.dealt[attacker] += event.amount
          engagement.engaged[victim].set(event.entity, context.content(event.entity) ?? "")
          engagement.engaged[attacker].set(event.source, context.content(event.source) ?? "")
        }
        if (event.kind === "entity.died" || event.kind === "structure.destroyed") {
          const engagement = open.find((candidate) => near(candidate, event.at))
          if (engagement !== undefined) engagement.lost[event.player as Side].push(event.contentId)
        }
      }
      for (const [id, at] of position) seen.set(id, at)
    },
    done() {
      return [...closed, ...open].sort((a, b) => a.start - b.start).map(finish)
    },
  }
}
