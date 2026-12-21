// The areas the Build Phase draws on the map while a building is being placed (the owner, round 4: "we should
// have a cool and unobstrussive way to show where the turrets will reach ... They also can only be built within
// the build-range of the other buildings, so we should also reflect that. Hopefully there's a way to represent
// that in ascii without too much noise"). Different things, so different kinds of mark:
//
// - ***The build range*** is an **area**: where a new building may stand, any tile of it. While one is armed,
//   every open tile inside it shows the ground's own dot, so the ground the player may build on is the densely
//   dotted ground (outside it the map keeps its sparse lattice), and where colours blend it is lit by a faint
//   grey wash. The dots carry it at every depth, monochrome included; the wash is fidelity. It is the reducer's
//   own answer (`buildRange`).
// - ***A Barracks's room*** is an **apron**: the ground a building that makes units keeps free round it (the
//   owner, round 5: "so they leave space for units spawning"), where nothing may stand — unlike the build
//   range's edge, which a building may hang over. While a building is armed, every open tile of it shows a mark
//   of its own, a dim tick (`'`) where the ground would show a dot, round every standing or planned building
//   that keeps room and round the armed one's ghost, moving with it. A tick, not a gap: an apron with no dots
//   would read as ground outside the range, where a building may still hang. Inside the range it keeps the
//   range's light, so it reads as drawn on that floor.
// - ***A building's range*** is an **outline**: the last tiles a building with a range reaches, as the battle engine
//   measures range (`footprintWithin`: to the nearest tile of its footprint, a row counting two columns, so a
//   range of 6 is 13 tiles wide and 7 tall, as wide as it is tall on screen), drawn as a ring of strokes round it —
//   `-` and `|` where the ring runs straight along the footprint, `/` and `\` where it runs diagonally. It follows
//   the ghost while the building is armed, in the ghost's own look (its colour when Enter would place it, grey
//   when not), and is drawn for a building already placed while the cursor rests on it — and, with the map at rest,
//   for a unit of either side that shoots past the tiles touching it (the owner, round 5:
//   "exploring a unit should also show thier range"), in the same hotkey colour; a unit that fights hand to hand
//   shows none, which is what makes a ranged one read as ranged.
//   Only open ground takes a stroke: a ring yields to everything drawn on the map, the raid's trail included,
//   so it never claims what it would catch on the raid's way (the owner: "don't over-promise on the enemy
//   route").
//
// All are presentation alone: nothing here decides a placement (`src/build/territory.ts` does), and none is
// drawn while a popup holds the keyboard, once the build actions are committed, or while a Pulse plays.

import { hoveredAction } from "./panel-actions.ts"
import { footprintBox, tilesOf } from "../engine/geometry/coords.ts"
import type { Coord, Footprint } from "../engine/geometry/types.ts"
import { outlineWithin } from "./range-outline.ts"
import { visibleRange } from "../build/camera.ts"
import { cellForTile } from "../build/layout.ts"
import type { ArmedPreview, BuildContext } from "../build/state.ts"
import { isPlacing, buildingAtTile } from "../build/state.ts"
import { buildRange } from "../build/territory.ts"
import type { Territory } from "../build/territory.ts"
import type { ContentDef } from "../content/types.ts"
import type { BandCell, CellStyle } from "./frame.ts"
import { BANDS } from "./frame.ts"
import type { StyleRole } from "./roles.ts"
import { terrainGlyph } from "./theme.ts"
import type { GlyphPack } from "./theme.ts"
import type { BuildCompositionInput } from "./build.ts"

/** How strongly the build range's grey lights its ground, where colours blend: a floor, not a highlight. */
const BUILD_RANGE_WASH = 0.12

/** The role that lights the build range: the map edge's own quiet grey, so the floor reads as ground, not as
 *  a side's colour or the hotkey's. */
const BUILD_RANGE_ROLE: StyleRole = "chrome.edge"

/** The light on the build range's ground, where colours blend. */
const BUILD_RANGE_LIGHT: CellStyle = { seeThrough: { role: BUILD_RANGE_ROLE, alpha: BUILD_RANGE_WASH } }

/** The build range when the map shows it — while a building is armed with no popup over it, and while Build is hovered
 *  or the build menu is open — and `null` otherwise. */
