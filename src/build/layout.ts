// Where everything is on screen — the one geometry the composer (drawing) and the mouse adapter
// (hit-testing) both read, so a click can never target a tile or a row the frame did not draw there.
// `src/title-menu/layout.ts` is the same idea for the menu.

import type { Coord, MapTerrain } from "../engine/geometry/types.ts"
import type { PlaybackControl } from "../terminal/playback.ts"
import type { BuildState } from "./state.ts"
import { isPlacing } from "./state.ts"
import type { Camera, TerminalSize, Viewport } from "./camera.ts"
import {
  BORDER_COLUMNS,
  HEADER_ROWS,
  MIN_VIEWPORT,
  PANEL_COLUMNS,
  availableTiles,
  fitViewport,
} from "./camera.ts"

export type BuildLayout = Readonly<{
  /** The whole frame, which is the whole terminal: a frame the size of the screen overwrites
   *  everything on it, so growing the window never leaves a stale strip behind. */
  frame: Readonly<{ width: number; height: number }>
  /** Border, panel and map together — 1 + 29 + 49 + 1 at 80 columns (the floor's
   *  1 + 30 + 48 + 1 in docs/system-design/battlefield.md, with the shared west side's column given to the
   *  battlefield), the panel on the left. */
  composition: Readonly<{ width: number; height: number }>
  /** Where that composition sits inside the frame. Terminal space beyond the maximum viewport is
   *  spent on centring, "never on more map" (docs/system-design/battlefield.md). */
  offset: Readonly<{ column: number; row: number }>
  /** The tiles on screen, a tile to a column (`src/build/camera.ts`). */
  viewport: Viewport
  /** Frame cell of the viewport's own north-west tile. */
  origin: Readonly<{ column: number; row: number }>
  /**
   * The four lines that close the map into a rectangle of its own, as frame rows and columns:
   * a rule directly above the battlefield (running the whole width, so the top bar reads as a bar), the frame's
   * own bottom border directly below it, the divider on its left and the frame's own border on
   * its right. These are the sides that carry the "there is more map this way" signal of docs/system-design/battlefield.md,
   * because they are where the battlefield actually stops.
   */
  mapBox: Readonly<{ top: number; bottom: number; left: number; right: number }>
  /**
   * Frame row of the frame's bottom border, where the panel ends. The same row as `mapBox.bottom` whenever
   * the battlefield fills the pane; below it when the battlefield is shorter than the panel needs, and
   * then the battlefield's own bottom edge is a line across the map alone, so its rectangle is still
   * closed directly under its last row.
   */
  paneBottom: number
  /** Frame column of the vertical rule between the info panel and the map. It runs from the rule under the
   *  top bar down to the bottom border, so the top bar runs the whole width (docs/system-design/presentation.md). */
  dividerColumn: number
  /** Frame column the info panel's own text starts at — one blank column in from the frame's left
   *  border — and how many glyphs fit on one of its rows, which end against the divider. */
  panelColumn: number
  panelLimit: number
  /** How many glyphs fit on the top bar's one line, which runs the whole width. */
  headerLimit: number
  /** Where the top bar's Esc label ends, right-aligned — "menu [esc]", "back [esc]" or "close [esc]",
   *  saying what Esc does right now: drawn there, and its click target, which sends
   *  exactly what Esc sends. `escLabelEnd` gives the columns a given label covers. It replaced a fixed
   *  `[esc] menu` label. */
  escLabelEnd: Readonly<{ row: number; to: number }>
  /** Frame row the panel's first line is drawn on — the first row under the rule that closes the
   *  battlefield's top, so the panel and the battlefield start together. */
  panelRow: number
  /** Frame row of the panel's last usable line: where the card stops, and the Battle Round panel's last control
   *  row. */
  panelLastRow: number
}>

/**
 * The Battle Round panel's clickable rows: the playback controls with their hotkeys, pinned to
 * the bottom of the panel, where the Build Phase's Start Battle Round row sits. The composer draws them and
 * the mouse adapter hit-tests them from this one place, as it does every other row. `[` and `]` (speed)
 * and `.` and `,` (step) are keys only: the panel has room for two rows and these are the two a player
 * reaches for.
 */
export type PulseControlRow = Readonly<{ row: number; hotkey: string; control: PlaybackControl }>

export function pulseControlRows(layout: BuildLayout): readonly PulseControlRow[] {
  return [
    { row: layout.panelLastRow - 1, hotkey: "space", control: "toggle" },
    { row: layout.panelLastRow, hotkey: "r", control: "restart" },
  ]
}

/** The row a round's result offers to go on from — `[enter] Next round`, or `[enter] Play again` once the
 *  mission is over — where the Pause row was, which the result no longer needs. */
export function nextRoundRow(layout: BuildLayout): number {
  return layout.panelLastRow - 1
}

/** The row a result's other way on sits on, when it has one — `[n] New seed` — above the one Enter goes on by. */
export function alternativeRow(layout: BuildLayout): number {
  return layout.panelLastRow - 2
}

/** The row a result's way back to the setup screen sits on, when it has one — `[m] Setup screen` — above New seed. */
export function setupRow(layout: BuildLayout): number {
  return layout.panelLastRow - 3
}

/** Whether a frame column is one of the info panel's — the width a highlight bar or a click target spans. */
export function inPanelColumns(layout: BuildLayout, column: number): boolean {
  return column >= layout.panelColumn && column < layout.panelColumn + layout.panelLimit
}

/** The playback control on the panel row at a frame cell, or `null` — the whole row is the target, the
 *  width a highlight bar would be drawn. */
