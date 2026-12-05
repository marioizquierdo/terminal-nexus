// The terminal boundary (`docs/system-design/presentation.md`). An engine-owned structured cell frame, and an
// excellent snapshot surface. No backend object ever appears inside a frame.

import type { ColorDepth, SeeThrough, RoleTint, StyleRole, Theme } from "./roles.ts"
import { DEFAULT_THEME, resolveCell } from "./roles.ts"

const ESC = "\u001b"

export type CellStyle = Readonly<{
  fgRole?: StyleRole
  bgRole?: StyleRole
  bold?: boolean
  dim?: boolean
  underline?: boolean
  inverse?: boolean
  /**
   * A continuous decay/stacking scalar for `fgRole`, `0` (the role's own colour) to `1` (the theme's
   * background) — the transparency half of the style model. Resolved only
   * at `color256` and `truecolor` (`roles.ts`'s `resolveCell`); has no representable effect in
   * `monochrome`, which stays exactly as bold/dim/inverse already describe it. Set by
   * `fx.damage.flash`, and in chrome by the card reveal and a popup's breathing border —
   * the craft rule in `effects.md` against fading glyphs has narrow, deliberate exceptions, not a
   * general fade-out license for glyph-bearing effects.
   */
  fade?: number
  /**
   * `fgRole` pulled part of the way toward another role: light on a placed building's
   * characters, and its rainbow. A role and a number, never a colour — `roles.ts`'s `RoleTint` says
   * how each tier resolves it (a real blend at 256 colours and truecolor, nothing in monochrome). Set only by shading — a glyphless effect cell's `tint`
   * (`src/view/effects/shading.ts`), a placed building's light today.
   */
  tint?: RoleTint
  /**
   * A role laid over the cell at an opacity — `roles.ts`'s `SeeThrough` says how it
   * mixes, and `seeThroughColours` (which `resolveCell` calls for every renderer) how each tier resolves it. Presentation's
   * own, like `tint`: set by a glyphless write, so the glyph beneath always survives (the corruption
   * law). A later glyphless write that carries its own `seeThrough` replaces this one; the two are not
   * stacked.
   */
  seeThrough?: SeeThrough
}>

export type Cell = Readonly<{ glyph: string; style: CellStyle }>

export type ReadonlyCellFrame = Readonly<{
  width: number
  height: number
  cells: readonly Cell[]
}>

export interface TerminalBackend {
  start(): Promise<void>
  present(frame: ReadonlyCellFrame): void | Promise<void>
  stop(): Promise<void>
  /**
   * Changes which colour depth and background future `present()` calls resolve roles against,
   * without re-entering the alternate screen or touching raw mode — the Settings screen needs
   * a colour change to redraw instantly, not flash the terminal by stopping and restarting the whole
   * backend. Optional: a backend whose session never changes these (one whose look is fixed for the
   * session) may simply not implement it.
   */
  setPresentation?(colors: ColorDepth, theme: Theme): void
}

export const BLANK: Cell = { glyph: " ", style: {} }

/**
 * A band write with no glyph: keep whatever glyph is already there and apply this style over it.
 * `fx.damage.flash` is the reason it exists — `effects.md` allows exactly one effect to touch
 * a unit's own cell, and only as an attribute, never as a glyph replacement.
 */
export type BandCellStyleOnly = Readonly<{ band: number; x: number; y: number; style: CellStyle }>

/** Bands, not free z-indexes (`presentation.md`). The battlefield layers map onto them directly. */
export const BANDS = {
  terrain: 1,
  territory: 2,
  groundItems: 3,
  structures: 4,
  units: 5,
  air: 6,
  projectiles: 7,
  effects: 8,
  highlights: 9,
  chrome: 10,
} as const

export type BandName = keyof typeof BANDS

export type BandCell =
  | Readonly<{ band: number; x: number; y: number; cell: Cell }>
  | BandCellStyleOnly

/**
 * Compose sparse band cells into one frame. The topmost defined cell replaces the lower complete
 * cell — style and all — and presentation overlap never changes occupancy.
 */
export function composeBands(
  width: number,
  height: number,
  bandCells: readonly BandCell[],
): ReadonlyCellFrame {
  const cells: Cell[] = new Array<Cell>(width * height).fill(BLANK)
  const ordered = [...bandCells].sort((a, b) => a.band - b.band)
  for (const entry of ordered) {
    if (entry.x < 0 || entry.y < 0 || entry.x >= width || entry.y >= height) continue
    const index = entry.y * width + entry.x
    if ("cell" in entry) {
      cells[index] = entry.cell
      continue
    }
    const beneath = cells[index] ?? BLANK
    cells[index] = { glyph: beneath.glyph, style: { ...beneath.style, ...entry.style } }
  }
  return { width, height, cells }
}

export function cellAt(frame: ReadonlyCellFrame, x: number, y: number): Cell {
  return frame.cells[y * frame.width + x] ?? BLANK
}

