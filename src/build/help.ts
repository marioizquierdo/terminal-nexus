// How the Build Phase documents itself: the notice's answer to the last command (`commandAnswer`), the rally point's
// line, and **the Controls and hotkeys page** in the game menu — every key and click, grouped by where the player is,
// as data a person can read top to bottom, so a new key is one line added in one place.
//
// Pure: no view, no clock. The words for keys are the screen's own: `[enter]`, `[esc]`, `[b]` in brackets, as the
// panel's actions and the top bar write them; arrows, up/down and left/right as plain words, since they are directions.

import type { StatusMessage } from "./status.ts"
import { status } from "./status.ts"
import type { ArmedPreview, BuildState } from "./state.ts"
import { refusalText } from "./state.ts"
import { WHEEL_TILES } from "./mouse.ts"
import { defaultValue } from "./all-settings.ts"

// ---------------------------------------------------------------------------------------------
// The notice's words
// ---------------------------------------------------------------------------------------------

/** The rally point's line while it may go where the cursor is (the owner, 2026-11-26: "The status bar at the bottom
 *  should show the available acctions: "[arrows] Set Rally Point. [enter] Start battle." There's no need to label
 *  every location"). */
export const RALLY_POINT_LINE = "[arrows] Set Rally Point. [enter] Start battle."

/**
 * **The rally point's notice**: the two actions — or, where troops could not stand or get, why not, and
 * nothing more: Enter does nothing there (`placeRallyPoint`). No spot is named.
 */
export function rallyPointLine(spot: Readonly<{ refusal: string | null }>): string {
  return spot.refusal ?? RALLY_POINT_LINE
}

/**
 * The last command's own answer — `state.status` — and, when it said nothing while the armed ghost sits
 * on a tile Enter would refuse, that refusal, naming the tile: quietly while the player is only
 * looking, and in the reducer's own red once they actually try (see docs/system-design/presentation.md), which is an answer of
 * its own. **A command's answer comes first**, so a key refused while a building is
 * armed says why ("Place the Barracks or cancel it first") even with the ghost on rock; the
 * ghost's refusal comes back at the next command that says nothing, since an answer lapses then. While
 * arming's ghost shows (`noSpotFound`), what arming said about why the cursor moved stands instead.
 */
export function commandAnswer(state: BuildState, preview: ArmedPreview | null): StatusMessage {
  if (state.status.text !== "" || preview === null || preview.refusal === null || state.noSpotFound) return state.status
  return status(refusalText(preview.refusal))
}

// ---------------------------------------------------------------------------------------------
// The Controls and hotkeys page
// ---------------------------------------------------------------------------------------------

export const CONTROLS_TITLE = "CONTROLS AND HOTKEYS"

/** One line of the page: the keys (or the click) on the left, what they do on the right — or, with no keys,
 *  a line of a group that has none: how the game reads, in the text's column, wrapped by hand to its width. */
export type ControlsLine = Readonly<{ keys: string; text: string }>
export type ControlsSection = Readonly<{ heading: string; lines: readonly ControlsLine[] }>

/** How wide the keys' column is, space included: the longest keys ("click outside") and a gap. Each
 *  line's text fits the 28 columns left beside it at the 80-column floor, a test holds it to it. */
export const CONTROLS_KEYS_WIDTH = 14

/** The Experiments the Controls page's map lines are written from. */
export type MoveNumbers = Readonly<{ arrowStep: number; shiftStep: number; shiftStepDown: number }>

/** The defaults, for a page asked for without a Build Phase to read. */
export function defaultMoveNumbers(): MoveNumbers {
  return { arrowStep: defaultValue("tapStep"), shiftStep: defaultValue("jumpStep"), shiftStepDown: defaultValue("jumpStepDown") }
}

const tiles = (count: number): string => (count === 1 ? "1 tile" : `${count} tiles`)

/** What the arrows do on the map, in the 28 columns the page leaves: always their step, held or not. */
function arrowsText({ arrowStep }: MoveNumbers): string {
  return `move ${tiles(arrowStep)}; hold repeats`
}

