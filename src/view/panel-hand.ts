// **The hand in the info panel** (the owner, 2026-12-20: "the nexus powers now would fit naturally on the left-menu, just
// like selecting a building. There should be enough space for the 3 options on the top of the left-menu"): while
// Nexus powers holds the keyboard, the panel's top part is the hand, as it is the build menu while Build does — its
// heading on the first row, then each power, its key, its name and its rarity, its description under it, a blank row between
// them. Up and Down choose, Enter keeps one. The powers already kept are in a box beside it (`nexus-box.ts`).

import { handDescription, popupSpec } from "../build/popup.ts"
import { handPlacement } from "../build/build-list.ts"
import type { BuildCompositionInput } from "./build.ts"
import { HIGHLIGHT_BAR, PRESSED_LOOK, drawHighlightBar, rowParts } from "./build-rows.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { text } from "./draw.ts"
import { isPressed } from "./pressed.ts"

/** The heading over the hand, and what it says when nothing waits. */
export const HAND_HEADING = "PICK ONE"
export const NOTHING_WAITING = "Nothing waiting: a new hand comes with the next Nexus Pulse."

export function drawHand(cells: BandCell[], input: BuildCompositionInput): void {
  const { context, state, layout } = input
  const spec = popupSpec(context, state)
  if (spec === null) return
  const band = BANDS.chrome
  const column = layout.panelColumn
  const limit = layout.panelLimit
  const placed = handPlacement(layout, spec.rows.map((entry) => 1 + handDescription(entry, limit).length), spec.panel?.building ?? 0)
  if (spec.rows.length === 0) {
    text(cells, band, column, placed.heading, "NEXUS POWERS", "chrome.title", { bold: true, limit })
    text(cells, band, column, placed.heading + 2, NOTHING_WAITING.slice(0, limit), "chrome.muted", { limit })
    return
  }
  // Once kept, the hand is this round's power alone, named as the Nexus box names it.
  const heading = state.nexusPick === null ? HAND_HEADING : `ROUND ${state.roundNumber} POWER`
  text(cells, band, column, placed.heading, heading, "chrome.title", { bold: true, limit })
  for (const { index, row, height } of placed.rows) {
    const entry = spec.rows[index]
    if (entry === undefined || entry.kind !== "option") continue
    const lit = entry.highlighted === true
    const pressed = lit && (input.listFlash === true || isPressed(input, entry.command, entry.hotkey, true))
    const bar = pressed ? PRESSED_LOOK : lit ? HIGHLIGHT_BAR : null
    if (bar !== null) for (let line = 0; line < height; line += 1) drawHighlightBar(cells, column - 1, row + line, limit + 2, bar)
    // Its key first, as every row shows its own (a digit keeps it), then its name; its rarity at the right of the first
    // of its rows with room for it.
    const first = rowParts(cells, row, bar)
    const key = entry.hotkey === "" ? "" : `[${entry.hotkey}] `
    if (key !== "") first(column, key.trimEnd(), "chrome.hotkey", { bold: true, limit })
    const name = `${entry.label}`
    first(column + key.length, name, "chrome.title", { bold: true, limit: limit - key.length })
    const tag = entry.tag ?? ""
    const description = handDescription(entry, limit)
    const lines = [key.length + name.length, ...description.map((line) => 2 + line.length)]
    const tagRow = tag === "" ? -1 : lines.findIndex((used) => used + 1 + tag.length <= limit)
    if (tagRow >= 0) rowParts(cells, row + tagRow, bar)(column + limit - tag.length, tag, "chrome.muted", { limit: tag.length })
    description.forEach((line, offset) => {
      rowParts(cells, row + 1 + offset, bar)(column + 2, line, "chrome.muted", { limit: limit - 2 })
    })
  }
}