/** Plain text, one line per row — the form snapshots and non-TTY output use. */
export function frameToText(frame: ReadonlyCellFrame): string {
  const rows: string[] = []
  for (let y = 0; y < frame.height; y += 1) {
    let row = ""
    for (let x = 0; x < frame.width; x += 1) row += cellAt(frame, x, y).glyph
    rows.push(row.replace(/[ ]+$/u, ""))
  }
  return rows.join("\n")
}

/**
 * The frame grown to at least `width` x `height` with blank cells to the right and below, or as it is
 * when it already is. What a backend draws when the screen is bigger than the frame (the title menu is
 * one 80 x 24 frame, whatever the terminal), so the background the game paints fills the whole screen and the
 * terminal's own colour does not show beside it.
 */
export function padFrame(frame: ReadonlyCellFrame, width: number, height: number): ReadonlyCellFrame {
  // A size a host reports as something other than a number counts as no size at all.
  const wide = Math.max(frame.width, Number.isFinite(width) ? Math.floor(width) : 0)
  const tall = Math.max(frame.height, Number.isFinite(height) ? Math.floor(height) : 0)
  if (wide === frame.width && tall === frame.height) return frame
  const cells: Cell[] = new Array<Cell>(wide * tall).fill(BLANK)
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) cells[y * wide + x] = cellAt(frame, x, y)
  }
  return { width: wide, height: tall, cells }
}

/** One cell's SGR sequence, as `resolveCell` resolves it — empty for a plain monochrome cell. */
function sgrOf(cell: Cell, colors: ColorDepth, theme: Theme): string {
  const { sgr } = resolveCell(cell, colors, theme)
  return sgr.length === 0 ? "" : `${ESC}[${sgr.join(";")}m`
}

/** ANSI text for a whole frame. One reset per styled run: a run is every neighbouring cell with the same colours
 *  (the background, across a blank stretch of the map, is one), and in monochrome a plain blank costs no escape. */
export function frameToAnsi(
  frame: ReadonlyCellFrame,
  colors: ColorDepth,
  theme: Theme = DEFAULT_THEME,
): string {
  const reset = `${ESC}[0m`
  const rows: string[] = []
  for (let y = 0; y < frame.height; y += 1) {
    let row = ""
    let openStyle = ""
    for (let x = 0; x < frame.width; x += 1) {
      const cell = cellAt(frame, x, y)
      const sgr = sgrOf(cell, colors, theme)
      if (sgr !== openStyle) {
        if (openStyle !== "") row += reset
        row += sgr
        openStyle = sgr
      }
      row += cell.glyph
    }
    if (openStyle !== "") row += reset
    rows.push(row)
  }
  return rows.join("\r\n")
}

/**
 * Glyphs the optional Unicode pack is allowed to use. ASCII-safe is the baseline and no glyph
 * outside it is ever *required* (`presentation.md`); the pack may map the same semantic roles to these,
 * and to nothing else, so a stray wide or combining character cannot reach a frame unnoticed.
 */
const PACK_GLYPHS = new Set([
  "\u00b7", // middle dot, featureless ground
  "\u2593", // dark shade, rock
  "\u25c6", // black diamond, deposit
  "\u25aa", // small black square, salvage
  "\u25b4", // small black up-pointing triangle, a tall flame on burning ground (East Asian width neutral)
  "\u2500",
  "\u2502",
  "\u250c",
  "\u2510",
  "\u2514",
  "\u2518",
  "\u2504",
  "\u2506",
  "\u2501", // heavy horizontal, a border side that has reached the battlefield's own edge
  "\u2503", // heavy vertical, the same
  "\u251c", // the junctions where the rules closing the map meet the frame and the divider
  "\u2524",
  "\u252c",
  "\u2534",
  "\u253c",
])

/**
 * The Box Drawing and Block Elements blocks (U+2500-U+259F), whole: one-cell, never combining, and
 * what the map-edge styles are made of — a heavy or double line meets the frame's light
 * rules in mixed-weight junctions (`src/view/edge.ts`), and listing each of those here by hand would be
 * a second copy of that table to keep in step.
 */
const BOX_AND_BLOCKS = { from: 0x2500, to: 0x259f } as const

/** Every gameplay glyph occupies exactly one cell (`presentation.md`). Asserted, not assumed. */
export function offendingGlyph(frame: ReadonlyCellFrame): string | null {
  for (const cell of frame.cells) {
    if ([...cell.glyph].length !== 1) return cell.glyph
    const code = cell.glyph.codePointAt(0) ?? 0
    if (code >= 0x20 && code <= 0x7e) continue
    if (PACK_GLYPHS.has(cell.glyph)) continue
    if (code >= BOX_AND_BLOCKS.from && code <= BOX_AND_BLOCKS.to) continue
    return cell.glyph
  }
  return null
}