/** What Shift does, set against the arrows: further, or less far — the slow, exact move — across, and up
 *  or down. */
function shiftText({ arrowStep, shiftStep, shiftStepDown }: MoveNumbers): string {
  const steps = shiftStep === shiftStepDown ? tiles(shiftStep) : `${shiftStep} across, ${shiftStepDown} up/down`
  if (shiftStep > arrowStep && shiftStepDown > arrowStep) return `jump ${steps}`
  if (shiftStep < arrowStep && shiftStepDown < arrowStep) return `slow: ${steps}`
  return steps
}

/**
 * **The Controls and hotkeys page, as one table** — every key and click the Build Phase and its Nexus
 * Pulse answer, grouped by where the player is, in the words the rows and the top bar use. Accurate to
 * the adapters (`src/build/keyboard.ts`, `src/build/mouse.ts`); what the arrows and
 * Shift do is the keyboard navigation Experiments as they are now (`MoveNumbers`; their defaults without
 * a state), so the page says what each key does in the build being played. `?` opens it from the game
 * — a shortcut named only here, under ANYWHERE.
 *
 * One group has no keys: THE GROUND, after THE MAP, the one thing on the page that is not a key — that units
 * stand tall, so more fit side by side than one behind another, and a row up or down counts two steps across
 * (the rule every range on the map is drawn by, `src/engine/geometry/range.ts`). It is the page that
 * teaches how to play, so how the ground is counted is said here once.
 */
