// **Tuned values** — the settings on the tuned tier, as a table (docs/system-design/ui-patterns.md, "Experiments and
// tuned values"). They are declared with every other setting in `src/build/all-settings.ts`, each with
// who chose it and when; this file is the table pure code with no state to hand reads — the view's
// timings, the reducer's arming rules — and the names an old settings export may still use.
//
// Each tuned value began, or may begin again, as an Experiment: a live row in Settings the owner could
// feel two answers to. Once he settles it, its tier becomes `tuned` and its value the default, so
// Settings shows only what is still being felt and a new Experiment stands out. A setting moved off this
// tier drops out of `TUNING`, so the compiler names every reader that must now read it live
// (`setting(state, name)`).
//
// The settled *choices* are not in the list, because they are no longer choices: the code simply does
// them. Settled at the same time, from the owner's settings export:
//
//   - an exploring click near an edge scrolls further the nearer the edge it lands, in an
//     edge zone `clickZone` deep — "centres every click" and "margin only" are gone;
//   - a click with a building armed scrolls the view as an exploring click does,
//     and a quick double click places where its first click pointed;
//   - a fast move (Shift, Option, PageUp/PageDown, Home/End) drags the view at the margin like any other
//     move and no longer re-centres it;
//   - a building as it finishes is lit by a flash that settles and throws a few sparks —
//     the rainbow and "many" stay as the effect recipes' own palettes, but nothing in the game picks them;
//   - when a Battle Round's last seconds begin, the view slides to centre on the player's Nexus; and the
//     map's border flashes a faint red when that Nexus is hurt.
//
// And settled later, each on its own: the incoming raid is always shown (below), and Vasse speaks in battle
// beside her on the map, in the panel whenever she is out of view (the owner, after the Commander's pull
// request: "it looks cool when they "speak" during battle") — "the feed" and "off" are gone; and when a fight
// stops and the battle goes on, the next Build Phase begins at once (Next round, below).
//
// Pure data: nothing here reads a clock, a file or a flag, so the reducer, the input path and the view
// may all read it.

import type { SettingName, Tuned } from "./all-settings.ts"
import { defaultsOn, namesOn } from "./all-settings.ts"

/** The table's shape — every tuned setting and its value — so a test can hand a function a variation
 *  of it. */
export type Tuning = Tuned

export const TUNING: Tuning = defaultsOn("tuned")

/** The names the settled *choices* had as Experiments (the list at the top of this file): they have no
 *  setting any more, because the code simply does what the owner chose. */
const SETTLED_CHOICES = [
  "placeParticles",
  "placeLight",
  "clickScroll",
  "armedClickScrolls",
  "fastRecentres",
  "endCentre",
  "redAlerts",
  // The incoming raid: the next round's raid is always shown, with what it goes for first (the owner, after
  // the Commander's pull request: "the enemy units should be visible without nexus powers").
  "incoming",
  // Vasse's voice in battle: beside her, the first guess and the owner's choice (round 5).
  "commanderVoice",
  // The ground: rows x2, the owner's choice after playing all four (round 7) — a row counts two columns in every
  // distance and every step (`ROW_DISTANCE`, src/engine/geometry/coords.ts), and a tile is one column wide at every size.
  "ground",
  // What starts the next Build Phase when a fight stops and the battle goes on: at once, the owner's "straight"
  // (2026-11-25: "When the battle ends, it will be nice that it goes directly to build mode"); waiting for Enter and
  // going on after a few seconds are gone (2026-12-20).
  "nextRound",
  // Settled 2026-12-20, when the owner asked to clear the Experiments out, each at the way he had always played it: the
  // Nexus power pick stays optional; the prelude's camera goes to the enemy's new buildings, then back; a wave walks
  // its building's roofs toward where it is going (his idea), never stepping down the nearest way.
  "powerPick",
  "preludeCamera",
  "roofExit",
] as const

