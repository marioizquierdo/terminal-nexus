// **A row's hotkey in its words** (the owner, round 7: "using an underline character (like in Blizzard games) ... In ansi,
// use underscored for all hotkeys ... the previous hotkey prefix in ascii '[b] Build'"): one component every row with a
// key draws through — the panel's actions and the popups' choices. With Unicode symbols the key is the letter in the
// label, underlined (`Build`, its `B`); in ASCII, or where the label has no such letter, the key stands before it in
// brackets (`[b] Build`, `[z] Hold production`). The Symbols setting switches between the two.

import type { StyleRole } from "./roles.ts"
import type { GlyphPack } from "./theme.ts"
import type { RowPart } from "./build-rows.ts"

/** How a row's key sits in its words: the text drawn, where the key is in it, and whether it is the underlined letter. */
export type HotkeyLabel = Readonly<{ text: string; key: Readonly<{ from: number; length: number }>; underlined: boolean }>

/** Where `hotkey`'s letter is in `label` — a word's first letter first, then anywhere — or -1. */
function letterAt(hotkey: string, label: string): number {
  if (hotkey.length !== 1) return -1
  const lower = label.toLowerCase()
  const key = hotkey.toLowerCase()
  for (let index = 0; index < lower.length; index += 1) {
    if (lower[index] === key && (index === 0 || lower[index - 1] === " ")) return index
  }
  return lower.indexOf(key)
}

export function hotkeyLabel(hotkey: string, label: string, pack: GlyphPack = "ascii"): HotkeyLabel {
  const at = pack === "unicode" ? letterAt(hotkey, label) : -1
  if (at >= 0) return { text: label, key: { from: at, length: 1 }, underlined: true }
  return { text: `[${hotkey}] ${label}`, key: { from: 0, length: hotkey.length + 2 }, underlined: false }
}

/**
 * Draws a row's words with its key at `x`, through the row's own `part` (so a highlight bar keeps its look): the bracketed
 * key in the hotkey colour, or the underlined letter in the words' own. A quiet row is grey whole, its key too.
 * Returns how many columns it took.
 */
export function drawHotkeyLabel(
  part: RowPart,
  x: number,
  hotkey: string,
  label: string,
  pack: GlyphPack,
  options: Readonly<{ role: StyleRole; bold?: boolean; quiet?: boolean; limit: number }>,
): number {
  const shown = hotkeyLabel(hotkey, label, pack)
  const { from, length } = shown.key
  const role: StyleRole = options.quiet === true ? "chrome.muted" : options.role
  const bold = options.bold === true && options.quiet !== true
  const before = shown.text.slice(0, from)
  const key = shown.text.slice(from, from + length)
  const after = shown.text.slice(from + length)
  if (before !== "") part(x, before, role, { bold, limit: Math.max(0, options.limit) })
  if (shown.underlined) part(x + from, key, role, { bold, underline: true, limit: Math.max(0, options.limit - from) })
  else part(x + from, key, options.quiet === true ? "chrome.muted" : "chrome.hotkey", { bold: options.quiet !== true, limit: Math.max(0, options.limit - from) })
  if (after !== "") part(x + from + length, after, role, { bold, limit: Math.max(0, options.limit - from - length) })
  return Math.min(options.limit, shown.text.length)
}
