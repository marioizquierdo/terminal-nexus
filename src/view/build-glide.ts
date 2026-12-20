// **The build menu's glide and ghost** (the owner, 2026-12-19: "When pressing enter, the focus goes to the build menu,
// the map cursor should go away, with an animation that quickly moves the cursor towards the middle of the selected
// build option ... and then, a greyed-out ghost version of the selected building shows up where the cursor was before
// ... when pressing enter again to select the building, the cursor animation should send the player's eye back to the
// ghost, that recovers the color and the cursor").
//
// Two pieces, both presentation only:
// - the **ghost**: while the build menu holds the keyboard, the highlighted building, grey, where arming it would put
//   it (`choosingGhost`); it follows the highlight. Drawn once the glide toward the list has landed.
// - the **glide**: a short streak of the cursor's look, from the cursor's tile to the middle of the highlighted row as
//   Enter opens the list, and from that row back to the building as Enter arms it. A pure function of the live loop's
//   clock on it (`BuildGlide`), drawn as style-only writes so every glyph under it stays (the corruption law). Reduced
//   motion has none (the live loop gives no clock); monochrome draws it in inverse video, as the cursor.

import { buildListPlacement, LIST_ROW_HEIGHT } from "../build/build-list.ts"
import { cellForTile } from "../build/layout.ts"
import { choosingGhost } from "../build/state.ts"
import type { Coord } from "../engine/geometry/types.ts"
import type { BuildCompositionInput } from "./build.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { put } from "./draw.ts"
import { entityGlyph } from "./theme.ts"
import { CURSOR_ROLE, inView } from "./build-map.ts"
import { visibleRange } from "../build/camera.ts"

/** Which way the cursor is gliding, and how far into its tuned length (`buildGlideMs`). */
export type BuildGlide = Readonly<{ toward: "list" | "map"; elapsedMs: number; lengthMs: number }>

/** How far behind the head each trailing mark of the streak is, as a share of the way. */
const TRAIL = [0.12, 0.24] as const

/** The glide toward the list is still on its way: the ghost waits for it to land. */
export const glidingToList = (input: Pick<BuildCompositionInput, "buildGlide">): boolean => input.buildGlide?.toward === "list"
/** The glide back to the map is still on its way: the cursor waits for it, and the building keeps its grey. */
export const glidingToMap = (input: Pick<BuildCompositionInput, "buildGlide">): boolean => input.buildGlide?.toward === "map"

/** The ghost while a building is chosen: its own glyphs, grey, where arming would put it. */
export function drawChoosingGhost(cells: BandCell[], input: BuildCompositionInput): void {
  if (glidingToList(input)) return
  const ghost = choosingGhost(input.context, input.state)
  if (ghost === null) return
  const { state, layout } = input
  const range = visibleRange(state.camera, state.viewport)
  for (const offset of ghost.footprint) {
    const tile = { x: ghost.anchor.x + offset.x, y: ghost.anchor.y + offset.y }
    if (!inView(range, tile)) continue
    const cell = cellForTile(layout, state.camera, tile)
    put(cells, BANDS.highlights, cell.x, cell.y, entityGlyph(ghost.item.contentId, "A", offset), "chrome.muted")
  }
}

/** The middle of the build menu's row for building `index`, as the panel places it. */
function rowMiddle(input: BuildCompositionInput, index: number): Coord {
  const { layout, context } = input
  const placed = buildListPlacement(layout, context.buildMenu.length, index)
  const row = placed.rows.find((each) => each.index === index)?.row ?? placed.heading
  return { x: layout.panelColumn + Math.floor(layout.panelLimit / 2), y: row + Math.floor((LIST_ROW_HEIGHT - 1) / 2) }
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
  const list = rowMiddle(input, glide.toward === "list" ? state.popupHighlight : state.buildRow)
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