export function shownBuildRange(input: BuildCompositionInput): Territory | null {
  const { context, state } = input
  if (input.pulse !== undefined) return null
  const placing = isPlacing(state) && state.popup === null
  // While Build is hovered, or the build menu holds the keyboard (the owner, 2026-12-20: "Hovering the build action
  // displays the buildable area ... if the player goes up/down to pick a different action, the highlight should go away").
  if (!placing && hoveredAction(input) !== "open-build") return null
  return buildRange(context)
}

/**
 * ***The build range***, while a building is armed: every open tile inside it — plain ground, nothing standing,
 * planned or arriving on it, and off the raid's trail — shows the ground's dot, dim in the ground's own role, so
 * the range is the densely dotted ground; and where colours blend, every tile inside it is lit by a faint grey
 * wash, glyphless, so whatever stands there keeps its look. `taken` is every tile the dots give way to: what stands
 * or is planned, and the raid's trail's whole way, as a range and a room give way to it.
 */
export function drawBuildRange(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack, taken: ReadonlySet<string>): void {
  const { context, state, layout } = input
  const territory = shownBuildRange(input)
  if (territory === null) return
  const range = visibleRange(state.camera, state.viewport)
  const dot = terrainGlyph("terrain.plain", pack)
  const wash = BUILD_RANGE_LIGHT
  for (let y = range.firstY; y <= range.lastY; y += 1) {
    for (let x = range.firstX; x <= range.lastX; x += 1) {
      if (!territory.has({ x, y })) continue
      const cell = cellForTile(layout, state.camera, { x, y })
      const open = context.terrain.tiles[y * context.terrain.width + x] === "terrain.plain" && !taken.has(`${x},${y}`)
      if (open) cells.push({ band: BANDS.territory, x: cell.x, y: cell.y, cell: { glyph: dot.glyph, style: { fgRole: dot.role, dim: true } } })
      cells.push({ band: BANDS.territory, x: cell.x, y: cell.y, style: wash })
    }
  }
}

/**
 * How far a building reaches, for the outline drawn round it: its attack's range today — the one range a
 * building has. The one place a later range (a heal, an aura, what a building projects) joins it.
 */
export function rangeOf(definition: ContentDef): number | null {
  return definition.attack?.range ?? null
}

/**
 * How far a unit reaches, for the outline drawn round it while it is explored — or anything else on the map that
 * is not the player's building: its attack's range when it reaches past the tiles touching it, and none for one
 * that fights hand to hand, so the outline itself says "ranged".
 */
export function unitRangeOf(definition: ContentDef): number | null {
  const range = rangeOf(definition)
  return range !== null && range >= 2 ? range : null
}

// --- A building's range, and a unit's -------------------------------------------------------------------------

/** Which stroke a tile of a range's outline is drawn with: along the footprint's side, or across a corner. */
export type RingStroke = "level" | "upright" | "rise" | "fall"

export type RingTile = Readonly<{ tile: Coord; stroke: RingStroke }>

/**
 * The outline of a range (`outlineWithin`: the last tiles it reaches, as the battle engine measures range), each with its
 * stroke: `level` straight above or below the footprint, `upright` straight beside it, and across the corners
 * `rise` (`/`, north-west and south-east) or `fall` (`\`, north-east and south-west). In reading order. A row
 * counts two columns, so a slant of the outline runs two tiles across for each row, two strokes a row with no gap
 * between rows: from one tile a range of 6 is drawn 13 tiles wide and 7 tall, as wide as it is tall on screen.
 * Pure, and in tiles: the view lays it on cells.
 */
export function rangeOutline(anchor: Coord, footprint: Footprint, radius: number): RingTile[] {
  const { left, right, top, bottom } = footprintBox(anchor, footprint)
  return outlineWithin(anchor, footprint, radius).map((tile) => {
    const { x, y } = tile
    const across = x >= left && x <= right
    const along = y >= top && y <= bottom
    const stroke: RingStroke = across ? "level" : along ? "upright" : (x < left) === (y < top) ? "rise" : "fall"
    return { tile, stroke }
  })
}

/** A range's strokes in each glyph pack. */
export const RING_GLYPHS: Readonly<Record<GlyphPack, Readonly<Record<RingStroke, string>>>> = {
  ascii: { level: "-", upright: "|", rise: "/", fall: "\\" },
  unicode: { level: "─", upright: "│", rise: "╱", fall: "╲" },
}

/** What the outline is drawn round, how far, and in which look: the ghost, or a building or a unit under the
 *  cursor. */
type RangeShown = Readonly<{ anchor: Coord; footprint: Footprint; radius: number; role: StyleRole }>

