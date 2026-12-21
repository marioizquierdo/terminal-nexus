// **The Nexus's sparkle** (the owner, 2026-12-20, of the burst before it: "the current sparkles look like they are
// shooting up, instead it should have a light sparkle here and there, just like an available 'relic' or item on other
// games ... a few gentle sparkles that hint something is in there, but don't distract too much. When hovering the action
// on the menu, this effect can be boosted"). While a Nexus power waits to be picked, a spark now and then on or beside
// the Nexus: it lights where it is, `.` `+` `*` `+` `.`, and goes out, never moving. On the Nexus's own tiles it lights
// the glyph that is there, which keeps it (the corruption law); beside it, only on open ground. With Nexus powers hovered
// — the panel's row, or the hand open — more of them and more often, whether or not a power waits, and the ring round the
// Nexus is drawn (`drawNexusHalo`). Presentation only: a pure function of the time since it started
// (`BuildCompositionInput.nexusShine`), each spark's place a hash of its slot and its turn (cosmetic randomness, never a
// stream). Still frames and reduced motion: at rest.

import { tilesOf } from "../engine/geometry/coords.ts"
import type { Coord } from "../engine/geometry/types.ts"
import { visibleRange } from "../build/camera.ts"
import { cellForTile } from "../build/layout.ts"
import { nexusTile, pendingPicks, buildingAtTile } from "../build/state.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import type { BuildCompositionInput } from "./build.ts"
import { inView, takenTiles } from "./build-map.ts"
import { RING_GLYPHS, rangeOutline } from "./build-areas.ts"
import { hoveredAction } from "./panel-actions.ts"
import type { GlyphPack } from "./theme.ts"

/** How often the live loop draws a frame while sparks may show. */
export const SPARK_FRAME_MS = 80
/** How many sparks take turns, and how long one turn lasts: quiet, and boosted. A spark is lit for the first
 *  `SPARK_LIT` of its turn and dark for the rest. */
const QUIET = { sparks: 2, turnMs: 2600 } as const
const BOOSTED = { sparks: 6, turnMs: 1300 } as const
const SPARK_LIT = 0.45
/** A spark's look as it lights and goes out, where it is. */
const SPARK_GLYPHS = [".", "+", "*", "+", "."]
/** How far round the Nexus a spark may light: one tile off its roof. */
const AROUND = 1
/** The ring round the Nexus while Nexus powers is hovered: as far as a small range, a halo rather than a reach. */
const HALO_RADIUS = 3

/** A small integer hash: the same slot and turn always light the same place. */
function hash(turn: number, slot: number): number {
  let h = (turn * 374761393 + slot * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

/** The player's Nexus on the map: its anchor, footprint and tiles. */
function nexusOf(input: Pick<BuildCompositionInput, "context" | "state">): Readonly<{ anchor: Coord; footprint: readonly Coord[]; roof: readonly Coord[] }> | null {
  const { context, state } = input
  const tile = nexusTile(context)
  const building = tile === null ? null : buildingAtTile(context, state.planned, tile)
  if (building === null) return null
  const footprint = context.registry.get(building.contentId).footprint
  return { anchor: building.anchor, footprint, roof: tilesOf(building.anchor, footprint) }
}

/** Whether Nexus powers is hovered now, which boosts the sparkle and draws the halo. */
const boosted = (input: BuildCompositionInput): boolean => hoveredAction(input) === "open-nexus-powers"

export function drawNexusShine(cells: BandCell[], input: BuildCompositionInput): void {
  const shine = input.nexusShine
  const { context, state, layout } = input
  if (shine === undefined || state.committed || input.pulse !== undefined) return
  const boost = boosted(input)
  if (!boost && pendingPicks(context, state) === 0) return
  const nexus = nexusOf(input)
  if (nexus === null) return
  const range = visibleRange(state.camera, state.viewport)
  const roof = new Set(nexus.roof.map((tile) => `${tile.x},${tile.y}`))
  const xs = nexus.roof.map((tile) => tile.x)
  const ys = nexus.roof.map((tile) => tile.y)
  const places: Coord[] = []
  for (let y = Math.min(...ys) - AROUND; y <= Math.max(...ys) + AROUND; y += 1) {
    for (let x = Math.min(...xs) - AROUND; x <= Math.max(...xs) + AROUND; x += 1) places.push({ x, y })
  }
  const taken = takenTiles(context, state.planned)
  const { sparks, turnMs } = boost ? BOOSTED : QUIET
  for (let slot = 0; slot < sparks; slot += 1) {
    // Each slot keeps its own time, so the sparks never light together.
    const time = shine.elapsedMs + (hash(0, slot) % turnMs)
    const turn = Math.floor(time / turnMs)
    const life = (time % turnMs) / turnMs / SPARK_LIT
    if (life >= 1) continue
    const tile = places[hash(turn, slot) % places.length]
    if (tile === undefined || !inView(range, tile)) continue
    const glyph = SPARK_GLYPHS[Math.min(SPARK_GLYPHS.length - 1, Math.floor(life * SPARK_GLYPHS.length))] ?? "."
    const bright = life > 0.25 && life < 0.75
    const cell = cellForTile(layout, state.camera, tile)
    if (roof.has(`${tile.x},${tile.y}`)) {
      // On the Nexus: its own glyph lit, kept.
      if (bright) cells.push({ band: BANDS.highlights, x: cell.x, y: cell.y, style: { bold: true, fgRole: "chrome.hotkey", dim: false } })
      continue
    }
    if (taken.has(`${tile.x},${tile.y}`) || context.terrain.tiles[tile.y * context.terrain.width + tile.x] !== "terrain.plain") continue
    cells.push({ band: BANDS.groundItems, x: cell.x, y: cell.y, cell: { glyph, style: { fgRole: "chrome.hotkey", bold: bright, dim: !bright } } })
  }
}

/** **The halo**: with Nexus powers hovered, a ring round the Nexus in the hotkey's colour, on open ground, as a range's
 *  outline is drawn (the owner: "highlight with sparkles and showing the halo circle around it"). */
export function drawNexusHalo(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack): void {
  const { context, state, layout } = input
  if (state.committed || input.pulse !== undefined || !boosted(input)) return
  const nexus = nexusOf(input)
  if (nexus === null) return
  const range = visibleRange(state.camera, state.viewport)
  const taken = takenTiles(context, state.planned)
  for (const { tile, stroke } of rangeOutline(nexus.anchor, nexus.footprint, HALO_RADIUS)) {
    if (!inView(range, tile) || taken.has(`${tile.x},${tile.y}`)) continue
    if (context.terrain.tiles[tile.y * context.terrain.width + tile.x] !== "terrain.plain") continue
    const cell = cellForTile(layout, state.camera, tile)
    cells.push({ band: BANDS.highlights, x: cell.x, y: cell.y, cell: { glyph: RING_GLYPHS[pack][stroke], style: { fgRole: "chrome.hotkey" } } })
  }
}
