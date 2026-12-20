// **The info panel on open ground, and the build menu in it.** On open ground the panel is its default view (the owner,
// 2026-12-19: "Navigating the ground should be the Default side view, that shows the main info about the [round]"): the
// round on its first row, `[enter] Build` two rows under it — quiet out of the build range, where Enter says why — and
// the ground's own card under that, Start Battle at the bottom. Enter there gives the build menu the keyboard (the
// `build` popup, which draws no box of its own: the panel is the list): the action row becomes its heading, "Select
// Building", and the buildings are listed under it, a name and cost and, indented under them, the subtitle. Up and Down
// choose, Enter arms; Start Battle is left off while a building is chosen (its `s` still works).
//
// Where the rows sit is worked out here, once, for the panel that draws them (`src/view/build-list.ts`) and for the
// mouse that hit-tests them (`placeBuildList`), so a click lands on the row drawn under it.

import type { BuildLayout } from "./layout.ts"
import type { BuildState } from "./state.ts"

/** Which of the list's rows are on screen: `offset` rows hidden above, then `visible` rows (`ScrollWindow` in
 *  `popup.ts`, the same shape, which imports this module). */
export type ListWindow = Readonly<{ offset: number; visible: number; count: number }>

/** The frame rows one building takes: its name and cost, then its subtitle, indented under them. */
export const LIST_ROW_HEIGHT = 2
/** How far the subtitle sits in from the name, so the names read first (the owner: "I think they should be indented,
 *  so it doesn't get too noisy"). */
export const LIST_SUBTITLE_INDENT = 2

/** The panel row of `[enter] Build` on open ground, which the build menu's heading takes once it holds the keyboard:
 *  under the round's row and a blank one. */
export const actionRow = (layout: Pick<BuildLayout, "panelRow">): number => layout.panelRow + 2
/** The panel row the ground's card, or the first building, starts on: under the action row and a blank one. */
export const belowAction = (layout: Pick<BuildLayout, "panelRow">): number => layout.panelRow + 4

/** Where the list's parts sit on the panel: the heading's row and each building row in view by its index and first
 *  frame row. */
export type BuildListPlacement = Readonly<{
  heading: number
  rows: readonly Readonly<{ index: number; row: number }>[]
  window: ListWindow
}>

/**
 * The list of `count` buildings on the panel, with `highlight` kept in view: the heading on the action row, a blank
 * row, then the buildings two rows each down to the panel's last row. A list longer than the room scrolls, the
 * highlighted row kept in the middle while it can be.
 */
export function buildListPlacement(layout: Pick<BuildLayout, "panelRow" | "panelLastRow">, count: number, highlight: number): BuildListPlacement {
  const first = belowAction(layout)
  const last = layout.panelLastRow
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
  return { heading: actionRow(layout), rows, window }
}

/** Whether the info panel is the build menu now: while it holds the keyboard, and only then. */
export function showsBuildList(state: Pick<BuildState, "popup">): boolean {
  return state.popup === "build"
}
