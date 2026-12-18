// **The build menu in the info panel** (the owner, 2026-12-18: "the build menu should be on the main menu on the left
// sidebar ... That will make building more central to the UI"). With the cursor on open ground the info panel is the
// list of buildings: each row a picture of the building as the map draws it, its name and cost, and its subtitle under
// them; then Start Battle, the panel's button, as the list's last row. Enter on open ground gives the list the keyboard
// (the `build` popup, which draws no box of its own: the panel is the list); Up and Down choose, Enter arms.
//
// Where its rows sit is worked out here, once, for the panel that draws them (`src/view/build-list.ts`) and for the
// mouse that hit-tests them (`placeBuildList`), so a click lands on the row drawn under it.

import type { BuildLayout } from "./layout.ts"
import type { BuildContext, BuildState } from "./state.ts"
import { isOpenGround, nearBase } from "./state.ts"

/** Which of the list's rows are on screen: `offset` rows hidden above, then `visible` rows (`ScrollWindow` in
 *  `popup.ts`, the same shape, which imports this module). */
export type ListWindow = Readonly<{ offset: number; visible: number; count: number }>

/** The picture's box: three columns by two rows, the size of the largest building's art (the owner: "there should be a
 *  fixed size ... as long as the building fits within the space, then just use the full size"). */
export const LIST_ICON_WIDTH = 3
export const LIST_ICON_HEIGHT = 2
/** The frame rows one building takes: its name and cost, then its subtitle, beside the picture. */
export const LIST_ROW_HEIGHT = 2

/** Where the list's parts sit on the panel: the heading's row, each building row in view by its index and first frame
 *  row, and the Start Battle row (the panel's last). */
export type BuildListPlacement = Readonly<{
  heading: number
  rows: readonly Readonly<{ index: number; row: number }>[]
  start: number
  window: ListWindow
}>

/**
 * The list of `count` buildings on the panel, with `highlight` kept in view: the heading on the panel's first row, a
 * blank row, the buildings two rows each down to the row above the blank one over Start Battle, and Start Battle on the
 * panel's last row (`highlight === count`). A list longer than the room scrolls, the highlighted row kept in the middle
 * while it can be.
 */
export function buildListPlacement(layout: Pick<BuildLayout, "panelRow" | "panelLastRow">, count: number, highlight: number): BuildListPlacement {
  const first = layout.panelRow + 2
  const last = layout.panelLastRow - 2
  const room = Math.max(1, Math.floor((last - first + 1) / LIST_ROW_HEIGHT))
  // The highlighted row kept in the middle while it can be, the window pinned at either end — as every popup's list.
  const visible = Math.max(0, Math.min(count, room))
  const on = Math.min(Math.max(0, highlight), Math.max(0, count - 1))
  const offset = visible === 0 ? 0 : Math.min(Math.max(0, on - Math.floor((visible - 1) / 2)), count - visible)
  const window: ListWindow = { offset, visible, count }
  const rows = Array.from({ length: window.visible }, (_, position) => ({
    index: window.offset + position,
    row: first + position * LIST_ROW_HEIGHT,
  }))
  return { heading: layout.panelRow, rows, start: layout.panelLastRow, window }
}

/**
 * A building's art cut to the picture's box: whole when it fits, and otherwise the middle of it, the part that looks
 * most like it (the owner: "if we make buildings that are bigger, then just cut them up and put the part that
 * represents the building the better"). Each line keeps its offset into the art, so its glyphs can be drawn as the map
 * draws them. A shorter or narrower one sits in the box's top-left, the way the map anchors it.
 */
export function listIcon(art: readonly string[]): readonly Readonly<{ line: string; x: number; y: number }>[] {
  const width = Math.max(0, ...art.map((line) => line.length))
  const left = Math.max(0, Math.floor((width - LIST_ICON_WIDTH) / 2))
  const top = Math.max(0, Math.floor((art.length - LIST_ICON_HEIGHT) / 2))
  return art.slice(top, top + LIST_ICON_HEIGHT).map((line, index) => ({ line: line.slice(left, left + LIST_ICON_WIDTH), x: left, y: top + index }))
}

/**
 * Whether the info panel is the build menu now: while the list holds the keyboard, and with the cursor on open ground
 * and nothing armed — in the build range or out of it, where the list is there, quiet, and Enter says why. Never once
 * the build actions are handed in, nor while watching two scripts (no player builds).
 */
export function showsBuildList(context: BuildContext, state: BuildState): boolean {
  if (state.popup === "build") return true
  if (state.committed || context.spectating === true || state.armed !== null) return false
  if (state.popup === "rally-point" || state.popup === "building-actions") return false
  return isOpenGround(context, state)
}

/** Whether the cursor's ground is outside the build range, so the list is drawn quiet. */
export function listOutOfRange(context: BuildContext, state: BuildState): boolean {
  return !nearBase(context, state, state.cursor)
}
