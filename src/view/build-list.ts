// **The build menu in the info panel** (`src/build/build-list.ts` places it): with the cursor on open ground the panel
// is the list of buildings, each a picture of the building as the map draws it, its name and cost, and its subtitle;
// Start Battle stays the panel's button, under it. While the list holds the keyboard its highlighted row wears the
// highlight bar, Start Battle's included.

import { LIST_ICON_WIDTH, LIST_ROW_HEIGHT, buildListPlacement, listIcon, listOutOfRange } from "../build/build-list.ts"
import { cardText } from "../build/card.ts"
import { missingFor, remaining } from "../build/state.ts"
import type { BuildCommand } from "../build/types.ts"
import { artFor } from "../content/art.ts"
import { isPressed } from "./pressed.ts"
import type { BuildCompositionInput } from "./build.ts"
import { HIGHLIGHT_BAR, PRESSED_LOOK, drawHighlightBar, rowParts } from "./build-rows.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { text, wrapWords } from "./draw.ts"
import { entityGlyph, playerRole } from "./theme.ts"

/** The heading over the list, and what it says out of the build range (the owner: "you should be able to see very
 *  clearly what is the range where you need to place the building"). */
export const LIST_HEADING = "BUILD"
export const LIST_OUT_OF_RANGE = "outside your base"

/** The list's rows a click lands on while it does not hold the keyboard: a building's two rows give the list the keyboard
 *  on that row (the first click points). */
export function buildListActions(input: Pick<BuildCompositionInput, "context" | "state" | "layout">): { row: number; command: BuildCommand }[] {
  const { context, state, layout } = input
  const placed = buildListPlacement(layout, context.buildMenu.length, state.buildRow)
  return placed.rows.flatMap(({ index, row }) =>
    Array.from({ length: LIST_ROW_HEIGHT }, (_, line) => ({ row: row + line, command: { kind: "open-build", row: index } as BuildCommand })),
  )
}

/** The list, on the info panel: the heading, then each building in view. Start Battle is the card's button
 *  (`drawStartButton`), drawn highlighted while the list's highlight is on it. */
export function drawBuildList(cells: BandCell[], input: BuildCompositionInput): void {
  const { context, state, layout } = input
  const band = BANDS.chrome
  const column = layout.panelColumn
  const limit = layout.panelLimit
  const focused = state.popup === "build"
  const highlight = focused ? state.popupHighlight : state.buildRow
  const outside = listOutOfRange(context, state)
  const placed = buildListPlacement(layout, context.buildMenu.length, highlight)

  text(cells, band, column, placed.heading, LIST_HEADING, "chrome.label", { limit })
  // At its right, where the cursor is — the tile, as the ground's card said it — or, out of the build range, that it is.
  const where = outside ? LIST_OUT_OF_RANGE : `${state.cursor.x},${state.cursor.y}`
  text(cells, band, column + limit - where.length, placed.heading, where, "chrome.muted", { limit: where.length })
  // What is above and below the rows in view, when the list scrolls: a quiet mark at the right of the heading and of
  // the blank row under the last.
  const { window } = placed
  if (window.offset > 0) text(cells, band, column + limit - 1, placed.heading + 1, "^", "chrome.muted")
  if (window.offset + window.visible < window.count) text(cells, band, column + limit - 1, placed.start - 1, "v", "chrome.muted")

  const left = remaining(context, state)
  for (const { index, row } of placed.rows) {
    const item = context.buildMenu[index]
    if (item === undefined) continue
    const quiet = outside || item.cost > left || missingFor(context, item).length > 0
    const lit = focused && highlight === index
    const pressed = lit && isPressed(input, { kind: "arm", index }, "", true)
    const bar = pressed ? PRESSED_LOOK : lit ? (quiet ? { ...HIGHLIGHT_BAR, role: "chrome.muted" as const } : HIGHLIGHT_BAR) : null
    if (bar !== null) for (let line = 0; line < LIST_ROW_HEIGHT; line += 1) drawHighlightBar(cells, column - 1, row + line, limit + 2, bar)

    // The picture: the building's own glyphs, in the player's colour, as the map draws them — dim when it cannot be
    // built now. On the highlight bar it takes the bar's look, so the row reads as one.
    const art = artFor(item.contentId) ?? [item.label.charAt(0)]
    for (const { line, x, y } of listIcon(art)) {
      ;[...line].forEach((_drawn, offset) => {
        const glyph = entityGlyph(item.contentId, "A", { x: x + offset, y })
        const at = row + (y - (listIcon(art)[0]?.y ?? 0))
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
    rowParts(cells, row + 1, bar)(textColumn, wrapWords(cardText(context, item.contentId).subtitle, textLimit)[0] ?? "", "chrome.muted", { limit: textLimit })
  }
}
