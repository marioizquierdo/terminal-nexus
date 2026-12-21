// **The build menu in the info panel** (`src/build/build-list.ts` places it): the units and credits on its first row
// (the owner, 2026-12-19: "the units and amount of credits or resources ... should definitely be on top of the building
// area"; they leave the top bar while the list is open), then each building — its picture, as the map draws it, with its name and cost beside the picture's top row. The highlighted
// building wears the highlight bar across both its rows and shows its subtitle on the second; the others leave it
// blank, a space between the names. Just as the cursor's glide lands on it, the highlighted building flashes once.

import { LIST_ICON_WIDTH, LIST_ROW_HEIGHT, buildListPlacement, listIcon } from "../build/build-list.ts"
import { cardText } from "../build/card.ts"
import { missingFor, remaining } from "../build/state.ts"
import type { BuildCommand } from "../build/types.ts"
import { artFor } from "../content/art.ts"
import { isPressed } from "./pressed.ts"
import type { BuildCompositionInput } from "./build.ts"
import { HIGHLIGHT_BAR, PRESSED_LOOK, drawHighlightBar, drawListResources, rowParts } from "./build-rows.ts"
import type { GlyphPack } from "./theme.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { text, wrapWords } from "./draw.ts"
import { entityGlyph, playerRole } from "./theme.ts"

/** The list's rows a click lands on: a building's two rows. Clicked, a row that is not highlighted is highlighted (the
 *  first click points); the highlighted one is armed. */
export function buildListActions(input: Pick<BuildCompositionInput, "context" | "state" | "layout">): { row: number; command: BuildCommand }[] {
  const { context, state, layout } = input
  // Shown under Build before it holds the keyboard, no building is highlighted: a click points at one.
  const highlight = state.popup === "build" ? state.popupHighlight : -1
  const placed = buildListPlacement(layout, context.buildMenu.length, highlight)
  return placed.rows.flatMap(({ index, row }) =>
    Array.from({ length: LIST_ROW_HEIGHT }, (_, line) => ({
      row: row + line,
      command: (highlight === index ? { kind: "arm", index } : { kind: "open-build", row: index }) as BuildCommand,
    })),
  )
}

/** The build menu, on the info panel: the heading, then each building in view. */
export function drawBuildList(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack = "ascii"): void {
  const { context, state, layout } = input
  const band = BANDS.chrome
  const column = layout.panelColumn
  const limit = layout.panelLimit
  // Under Build before it holds the keyboard (`buildListShown`), no building is highlighted yet.
  const highlight = state.popup === "build" ? state.popupHighlight : -1
  const placed = buildListPlacement(layout, context.buildMenu.length, highlight)

  // The heading: the units at its left, the credits at its right, as the top bar says them.
  drawListResources(cells, input, pack, placed.heading, column, limit)
  // What is above and below the rows in view, when the list scrolls: a quiet mark on the blank row under the heading
  // and at the right of the panel's last row.
  const { window } = placed
  if (window.offset > 0) text(cells, band, column + limit - 1, placed.heading + 1, "^", "chrome.muted")
  if (window.offset + window.visible < window.count) text(cells, band, column + limit - 1, layout.panelLastRow, "v", "chrome.muted")

  const left = remaining(context, state)
  for (const { index, row } of placed.rows) {
    const item = context.buildMenu[index]
    if (item === undefined) continue
    const quiet = item.cost > left || missingFor(context, item).length > 0
    const lit = highlight === index
    // Pressed while Enter is down on it, and for the flash as the glide lands.
    const pressed = lit && (input.listFlash === true || isPressed(input, { kind: "arm", index }, "", true))
    const bar = pressed ? PRESSED_LOOK : lit ? (quiet ? { ...HIGHLIGHT_BAR, role: "chrome.muted" as const } : HIGHLIGHT_BAR) : null
    if (bar !== null) for (let line = 0; line < LIST_ROW_HEIGHT; line += 1) drawHighlightBar(cells, column - 1, row + line, limit + 2, bar)

    // The picture: the building's own glyphs, in the player's colour, as the map draws them — dim when it cannot be
    // built now. On the highlight bar it takes the bar's look, so the row reads as one.
    const art = artFor(item.contentId) ?? [item.label.charAt(0)]
    const icon = listIcon(art)
    const top = icon[0]?.y ?? 0
    for (const { line, x, y } of icon) {
      ;[...line].forEach((_drawn, offset) => {
        const glyph = entityGlyph(item.contentId, "A", { x: x + offset, y })
        const at = row + (y - top)
        if (bar !== null) rowParts(cells, at, bar)(column + offset, glyph, "chrome.title", { bold: true })
        else text(cells, band, column + offset, at, glyph, quiet ? "chrome.muted" : playerRole("A"), quiet ? {} : { bold: true })
      })
    }

    const textColumn = column + LIST_ICON_WIDTH + 1
    const textLimit = column + limit - textColumn
    const cost = String(item.cost)
    const first = rowParts(cells, row, bar)
    first(textColumn, item.label, quiet ? "chrome.muted" : "chrome.title", { bold: !quiet, limit: textLimit - cost.length - 1 })
    first(column + limit - cost.length, cost, quiet ? "chrome.muted" : "chrome.value", { limit: cost.length })
    // The subtitle on the highlighted building alone; the others leave the row blank, a space between the names.
    if (lit) rowParts(cells, row + 1, bar)(textColumn, wrapWords(cardText(context, item.contentId).subtitle, textLimit)[0] ?? "", "chrome.muted", { limit: textLimit })
  }
}
