// The keyboard adapter — the keymap in docs/system-design/input.md: one already-split raw key to one command. The cursor
// keys' byte spellings — measured, because a terminal can silently break Shift+Arrow — are one table
// shared with every list (`src/terminal/list-keys.ts`): the fast move has a modifier-free fallback,
// PageUp/PageDown and Home/End, and the Option/Meta forms a Mac sends. The Controls and hotkeys page
// (`src/build/help.ts`) lists every one of them; the bottom line never did, on the owner's own call:
// "leave pgup/home keys out, people will figure that out just fine".

import { ACTION_KEYS, ORDERS } from "../armies/actions.ts"
import type { CursorKey } from "../terminal/list-keys.ts"
import { cursorKeyOf, listKeyOf } from "../terminal/list-keys.ts"
import type { PlaybackControl } from "../terminal/playback.ts"
import { START_KEY } from "./layout.ts"
import { DEFAULT_MOVE_TUNING, pressTiles } from "./motion.ts"
import type { PopupRow, PopupSpec } from "./popup.ts"
import type { BuildCommand, Focus, Popup } from "./types.ts"

export { cursorKeyOf } from "../terminal/list-keys.ts"
export type { CursorKey } from "../terminal/list-keys.ts"

const ESC = String.fromCharCode(27)
const PLACE_KEYS = new Set(["\r", "\n", " "])
const REMOVE_KEYS = new Set([String.fromCharCode(127), String.fromCharCode(8), `${ESC}[3~`])

/** The Battle Round's playback keymap (one keymap across
 *  `terminal-nexus`, in docs/system-design/input.md) — Space pauses, `[` and `]` change the speed, `.` and `,` step a frame and a tick,
 *  `r` watches it again. Only while a Pulse is on screen, and never inside a popup. */
const PULSE_KEYS: Readonly<Record<string, PlaybackControl>> = {
  " ": "toggle",
  "[": "slower",
  "]": "faster",
  ".": "step-frame",
  ",": "step-tick",
  r: "restart",
}

const TAB = "\t"

/** The key a Skirmish's result goes back to the setup screen by: `m`, for the menu it is on. */
export const SETUP_KEY = "m"

/** Every key a building's action can be under: each order's own, and the keys of a card's upgrades and modes. */
const BUILDING_ACTION_KEYS: ReadonlySet<string> = new Set([...Object.values(ORDERS).map((order) => order.hotkey), ...ACTION_KEYS])

/** A plain Left (`-1`) or Right (`+1`) — what changes a setting's value, and what the menu refuses — or
 *  `0` for any other key, a modified arrow included. */
function sideways(key: string): -1 | 0 | 1 {
  const cursor = cursorKeyOf(key)
  if (cursor === null || cursor.jump || cursor.dy !== 0) return 0
  return cursor.dx < 0 ? -1 : 1
}

/**
 * Up/Down in a list — the menu, or any popup's — as the command it is, or `null`: a plain arrow's rows
 * (one, or the input path's motion rules — `KeyboardContext.listRows`: taps counted, a hold on the
 * game's cadence), and the fast move — Shift, Option, PageUp/PageDown, Home/End — as a jump to that
 * end. Every list stops at its ends rather than wrapping, because a wrapped list hides where it ends; the keys are the title menu's too
 * (`src/terminal/list-keys.ts`). A held key's repeat that came before its cadence allows a move is no rows,
 * and no command: Up and Down mean nothing else here, so `null` is exactly "nothing".
 */
function listCommand(key: string, context: KeyboardContext): BuildCommand | null {
  const list = listKeyOf(key)
  if (list === null) return null
  if (list.jump) return { kind: "highlight", delta: list.direction, jump: true }
  const rows = context.listRows?.(list.direction) ?? 1
  return rows === 0 ? null : { kind: "highlight", delta: list.direction * rows }
}

