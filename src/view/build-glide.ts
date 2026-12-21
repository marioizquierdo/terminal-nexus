// **The cursor's `<` and its glide** (the owner, 2026-12-20: "when the cursor moves from the map into the left menu, it
// could stay right outside of the menu and turn into a '<' character ... So the cursor always stays on the map, but this
// time it is 'hovering' and pointing to the right option on the left. When the cursor moves up and down, it can also
// have a 'send' animation, and have the same 'blink' effect when pressing enter").
//
// While a part of the info panel holds the keyboard — its actions, the build menu, the hand — the cursor is a `<` in the
// map's first column, level with the row it points at. Going there from the map, from row to row, from one part to
// another and back to the map, it glides: a short streak of the cursor's look from where it was to where it goes, and
// landing on the panel from the map the row flashes once. The keyboard never waits for it. A pure function of the live
// loop's clock on it (`BuildGlide`), drawn as style-only writes so every glyph under it stays (the corruption law).
// Reduced motion has none (the live loop gives no clock); monochrome draws it in inverse video, as the cursor.

import { buildListPlacement, handPlacement, panelSplit } from "../build/build-list.ts"
import { cellForTile } from "../build/layout.ts"
import { handDescription, popupSpec } from "../build/popup.ts"
import { mainActions, panelBuildingActions } from "../build/state.ts"
import type { BuildState } from "../build/state.ts"
import type { Popup } from "../build/types.ts"
import { PANEL_POPUPS } from "../build/types.ts"
import type { Coord } from "../engine/geometry/types.ts"
import type { BuildCompositionInput } from "./build.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { CURSOR_ROLE } from "./build-map.ts"

/** Where the cursor is: on its tile on the map, or the `<` beside a row of one of the panel's parts. */
export type CursorSpot = Readonly<{ kind: "map" }> | Readonly<{ kind: "panel"; popup: Popup; highlight: number }>

/** Where the cursor is now, or `null` under any other popup (the game menu, a message), where it is not drawn. */
export function spotOf(state: Pick<BuildState, "popup" | "popupHighlight">): CursorSpot | null {
  if (state.popup === null) return { kind: "map" }
  if (PANEL_POPUPS.has(state.popup)) return { kind: "panel", popup: state.popup, highlight: state.popupHighlight }
  return null
}

export const sameSpot = (a: CursorSpot, b: CursorSpot): boolean =>
  a.kind === b.kind && (a.kind === "map" || (b.kind === "panel" && a.popup === b.popup && a.highlight === b.highlight))

/** The cursor going from one spot to another, how far into its tuned length (`buildGlideListMs` onto the panel,
 *  `buildGlideMapMs` back to the map, `panelGlideRowMs` from row to row). */
export type BuildGlide = Readonly<{ from: CursorSpot; to: CursorSpot; elapsedMs: number; lengthMs: number }>

/** How far behind the head each trailing mark of the streak is, as a share of the way. */
const TRAIL = [0.12, 0.24] as const

/** The frame row of row `highlight` of a part of the panel, as the panel places it, or `null` when it is not in view. */
export function pointerRow(input: Pick<BuildCompositionInput, "context" | "state" | "layout">, popup: Popup, highlight: number): number | null {
  const { context, state, layout } = input
  if (popup === "actions") {
    const split = panelSplit(layout, panelBuildingActions(context, state).length, Math.max(1, mainActions(context, state).length))
    return split.actionRows[highlight] ?? null
  }
  if (popup === "build") {
    return buildListPlacement(layout, context.buildMenu.length, highlight).rows.find((each) => each.index === highlight)?.row ?? null
  }
  if (popup === "nexus-powers") {
    const spec = popupSpec(context, { ...state, popup: "nexus-powers", popupHighlight: highlight })
    const heights = (spec?.rows ?? []).map((entry) => 1 + handDescription(entry, layout.panelLimit).length)
    return handPlacement(layout, heights, spec?.panel?.building ?? 0).rows.find((each) => each.index === highlight)?.row ?? null
  }
  return null
}

/** The frame cell a spot is drawn at: the cursor's tile (mid-glide, where the view draws it), or the `<`'s cell — the
 *  map's first column, level with the row. */
export function spotCell(input: BuildCompositionInput, spot: CursorSpot): Coord | null {
  const { state, layout } = input
  if (spot.kind === "map") return cellForTile(layout, state.camera, input.cursor ?? state.cursor)
  const row = pointerRow(input, spot.popup, spot.highlight)
  return row === null ? null : { x: layout.mapBox.left + 1, y: row }
}

/** Fast at first and settling as it lands, so it reads as a flick toward where to look. */
const easeOut = (t: number): number => 1 - (1 - t) ** 3

/** The streak, over everything else on screen, one style-only cell for its head and quieter ones behind it. */
export function drawBuildGlide(cells: BandCell[], input: BuildCompositionInput): void {
  const glide = input.buildGlide
  if (glide === undefined || glide.lengthMs <= 0) return
  const from = spotCell(input, glide.from)
  const to = spotCell(input, glide.to)
  if (from === null || to === null) return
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

/** What the pointer is beside the panel: `<`, pointing at the row; `>>` beside the hand, sending the power highlighted
 *  into the Nexus box (the owner, round 7: "it could be ">>" that hints the selected power is going to be added to the
 *  nexus"). */
export function pointerGlyphs(popup: Popup): string {
  return popup === "nexus-powers" ? ">>" : "<"
}

/** The pointer itself while a part of the panel holds the keyboard: once any glide to it has landed, and out while Enter
 *  is down — the blink every Enter gives. */
export function drawPanelPointer(cells: BandCell[], input: BuildCompositionInput): void {
  const spot = spotOf(input.state)
  if (spot === null || spot.kind !== "panel" || input.state.committed) return
  if (input.buildGlide !== undefined && input.buildGlide.to.kind === "panel") return
  if (input.pressed?.label === "enter") return
  const cell = spotCell(input, spot)
  if (cell === null) return
  ;[...pointerGlyphs(spot.popup)].forEach((glyph, offset) => {
    cells.push({ band: BANDS.chrome, x: cell.x + offset, y: cell.y, cell: { glyph, style: { inverse: true, bold: true, dim: false, fgRole: CURSOR_ROLE } } })
  })
}
