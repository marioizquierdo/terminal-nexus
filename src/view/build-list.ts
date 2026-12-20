// **The info panel on open ground, and the build menu in it** (`src/build/build-list.ts` places them): the round on the
// panel's first row; under it `[enter] Build`, which becomes the heading "Select Building" while the build menu holds the
// keyboard; under that the ground's card, or the buildings — each its name, bright, and its cost, then its subtitle,
// quiet and indented. The highlighted building wears the highlight bar across both its rows.

import { LIST_ROW_HEIGHT, LIST_SUBTITLE_INDENT, actionRow, buildListPlacement } from "../build/build-list.ts"
import { cardText } from "../build/card.ts"
import { missingFor, remaining } from "../build/state.ts"
import type { BuildCommand } from "../build/types.ts"
import { isPressed } from "./pressed.ts"
import type { BuildCompositionInput } from "./build.ts"
import { HIGHLIGHT_BAR, PRESSED_LOOK, drawHighlightBar, rowParts } from "./build-rows.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { text, wrapWords } from "./draw.ts"

/** The panel's first row on open ground: the phase, and the round at its right (the owner, 2026-12-19: "Perhaps it is
 *  better to add that in the side-menu, instead of on the top bar"). */
export const PHASE_HEADING = "BUILD PHASE"
/** The build menu's heading, on the row `[enter] Build` was on (the owner: "the title changes from [enter] Build to
 *  Select Building"). */
export const LIST_HEADING = "Select Building"
/** The action on open ground that opens the build menu: Enter, and `b` from anywhere. */
export const BUILD_LABEL = "Build"

/** The round, as the panel's first row says it: "round 4 of 8", or nothing when the setup counts none. */
export function roundText(input: Pick<BuildCompositionInput, "context">): string {
  const round = input.context.round
  return round === undefined ? "" : `round ${round.number} of ${round.of}`
}

/** The panel's first row on open ground and in the build menu: the phase at its left, the round at its right. */
export function drawPhaseHeading(cells: BandCell[], input: BuildCompositionInput): void {
  const { layout } = input
  const band = BANDS.chrome
  text(cells, band, layout.panelColumn, layout.panelRow, PHASE_HEADING, "chrome.label", { limit: layout.panelLimit })
  const round = roundText(input)
  const room = layout.panelLimit - PHASE_HEADING.length - 1
  if (round !== "" && round.length <= room) text(cells, band, layout.panelColumn + layout.panelLimit - round.length, layout.panelRow, round, "chrome.muted", { limit: round.length })
}

/**
 * `[enter] Build` on the action row: what Enter does on open ground. Quiet (still shown) where it cannot open — out of
 * the build range, where Enter says why, and off open ground — and left off when nothing can be built (watching, the
 * build actions handed in). Drawn pressed while Enter or `b` is down.
 */
export function drawBuildAction(cells: BandCell[], input: BuildCompositionInput, quiet: boolean): void {
  const { layout } = input
  const row = actionRow(layout)
  const command: BuildCommand = { kind: "open-build" }
  const pressed = !quiet && input.state.popup === null && isPressed(input, command, "b", true)
  if (pressed) drawHighlightBar(cells, layout.panelColumn, row, layout.panelLimit, PRESSED_LOOK)
  const part = rowParts(cells, row, pressed ? PRESSED_LOOK : null)
  const key = "[enter]"
  part(layout.panelColumn, key, quiet ? "chrome.muted" : "chrome.hotkey", { bold: !quiet, limit: layout.panelLimit })
  part(layout.panelColumn + key.length + 1, BUILD_LABEL, quiet ? "chrome.muted" : "chrome.title", { bold: !quiet, limit: layout.panelLimit - key.length - 1 })
}

/** The list's rows a click lands on: a building's two rows. Clicked, a row that is not highlighted is highlighted (the
 *  first click points); the highlighted one is armed (`popupSpec`'s rows say which). */
export function buildListActions(input: Pick<BuildCompositionInput, "context" | "state" | "layout">): { row: number; command: BuildCommand }[] {
  const { context, state, layout } = input
  const placed = buildListPlacement(layout, context.buildMenu.length, state.popupHighlight)
  return placed.rows.flatMap(({ index, row }) =>
    Array.from({ length: LIST_ROW_HEIGHT }, (_, line) => ({
      row: row + line,
      command: (state.popupHighlight === index ? { kind: "arm", index } : { kind: "open-build", row: index }) as BuildCommand,
    })),
  )
}

/** The build menu, on the info panel: the round's row, the heading, then each building in view. */
export function drawBuildList(cells: BandCell[], input: BuildCompositionInput): void {
  const { context, state, layout } = input
  const band = BANDS.chrome
  const column = layout.panelColumn
  const limit = layout.panelLimit
  const highlight = state.popupHighlight
  const placed = buildListPlacement(layout, context.buildMenu.length, highlight)

  drawPhaseHeading(cells, input)
  text(cells, band, column, placed.heading, LIST_HEADING, "chrome.title", { bold: true, limit })
  // What is above and below the rows in view, when the list scrolls: a quiet mark at the right of the heading and of
  // the panel's last row.
  const { window } = placed
  if (window.offset > 0) text(cells, band, column + limit - 1, placed.heading, "^", "chrome.muted")
  if (window.offset + window.visible < window.count) text(cells, band, column + limit - 1, layout.panelLastRow, "v", "chrome.muted")

  const left = remaining(context, state)
  for (const { index, row } of placed.rows) {
    const item = context.buildMenu[index]
    if (item === undefined) continue
    const quiet = item.cost > left || missingFor(context, item).length > 0
    const lit = highlight === index
    const pressed = lit && isPressed(input, { kind: "arm", index }, "", true)
    const bar = pressed ? PRESSED_LOOK : lit ? (quiet ? { ...HIGHLIGHT_BAR, role: "chrome.muted" as const } : HIGHLIGHT_BAR) : null
    if (bar !== null) for (let line = 0; line < LIST_ROW_HEIGHT; line += 1) drawHighlightBar(cells, column - 1, row + line, limit + 2, bar)

    const cost = String(item.cost)
    const first = rowParts(cells, row, bar)
    first(column, item.label, quiet ? "chrome.muted" : "chrome.title", { bold: !quiet, limit: limit - cost.length - 1 })
    first(column + limit - cost.length, cost, quiet ? "chrome.muted" : "chrome.value", { limit: cost.length })
    const indent = column + LIST_SUBTITLE_INDENT
    const room = limit - LIST_SUBTITLE_INDENT
    rowParts(cells, row + 1, bar)(indent, wrapWords(cardText(context, item.contentId).subtitle, room)[0] ?? "", "chrome.muted", { limit: room })
  }
}
