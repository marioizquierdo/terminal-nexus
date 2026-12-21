// **The rally point on the map**: the banner — the flag — where it stands, the march line to it while the player moves
// it, and the call that brings the eye to it. Nothing else: no words are drawn beside it (the owner, 2026-11-25:
// "basically nothing in the middle that is covering the line"); what the keys do and why a spot is refused are the
// notice's (`rallyPointLine`, `src/build/help.ts`).
//
// - **The banner** is a mark on the ground — `!`, or `⚑` in the Unicode pack — in the player's colour, on the ground
//   band, so a unit or a building standing on its tile keeps its own glyph (the corruption law). While the cursor *is*
//   the rally point (Start Battle Round has made it so), it pulses: inverse and bold on the beat, plain bold off it —
//   a pure function of the time since it became the cursor (`RallyPointClock`); still frames draw it on the beat.
// - **On a building** the flag is under the building's glyphs, so the building itself is lit: every tile of its
//   footprint takes the banner's pulse (a restyle, its glyphs kept). Placed and left, its footprint stays underlined, as
//   the flag on open ground stays dim.
// - **The march line** runs from the player's Nexus to it (`marchLine`, `src/build/rally-point.ts`) — one line, none
//   from the Commander: the raid trail's arrows (`trailMarks`), in the player's colour, moving toward it on the same
//   clock. Only on open plain ground, never over a glyph, like the raid's trail.
// - **Moving it** (map-first; the owner, 2026-12-04: "instead of having ugly arrows like it does now, it would be better
//   if it follows the same cursor pattern"): it is drawn as the cursor is — steady while it moves and for a while after,
//   then blinking (`src/view/cursor-pulse.ts`). The four arrows and the three flashes that once called the eye to it, and
//   their reminder, went with that.
//
// Reduced motion: the flag steady, its line still.

import { hoveredAction } from "./panel-actions.ts"
import { currentRallyPoint } from "../build/rally-point.ts"
import { cursorShown } from "./cursor-pulse.ts"
import { inBounds } from "../engine/geometry/coords.ts"
import type { Coord } from "../engine/geometry/types.ts"
import { visibleRange } from "../build/camera.ts"
import { cellForTile } from "../build/layout.ts"
import { marchLine, buildingTilesAt } from "../build/rally-point.ts"
import type { BandCell, CellStyle } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { chromeGlyph, playerRole } from "./theme.ts"
import type { GlyphPack } from "./theme.ts"
import type { BuildCompositionInput } from "./build.ts"
import { inView, takenTiles, trailGlyph, trailMarks } from "./build-map.ts"

/** How long one beat of the banner's pulse lasts while it is the cursor: on for a beat, off for a beat. */
export const BANNER_BEAT_MS = 500

/** How far toward the background the march line is drawn where colour allows. */
const LINE_FADE = 0.15

/** The rally point's place for the state on screen — or `null` with nothing to draw. */
function rallyPointShown(input: BuildCompositionInput): Readonly<{ tile: Coord; moving: boolean }> | null {
  const { state } = input
  if (state.committed || input.pulse !== undefined) return null
  // The cursor is the rally point: where it is drawn mid-glide.
  if (state.popup === "rally-point") return { tile: input.cursor ?? state.cursor, moving: true }
  // With Start Battle hovered, where it will stand and the way there, as placing it shows them.
  if (hoveredAction(input) === "open-battle-round") return { tile: currentRallyPoint(input.context, state).tile, moving: true }
  // Elsewhere the rally point the player placed stands quietly on the map; the default is the level's own and is
  // marked by the level's own marks.
  return state.rallyPoint === null ? null : { tile: state.rallyPoint, moving: false }
}

/** The rally point and its line, for this frame. */
export function drawRallyPoint(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack): void {
  const shown = rallyPointShown(input)
  if (shown === null) return
  const { context, state, layout } = input
  const range = visibleRange(state.camera, state.viewport)
  const player = playerRole("A")
  const taken = takenTiles(context, state.planned)
  if (shown.moving) {
    // The troops hold the rally point: one line, from the Nexus to it.
    const path = marchLine(context, state, shown.tile)
    const elapsedMs = input.rallyPointClock?.pulseMs ?? null
    if (path.length >= 2) {
      const end = path[path.length - 1] as Coord
      for (const mark of trailMarks(path, [end], elapsedMs, { spacing: 3, stepMs: 120 })) {
        const { tile } = mark
        if (mark.ghost !== undefined) continue
        if (!inBounds(context.terrain, tile) || !inView(range, tile) || taken.has(`${tile.x},${tile.y}`)) continue
        if (tile.x === shown.tile.x && tile.y === shown.tile.y) continue
        if (context.terrain.tiles[tile.y * context.terrain.width + tile.x] !== "terrain.plain") continue
        const cell = cellForTile(layout, state.camera, tile)
        const style: CellStyle = { fgRole: player, fade: LINE_FADE }
        cells.push({ band: BANDS.territory, x: cell.x, y: cell.y, cell: { glyph: trailGlyph(pack, mark.dx, mark.dy), style } })
      }
    }
  }

  const building = buildingTilesAt(context, state, shown.tile)
  // Map-first (the owner, 2026-12-04: "instead of having ugly arrows like it does now, it would be better if it follows
  // the same cursor pattern"): no arrows round it — moving it, it is drawn as the cursor is, steady while it moves and
  // for a while after, then blinking (`src/view/cursor-pulse.ts`). Placed and left, it is a quiet mark.
  const on = !shown.moving || cursorShown(input.cursorIdle?.elapsedMs)
  const lit: CellStyle = shown.moving && on ? { inverse: true, bold: true, dim: false, fgRole: player } : shown.moving ? { bold: true, underline: true, fgRole: player } : { underline: true }
  if (building !== null) {
    // On a building its glyphs hide the flag: the whole building takes the banner's look instead, glyphs kept.
    for (const tile of building) {
      if (!inView(range, tile)) continue
      const cell = cellForTile(layout, state.camera, tile)
      cells.push({ band: BANDS.highlights, x: cell.x, y: cell.y, style: lit })
    }
  }
  if (inView(range, shown.tile)) {
    const cell = cellForTile(layout, state.camera, shown.tile)
    cells.push({ band: BANDS.groundItems, x: cell.x, y: cell.y, cell: { glyph: chromeGlyph(pack, "banner"), style: { fgRole: player, bold: true, dim: !shown.moving } } })
    if (shown.moving && building === null) cells.push({ band: BANDS.highlights, x: cell.x, y: cell.y, style: lit })
  }
}
