// Rows, as every list on the Build Phase screen draws them — a popup's choice rows, a card's quick actions: the
// highlight bar (hovered), the press look (pressed), right-aligned values; and the top bar's credits.

import type { BuildLayout } from "../build/layout.ts"
import { buildSupply, remaining } from "../build/state.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import type { DrawExtra } from "./draw.ts"
import { put, text } from "./draw.ts"
import type { StyleRole } from "./roles.ts"
import { terrainGlyph } from "./theme.ts"
import type { GlyphPack } from "./theme.ts"
import type { BuildCompositionInput } from "./build.ts"

/** A bar under a row: the role every part on it takes, and the weight it adds to them. */
type Bar = Readonly<{ role: StyleRole; bold: boolean; underline: boolean }>

/** The **highlight bar**: the row is hovered — the cursor is on it — drawn in reverse video, in one role. */
export const HIGHLIGHT_BAR: Bar = { role: "chrome.title", bold: false, underline: false }

/** The **button look**: a standing button, Start Battle at the bottom of the info panel — filled in the popups' frame
 *  colour, bold, so it reads as a thing to press and never as a hovered row. */
export const BUTTON_LOOK: Bar = { role: "chrome.frame", bold: true, underline: false }

/** The **press look**: a button while its key or the mouse button is down on it — the bar in the hotkey's colour, bold
 *  and underlined, stronger than the highlight at every tier, monochrome included. The cursor's blink borrows it. */
export const PRESSED_LOOK: Bar = { role: "chrome.hotkey", bold: true, underline: true }

/** The column `value` starts at, right-aligned against the panel's own right edge — a column of costs
 *  reads as a column only if the numbers line up. */
const rightColumn = (layout: BuildLayout, value: string): number => layout.panelColumn + layout.panelLimit - value.length

/** `value` right-aligned against the panel's own right edge (`rightColumn`). */
export function rightAlign(cells: BandCell[], layout: BuildLayout, row: number, value: string, role: StyleRole, extra: DrawExtra = {}): void {
  text(cells, BANDS.chrome, rightColumn(layout, value), row, value, role, extra)
}

/** Fill `limit` cells of `row` from `column` with `bar`: the row's background, reversed. */
export function drawHighlightBar(cells: BandCell[], column: number, row: number, limit: number, bar: Bar = HIGHLIGHT_BAR): void {
  text(cells, BANDS.chrome, column, row, " ".repeat(limit), bar.role, { inverse: true, bold: bar.bold, underline: bar.underline, limit })
}

/** Draws one part of a row — a hotkey, a label, a value — at column `x`, in its own role and weight. */
export type RowPart = (x: number, value: string, role: StyleRole, extra?: DrawExtra) => void

/**
 * How the parts of `row` are drawn on `bar` (drawn first, by `drawHighlightBar`): every part in the
 * bar's role, reversed, with the bar's weight added to its own, so the row reads as one bar rather
 * than a teal block, a white block and a grey one side by side. With no bar, each part is
 * drawn as itself.
 */
export function rowParts(cells: BandCell[], row: number, bar: Bar | null): RowPart {
  return (x, value, role, extra = {}) => {
    if (bar === null) {
      text(cells, BANDS.chrome, x, row, value, role, extra)
      return
    }
    text(cells, BANDS.chrome, x, row, value, bar.role, {
      ...extra,
      inverse: true,
      bold: extra.bold === true || bar.bold,
      underline: extra.underline === true || bar.underline,
    })
  }
}

/** The credits and the army's supply on the top bar, ending at `end`: "units 5/12  * 100" — the units bold once the
 *  supply is full. Returns the column they start at. */
/** The units and the credits as the build menu's heading says them: the units at the panel's left, the credits at its
 *  right, each as the top bar draws it. */
export function drawListResources(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack, row: number, column: number, limit: number): void {
  const { context, state } = input
  const amount = String(remaining(context, state))
  const deposit = terrainGlyph("terrain.deposit", pack)
  put(cells, BANDS.chrome, column + limit - amount.length - 2, row, deposit.glyph, deposit.role, { bold: true })
  text(cells, BANDS.chrome, column + limit - amount.length, row, amount, "chrome.title", { bold: true })
  const supply = buildSupply(context, state)
  if (supply.cap === null) return
  const full = supply.used >= supply.cap
  text(cells, BANDS.chrome, column, row, "units", "chrome.muted")
  text(cells, BANDS.chrome, column + 6, row, `${supply.used}/${supply.cap}`, full ? "chrome.title" : "chrome.muted", { bold: full })
}

export function drawTopBarCredits(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack, row: number, end: number): number {
  const { context, state } = input
  const amount = String(remaining(context, state))
  const deposit = terrainGlyph("terrain.deposit", pack)
  put(cells, BANDS.chrome, end - amount.length - 2, row, deposit.glyph, deposit.role, { bold: true })
  text(cells, BANDS.chrome, end - amount.length, row, amount, "chrome.title", { bold: true })
  let start = end - amount.length - 2
  const supply = buildSupply(context, state)
  if (supply.cap !== null) {
    const full = supply.used >= supply.cap
    const said = `${supply.used}/${supply.cap}`
    start -= said.length + 2
    text(cells, BANDS.chrome, start, row, said, full ? "chrome.title" : "chrome.muted", { bold: full })
    start -= 6
    text(cells, BANDS.chrome, start, row, "units", "chrome.muted")
  }
  return start
}