/**
 * ***A building's range***: the outline round the armed building's ghost — moving with it, glide included
 * (`shift`), in the ghost's look: the hotkey's colour when Enter would place it, grey when not — or, with nothing
 * armed (the map at rest), round what is under the cursor, in the hotkey's
 * colour (`EXPLORED_RANGE`): a building, standing or planned, or a unit of either side that shoots past the
 * tiles touching it (`unitRangeOf`). Measured as the battle engine measures range (`rangeOutline`). Dim, in the
 * `highlights` band, on open ground only: a tile with anything on it, rock and
 * deposits included, or one of the raid's trail marks (`avoid`), keeps its own look. A stroke on the build
 * range's ground keeps its light, so the outline reads as drawn on that floor.
 */
export function drawRange(
  cells: BandCell[],
  input: BuildCompositionInput,
  pack: GlyphPack,
  preview: ArmedPreview | null,
  shift: Coord,
  avoid: ReadonlySet<string>,
): void {
  const { context, state, layout } = input
  // The cursor's own conditions: a committed build actions' map shows no cursor, so nothing rests on a building there.
  if (state.popup !== null || state.committed || input.pulse !== undefined) return
  const shown = rangeShown(context, input, preview, shift)
  if (shown === null) return
  const range = visibleRange(state.camera, state.viewport)
  const floor = shownBuildRange(input)
  const style: CellStyle = { fgRole: shown.role, dim: true }
  const lit: CellStyle = { ...style, ...BUILD_RANGE_LIGHT }
  for (const { tile, stroke } of rangeOutline(shown.anchor, shown.footprint, shown.radius)) {
    if (tile.x < range.firstX || tile.x > range.lastX || tile.y < range.firstY || tile.y > range.lastY) continue
    if (context.terrain.tiles[tile.y * context.terrain.width + tile.x] !== "terrain.plain" || avoid.has(`${tile.x},${tile.y}`)) continue
    const cell = cellForTile(layout, state.camera, tile)
    cells.push({ band: BANDS.highlights, x: cell.x, y: cell.y, cell: { glyph: RING_GLYPHS[pack][stroke], style: floor?.has(tile) === true ? lit : style } })
  }
}

/**
 * The look of what the cursor rests on's range, a building's or a unit's, either side's: the hotkey's colour, the
 * colour of what the player is pointing at. Never the raid's own colour for the raid's units: the raid's trail
 * draws its diagonal steps with the same strokes, dim in that colour, so a slinger's outline beside the trail
 * would read as more trail. The unit itself, and its card, say whose it is.
 */
const EXPLORED_RANGE: StyleRole = "chrome.hotkey"

/** Whatever's range is drawn now, if any: the armed building's ghost; else a building under the cursor; else a
 *  unit under it — one that came through the last round, or one arriving — that shoots past the tiles touching
 *  it. A unit is never drawn over a building, so a building under the cursor is what the cursor is on. */
function rangeShown(context: BuildContext, input: BuildCompositionInput, preview: ArmedPreview | null, shift: Coord): RangeShown | null {
  const { state } = input
  if (preview !== null) {
    const radius = rangeOf(context.registry.get(preview.item.contentId))
    if (radius === null) return null
    return {
      anchor: { x: preview.anchor.x + shift.x, y: preview.anchor.y + shift.y },
      footprint: preview.footprint,
      radius,
      role: preview.refusal === null ? "chrome.hotkey" : "chrome.muted",
    }
  }
  if (isPlacing(state)) return null
  const cursor = input.cursor ?? state.cursor
  const under = buildingAtTile(context, state.planned, cursor)
  if (under !== null) {
    const definition = context.registry.get(under.contentId)
    const radius = rangeOf(definition)
    return radius === null ? null : { anchor: under.anchor, footprint: definition.footprint, radius, role: EXPLORED_RANGE }
  }
  const covers = (entity: Readonly<{ contentId: string; anchor: Coord }>): boolean =>
    tilesOf(entity.anchor, context.registry.get(entity.contentId).footprint).some((tile) => tile.x === cursor.x && tile.y === cursor.y)
  const unit = (context.field ?? []).find(covers) ?? (context.incoming ?? []).find(covers)
  if (unit === undefined) return null
  const definition = context.registry.get(unit.contentId)
  const radius = unitRangeOf(definition)
  return radius === null ? null : { anchor: unit.anchor, footprint: definition.footprint, radius, role: EXPLORED_RANGE }
}
