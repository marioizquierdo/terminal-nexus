// **The rally point** on the Build Phase (the challenge runs, step 11G; the owner's idea, 2026-10-31, named on
// 2026-11-25): where the player's troops head when the Battle Round starts, and hold. Its flag on screen is the banner.
//
// Everything here is read from the context and the build actions, never from the battle: the spot under a tile in a
// player's words ("the enemy Nexus", "ground near resources"), whether troops could get there, and the march line drawn
// to it. The area, the refusal and the route are the rules layer's own (`src/between-rounds/rally.ts`), read here on the Build
// Phase's map (the structures standing, planned and on the field), so the preview and the round agree: it cannot see
// only what the round refuses of the build actions, or what the enemy builds that round.

import { footprintCentre, tileDistance, tilesOf } from "../engine/geometry/coords.ts"
import type { Coord } from "../engine/geometry/types.ts"
import { rallyArea, rallyRefusal, rallyRoute } from "../between-rounds/rally.ts"
import type { RallyGround, RallyRefusal, RallyStructure } from "../between-rounds/rally.ts"
import { cardTextFor } from "../content/cards.ts"
import type { RallyArea } from "../engine/state/types.ts"
import type { BuildContext, BuildState } from "./state.ts"

/** The rally point as the screen reads it: where it stands, what it stands on in words, and whether it is the round's
 *  default (nothing to hand the Battle Round). */
export type RallyPointView = Readonly<{ tile: Coord; name: string; isDefault: boolean }>

/** A tile the rally point could be placed on: its words, the area its troops would head for, and, when they could not
 *  get there, why not. */
export type RallyCandidate = Readonly<{ tile: Coord; name: string; area: RallyArea; refusal: string | null }>

/** What the context and build actions say of the map the rally point is placed on. */
type Ctx = Pick<BuildContext, "terrain" | "registry" | "standing" | "field" | "rallyDefault" | "buildMenu">
type Placed = Pick<BuildState, "planned">
type Planted = Pick<BuildState, "planned" | "rallyPoint">

/** A structure on the map — the player's, a scripted side's, or one of the build actions', with whose it is. */
type Structure = Readonly<{ contentId: string; anchor: Coord; player: "A" | "B" }>

function structuresOf(context: Ctx, state: Placed): Structure[] {
  const own: Structure[] = [...context.standing, ...state.planned].map((structure) => ({ contentId: structure.contentId, anchor: structure.anchor, player: "A" }))
  const field: Structure[] = (context.field ?? [])
    .filter((entity) => context.registry.get(entity.contentId).layer === "obstacles")
    .map((entity) => ({ contentId: entity.contentId, anchor: entity.anchor, player: entity.player }))
  return [...own, ...field]
}

/** The Build Phase's map as a rally point reads it: the terrain, and every structure standing or planned. */
function groundOf(context: Ctx, state: Placed): RallyGround {
  return { terrain: context.terrain, structures: structuresOf(context, state).map((structure) => footprintOf(context, structure)) }
}

const footprintOf = (context: Ctx, structure: Structure): RallyStructure => ({ anchor: structure.anchor, footprint: context.registry.get(structure.contentId).footprint })

function structureAt(context: Ctx, state: Placed, tile: Coord): Structure | undefined {
  return structuresOf(context, state).find((structure) =>
    tilesOf(structure.anchor, context.registry.get(structure.contentId).footprint).some((each) => each.x === tile.x && each.y === tile.y),
  )
}

/** The tiles of the structure — standing, planned, or a scripted side's — a rally point on `tile` stands on, or `null`
 *  on open ground: what the screen lights so a rally point on a building is seen. */
export function structureTilesAt(context: Ctx, state: Placed, tile: Coord): readonly Coord[] | null {
  const structure = structureAt(context, state, tile)
  return structure === undefined ? null : tilesOf(structure.anchor, context.registry.get(structure.contentId).footprint)
}

const centreOf = (context: Ctx, structure: Structure): Coord => {
  const centre = footprintCentre(context.registry.get(structure.contentId).footprint)
  return { x: structure.anchor.x + centre.x, y: structure.anchor.y + centre.y }
}

/** The enemy's Nexus on the map, when there is one. */
function enemyNexus(context: Ctx): Structure | undefined {
  return structuresOf(context, { planned: [] }).find((structure) => structure.player === "B" && context.registry.get(structure.contentId).nexus === true)
}

/** The tile the cursor goes to for the enemy's Nexus (its centre), or `null` when the map has none. */
export function enemyNexusTile(context: Ctx): Coord | null {
  const nexus = enemyNexus(context)
  return nexus === undefined ? null : centreOf(context, nexus)
}

function ownNexus(context: Ctx): Structure | undefined {
  return structuresOf(context, { planned: [] }).find((structure) => structure.player === "A" && context.registry.get(structure.contentId).nexus === true)
}

/**
 * **The default rally point**: the context's own (`BuildContext.rallyDefault`: ground in front of the player's base),
 * else the enemy's Nexus on the map, else the player's own Nexus, saying the troops go for the nearest enemy, which is
 * what a side with no rally area and no enemy Nexus does.
 */
export function defaultRallyPoint(context: Ctx): Omit<RallyPointView, "isDefault"> {
  if (context.rallyDefault !== undefined) return context.rallyDefault
  const nexus = enemyNexus(context)
  if (nexus !== undefined) return { tile: centreOf(context, nexus), name: "the enemy Nexus" }
  const home = ownNexus(context)
  return { tile: home === undefined ? { x: 0, y: 0 } : centreOf(context, home), name: "the nearest enemy" }
}