export function controlsPage(numbers: MoveNumbers = defaultMoveNumbers()): readonly ControlsSection[] {
  return [
    {
      heading: "THE MAP",
      lines: [
        { keys: "arrows", text: arrowsText(numbers) },
        { keys: "shift+arrow", text: shiftText(numbers) },
        { keys: "option+arrow", text: "the same as shift+arrow" },
        { keys: "pgup/pgdn", text: "as shift, up or down" },
        { keys: "home/end", text: "as shift, left or right" },
        { keys: "enter/space", text: "select: the panel's actions" },
        { keys: "b", text: "Build: the build menu" },
        { keys: "n", text: "Nexus powers: the hand" },
        { keys: "g", text: "back to base" },
        { keys: "e", text: "the enemy Nexus" },
        { keys: "s", text: "Start Battle (or p)" },
        { keys: "u", text: "undo: this building, or last" },
        { keys: "z c v f t", text: "a building's actions" },
        { keys: "bksp/delete/x", text: "back; stops at the map" },
        { keys: "esc", text: "back, then the game menu" },
      ],
    },
    {
      // No keys: how the ground is counted, a row as two columns, which every range is drawn by.
      heading: "THE GROUND",
      lines: [
        { keys: "", text: "rows count double: a row up" },
        { keys: "", text: "or down is 2 tiles of range" },
        { keys: "", text: "or movement, so range 6" },
        { keys: "", text: "reaches 3 rows up and down" },
      ],
    },
    {
      heading: "PLACING A BUILDING",
      lines: [
        { keys: "arrows", text: "move the building" },
        { keys: "enter/space", text: "place it" },
        { keys: "esc/x", text: "cancel" },
        { keys: "b", text: "back to the build menu" },
        { keys: "s", text: "wait: place or cancel first" },
      ],
    },
    {
      // The panel's actions and lists, while they hold the keyboard; the cursor is a `<` beside them.
      heading: "THE PANEL",
      lines: [
        { keys: "up/down", text: "choose an action" },
        { keys: "enter/space", text: "take it" },
        { keys: "esc/x", text: "back to the map" },
      ],
    },
    {
      heading: "THE BUILD MENU",
      lines: [
        { keys: "up/down", text: "choose a building" },
        { keys: "enter/space", text: "take it to the map" },
        { keys: "click", text: "choose; again to take it" },
        { keys: "esc/x", text: "back to the map" },
      ],
    },
    {
      // The hand, beside the Nexus box; the cursor is a `>>` pointing the power into it.
      heading: "THE NEXUS POWERS",
      lines: [
        { keys: "up/down", text: "choose a power" },
        { keys: "enter/space", text: "add it; again to close" },
        { keys: "u", text: "undo it, to pick again" },
        { keys: "esc/x", text: "back to the map" },
      ],
    },
    {
      // Start Battle Round makes the cursor the rally point: where the troops head.
      heading: "THE RALLY POINT",
      lines: [
        { keys: "arrows", text: "move the rally point" },
        { keys: "enter/space/s", text: "place it and start the round" },
        { keys: "click", text: "move it; again to place it" },
        { keys: "esc/x", text: "back to the build actions" },
      ],
    },
    {
      heading: "POPUPS",
      lines: [
        { keys: "up/down", text: "choose a row, or scroll" },
        { keys: "enter/space", text: "press the chosen row" },
        { keys: "a row's key", text: "press that row" },
        { keys: "left/right", text: "change a setting" },
        { keys: "esc/x", text: "go back, or close" },
        { keys: "click [x]", text: "close; or click outside" },
      ],
    },
    {
      // The dialog at the bottom of the map, as a round opens with a scene.
      heading: "THE DIALOG",
      lines: [
        { keys: "enter/space", text: "the next line" },
        { keys: "click", text: "the next line, anywhere" },
        { keys: "esc/x", text: "skip the rest" },
      ],
    },
    {
      // Save game's name, typed: every key a file's name can hold types into it.
      heading: "SAVE GAME",
      lines: [
        { keys: "a-z 0-9 - . /", text: "type the save's name" },
        { keys: "space", text: "types -" },
        { keys: "bksp/delete", text: "take a character off" },
        { keys: "enter", text: "save" },
        { keys: "esc", text: "back to the game menu" },
      ],
    },
    {
      heading: "ANY LIST",
      lines: [
        { keys: "up/down", text: "a row; stops at the ends" },
        { keys: "hold up/down", text: "faster, as on the map" },
        { keys: "shift+up/down", text: "the first or last row" },
        { keys: "pgup/home", text: "the first row" },
        { keys: "pgdn/end", text: "the last row" },
      ],
    },
    {
      heading: "THE MOUSE",
      lines: [
        { keys: "click a tile", text: "point at it: the cursor" },
        { keys: "click again", text: "select it, as enter" },
        { keys: "click a row", text: "press it" },
        { keys: "click a [key]", text: "do it at once" },
        { keys: "wheel", text: `move ${WHEEL_TILES} tiles, or scroll` },
        { keys: "right click", text: "go back, like x" },
        { keys: "top bar [esc]", text: "the same as esc" },
        { keys: "click outside", text: "close the popup" },
      ],
    },
    {
      heading: "THE BATTLE ROUND",
      lines: [
        { keys: "space", text: "pause or resume" },
        { keys: "[ and ]", text: "slower, faster" },
        { keys: ". and ,", text: "step a frame, a tick" },
        { keys: "r", text: "replay" },
        { keys: "enter", text: "go on, once it is over" },
        { keys: "n", text: "a new seed, a Skirmish's end" },
        { keys: "arrows", text: "look around the map" },
      ],
    },
    {
      heading: "ANYWHERE",
      lines: [
        { keys: "esc", text: "go back one step" },
        { keys: "x", text: "go back; stops at the map" },
        { keys: "h j k l", text: "the arrows, as in vim" },
        { keys: "H J K L", text: "shift+arrow, the jump" },
        { keys: "q", text: "the game menu" },
        { keys: "d", text: "the Experiments (playtests)" },
        { keys: "?", text: "this page" },
        { keys: "!", text: "a note: this moment, saved" },
        { keys: "ctrl+c", text: "quit at once" },
      ],
    },
  ]
}

/** How many key lines the page has — what Up/Down walk, headings left out. */
export function controlsLineCount(): number {
  return controlsPage().reduce((count, section) => count + section.lines.length, 0)
}
