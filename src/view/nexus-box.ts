// **The Nexus box** (the owner, 2026-12-20: "an additional screen on the top left of the map (instead of in the center),
// aligned as an amendment to the left-menu, that shows only the previously selected powers. This should be a nice ascii
// art representation of the nexus, a chance to showcase cool art. During the first pick, there are no other powers
// selected, so the space can be used to explain"): while the hand holds the keyboard in the info panel, a box at the
// map's top left, against the panel — one column clear of it, where the cursor's `<` points — with the Nexus drawn in
// ASCII and the powers kept so far under it, or before the first, what the hand is for. It draws in the popups' look and
// holds nothing: the hand is the panel's.

import { commanderLines } from "../build/popup.ts"
import { nexusPowers } from "../build/state.ts"
import type { BuildCompositionInput } from "./build.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { put, text, wrapWords } from "./draw.ts"
import type { GlyphPack } from "./theme.ts"
import { chromeGlyph, playerRole } from "./theme.ts"

/** The Nexus, drawn for the box: the pyramid each side defends, its `n` on its face, a spark at its tip. */
export const NEXUS_ART: readonly string[] = [
  "      *      ",
  "     /^\\     ",
  "    /:::\\    ",
  "   /::n::\\   ",
  "  /:::::::\\  ",
  " /_________\\ ",
]

/** What the box says before the first power is kept. */
export const FIRST_PICK = "Pick a new power at each Nexus Pulse. Each one you keep is shown here."

const BOX_WIDTH = 30

export function drawNexusBox(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack): void {
  const { context, state, layout } = input
  if (state.popup !== "nexus-powers" || state.committed) return
  const band = BANDS.chrome
  const left = layout.mapBox.left + 2
  const top = layout.mapBox.top + 1
  const width = Math.min(BOX_WIDTH, layout.mapBox.right - left - 1)
  if (width < 16) return
  const inner = width - 4
  const lines: { text: string; role: "art" | "title" | "value" | "muted" }[] = []
  for (const line of NEXUS_ART) lines.push({ text: line, role: "art" })
  lines.push({ text: "", role: "value" })
  // What the Pulse did for the Commander, first: restored, or out and when she is back.
  const commander = commanderLines(context)
  if (commander.length > 0) {
    lines.push({ text: "COMMANDER", role: "title" })
    for (const line of commander) for (const part of wrapWords(line.text, inner)) lines.push({ text: part, role: line.strong ? "value" : "muted" })
    lines.push({ text: "", role: "value" })
  }
  const active = nexusPowers(context, state).active
  if (active.length === 0) {
    for (const line of wrapWords(FIRST_PICK, inner)) lines.push({ text: line, role: "muted" })
  } else {
    lines.push({ text: "ACTIVE", role: "title" })
    for (const option of active) {
      lines.push({ text: option.name, role: "value" })
      for (const line of wrapWords(option.description, inner - 2)) lines.push({ text: `  ${line}`, role: "muted" })
    }
  }
  const room = layout.paneBottom - 1 - top - 2
  const shown = lines.slice(0, Math.max(0, room))
  const bottom = top + shown.length + 1
  const right = left + width - 1
  // The box, in the popups' look: an inverse border, a blank inside, a dim shadow right and below.
  const shade = chromeGlyph(pack, "shadow")
  for (let y = top + 1; y <= bottom + 1; y += 1) put(cells, band, right + 1, y, shade, "chrome.frame", { dim: true })
  for (let x = left + 1; x <= right + 1; x += 1) put(cells, band, x, bottom + 1, shade, "chrome.frame", { dim: true })
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const edge = y === top || y === bottom || x === left || x === right
      cells.push({ band, x, y, cell: { glyph: " ", style: edge ? { fgRole: "chrome.frame", inverse: true } : { fgRole: "chrome.frame" } } })
    }
  }
  text(cells, band, left + 2, top, " NEXUS ", "chrome.title", { bold: true, inverse: true })
  shown.forEach((line, index) => {
    const row = top + 1 + index
    if (line.role === "art") {
      const from = left + 2 + Math.max(0, Math.floor((inner - line.text.length) / 2))
      ;[...line.text].forEach((glyph, offset) => {
        if (glyph === " ") return
        const spark = glyph === "*"
        put(cells, band, from + offset, row, glyph, spark ? "chrome.hotkey" : playerRole("A"), { bold: spark || glyph === "n" })
      })
      return
    }
    const role = line.role === "title" ? "chrome.title" : line.role === "muted" ? "chrome.muted" : "chrome.value"
    text(cells, band, left + 2, row, line.text, role, { bold: line.role !== "muted", limit: inner })
  })
}
