// Terminal input split into keys, with a short timeout for a lone Esc.
//
// `keysFromChunk` splits one read. What it cannot know is whether an ESC at the very end of a read is
// the Esc key or the first byte of a sequence still on its way — Option+Left over a slow SSH link, a
// mouse report split between two reads. Every terminal program answers this the same way (vim's
// `ttimeout`, tmux's `escape-time`): hold the unfinished tail for a few milliseconds; if the rest
// arrives in that time it is one key, and if nothing does, the ESC was Esc.
//
// The other half of the old trap — Esc and the next key arriving in the *same* read — has no timing
// inside it to go on. `keysFromChunk` now keeps `ESC` + a printable character whole only for the Meta
// keys something binds (`ESC b`, `ESC f`), so Esc then `1` is two keys; Esc then an arrow in one read
// still looks exactly like Option+Arrow, which is what a Mac sends for it, so anything sending keys
// programmatically leaves a pause longer than this timeout after an Esc.
//
// **The timer is the only deadline.** A held tail is joined to the next read whenever that read comes before the
// flush, however late it is read: a busy frame can keep the loop from reading the rest of an arrow for longer than the
// timeout, though the bytes were on their way at once, and splitting it then turned an arrow into Esc, which opened the
// game menu (the owner, 2026-12-05: "if I press the arrow keys, the main menu is opened"). The flush is what says the
// time ran out, and the live loop runs it only after reading whatever input is waiting.
//
// Pure: the caller says what time it is, and schedules the flush — the live loop with its own timer, a
// test with a number.

import { incompleteEscapeAt, keysFromChunk } from "./playback.ts"

export class KeyReader {
  private pending = ""
  private pendingAt = 0

  /**
   * One read from the terminal, arriving at `now`: the keys that are complete. A tail that could still
   * be the start of a sequence is held back — for up to `timeoutMs` — unless the timeout is 0.
   */
  feed(chunk: string, now: number, timeoutMs: number): string[] {
    const keys: string[] = []
    let text = chunk
    if (this.pending !== "") {
      // Not flushed yet: the rest of a held sequence, read late or not, is one key with it — and Esc then a letter
      // is still two keys (`keysFromChunk`).
      text = this.pending + chunk
      this.pending = ""
    }
    const cut = timeoutMs > 0 ? incompleteEscapeAt(text) : -1
    if (cut >= 0) {
      this.pending = text.slice(cut)
      this.pendingAt = now
      text = text.slice(0, cut)
    }
    keys.push(...keysFromChunk(text))
    return keys
  }

  /** Whether a tail is being held, and when it will count as keys of its own. */
  deadline(timeoutMs: number): number | null {
    return this.pending === "" ? null : this.pendingAt + timeoutMs
  }

  /** The timeout ran out: whatever was held is keys of its own — a lone ESC is Esc. */
  flush(): string[] {
    const held = this.pending
    this.pending = ""
    return keysFromChunk(held)
  }
}
