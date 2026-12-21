// **The build menu in the info panel.** On bare ground the panel is the ground's own card, which offers `[b] Build`
// (Enter too); that gives the build menu the keyboard (the `build` popup, which draws no box of its own: the panel is
// the list). Its heading, the units and the credits, under the main actions; under it each building two rows tall: a picture
// of it as the map draws it, its name and cost beside the picture's top row, and the row under them blank — except on
// the highlighted building, where its subtitle is (the owner, 2026-12-19: "the titles on the top row, the bottom row will
// be empty, creating a space between them ... And when you hover them before selecting, you can read the subtitle").
// Up and Down choose, Enter arms; Start Battle is left off while a building is chosen (its `s` still works).
//
// Where the rows sit is worked out here, once, for the panel that draws them (`src/view/build-list.ts`) and for the
// mouse that hit-tests them (`placeBuildList`), so a click lands on the row drawn under it.

import type { BuildLayout } from "./layout.ts"
import type { BuildState } from "./state.ts"

/** Which of the list's rows are on screen: `offset` rows hidden above, then `visible` rows (`ScrollWindow` in
 *  `popup.ts`, the same shape, which imports this module). */
export type ListWindow = Readonly<{ offset: number; visible: number; count: number }>

/** The picture's box: three columns by two rows, the size of the largest building's art (the owner: "there should be a
 *  fixed size ... as long as the building fits within the space, then just use the full size"). */
export const LIST_ICON_WIDTH = 3
export const LIST_ICON_HEIGHT = 2
/** The frame rows one building takes: its picture's two, its name and cost beside the first. */
export const LIST_ROW_HEIGHT = 2

/** Where the list's parts sit on the panel: the heading's row and each building row in view by its index and first
 *  frame row. */
export type BuildListPlacement = Readonly<{
  heading: number
  rows: readonly Readonly<{ index: number; row: number }>[]
  window: ListWindow
}>

/**
 * The list of `count` buildings on the panel, with `highlight` kept in view: the heading on the top part's first row
 * (under the main actions), a blank row, then the buildings two rows each down to the panel's last row. A list longer than the room scrolls, the
 * highlighted row kept in the middle while it can be.
 */
export function buildListPlacement(layout: Pick<BuildLayout, "panelRow" | "panelLastRow">, count: number, highlight: number): BuildListPlacement {
  const split = panelSplit(layout, 0)
  const first = split.topFirst + 2
  const last = split.topLast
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
  return { heading: split.topFirst, rows, window }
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

/** How many main actions the panel opens with: Build, Nexus powers and Start round. */
export const MAIN_ACTION_ROWS = 3

/**
 * **The panel in parts** (the owner, round 8: "the top side of the left menu will be the main actions, and below it ...
 * whatever was selected on that moment"): the main actions on its first rows, a line under them; then the top part, the
 * card, the build menu or the hand, from `topFirst` down to `topLast`; and at the panel's foot, a line over them, the
 * context's actions (a building's, Place, Undo power). `actionRows` are the frame rows of the actions in the order Up
 * and Down walk them, the main actions first; `lines` the rows the lines are drawn on.
 */
export type PanelSplit = Readonly<{ actionRows: readonly number[]; lines: readonly number[]; topFirst: number; topLast: number }>

export function panelSplit(layout: Pick<BuildLayout, "panelRow" | "panelLastRow">, buildingRows: number, mainRows: number = MAIN_ACTION_ROWS): PanelSplit {
  const main = Array.from({ length: mainRows }, (_, index) => layout.panelRow + index)
  const under = layout.panelRow + mainRows
  if (buildingRows <= 0) return { actionRows: main, lines: [under], topFirst: under + 1, topLast: layout.panelLastRow }
  const firstBuilding = layout.panelLastRow - buildingRows + 1
  const building = Array.from({ length: buildingRows }, (_, index) => firstBuilding + index)
  return { actionRows: [...main, ...building], lines: [under, firstBuilding - 1], topFirst: under + 1, topLast: firstBuilding - 2 }
}

/** Where the hand sits in the panel's top part while it holds the keyboard: its heading on the top part's first row, then
 *  each power — its name's row and its description's `heights[i] - 1` rows — a blank row after each, as many as fit. */
export type HandPlacement = Readonly<{ heading: number; rows: readonly Readonly<{ index: number; row: number; height: number }>[] }>

export function handPlacement(layout: Pick<BuildLayout, "panelRow" | "panelLastRow">, heights: readonly number[]): HandPlacement {
  const split = panelSplit(layout, 0)
  const last = split.topLast
  const rows: { index: number; row: number; height: number }[] = []
  let row = split.topFirst + 2
  for (const [index, height] of heights.entries()) {
    if (row + height - 1 > last) break
    rows.push({ index, row, height })
    row += height + 1
  }
  return { heading: split.topFirst, rows }
}

/** Whether the info panel is the build menu now: while it holds the keyboard, and only then. */
export function showsBuildList(state: Pick<BuildState, "popup">): boolean {
  return state.popup === "build"
}
