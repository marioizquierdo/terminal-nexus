// **The notice** (map-first, the owner's 2026-12-04 playtest: "Remove the status bar at the bottom. Instead, we just
// show the help text directly on the top left of the map, using a typewriter effect when there's new text"; moved to the
// bottom left on 2026-12-18: "that seems like a better place for notices and messages as you try to do things"): the last
// command's answer — "Hatchery placed", why a spot is refused — written over the map's bottom-left corner (a Battle
// Round's over its top-left one), or, a short
// answer about the tile under the cursor ("if the message is short, the message should probably be right on the
// cursor"), on one line beside it; typed out as it
// appears and gone a few seconds after; the rally point's line stays while the cursor is the rally point, and a Battle
// Round's ending stays while it stands. There are no standing hints: the card, its quick
// actions and the popups beside the cursor say what can be done. A cursor that goes under the notice clears it.
//
// A pure function of the state and of how long its answer has been showing (`BuildCompositionInput.notice`); a still
// frame draws the whole line.

import { cellForTile } from "../build/layout.ts"
import { commandAnswer, rallyPointLine } from "../build/help.ts"
import { rallyCandidate } from "../build/rally-point.ts"
import type { ArmedPreview } from "../build/state.ts"
import type { StatusMessage } from "../build/status.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { text, wrapWords } from "./draw.ts"
import { statusStyle } from "./status.ts"
import { pulseStatus } from "./pulse-scene.ts"
import type { BuildCompositionInput } from "./build.ts"

/** How long one character takes to type. */
export const NOTICE_CHAR_MS = 18
/** How long an answer stays once typed. */
export const NOTICE_HOLD_MS = 4000
/** The notice's widest line: a short strip, not a bar. */
const NOTICE_WIDTH = 40

/** What the notice says now, whether it stays (rather than fading after its hold), or `null` for nothing. */
export function noticeLine(input: BuildCompositionInput, preview: ArmedPreview | null): Readonly<{ line: StatusMessage; stays: boolean }> | null {
  const { context, state } = input
  if (state.popup === "dialog") return null
  if (state.popup === "rally-point") return { line: { text: rallyPointLine(rallyCandidate(context, state, state.cursor)), tone: "hint" } as StatusMessage, stays: true }
  const pulse = state.popup !== null ? undefined : input.pulse
  if (pulse !== undefined) {
    // During a Battle Round only its turning points: its ending, its result — and fast forward while it runs, since
    // the notice is where the way back to normal speed is said.
    const fast = pulse.fastForward === true && !pulse.paused
    if (!fast && pulse.phase !== "home" && pulse.phase !== "halted" && pulse.phase !== "final") return null
    return { line: pulseStatus(pulse), stays: true }
  }
  const answer = commandAnswer(state, preview)
  return answer.text === "" ? null : { line: answer, stays: false }
}

/** The notice, over the map's bottom-left corner — or beside the cursor, when it is a short answer about the cursor's
 *  tile: typed out, held, then gone — and never under the cursor. */
export function drawNotice(cells: BandCell[], input: BuildCompositionInput, preview: ArmedPreview | null): void {
  const shown = noticeLine(input, preview)
  if (shown === null) return
  const { layout, state } = input
  const width = Math.min(NOTICE_WIDTH, layout.viewport.width - 2)
  const lines = wrapWords(shown.line.text, width)
  const elapsedMs = input.notice?.elapsedMs
  const length = shown.line.text.length
  if (elapsedMs !== undefined && !shown.stays && elapsedMs > length * NOTICE_CHAR_MS + NOTICE_HOLD_MS) return
  const cursor = cellForTile(layout, state.camera, input.cursor ?? state.cursor)
  const widest = Math.max(...lines.map((line) => line.length))
  const tile = shown.line.tile
  const beside = tile !== undefined && lines.length === 1 && tile.x === state.cursor.x && tile.y === state.cursor.y
  // Beside the cursor: on its right on the same row when the line fits there, else on the row above it (below it at the
  // map's top), centred on it as far as the map's edges allow — never over the cursor itself.
  const right = cursor.x + 3
  const fitsRight = right + widest + 1 <= layout.mapBox.right
  const over = Math.min(Math.max(layout.origin.column + 1, cursor.x - Math.floor(widest / 2)), layout.mapBox.right - widest - 1)
  const column = beside ? (fitsRight ? right : over) : layout.origin.column + 1
  // A Battle Round keeps its notice over the map's top-left corner, as before: the move to the bottom left was asked of
  // the Build Phase, where it answers what the player just tried.
  const corner = input.pulse === undefined || input.pulse === null ? layout.mapBox.bottom - lines.length : layout.origin.row
  const row = beside ? (fitsRight ? cursor.y : cursor.y - 1 >= layout.origin.row ? cursor.y - 1 : cursor.y + 1) : corner
  // The cursor under it clears it: the map comes first.
  if (!beside && cursor.y >= row && cursor.y < row + lines.length && cursor.x >= column - 1 && cursor.x <= column + widest) return
  let budget = elapsedMs === undefined ? length : Math.floor(elapsedMs / NOTICE_CHAR_MS)
  const style = statusStyle(shown.line.tone)
  lines.forEach((line, index) => {
    const typed = line.slice(0, Math.max(0, budget))
    budget -= line.length + 1
    // A space either side, on the panel's own background, so the words read over the map.
    text(cells, BANDS.chrome, column - 1, row + index, ` ${typed.padEnd(line.length)} `, style.role, {
      ...(style.bold === undefined ? {} : { bold: style.bold }),
    })
  })
}