/** Tuned values since retired, because the rule they tuned is gone: the held-key ramp's hold step,
 *  fast step and ramp time (2 tiles a repeat, then 4), replaced by counting taps and a hold cadence (the
 *  owner reported the old ramp felt wrong); `holdFirstStep`, a held arrow's step, which is the arrow's
 *  own step now (`tapStep`); and `endWalkMs`, the walk home at a Battle Round's end, gone with Recall (the
 *  survivors regroup in the Build Phase); and the menu's own timings, gone with the menu when the map became the screen
 *  (map-first): `focusArrowMs`, the arrow that flew from a menu row to the map, `pressedFlashMs` and `refusedFlashMs`,
 *  a menu row's flash, and `cursorBlinks`, the cursor's blink when that arrow landed. An old export may still name them
 *  (the first three were Experiments once). */
const RETIRED_TUNING = [
  "holdStep",
  "fastStep",
  "rampMs",
  "holdFirstStep",
  "endWalkMs",
  "focusArrowMs",
  "pressedFlashMs",
  "refusedFlashMs",
  "cursorBlinks",
  // How long a round's result stayed before the next Build Phase began on its own, with Next round on auto: gone
  // with Next round.
  "autoNextRoundMs",
  // The build range, felt as an Experiment (4, 6 or 8) and settled at 8 on 2026-12-20: it is each building's own
  // `constructionRadius` in its army now, with nothing standing in for it.
  "buildRange",
] as const

/** Experiments retired because what they chose became data, or because the rule they tuned is gone: the placeholder Pulse's Raid and Your units,
 *  replaced by PERIMETER's raid and starting squads (`armies/vasse/army.json`); and the Barracks's pace — how
 *  often it trained and how many a round — replaced by the owner's numbers on the Barracks itself, a wave of
 *  troopers a round (`spawns`, `armies/all/army.json`). */
const RETIRED_EXPERIMENTS = [
  "raid",
  "crew",
  "trainEvery",
  "trainPerRound",
  // Acceleration, and the numbers it used: counted taps that sped up and a long hold that went further,
  // removed when the owner played the build without them (2026-10-09: "that was a bad idea").
  "acceleration",
  "doubleTapMs",
  "fastTapMs",
  "tapsToSpeedUp",
  "tapTopStep",
  "holdLongMs",
  "holdLongStep",
  // The popup border's opening flash strength: no popup opens with a flash any more (`POPUP_OPENINGS`), so nothing
  // read it; the flash's length stayed as the rally call's (`rallyFlashMs`).
  "popupFlashPeak",
  // The rally call's flash, and its first name (the Battle Round screen's flash): map-first draws the rally point as
  // the cursor is, with no call to flash (the owner, 2026-12-04).
  "rallyFlashMs",
  "popupFlashMs",
] as const

/**
 * The names the settled Experiments had in a settings export: every tuned setting's — derived from the
 * list, so an Experiment that settles onto the tuned tier is covered as it lands — every settled
 * choice's, and every retired tuned value's. An old export still names them; reading one skips these
 * quietly (`settings-export.ts`), since the value they held is now the code's own (or means nothing any
 * more), rather than reporting them as names it does not know. (A tuned number that never was an
 * Experiment, like `placeSparks`, is here too, harmlessly: no export names it.)
 */
export const SETTLED_EXPERIMENTS: ReadonlySet<string> = new Set<string>([
  ...namesOn("tuned"),
  ...SETTLED_CHOICES,
  ...RETIRED_TUNING,
  ...RETIRED_EXPERIMENTS,
])

/**
 * Settings that changed their name, by the name an old export uses: read as the setting they are now,
 * on whatever tier it stands. The Battle Round screen's pulse became every popup's when the menus
 * were merged; the colour depth was called `capability` until it was named for what it does.
 */
export const RENAMED_SETTINGS: Readonly<Record<string, SettingName>> = {
  battleRoundPulseMs: "popupPulseMs",
  capability: "colors",
}
