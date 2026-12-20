// **The build menu's glide** (the owner, 2026-12-19: "the map cursor should go away, with an animation that quickly
// moves the cursor towards the middle of the selected build option (so it draws the player's eyes towards the menu)";
// and, playing it: "it makes the selected area flash once. But if I start moving up or down, should already select the
// next one, and when the animation arrives, just basically cancel and do nothing").
//
// A short streak of the cursor's look, from the cursor's tile to the middle of the highlighted building's row as Enter
// opens the build menu; landing, that row flashes once. Enter on a building runs it back, from the row to the cursor,
// which reappears where it lands. While a building is chosen the map has no cursor and nothing in its place. The
// keyboard never waits for it: Up and Down move at once, and a glide whose row is no longer highlighted lands without
// the flash. A pure function of the live loop's clock on it (`BuildGlide`), drawn as style-only writes so every glyph
// under it stays (the corruption law). Reduced motion has none (the live loop gives no clock); monochrome draws it in
// inverse video, as the cursor.

import { buildListPlacement, LIST_ICON_WIDTH, LIST_ROW_HEIGHT } from "../build/build-list.ts"
import { cellForTile } from "../build/layout.ts"
import type { Coord } from "../engine/geometry/types.ts"
import type { BuildCompositionInput } from "./build.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { CURSOR_ROLE } from "./build-map.ts"

/** Which way the cursor is gliding, to which building's row, and how far into its tuned length
 *  (`buildGlideListMs`, `buildGlideMapMs`). */
export type BuildGlide = Readonly<{ toward: "list" | "map"; row: number; elapsedMs: number; lengthMs: number }>

/** How far behind the head each trailing mark of the streak is, as a share of the way. */
const TRAIL = [0.12, 0.24] as const

/** The middle of the build menu's row for building `index`, beside its picture, as the panel places it. */
function rowMiddle(input: BuildCompositionInput, index: number): Coord {
  const { layout, context } = input
  const placed = buildListPlacement(layout, context.buildMenu.length, index)
  const row = placed.rows.find((each) => each.index === index)?.row ?? placed.heading
  const textColumn = layout.panelColumn + LIST_ICON_WIDTH + 1
  return { x: textColumn + Math.floor((layout.panelColumn + layout.panelLimit - textColumn) / 2), y: row + Math.floor((LIST_ROW_HEIGHT - 1) / 2) }
}

/** Fast at first and settling as it lands, so it reads as a flick toward where to look. */
const easeOut = (t: number): number => 1 - (1 - t) ** 3

/** The streak, over everything else on screen, one style-only cell for its head and quieter ones behind it. */
export function drawBuildGlide(cells: BandCell[], input: BuildCompositionInput): void {
  const glide = input.buildGlide
  if (glide === undefined || glide.lengthMs <= 0) return
  const { state, layout } = input
  const tile = input.cursor ?? state.cursor
  const map = cellForTile(layout, state.camera, tile)
  const list = rowMiddle(input, glide.row)
  const [from, to] = glide.toward === "list" ? [map, list] : [list, map]
  const t = Math.min(1, Math.max(0, glide.elapsedMs / glide.lengthMs))
  const at = (share: number): Coord => {
    const k = easeOut(Math.max(0, share))
    return { x: Math.round(from.x + (to.x - from.x) * k), y: Math.round(from.y + (to.y - from.y) * k) }
  }
  const marks = [{ point: at(t), head: true }, ...TRAIL.filter((behind) => t - behind > 0).map((behind) => ({ point: at(t - behind), head: false }))]
  for (const { point, head } of marks.reverse()) {
    cells.push({
      band: BANDS.chrome,
      x: point.x,
      y: point.y,
      style: head ? { inverse: true, bold: true, dim: false, fgRole: CURSOR_ROLE } : { inverse: true, dim: true, fgRole: CURSOR_ROLE },
    })
  }
}