/** The rally point as it stands now: the one the player placed, or the default. */
export function currentRallyPoint(context: Ctx, state: Planted): RallyPointView {
  if (state.rallyPoint === null) return { ...defaultRallyPoint(context), isDefault: true }
  return { tile: state.rallyPoint, name: rallyCandidate(context, state, state.rallyPoint).name, isDefault: false }
}

/** "the enemy Nexus" as the start of a line: "The enemy Nexus". */
export function capitalised(text: string): string {
  return text.length === 0 ? text : `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

/** A structure's name in a sentence: the menu's label, its card's title, or its short name. */
function nameOf(context: Ctx, contentId: string): string {
  return context.buildMenu.find((row) => row.contentId === contentId)?.label ?? cardTextFor(contentId)?.title ?? context.registry.get(contentId).short
}

const terrainAt = (context: Ctx, tile: Coord): string => context.terrain.tiles[tile.y * context.terrain.width + tile.x] ?? "terrain.rock"

/** How near, by the battlefield's own distance (a row counts two columns), a thing must be for a spot to be "near" it. */
const NEAR_RESOURCES = 6
const NEAR_ENEMY_BASE = 16
const NEAR_OWN_BASE = 12
const NEAR_DEFAULT = 10

/** The nearest distance from `tile` to any of `tiles`. */
function nearest(tile: Coord, tiles: readonly Coord[]): number {
  let best = Number.POSITIVE_INFINITY
  for (const each of tiles) best = Math.min(best, tileDistance(tile, each))
  return best
}

/** A spot in a player's words: the structure on it, or the ground and what it is near. */
function describe(context: Ctx, state: Placed, tile: Coord): string {
  if (terrainAt(context, tile) === "terrain.rock") return "rock"
  const structure = structureAt(context, state, tile)
  if (structure !== undefined) {
    const definition = context.registry.get(structure.contentId)
    if (definition.nexus === true) return structure.player === "A" ? "your Nexus" : "the enemy Nexus"
    return structure.player === "A" ? `your ${nameOf(context, structure.contentId)}` : `the enemy ${nameOf(context, structure.contentId)}`
  }
  const fallback = context.rallyDefault
  // The round's own default tile is called what the round calls it.
  if (fallback !== undefined && fallback.tile.x === tile.x && fallback.tile.y === tile.y) return fallback.name
  const structures = structuresOf(context, state)
  const tilesOfSide = (player: "A" | "B"): Coord[] =>
    structures.filter((each) => each.player === player).flatMap((each) => tilesOf(each.anchor, context.registry.get(each.contentId).footprint))
  const deposits: Coord[] = []
  for (let y = Math.max(0, tile.y - 3); y <= Math.min(context.terrain.height - 1, tile.y + 3); y += 1) {
    for (let x = Math.max(0, tile.x - NEAR_RESOURCES); x <= Math.min(context.terrain.width - 1, tile.x + NEAR_RESOURCES); x += 1) {
      if (terrainAt(context, { x, y }) === "terrain.deposit") deposits.push({ x, y })
    }
  }
  if (nearest(tile, deposits) <= NEAR_RESOURCES) return "ground near resources"
  if (nearest(tile, tilesOfSide("B")) <= NEAR_ENEMY_BASE) return "ground near the enemy base"
  if (nearest(tile, tilesOfSide("A")) <= NEAR_OWN_BASE) return "ground near your base"
  // A default that is itself ground ("ground in front of your base") names the ground near it too, never "ground near
  // ground in front of your base".
  if (fallback !== undefined && tileDistance(tile, fallback.tile) <= NEAR_DEFAULT) return fallback.name.startsWith("ground ") ? fallback.name : `ground near ${fallback.name}`
  return "open ground"
}

/** What the Build Phase says when a spot is refused, by the rules layer's reason (`rallyRefusal`). */
const REFUSALS: Readonly<Record<RallyRefusal, string>> = {
  off: "Off the map.",
  rock: "Rock: no troops can stand there.",
  crowded: "No ground to stand on there.",
  unreachable: "Unreachable: no way there from your Nexus.",
}

/** Whether a spot is somewhere the troops could get to, by the round's own rule (`rallyRefusal`): on the map, not rock
 *  unless built on, with ground to stand on in its area, and — with a Nexus of the player's on the map — a way to it
 *  from the Nexus round the rock, through any building. */
export function rallyCandidate(context: Ctx, state: Placed, tile: Coord): RallyCandidate {
  const name = describe(context, state, tile)
  const ground = groundOf(context, state)
  const area = rallyArea(ground, tile)
  const home = ownNexus(context)
  const refusal = rallyRefusal(ground, tile, home === undefined ? undefined : footprintOf(context, home))
  return { tile, name, area, refusal: refusal === null ? null : REFUSALS[refusal] }
}

/** The march line a rally point on `tile` draws: one from the player's Nexus (the owner, 2026-11-25: "a single arrow
 *  would be better", none from the Commander), walked by the rules layer's route (`rallyRoute`): round the rock,
 *  straight through every building. A list of tiles, empty when there is no such line. */
export function marchLine(context: Ctx, state: Placed, tile: Coord): readonly Coord[] {
  const spot = rallyCandidate(context, state, tile)
  const home = ownNexus(context)
  return spot.refusal !== null || home === undefined ? [] : rallyRoute(context.terrain, footprintOf(context, home), spot.area)
}
