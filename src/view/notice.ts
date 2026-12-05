// **The notice** (map-first, the owner's 2026-12-04 playtest: "Remove the status bar at the bottom. Instead, we just
// show the help text directly on the top left of the map, using a typewriter effect when there's new text"): the last
// command's answer — "Hatchery placed", why a spot is refused — written over the map's top-left corner, typed out as it
// appears and gone a few seconds after; the rally point's line stays while the cursor is the rally point, and a Battle
// Round's ending stays while it stands. The standing hints the bottom bar used to show are gone: the card, its quick
// actions and the popups beside the cursor say what can be done. A cursor that goes under the notice clears it.
//
// A pure function of the state and of how long its answer has been showing (`BuildCompositionInput.notice`); a still
// frame draws the whole line.

import { cellForTile } from "../build/layout.ts"
import { commandAnswer, rallyPointLine } from "../build/help.ts"
import { bannerSpot } from "../build/banner.ts"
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
/** The notice's widest line: a short banner, not a bar. */
const NOTICE_WIDTH = 40

/** What the notice says now, whether it stays (rather than fading after its hold), or `null` for nothing. */
export function noticeLine(input: BuildCompositionInput, preview: ArmedPreview | null): Readonly<{ line: StatusMessage; stays: boolean }> | null {
  const { context, state } = input
  if (state.popup === "dialog") return null
  if (state.popup === "banner-place") return { line: { text: rallyPointLine(bannerSpot(context, state, state.cursor)), tone: "hint" } as StatusMessage, stays: true }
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

/** The notice, over the map's top-left corner: typed out, held, then gone — and never under the cursor. */
export function drawNotice(cells: BandCell[], input: BuildCompositionInput, preview: ArmedPreview | null): void {
  const shown = noticeLine(input, preview)
  if (shown === null) return
  const { layout, state } = input
  const width = Math.min(NOTICE_WIDTH, layout.viewport.width - 2)
  const lines = wrapWords(shown.line.text, width)
  const elapsedMs = input.notice?.elapsedMs
  const length = shown.line.text.length
  if (elapsedMs !== undefined && !shown.stays && elapsedMs > length * NOTICE_CHAR_MS + NOTICE_HOLD_MS) return
  // The cursor under it clears it: the map comes first.
  const column = layout.origin.column + 1
  const row = layout.origin.row
  const cursor = cellForTile(layout, state.camera, input.cursor ?? state.cursor)
  const widest = Math.max(...lines.map((line) => line.length))
  if (cursor.y >= row && cursor.y < row + lines.length && cursor.x >= column - 1 && cursor.x <= column + widest) return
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