export type KeyboardContext = Readonly<{
  /** How many build-menu rows there are, so a digit past the end of the list means nothing
   *  rather than arming something that is not on screen. */
  itemCount: number
  /** Whether a structure is armed: on the battlefield, Enter/Space then places rather than opening Explore Map. */
  armed: boolean
  /** Which half of the screen arrows and Enter/Space belong to. Defaults to the battlefield, the
   *  meaning every key had before focus existed. */
  focus?: Focus
  /** The popup that is open, if any. A popup holds the keyboard: only its own keys reach it, and
   *  nothing underneath answers a key until it closes. */
  popup?: Popup | null
  /** The open popup as data (`popupSpec`) — its rows, each option naming its hotkey and the command a
   *  click on it sends, each setting its `decrease` and `increase`. The keyboard sends those same
   *  commands, so a key and a click on a popup's row cannot disagree. */
  popupSpec?: PopupSpec | null
  /** A Battle Round is on screen: its playback keys are the screen's, ahead of the battlefield's. */
  pulse?: boolean
  /** The Pulse on screen has ended and its result stands: Enter, Space and `n` go on. */
  pulseOver?: boolean
  /** That result offers another way on (a Skirmish's New seed): `n` takes it, and Enter and Space still go on. */
  pulseAlternative?: boolean
  /** That result offers the setup screen (a Skirmish's): `m` goes back to it. */
  pulseSetup?: boolean
  /**
   * How many tiles a cursor key moves, when the input path knows when keys arrive: its motion rules
   * (`src/build/motion.ts` — taps counted, a hold on the game's own cadence, the fast move's jump), which
   * answer 0 for a held key's repeat that came before the cadence allows a move, or a held jump's that
   * came too soon — nothing is sent for it. Absent — a driver, a test — every key is a press on its own
   * (`pressTiles`).
   */
  moveTiles?: (key: CursorKey) => number
  /** How many rows a plain Up or Down moves a list, the same way: the motion rules when timed (0 sends
   *  nothing), else one. */
  listRows?: (direction: -1 | 1) => number
}>

function digitIndex(key: string): number | null {
  if (key.length !== 1 || key < "0" || key > "9") return null
  return key === "0" ? 9 : Number(key) - 1
}

/**
 * Esc and `x` walk back the same way, one level at a time — with one difference, on the menu with
 * nothing open: Esc opens the game menu, and `x` does nothing (the owner: "Menu
 * should only open with 'esc', but not with 'x'. I think this is the only exception to the rule of esc
 * and x are the same"). So `x x x` always lands on the menu and stays there.
 */
function backCommand(key: string): BuildCommand | null {
  // Back, the controller action: Esc, `x`, Backspace and Delete each go back one step. Only Esc goes on to the game
  // menu once nothing is left to go back from (`cancel`); the others stop at the map (`back`), so pressing them over
  // and over is always safe.
  if (key === ESC) return { kind: "cancel" }
  if (key === "x" || REMOVE_KEYS.has(key)) return { kind: "back" }
  return null
}

/** `?` opens the Controls and hotkeys page — from the game, and from the game menu. */
const HELP_KEY = "?"

/**
 * A popup's hand-written keys: those that close it besides Esc and `x` (the key that opened it, and
 * Enter where there is nothing to press), and the shortcuts that are no row of its own. Everything a
 * row does, its hotkey and Enter on it send from the popup's own data (`popupCommand`).
 */
function popupOwnKey(key: string, popup: Popup): BuildCommand | null {
  const close: BuildCommand = { kind: "cancel" }
  switch (popup) {
    case "game-menu":
      // `d` and `?` reach the Experiments and the Controls page from here, as they do from the game.
      if (key === "d") return { kind: "open-settings", section: "experiments" }
      return key === HELP_KEY ? { kind: "open-controls" } : null
    case "nexus-powers":
      return key === "n" ? close : null
    case "settings":
      // `d` closes what `d` opened, the way `n` closes the Nexus Pulse popup.
      return key === "d" ? close : null
    case "export":
      // `e` closes what `e` opened, and so do Enter and Space: the text has nothing to press.
      return key === "e" || PLACE_KEYS.has(key) ? close : null
    case "controls":
      // `c` and `?` close what they opened, and so do Enter and Space.
      return key === "c" || key === HELP_KEY || PLACE_KEYS.has(key) ? close : null
    case "activity-logs":
      // `a` closes what `a` opened. Enter and Space are the rows': Right on the filter,
      // the export on its row, nothing on an entry.
      return key === "a" ? close : null
    default:
      return null
  }
}

/** The note key, on every screen (`!`): one line about this moment, saved with it. */
export const NOTE_KEY = "!"

/** A key in the note: Esc goes back, Enter saves, Backspace takes a character off, any other character types. */
function noteCommand(key: string): BuildCommand | null {
  if (key === ESC) return { kind: "cancel" }
  if (key === "\r" || key === "\n") return { kind: "save-note" }
  if (REMOVE_KEYS.has(key)) return { kind: "note-text" }
  return [...key].length === 1 && key >= " " ? { kind: "note-text", text: key } : null
}

/** What a file's name may hold, typed into Save game's: letters, digits and `- _ . / ~`. */
const NAME_KEY = /^[A-Za-z0-9._/~-]$/u

