// **The cursor's pulse** (map-first, the owner's 2026-12-04 playtest: "cursor pulse effect, like a regular terminal
// cursor, should be placed normally like now, with a longer delay, and then if the user is not moving it, it should
// start pulsing"): the cursor is drawn steady while it moves and for a while after; left still, it blinks like a
// terminal's text cursor — the well-known sign of where the keyboard is. The rally point, while it is the cursor, does
// the same. A pure function of how long the cursor has stood still; still frames draw it steady.

/** How long the cursor stands still before it starts to blink. */
export const CURSOR_IDLE_MS = 1500
/** One beat of the blink, off then on: a terminal cursor's pace. */
export const CURSOR_BEAT_MS = 530

/** Whether the cursor is drawn `idleMs` after it last moved: steady until the delay, then off and on by beats. */
export function cursorShown(idleMs: number | undefined): boolean {
  if (idleMs === undefined || idleMs < CURSOR_IDLE_MS) return true
  return Math.floor((idleMs - CURSOR_IDLE_MS) / CURSOR_BEAT_MS) % 2 === 1
}

/** How long from `idleMs` until the cursor next changes: the delay's end, then each beat. */
export function cursorNextChangeMs(idleMs: number): number {
  if (idleMs < CURSOR_IDLE_MS) return CURSOR_IDLE_MS - idleMs
  return CURSOR_BEAT_MS - ((idleMs - CURSOR_IDLE_MS) % CURSOR_BEAT_MS)
}
