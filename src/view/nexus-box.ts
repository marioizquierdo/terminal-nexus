// **The Nexus box** (the owner, 2026-12-20: "an additional screen on the top left of the map ... that shows only the
// previously selected powers. This should be a nice ascii art representation of the nexus"; round 7: "make it a bit
// longer, perhaps a square ... show each round, and the power that was selected on that round. The current selection
// should say 'Round 2 Power'"): while the hand holds the keyboard in the info panel, a box over the map, against the
// panel and as tall as the map, beside the `>>` that points the highlighted power into it. The Nexus drawn in ASCII;
// what the Nexus Pulse did for the Commander; each earlier round and the power kept in it; and this round's power — the
// one highlighted, or once kept, the one added. It draws in the popups' look and holds nothing: the hand is the panel's.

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
export const FIRST_PICK = "Pick a new power at each Nexus Pulse. Each one you keep is shown here, by its round."

/** The box's widest, and the columns it leaves the pointer between it and the panel. */
const BOX_WIDTH = 46
const POINTER_ROOM = 4

type Line = { text: string; role: "art" | "title" | "value" | "muted" | "line" }

/** This round's power for the box: the one kept, or the one the hand has highlighted — not yet the Nexus's. */
function thisRound(input: BuildCompositionInput): { name: string; description: string; kept: boolean } | null {
  const { context, state } = input
  if (state.nexusPick !== null) {
    const kept = context.nexusDraft[state.nexusPick]
    return kept === undefined ? null : { name: kept.name, description: kept.description, kept: true }
  }
  const highlighted = nexusPowers(context, state).pending[state.popupHighlight]?.option
  return highlighted === undefined ? null : { name: highlighted.name, description: highlighted.description, kept: false }
}

export function drawNexusBox(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack): void {
  const { context, state, layout } = input
  if (state.popup !== "nexus-powers" || state.committed) return
  const band = BANDS.chrome
  const left = layout.mapBox.left + POINTER_ROOM
  const top = layout.mapBox.top + 1
  const width = Math.min(BOX_WIDTH, layout.mapBox.right - left - 1)
  if (width < 16) return
  const inner = width - 4
  const lines: Line[] = []
  for (const line of NEXUS_ART) lines.push({ text: line, role: "art" })
  lines.push({ text: "", role: "value" })
  // What the Pulse did for the Commander, first: restored, or out and when she is back.
  for (const line of commanderLines(context)) for (const part of wrapWords(line.text, inner)) lines.push({ text: part, role: line.strong ? "value" : "muted" })
  // The rounds before this one, each with the power kept in it.
  const rounds = context.keptRounds ?? []
  const earlier = (context.kept ?? []).slice(0, rounds.length)
  if (earlier.length === 0 && state.nexusPick === null) {
    lines.push({ text: "", role: "value" })
    for (const line of wrapWords(FIRST_PICK, inner)) lines.push({ text: line, role: "muted" })
  } else {
    lines.push({ text: "", role: "value" })
    earlier.forEach((card, index) => {
      const label = `Round ${rounds[index]}`
      lines.push({ text: `${label.padEnd(10)}${card.name}`, role: "value" })
    })
  }
  // This round's power, against the box's foot: what the `>>` is sending in, or what it added.
  const current = thisRound(input)
  const foot: Line[] = [{ text: "", role: "line" }, { text: `ROUND ${state.roundNumber} POWER`, role: "title" }]
  if (current !== null) {
    foot.push({ text: current.name, role: current.kept ? "value" : "muted" })
    for (const line of wrapWords(current.description, inner)) foot.push({ text: line, role: "muted" })
    foot.push({ text: current.kept ? "Added. [u] undo, Enter closes." : "Enter adds it to the Nexus.", role: "muted" })
  }
  // Its shadow stops a row over the map's last, where the notice is typed.
  const bottom = Math.max(top + 4, layout.paneBottom - 3)
  const room = bottom - top - 1
  const shownFoot = foot.slice(0, room)
  const shown = lines.slice(0, Math.max(0, room - shownFoot.length))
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
  const drawLine = (line: Line, row: number): void => {
    if (line.role === "line") {
      for (let x = left + 2; x < right - 1; x += 1) put(cells, band, x, row, chromeGlyph(pack, "horizontal"), "chrome.frame", { dim: true })
      return
    }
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
  }
  shown.forEach((line, index) => drawLine(line, top + 1 + index))
  shownFoot.forEach((line, index) => drawLine(line, bottom - shownFoot.length + index))
}