/** A key in Save game: Esc goes back, Enter saves, Backspace takes a character off, Space types `-`, and a character a
 *  file's name may hold is typed. Nothing else means anything here. */
function saveNameCommand(key: string): BuildCommand | null {
  if (key === ESC) return { kind: "cancel" }
  if (key === "\r" || key === "\n") return { kind: "save-game" }
  if (REMOVE_KEYS.has(key)) return { kind: "save-name" }
  if (key === " ") return { kind: "save-name", text: "-" }
  return NAME_KEY.test(key) ? { kind: "save-name", text: key } : null
}

/** The row the keyboard is on in a popup, when it is one that does something: an option or a setting. */
function highlightedChoice(rows: readonly PopupRow[]): PopupRow | undefined {
  return rows.find((row) => (row.kind === "option" || row.kind === "setting") && row.highlighted === true)
}

/**
 * A key in an open popup. Everything else is swallowed: a popup that let `u` reach the plan underneath
 * it would be one the player cannot trust to be modal. Esc and `x` close any popup, back to the one it
 * was opened from (so no popup needs an `[esc] Back` row of its own). Then the popup's own
 * keys (`popupOwnKey`), and then **its rows, as the popup's data names them** — "every popup is one
 * shape ... options naming the command a click sends":
 *
 * - an option's hotkey sends its command;
 * - Up/Down walk its list, when it has one to walk;
 * - Enter/Space send the highlighted option's command, or the highlighted setting's `increase`;
 * - Left/Right send the highlighted setting's `decrease` or `increase`.
 */
function popupCommand(key: string, popup: Popup, context: KeyboardContext): BuildCommand | null {
  // Save game's name is typed: every key that can be in a file's name types, `x` and `q` too, so only Esc goes back.
  if (popup === "save-game") return saveNameCommand(key)
  // The note's line is typed: every character, so only Esc goes back.
  if (popup === "note") return noteCommand(key)
  if (key === NOTE_KEY) return { kind: "open-note" }
  const back = backCommand(key)
  if (back !== null) return back
  // A message has nothing to choose: only the cancel above closes it ("clicking outside
  // or pressing esc should close it").
  if (popup === "message") return null
  // The dialog reads on with Enter or Space, and Esc and `x` above skip the rest. `q` opens the game menu
  // over it, as from anywhere; every other key waits for the scene to be over.
  if (popup === "dialog") return PLACE_KEYS.has(key) ? { kind: "dialog-next" } : key === "q" ? { kind: "open-game-menu" } : null
  // Moving the rally point: the cursor keys move it as they move the cursor; Enter, Space and `s` — Start again —
  // place it and start the Battle Round. Backspace goes back to the Build Phase, as Esc and `x` above do (the owner:
  // "Canceling (esc/backspace) ... should go back to the build mode"). It draws no box, so the map stays the map.
  if (popup === "banner-place") {
    if (PLACE_KEYS.has(key) || key === START_KEY) return { kind: "banner-place" }
    if (REMOVE_KEYS.has(key)) return { kind: "cancel" }
    const move = cursorMove(key, context)
    if (move !== null) return move
  }
  const own = popupOwnKey(key, popup)
  if (own !== null) return own
  const spec = context.popupSpec ?? null
  const rows = spec?.rows ?? []
  const option = rows.find((row) => row.kind === "option" && row.hotkey === key)
  if (option?.kind === "option") return option.command
  // `q` opens the game menu from any popup without a `[q]` row of its own (the game menu's is Quit).
  if (key === "q") return popup === "game-menu" ? null : { kind: "open-game-menu" }
  const choices = rows.filter((row) => row.kind === "option" || row.kind === "setting").length
  if (spec?.scroll !== undefined || choices > 1) {
    const list = listCommand(key, context)
    if (list !== null) return list
  }
  const on = highlightedChoice(rows)
  if (PLACE_KEYS.has(key)) {
    if (on?.kind === "option") return on.command
    // On a setting, Enter/Space is Right: a choice comes round, a number steps up.
    if (on?.kind === "setting") return on.increase
    // Nothing to press — the Nexus powers once the pick is made: the reducer says so.
    return { kind: "activate" }
  }
  const side = sideways(key)
  if (on?.kind !== "setting" || side === 0) return null
  return side < 0 ? on.decrease : on.increase
}

/** Any of the battlefield's cursor keys, as the move it is — **the one place a move is sized**: the input
 *  path's motion rules when it times keys (`KeyboardContext.moveTiles`), and otherwise a press on its
 *  own, a tap or the fast move's jump (`pressTiles`) — or `null`, for another key or a move of none. */
