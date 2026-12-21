// **The panel's actions** (the owner, 2026-12-20: "The left menu should split in two parts: the bottom actions are the
// main actions: build, nexus, start, with extra actions if hovering or selecting a building"): the main actions on the
// info panel's last rows, always there in the Build Phase; over them, with a line between, the building actions of the
// player's building under the cursor (or Place, while a building is armed; Undo power, while the hand shows the power
// kept); and a line over all of them, under the card or the list above. Each row's key is drawn by `drawHotkeyLabel`
// (`hotkey-label.ts`). Where they sit is `panelSplit` (`src/build/build-list.ts`), which the mouse and the pointer read too.

import { panelSplit } from "../build/build-list.ts"
import type { PanelSplit } from "../build/build-list.ts"
import type { PanelAction } from "../build/state.ts"
import { mainActions, panelBuildingActions } from "../build/state.ts"
import type { BuildCommand } from "../build/types.ts"
import type { BuildCompositionInput } from "./build.ts"
import { HIGHLIGHT_BAR, PRESSED_LOOK, drawHighlightBar, rowParts } from "./build-rows.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { put } from "./draw.ts"
import { isPressed } from "./pressed.ts"
import { drawHotkeyLabel } from "./hotkey-label.ts"
import type { GlyphPack } from "./theme.ts"
import { chromeGlyph } from "./theme.ts"

export { hotkeyLabel } from "./hotkey-label.ts"

/** The actions the panel shows now: a building's only while the card is showing or they hold the keyboard — the build
 *  menu and the hand take the top part, and the building actions with it. Nothing once the build actions are handed in. */
export function shownActions(input: Pick<BuildCompositionInput, "context" | "state" | "pulse">): readonly PanelAction[] {
  const { context, state } = input
  if (state.committed || input.pulse !== undefined) return []
  const building = state.popup === "build" ? [] : panelBuildingActions(context, state)
  return [...building, ...mainActions(context, state)]
}

/** Where the panel's parts sit now (`panelSplit`) for the actions it shows. */
export function shownSplit(input: Pick<BuildCompositionInput, "context" | "state" | "layout" | "pulse">): PanelSplit {
  const actions = shownActions(input)
  const main = actions.filter((row) => row.main).length
  return panelSplit(input.layout, actions.length - main, Math.max(1, main))
}

/** The rows a click on the panel's actions lands on, and what each sends: what its key sends. */
export function panelActionRows(input: Pick<BuildCompositionInput, "context" | "state" | "layout" | "pulse">): { row: number; command: BuildCommand }[] {
  const split = shownSplit(input)
  return shownActions(input).flatMap((action, index) => {
    const row = split.actionRows[index]
    return row === undefined ? [] : [{ row, command: action.command }]
  })
}

/** The panel's actions and their lines. The highlighted row, while they hold the keyboard, wears the highlight bar —
 *  and flashes once as the `<` lands on it; a row is drawn pressed while its key or Enter on it is down. A dim row is grey whole, its key too. */
export function drawPanelActions(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack): void {
  const actions = shownActions(input)
  if (actions.length === 0) return
  const { layout, state } = input
  const split = shownSplit(input)
  const band = BANDS.chrome
  const column = layout.panelColumn
  const limit = layout.panelLimit
  const line = chromeGlyph(pack, "horizontal")
  for (const row of split.lines) {
    for (let x = column - 1; x < column + limit; x += 1) put(cells, band, x, row, line, "chrome.frame", { dim: true })
  }
  const holding = state.popup === "actions"
  actions.forEach((action, index) => {
    const row = split.actionRows[index]
    if (row === undefined) return
    const lit = holding && state.popupHighlight === index
    const pressed = isPressed(input, action.command, action.hotkey, lit) || (lit && input.listFlash === true)
    const start = action.command.kind === "open-battle-round"
    const bar = pressed ? PRESSED_LOOK : lit ? (action.dim === true ? { ...HIGHLIGHT_BAR, role: "chrome.muted" as const } : HIGHLIGHT_BAR) : null
    if (bar !== null) drawHighlightBar(cells, column - 1, row, limit + 2, bar)
    const part = rowParts(cells, row, bar)
    const said = action.value ?? ""
    const quiet = action.dim === true
    const room = limit - (said === "" ? 0 : said.length + 1)
    drawHotkeyLabel(part, column, action.hotkey, action.label, pack, { role: start ? "chrome.title" : "chrome.value", bold: start, quiet, limit: room })
    if (said !== "") part(column + limit - said.length, said, quiet ? "chrome.muted" : "chrome.value", { limit: said.length })
  })
}

/**
 * **The main action the cursor's `<` is on**, which lights its part of the map (the owner, 2026-12-20: "Hovering the
 * build action displays the buildable area ... Hovering the nexus powers action, should highlight the nexus ...
 * Hovering the Start round action should highlight the rally point"): the highlighted row of the panel's actions, and
 * Build or Nexus powers themselves while the build menu or the hand holds the keyboard. `null` on the map.
 */
export function hoveredAction(input: Pick<BuildCompositionInput, "context" | "state">): BuildCommand["kind"] | null {
  const { context, state } = input
  if (state.committed) return null
  if (state.popup === "build") return "open-build"
  if (state.popup === "nexus-powers") return "open-nexus-powers"
  if (state.popup !== "actions") return null
  const row = [...panelBuildingActions(context, state), ...mainActions(context, state)][state.popupHighlight]
  return row?.main === true ? row.command.kind : null
}