export function pulseControlAt(layout: BuildLayout, column: number, row: number): PlaybackControl | null {
  if (!inPanelColumns(layout, column)) return null
  return pulseControlRows(layout).find((control) => control.row === row)?.control ?? null
}

/** Start Battle Round's hotkey, on the map and in every popup that offers it. */
export const START_KEY = "s"

/** The key the top bar's right end names. */
export const ESC_KEY = "[esc]"

/**
 * What Esc does right now, as the top bar's right end says it (the owner: "The
 * '[esc] menu' at the top right should be dynamic"): **close** while a popup is open, **back** while a building is
 * being placed or the rally point is, and **menu** otherwise, where Esc opens the game menu. The label comes first and the key after
 * it — "menu [esc]" — the way a way-back is read, hotkey on the right.
 */
export function escLabel(state: Pick<BuildState, "popup" | "committed" | "armed">): string {
  // Placing the rally point is a step of the Build Phase, not a popup to close: Esc goes back from it.
  const action = state.popup === "banner-place" ? "back" : state.popup !== null ? "close" : isPlacing(state) ? "back" : "menu"
  return `${action} ${ESC_KEY}`
}

/** The columns the top bar's Esc label covers, right-aligned — where it is drawn and clicked. */
export function escLabelSpan(layout: BuildLayout, label: string): Readonly<{ row: number; from: number; to: number }> {
  return { row: layout.escLabelEnd.row, from: layout.escLabelEnd.to - label.length + 1, to: layout.escLabelEnd.to }
}

/** Whether a frame cell is on the top bar's Esc label. */
export function escLabelAt(layout: BuildLayout, label: string, column: number, row: number): boolean {
  const hint = escLabelSpan(layout, label)
  return row === hint.row && column >= hint.from && column <= hint.to
}

/**
 * The frame for a terminal of this size: the same layout at every size, a tile to a column, the map as many
 * columns wide as the viewport is tiles (`fitViewport`), and whatever the terminal has beyond the composition
 * spent on centring it.
 */
export function buildLayout(terminal: TerminalSize, terrain: MapTerrain): BuildLayout {
  const viewport = fitViewport(terminal, terrain)
  // The pane between the two full-width rules is as tall as the viewport — but never shorter than
  // the minimum viewport's 16 rows while the terminal has them, because the info panel is designed at
  // that height and, since the top bar runs the whole width, has no rows beside it to
  // borrow. A battlefield smaller than the minimum viewport is still never gated (docs/system-design/battlefield.md); it just
  // sits in the top of a pane taller than itself, closed by its own bottom edge.
  const paneHeight = Math.max(viewport.height, Math.min(MIN_VIEWPORT.height, availableTiles(terminal).height))
  const composition = {
    width: BORDER_COLUMNS + PANEL_COLUMNS + viewport.width,
    height: BORDER_COLUMNS + HEADER_ROWS + paneHeight,
  }
  const frame = { width: Math.max(terminal.columns, composition.width), height: Math.max(terminal.rows, composition.height) }
  const offset = {
    column: Math.floor((frame.width - composition.width) / 2),
    row: Math.floor((frame.height - composition.height) / 2),
  }
  // The info panel on the left (docs/system-design/presentation.md): the frame's left border, the panel's 28
  // columns, then the divider — which is also the map rectangle's west side — the battlefield, and the
  // frame's right border. The battlefield's west side was once a column of its own beside
  // the divider, because the solid "the map ends here" bar sat against the menu text and read as a
  // heavy menu border; the quieter edge colour and the map's own edge styles fixed that, and the
  // owner chose the shared column after trying both, so the battlefield has it back.
  const dividerColumn = offset.column + PANEL_COLUMNS
  const mapLeft = dividerColumn
  const origin = { column: mapLeft + 1, row: offset.row + 1 + HEADER_ROWS }
  const right = offset.column + composition.width - 1
  const mapBox = {
    top: origin.row - 1,
    bottom: origin.row + viewport.height,
    left: mapLeft,
    right,
  }
  const paneBottom = origin.row + paneHeight
  const panelColumn = offset.column + 2
  const headerLimit = composition.width - 4
  const hintTo = offset.column + 2 + headerLimit - 1
  return {
    frame,
    composition,
    offset,
    viewport,
    origin,
    mapBox,
    paneBottom,
    dividerColumn,
    panelColumn,
    panelLimit: dividerColumn - panelColumn,
    headerLimit,
    escLabelEnd: { row: offset.row + 1, to: hintTo },
    panelRow: mapBox.top + 1,
    panelLastRow: paneBottom - 1,
  }
}

/** The frame cell a tile is drawn at — the composer's direction of travel. A tile is one cell: a column
 *  of the map for each tile across, a row for each tile down. */
export function cellForTile(layout: BuildLayout, camera: Camera, tile: Coord): Coord {
  return {
    x: layout.origin.column + (tile.x - camera.x),
    y: layout.origin.row + (tile.y - camera.y),
  }
}

/**
 * The tile at a frame cell, or `null` when the cell is not on the map at all — the mouse
 * adapter's direction of travel, and the only place a terminal coordinate ever becomes a tile.
 */
export function tileAtCell(
  layout: BuildLayout,
  camera: Camera,
  column: number,
  row: number,
): Coord | null {
  const relativeColumn = column - layout.origin.column
  const relativeRow = row - layout.origin.row
  if (relativeColumn < 0 || relativeRow < 0) return null
  if (relativeRow >= layout.viewport.height) return null
  if (relativeColumn >= layout.viewport.width) return null
  return { x: camera.x + relativeColumn, y: camera.y + relativeRow }
}
