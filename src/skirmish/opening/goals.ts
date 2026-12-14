// Every side that fields a fighting unit has somewhere to go (docs/system-design/skirmish-saves.md): its own rally area,
// or an enemy Nexus to head for, as every side of the game has one. A battle where a side has neither is one the
// game never plays — its units fall back on engaging the nearest enemy wherever it is — so a checked-in map is
// refused one (`tests/sandboxes.test.ts`), so no battlefield written by hand leaves a side without one.

import type { ContentRegistry } from "../../content/index.ts"
import type { BattlefieldState, PlayerId } from "../../engine/state/types.ts"
import { followsRally } from "../../engine/pulse/rally-area.ts"

/** The sides of `state` that field a unit that follows a rally area, yet have no rally area and no enemy Nexus. */
export function sidesWithoutGoal(state: BattlefieldState, registry: ContentRegistry): PlayerId[] {
  const missing: PlayerId[] = []
  for (const side of ["A", "B"] as const) {
    const enemy = side === "A" ? "B" : "A"
    const fights = state.entities.some((entity) => {
      if (entity.player !== side) return false
      const definition = registry.get(entity.contentId)
      return followsRally(definition) && definition.attack !== undefined
    })
    if (!fights || state.rallyAreas?.[side] !== undefined) continue
    const nexus = state.entities.some((entity) => entity.player === enemy && registry.get(entity.contentId).nexus === true)
    if (!nexus) missing.push(side)
  }
  return missing
}