function cursorMove(key: string, context: KeyboardContext): BuildCommand | null {
  const move = cursorKeyOf(key)
  if (move === null) return null
  const tiles = context.moveTiles?.(move) ?? pressTiles(move, DEFAULT_MOVE_TUNING)
  return tiles === 0 ? null : { kind: "move-cursor", dx: move.dx * tiles, dy: move.dy * tiles }
}

/**
 * One already-split raw key to one command, or `null` when the key means nothing here.
 *
 * **A key means one thing per screen** (the first convention in docs/system-design/input.md): arrows and Enter/Space
 * follow focus — the menu, or the map in its modes (`mapMode`), where Enter places, or opens Explore
 * Map in plain navigation — while digits always address their row, and letters always name their
 * command, whichever half has focus. Backspace always sends `remove`, which the menu refuses with a
 * flicker, since the map cursor it would remove under is hidden there.
 */
export function buildKeyboardCommand(key: string, context: KeyboardContext): BuildCommand | null {
  // Ctrl+C always quits outright; `q` opens the game menu first, so a stray press cannot lose a plan.
  if (key === String.fromCharCode(3)) return { kind: "quit" }
  const popup = context.popup ?? null
  if (popup !== null) {
    return popupCommand(key, popup, context)
  }
  const focus = context.focus ?? "map"
  // `!` opens the note from anywhere, a Battle Round included.
  if (key === NOTE_KEY) return { kind: "open-note" }

  // A Battle Round on screen takes its own playback keys first: Space pauses it rather than opening
  // Explore Map, and `r` watches it again. Everything else — the arrows that look around the map, Esc,
  // `q`, `d` — is still the screen's.
  if (context.pulse === true) {
    // Once the result stands, Enter, Space and `n` go on — to the next round, or the mission again.
    if (context.pulseOver === true && key === "n" && context.pulseAlternative === true) return { kind: "next-round", alternative: true }
    if (context.pulseOver === true && key === SETUP_KEY && context.pulseSetup === true) return { kind: "next-round", setup: true }
    if (context.pulseOver === true && (PLACE_KEYS.has(key) || key === "n")) return { kind: "next-round" }
    const control = PULSE_KEYS[key]
    if (control !== undefined) return { kind: "pulse", control }
  }

  // Esc and `x` walk back a stack the reducer knows: placing or Explore Map to where it began, the map
  // to the menu, disarming — and then, on the menu, Esc opens the game menu while `x` stops.
  const back = backCommand(key)
  if (back !== null) return back
  if (key === "q") return { kind: "open-game-menu" }
  if (key === "u") return { kind: "undo" }
  // A building's actions, on the building Explore Map is on, each listed on its card under its key: `z` its order
  // (Hold production; not `h`, which is an arrow, h j k l), `c` `v` `b` `f` its upgrades and modes in its card's
  // order.
  if (BUILDING_ACTION_KEYS.has(key)) return { kind: "building-action", key }
  if (key === "n") return { kind: "open-nexus-powers" }
  if (key === "e") return { kind: "explore" }
  // `g`: Back to base — into the base from outside it, to the Nexus from inside it.
  if (key === "g") return { kind: "go-base" }
  // `d`: Settings, opened at its Experiments.
  if (key === "d") return { kind: "open-settings", section: "experiments" }
  // `?` opens the Controls and hotkeys page from the game — a shortcut the page itself names.
  if (key === HELP_KEY) return { kind: "open-controls" }
  // `s` is the Start Battle Round row's key; `p`, its first key, is kept as another way to press it.
  if (key === START_KEY || key === "p") return { kind: "open-battle-round" }

  if (focus === "menu") {
    // Up and Down walk the menu and stop at its ends; the fast move jumps to its first or last row.
    const list = listCommand(key, context)
    if (list !== null) return list
    // Left/Right have nothing to do on the menu: the row flickers so the player sees where the keys
    // went, and the keyboard stays on the menu.
    if (sideways(key) !== 0) return { kind: "refuse-row" }
    if (PLACE_KEYS.has(key)) return { kind: "activate" }
  } else {
    if (PLACE_KEYS.has(key)) return context.armed ? { kind: "place" } : { kind: "open-explore" }
    const move = cursorMove(key, context)
    if (move !== null) return move
  }

  // Digits always address the list, and never mean anything else on this screen — the first
  // convention in docs/system-design/input.md, "no modes". `0` is the tenth row, not the zeroth. A digit arms its row from
  // either focus.
  const index = digitIndex(key)
  if (index !== null) return index < context.itemCount ? { kind: "arm", index } : null

  return null
}
