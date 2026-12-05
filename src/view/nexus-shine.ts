// **The Nexus's shine** (map-first, the owner's 2026-12-04 playtest: "To show the user a clue about new powers
// available for unlocking, instead we should play a cool animation on the nexus. Once every few seconds, it may shine,
// pulse the n and show some sparkle ascii particle effects ... subtle enough so it can play nicely in the
// background"). While a Nexus power waits to be picked: every few seconds the Nexus's glyphs brighten for a moment and
// a few sparks rise off its roof and go out. Presentation only: a pure function of the time since the Nexus started
// waiting (`BuildCompositionInput.nexusShine`), the sparks' places a hash of the burst's number (cosmetic randomness,
// never a stream); a spark is drawn only on open ground, never over a glyph. Still frames and reduced motion: at rest.

import { tilesOf } from "../engine/geometry/coords.ts"
import { visibleRange } from "../build/camera.ts"
import { cellForTile } from "../build/layout.ts"
import { nexusTile, pendingPicks, structureAtTile } from "../build/state.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import type { BuildCompositionInput } from "./build.ts"
import { inView, takenTiles } from "./build-map.ts"

/** How often a burst plays, and how long one lasts. */
export const SHINE_EVERY_MS = 4000
export const SHINE_MS = 1200
/** How many sparks rise in one burst. */
const SPARKS = 3
/** A spark's look as it rises and goes out. */
const SPARK_GLYPHS = [".", "*", "+", "'"]

/** A small integer hash: the same burst and spark always land in the same place. */
function hash(burst: number, spark: number): number {
  let h = (burst * 374761393 + spark * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

export function drawNexusShine(cells: BandCell[], input: BuildCompositionInput): void {
  const shine = input.nexusShine
  const { context, state, layout } = input
  if (shine === undefined || state.committed || input.pulse !== undefined || pendingPicks(context, state) === 0) return
  const into = shine.elapsedMs % SHINE_EVERY_MS
  if (into >= SHINE_MS) return
  const nexus = nexusTile(context)
  const structure = nexus === null ? null : structureAtTile(context, state.planned, nexus)
  if (structure === null) return
  const t = into / SHINE_MS
  const range = visibleRange(state.camera, state.viewport)
  const roof = tilesOf(structure.anchor, context.registry.get(structure.contentId).footprint)
  // The shine: the Nexus's glyphs lit for the burst's first half, a restyle that keeps them.
  if (t < 0.5) {
    for (const tile of roof) {
      if (!inView(range, tile)) continue
      const cell = cellForTile(layout, state.camera, tile)
      cells.push({ band: BANDS.highlights, x: cell.x, y: cell.y, style: { bold: true, fgRole: "chrome.hotkey", dim: false, ...(t < 0.2 ? { underline: true } : {}) } })
    }
  }
  // The sparks: each from a tile of the roof's top row, rising one to three tiles and drifting a little, then out.
  const top = Math.min(...roof.map((tile) => tile.y))
  const row = roof.filter((tile) => tile.y === top)
  const taken = takenTiles(context, state.planned)
  const burst = Math.floor(shine.elapsedMs / SHINE_EVERY_MS)
  for (let spark = 0; spark < SPARKS; spark += 1) {
    const h = hash(burst, spark)
    // Each spark starts a little after the last, so they rise one by one.
    const start = (spark * 0.18 + (h % 7) * 0.02)
    const life = (t - start) / 0.55
    if (life < 0 || life >= 1) continue
    const from = row[h % row.length]
    if (from === undefined) continue
    const rise = 1 + Math.floor(life * (1 + ((h >>> 3) % 3)))
    const drift = ((h >>> 5) % 3) - 1
    const tile = { x: from.x + (life > 0.5 ? drift : 0), y: from.y - rise }
    if (!inView(range, tile) || taken.has(`${tile.x},${tile.y}`)) continue
    const terrain = context.terrain.tiles[tile.y * context.terrain.width + tile.x]
    if (terrain !== "terrain.plain") continue
    const glyph = SPARK_GLYPHS[Math.min(SPARK_GLYPHS.length - 1, Math.floor(life * SPARK_GLYPHS.length))] ?? "."
    const cell = cellForTile(layout, state.camera, tile)
    cells.push({ band: BANDS.groundItems, x: cell.x, y: cell.y, cell: { glyph, style: { fgRole: "chrome.hotkey", bold: life < 0.5, dim: life > 0.75 } } })
  }
}
