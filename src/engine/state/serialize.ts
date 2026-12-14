import type { MapTerrain, TerrainId } from "../geometry/types.ts"
import { isTerrainId } from "../geometry/types.ts"
import { canonicalJson, hashOf } from "./canonical.ts"
import type { BattlefieldState } from "./types.ts"
import { SCHEMA_VERSION } from "./types.ts"

export function serializeState(state: BattlefieldState): string {
  return canonicalJson(state)
}

export function hashState(state: BattlefieldState): string {
  return hashOf(state)
}

/**
 * `parse(serialize(state))` must hash identically — one of the determinism checks (testing.md).
 * The parse is defensive rather than trusting: a state read back from disk is untrusted input.
 */
export function parseState(text: string): BattlefieldState {
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== "object" || parsed === null) throw new Error("state is not an object")
  const record = parsed as Record<string, unknown>
  if (record["schemaVersion"] !== SCHEMA_VERSION) {
    throw new Error(`unsupported state schema version ${String(record["schemaVersion"])}`)
  }
  const saved = record["terrain"]
  if (typeof saved !== "object" || saved === null) throw new Error("state has no terrain")
  const terrainRecord = saved as Record<string, unknown>
  const tiles = terrainRecord["tiles"]
  if (!Array.isArray(tiles)) throw new Error("terrain has no tiles")
  for (const tile of tiles) {
    if (typeof tile !== "string" || !isTerrainId(tile)) {
      throw new Error(`unknown terrain id in serialized state: ${String(tile)}`)
    }
  }
  const terrain: MapTerrain = {
    width: Number(terrainRecord["width"]),
    height: Number(terrainRecord["height"]),
    tiles: tiles as readonly TerrainId[],
  }
  if (terrain.tiles.length !== terrain.width * terrain.height) {
    throw new Error("serialized terrain tile count does not match its dimensions")
  }
  if (record["rallyAreas"] !== undefined) checkRallyAreas(record["rallyAreas"], terrain)
  // A state from a build that measured the battlefield another way names its measure: refused, never played by this rule.
  if (record["measure"] !== undefined) {
    throw new Error("state carries a measure, but every state measures the battlefield by the one rule, a row counting two columns, and carries none")
  }
  return { ...(parsed as BattlefieldState), terrain }
}

/** A side's rally area as a state holds it: a rectangle of whole tiles on the battlefield, for side A or B — and the
 *  record absent rather than empty when no side has one (`BattlefieldState.rallyAreas`). */
function checkRallyAreas(rallyAreas: unknown, terrain: MapTerrain): void {
  if (typeof rallyAreas !== "object" || rallyAreas === null || Array.isArray(rallyAreas)) throw new Error("state rallyAreas is not an object")
  const sides = Object.keys(rallyAreas)
  if (sides.length === 0) throw new Error("state rallyAreas is empty: a state with no rally area has none")
  for (const side of sides) {
    if (side !== "A" && side !== "B") throw new Error(`state rallyAreas names the unknown side ${side}`)
    const area = (rallyAreas as Record<string, unknown>)[side]
    if (typeof area !== "object" || area === null) throw new Error(`state rally area for ${side} is not an area`)
    const { x, y, width, height } = area as Record<string, unknown>
    const whole = [x, y, width, height].every((value) => typeof value === "number" && Number.isInteger(value))
    if (!whole || (width as number) < 1 || (height as number) < 1) throw new Error(`state rally area for ${side} is not a rectangle of whole tiles`)
    const inside = (x as number) >= 0 && (y as number) >= 0 && (x as number) + (width as number) <= terrain.width && (y as number) + (height as number) <= terrain.height
    if (!inside) throw new Error(`state rally area for ${side} reaches off the ${terrain.width}x${terrain.height} battlefield`)
  }
}
