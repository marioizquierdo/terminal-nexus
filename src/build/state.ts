// The Build Phase's pure reducer: a command in, the next state out. No terminal, no frame, no
// clock — the same separation `src/title-menu/list.ts` draws for the menu, so every claim about scrolling
// and placement is checkable without a TTY.

import type { Supply } from "../content/supply.ts"
import { supplyOf } from "../content/supply.ts"
import type { LogEntry } from "../log/logger.ts"
import { footprintCentre, footprintExtent, inBounds, tileDistance, tilesOf } from "../engine/geometry/coords.ts"
import type { ContentRegistry } from "../content/index.ts"
import { baseContentId, fittedId, fittingsOf } from "../content/fitted.ts"
import { stepListIndex } from "../terminal/list-keys.ts"
import type { Coord, MapTerrain } from "../engine/geometry/types.ts"
import { TERRAIN } from "../engine/geometry/types.ts"
import type { BattlefieldState } from "../engine/state/types.ts"
import type { BuildingActionCard, BuildingCard, PowerCard, Schedule } from "../armies/types.ts"
import { ORDERS, actionKey, fittingsWith, modeIn, modeSet, setLabel } from "../armies/actions.ts"
import { lasts as effectLasts } from "../armies/effects.ts"
import type { StatusMessage } from "./status.ts"
import { NO_STATUS, status } from "./status.ts"
import type { Camera, Margin, Viewport } from "./camera.ts"
import { centreOn, clampToMap, edgeClickCamera, followCursor, marginForView } from "./camera.ts"
import type { SettingSource, ShownName } from "./all-settings.ts"
import { defaultValue, setting, shownSetting } from "./all-settings.ts"
import type { Experiments } from "./experiments.ts"
import { stepExperiment, defaultExperiments } from "./experiments.ts"
import { TUNING } from "./tuning.ts"
import type { Settings } from "../settings/types.ts"
import { DEFAULT_SETTINGS } from "../settings/types.ts"
import type { GameMenuRow } from "./settings.ts"
import {
  FIRST_EXPERIMENT_ROW,
  FIRST_PULSE_EXPERIMENT_ROW,
  FIRST_SETTING_ROW,
  GAME_MENU_ROWS,
  SETTINGS_EXPORT_ROW,
  SETTINGS_ROWS,
  adjustSetting,
  settingRow,
  pendingRestart,
  restartMessage,
} from "./settings.ts"
import { formatSettingsExport } from "./settings-export.ts"
import type { Territory } from "./territory.ts"
import { anyInside, territoryOf } from "./territory.ts"
import { cardTextFor } from "../content/cards.ts"
import type { ActivitySource } from "./activity.ts"
import {
  ACTIVITY_EXPORT_ROW,
  ACTIVITY_FILTER_ROW,
  activityExportMessage,
  activityExportStatus,
  activityFilter,
  activityFilterStatus,
  activityRowCount,
  shownEntries,
  stepActivityFilter,
} from "./activity.ts"
// A cycle, and a harmless one: help.ts reads this module's helpers only when a hint is asked for, and
// this module reads help.ts's page length only when a command runs — neither at load time.
import { controlsLineCount, rallyPointLine } from "./help.ts"
import type {
  BuildCommand,
  CommanderAbsence,
  BuildMenuItem,
  FieldEntity,
  IncomingEntity,
  MapEdgeStyle,
  NexusPowerOption,
  Popup,
  PlannedPlacement,
  PopupMessage,
  StandingBuilding,
  DialogLine,
} from "./types.ts"
import { PANEL_POPUPS } from "./types.ts"
import { rallyCandidate, capitalised, currentRallyPoint, defaultRallyPoint, enemyNexusTile } from "./rally-point.ts"
import { isBuilding } from "../content/types.ts"

/** Everything about the screen that never changes while it is open. Split from the state proper so
 *  the reducer's signature says plainly which half a command can move. */
export type BuildContext = Readonly<{
  terrain: MapTerrain
  registry: ContentRegistry
  buildMenu: readonly BuildMenuItem[]
  standing: readonly StandingBuilding[]
  /** The Build Phase's starting allotment. Build Phase only *spends* it; the worker economy
   *  (a later milestone) is what eventually earns it. */
  allotment: number
  /**
   * How close to a viewport edge the cursor gets before the camera follows. The design's first
   * number was three tiles, offered as a starting point to retune once someone actually scrolls a
   * battlefield. So the Build Phase takes it as a parameter and puts it on the command line
   * (`--scroll-margin`) — a number the owner can feel the difference between beats a number argued
   * for. **It is a percentage of the view** — of its width for the sides and its height for the top
   * and bottom — rather than a number of tiles. It was an Experiment until the owner settled it;
   * absent, the reducer reads the tuned value
   * (`TUNING.scrollMargin`, `src/build/tuning.ts`).
   */
  scrollMargin?: number
  /**
   * What this round's Nexus Pulse offers: the hand dealt from the army's Nexus power pool as the round opened, War
   * Chest beside it (`dealHand`, `src/armies/deal.ts`), each under its digit. One is kept, or — for now — none. A
   * context with no mission (most that the tests build by hand) offers what it is given, undealt.
   */
  nexusDraft: readonly NexusPowerOption[]
  /** What the hands are dealt from: every Nexus power the level offers. Absent: no hand is ever dealt again. */
  powerPool?: readonly PowerCard[]
  /** What each round's hand deals: the level's own schedule. Absent: the game's default (`DEFAULT_SCHEDULE`). */
  powerSchedule?: Schedule
  /**
   * The Nexus powers kept so far this mission, in the order kept — this Build Phase's pick among them once it is
   * made. What each does lasts the rest of the mission: it is already in this context (the menu, the content, what
   * arrives), applied by the shell when the pick was made (`MissionPlay.keep`, `src/cli/pulse-run.ts`). Absent: none.
   */
  kept?: readonly PowerCard[]
  /** The round each of `kept` was kept in, in the same order, for the Nexus box's list of rounds. Absent: unnumbered. */
  keptRounds?: readonly number[]
  /** The building cards a Nexus power can add, and those the level offers: what keeping a power that names a
   *  building reads (Aid Station Permit, Drill Schedule). Absent: none. */
  buildingCards?: readonly BuildingCard[]
  /** The units a power kept this Build Phase calls up (Reserve Callup): set down beside the Nexus as this
   *  round's Battle Round starts, with its squads, and gone from the next round's context. Absent: none. */
  callups?: readonly Readonly<{ unit: string; count: number }>[]
  /**
   * The map's own border style — a "map-defined border" ("defining custom borders
   * could accentuate the location"), drawn wherever the map rectangle reaches the map's edge; the
   * owner chose it over one style for every map. Presentation only, and a name rather
   * than glyphs: the view owns what each style looks like (`src/view/edge.ts`). Absent: the solid bar.
   */
  edgeStyle?: MapEdgeStyle
  /** The player's settings the screen opens with — saved ones, or a command line's. The Settings
   *  popup changes them in `BuildState.settings`; saving is the live loop's (`src/cli/build-phase.ts`). */
  settings?: Settings
  /** Experiments to open with instead of this build's defaults — an imported export
   *  (`settings-export.ts`), so an agent can start from exactly what the owner had. */
  experiments?: Partial<Experiments>
  /** The commit this build is, when the adapter knows it: the first line of an export names it. */
  buildId?: string
  /**
   * Which round of a mission this Build Phase build actions, and how many the mission has: the Battle
   * Round screen's number and the info panel's "round 2 of 3". Absent: round 1 of a Build Phase with no
   * mission — every context the tests build by hand.
   */
  round?: Readonly<{
    number: number
    of: number
  }>
  /** The battle in one line — "Edda Vasse against Dob Hunter on The Crossing." — said on bare ground's card after the
   *  round (the owner, 2026-12-19: "perhaps a small brief of the mission saying they are fighting versus the other
   *  player"). Not the brief, which is everything a player reads before a round. Absent: nothing said. */
  battleLine?: string
  /**
   * What the mode playing this round keeps between its rounds — a Skirmish's setup and the battle in
   * play — handed back to the shell untouched, as `carried` is: the reducer and the view never read it, so nothing
   * below the mode knows which mode it serves. Absent: a story mission, whose rounds need nothing more.
   */
  mode?: unknown
  /**
   * The resolved state the last round left, after the regroup — what the next Pulse starts from, handed back
   * to the shell untouched (the reducer never reads it). `null` or absent for a first round.
   */
  carried?: BattlefieldState | null
  /** What else is on the map: survivors of both sides, and a scripted side's buildings. */
  field?: readonly FieldEntity[]
  /** The Commanders sitting this round out, and when each is back — handed on to the next round by the
   *  shell, and read by the Battle Round screen to say so. Absent: nobody is missing. */
  absent?: readonly CommanderAbsence[]
  /** The Commanders the Nexus Pulse brought back as this round opened, beside their side's Nexus: what the
   *  Commander panel says of the round she is restored. Absent: nobody came back. */
  restored?: readonly Readonly<{ player: "A" | "B"; contentId: string }>[]
  /**
   * The player's Commander as the Commander panel shows her (`src/view/commander-panel.ts`): her unit, her name and
   * her portrait, from the story the level belongs to. What she has and where she is, the panel reads from the
   * rest of the context (the field, the absences, the round's arrivals). Absent: a level with no Commander.
   */
  commander?: Readonly<{ contentId: string; name: string; portrait: readonly string[] }>
  /** What the next round's triggers will bring, and where: always drawn, see-through, where it arrives
   *  (the incoming raid). */
  incoming?: readonly IncomingEntity[]
  /** The notice's first answer when this Build Phase opens — how the last round ended. */
  openingStatus?: StatusMessage
  /**
   * **The round's scene**: the lines the dialog shows as this Build Phase opens, in order — the mission's
   * `say`s for the round, and the game's own line the round a Commander is restored — each resolved on this
   * round's map (`src/cli/pulse-run.ts`). Absent or empty: the round opens straight onto the menu. A session
   * that does not play scenes (one a test builds) never passes one on (`withoutScene`).
   */
  scene?: readonly DialogLine[]
  /**
   * A mission's text for round *n*, keyed by its number ("story missions may inject pulse-n text here", the owner).
   * The Battle Round confirmation that said it is gone (the rally point starts the round); nothing on screen reads it
   * now, and nothing supplies one.
   */
  roundText?: Readonly<Record<number, string>>
  /** Where the adapter puts an export besides the screen, said in the export popup — "Copied to the
   *  clipboard and saved to ...". Absent: the popup says nothing about a copy. */
  exportDestination?: string
  /**
   * **What Save game offers to write this round as**: the file it was loaded from or last saved to, or a new name — set
   * by a mode that can be saved (a Skirmish). Absent: nothing to save, and the game menu's Save game row is dimmed.
   */
  saveName?: string
  /**
   * **Spectating** (docs/system-design/ui-patterns.md, "Spectating"): nobody plans this round at the screen — both
   * sides are scripts — so the card offers only Start next round: no Nexus powers, no credits, no buildings, and
   * Start begins the round at once; the cursor still looks around the map. Absent: a player plans it.
   */
  spectating?: boolean
  /**
   * **A battle that is over**, opened to be read and watched: the words that refuse its next round ("the battle is
   * over: there is no next round"). Start is dimmed and refused with them, as the `skirmish` command refuses.
   * Absent: a round is there to play.
   */
  battleOver?: string
  /** Where a note goes, said in the note popup ("Saved in ~/.terminal-nexus/notes/."). Absent: the popup says nothing. */
  noteDestination?: string
  /** Where the adapter writes a save, said in the Save game popup — "Saved under ~/.terminal-nexus/saves/ unless the
   *  name has a folder." Absent: the adapter cannot write one (the browser page), and Save game is dimmed. */
  saveDestination?: string
  /**
   * The log the Activity logs window shows — read-only, and read by
   * the reducer for that window alone: the newest sequence number when it opens, and how many rows it
   * lists (`src/build/activity.ts`). The source never changes while the screen is open; what it holds
   * grows, which is why the window freezes its list when it opens. Absent: the window lists nothing.
   */
  activity?: ActivitySource
  /** Where the adapter puts an Activity logs export, said in the message that confirms it — "Copied to
   *  the clipboard and saved to ...". Absent: the message says nothing was copied. */
  activityExportDestination?: string
  /**
   * **The default rally point**, with its name in the player's words: where the troops go when the player places none.
   * Absent: the enemy's Nexus on the map, or else the nearest enemy (`defaultRallyPoint`, `rally-point.ts`).
   */
  rallyDefault?: Readonly<{ tile: Coord; name: string }>
  /** The rally point placed last round, which this round's opens with (`BuildState.rallyPoint`). Absent: the default. */
  placedRallyPoint?: Coord | null
}>

/** A popup under the open one, and the row of it to come back to (`BuildState.popupUnder`). */
export type PopupLevel = Readonly<{ popup: Popup; highlight: number }>

export type BuildState = Readonly<{
  cursor: Coord
  camera: Camera
  viewport: Viewport
  /** Index into `build menu` of the building **armed** — picked and waiting to be placed, its ghost at the cursor — or
   *  `null` for nothing armed. */
  armed: number | null
  /** **The build menu's remembered row**: the building armed last, which the list in the info panel opens on (the owner,
   *  2026-12-18: "it should be in the one you build last"), 0 until one is. */
  buildRow: number
  /**
   * Arming found no spot for the building within range of the cursor (`TUNING.armSearchTiles`), so the
   * cursor stepped one tile right and one down and the preview is drawn as the building itself rather
   * than the refusal's block of `x` — until the player moves the
   * cursor or tries to place, after which the refusal is drawn as usual. Pure: set by arming, cleared
   * by the next move, click or placement.
   */
  noSpotFound: boolean
  /**
   * The last placement that was tried and refused, with a sequence number and no clock: the live loop flashes the cursor there for a moment from when it first sees a new `seq`
   * (for `TUNING.refusedCursorMs`). Counts up across a restart.
   */
  refusedTry: Readonly<{ seq: number; tile: Coord }> | null
  /** The popup drawn over the battlefield and holding the keyboard and mouse, or `null`: the Nexus powers,
   *  the Battle Round confirmation (`s` — "the one action that must not fire by accident", from
   *  docs/system-design/input.md), the game menu, Settings, the export, or a message. Never opened by anything but the player —
   *  a message only as the answer to something the player did (closing Settings with a change that
   *  needs a restart) — **except the dialog**, which a round that opens with a scene opens itself
   *  (`dialog`). */
  popup: Popup | null
  /** The open popup's highlight, an index into its list (`popupRowCount`), set whenever one opens: the
   *  Nexus Pulse popup's pending powers, the game menu's rows, Settings' rows (`SETTINGS_ROWS`), the export's
   *  lines, the Controls page's key lines, the Activity logs window's filter, export and entries. */
  popupHighlight: number
  /** The popups under the open one, nearest last, each with the row to come back to — the row that
   *  opened the popup above it: what Esc goes back to, one at a time (the game menu under Settings or
   *  Controls opened from it, Settings under the export, the game menu's Restart under the message that
   *  a restart is needed). Empty: Esc closes the popup. `pushPopup`, `popPopup`, `closePopups`. */
  popupUnder: readonly PopupLevel[]
  /** What the message popup says while `popup` is `"message"`, and `null` otherwise:
   *  a title and text, nothing to choose. */
  message: PopupMessage | null
  /**
   * **The dialog's own memory** while the round's scene plays (`BuildContext.scene`): the line on screen,
   * and the cursor and camera the round put there before the first line took the camera away — given back
   * when the dialog closes, so the Build Phase after it is exactly the one the round opened. `null` with no
   * scene playing. The dialog shows while `popup` is `"dialog"`; a popup the player opens over it (the game
   * menu) goes back to it.
   */
  dialog: Readonly<{ line: number; cursor: Coord; camera: Camera }> | null
  planned: readonly PlannedPlacement[]
  /** The player's buildings, by anchor (`x,y`), that hold their wave this round: a building's action, Hold
   *  production (the owner, 2026-10-16: "Pause production, that stops producing units for the next round"). The
   *  round's Battle Round opens them with every wave already sent; the next Build Phase starts with none held. */
  held: readonly string[]
  /**
   * The upgrades bought and the modes switched this Build Phase, in the order taken: each a building of the player's,
   * by anchor (`x,y`), and the action by its card's id. Each spends its price at once (`spent`) and can be undone until
   * the Battle Round starts, as a placed building can — an upgrade by its own key again, a mode by switching back —
   * and a building removed takes its own with it. The Battle Round starts each building on the content they make it
   * (`fittedContentOf`), which the regroup and every round after carry; the next Build Phase starts with none taken.
   */
  fitted: readonly Readonly<{ anchor: string; action: string }>[]
  /** The last command's answer, which the notice shows: what just happened, or why it did not.
   *  It lapses at the next command that says nothing (`lapseStatus`); a refused placement names its
   *  tile (`status.tile`). */
  status: StatusMessage
  nextOrdinal: number
  /** Index into `context.nexusDraft`, or `null` before a pick — or with none made at all: **for now a dealt
   *  power may be left unpicked** (the owner, round 5: "Nexus Powers should be optional for now, it's easier
   *  for testing if I can just start a round"). The round then starts without it, nothing is taken, and the
   *  next Build Phase deals as every one does (docs/game-design/commander-armies.md). */
  nexusPick: number | null
  /** Added to `context.allotment` by whichever option `nexusPick` names. Kept separately rather than
   *  folded into a mutated allotment, for the same reason `spent` is summed rather than tracked: one
   *  stored total is one number that can drift from what actually produced it. */
  bonusAllotment: number
  /** The Build Phase is done: the build actions are frozen and every state-changing command is refused from here
   *  on. With a Pulse to start (`BuildSession`'s `startPulse`) the Battle Round plays from this moment. */
  committed: boolean
  /** Which Pulse of the mission this Build Phase is planning — "Battle Round 1" — from the context's
   *  round (the mission's loop counts it up), 1 without one. */
  roundNumber: number
  /**
   * The Experiments (every setting on the experiment tier, `src/build/all-settings.ts`). State
   * rather than context because they change while the screen is open; the input path reads keyboard
   * navigation's, the view the popup pulse, and the mission loop the next-round and incoming-raid
   * choices — each through `setting(state, name)` where it may move between tiers. Survive a restart; not saved
   * anywhere else.
   */
  experiments: Experiments
  /**
   * The player's own settings — background, colour depth, symbols, reduced motion — as the Settings
   * popup last left them. The reducer only records them; the live loop draws with them and saves them
   * whenever they change (settings players may adjust, beside the experiments).
   */
  settings: Settings
  /** Where the cursor started — where a restart puts it back. */
  startCursor: Coord
  /** The flags this Build Phase started with: an experiment that applies only after a restart is
   *  pending while its value differs from its value here (`pendingRestart`). */
  startExperiments: Experiments
  /** The names of the pending restart settings the message popup last announced, so closing Settings
   *  again without changing them does not say it again — the player may keep playing and restart
   *  later. Empty after a restart. */
  restartWarned: readonly string[]
  /** The Activity logs window's filter, an index into `ACTIVITY_FILTERS`. Kept while the
   *  window is closed, and across a restart, so a playtester who picked one finds it again; 0 — the
   *  filter an agent put first for the pull request that asks — until then. */
  activityFilter: number
  /**
   * What the Activity logs window lists: a copy of the log's entries taken when the window opened
   * (`BuildContext.activity`). A copy, not a cut-off: the log keeps a bounded memory, so once it is full
   * every key pressed in the window would drop its oldest entry from under the list. Everything logged
   * after the copy waits until the window opens again, so the list holds still while it is read. The
   * entries are shared, never cloned, so carrying them costs one array.
   */
  activityFrozen: readonly LogEntry[]
  /** How many times the Activity logs have been exported, counting up across a restart: the session
   *  hands the text to the shell each time it goes up — a side effect the reducer only records, the way
   *  `ack` records a flash. */
  activityExports: number
  /** The save's name as typed in the Save game popup, from `BuildContext.saveName` when it opens. */
  saveField: string
  /** How many times Save game has been asked to write, counting up: the session hands the round, the build actions and the name
   *  to the shell each time it goes up, as it does an export (`activityExports`). */
  saveRequests: number
  /** Whether a Battle Round has been played since the screen opened, so the game menu's Watch last battle has one to
   *  play: set by the session as each round opens. */
  canReplay: boolean
  /** How many times Watch last battle has been asked for, counting up: the session plays the last Battle Round again
   *  each time it goes up, as it writes a save (`saveRequests`). */
  replayRequests: number
  /** The note's line as typed so far (the note popup, `!`). */
  noteField: string
  /** How many times a note has been asked to be saved, counting up: the session hands the moment to the shell each
   *  time it goes up, as it does a save (`saveRequests`). */
  noteRequests: number
  /** **The rally point** the player placed, or `null` for the round's default (`defaultRallyPoint`): where Start
   *  Battle puts the cursor, and what starting the round hands the Battle Round. */
  rallyPoint: Coord | null
  /** While the cursor is the rally point (the `rally-point` popup): where the cursor and the camera were when Start
   *  Battle was pressed, given back by Esc, as the dialog gives back the round's. */
  rallyPointFrom: Readonly<{ cursor: Coord; camera: Camera }> | null
}>

/**
 * The tile the cursor opens on when nothing has been pointed at yet: the player's Nexus — its
 * centre tile, the way the cursor points at every building (the owner: "or on
 * top of the nexus by default"). Found by the Nexus flag on its content definition, never by an id;
 * `null` for a map with no Nexus standing on it.
 */
export function nexusTile(context: Pick<BuildContext, "registry" | "standing">): Coord | null {
  const nexus = context.standing.find((building) => context.registry.get(building.contentId).nexus === true)
  if (nexus === undefined) return null
  const centre = footprintCentre(context.registry.get(nexus.contentId).footprint)
  return { x: nexus.anchor.x + centre.x, y: nexus.anchor.y + centre.y }
}

/**
 * What the build actions have cost so far, summed from the build actions itself rather than tracked beside it. Two
 * numbers that have to agree are one number too many: a stored total drifts the first time a code
 * path removes a placement and forgets to refund, and that is exactly the bug a Build Phase would
 * hide until someone counted.
 */
export function spent(context: BuildContext, state: BuildState): number {
  return state.planned.reduce((total, placement) => total + costOf(context, placement.contentId), 0) + fittedCost(context, state)
}

/** What is left to spend. Never negative, because nothing can be placed that costs more than this. */
export function remaining(context: BuildContext, state: BuildState): number {
  return context.allotment + state.bonusAllotment - spent(context, state)
}

/** The scroll margin in force, in tiles along each axis: a percentage of the view — the
 *  context's (`--scroll-margin`), or the owner's tuned one. */
function marginOf(context: BuildContext, viewport: Viewport): Margin {
  return marginForView(context.scrollMargin ?? TUNING.scrollMargin, viewport)
}

/**
 * A fresh Build Phase. `experiments` carries a restart's over; otherwise they are this build's
 * defaults, under whatever the context imports (`defaultExperiments`, `BuildContext.experiments`).
 */
export function createBuildState(
  context: BuildContext,
  cursor: Coord,
  viewport: Viewport,
  experiments: Experiments = { ...defaultExperiments(), ...context.experiments },
  settings: Settings = context.settings ?? DEFAULT_SETTINGS,
): BuildState {
  // Map-first: the Build Phase opens with the cursor where it is given — and, given on the player's Nexus (the game's
  // own start, `STARTER_START_CURSOR`), on the open ground beside it, so the card opens on something to build on.
  const onNexus = nexusUnder(context, [], cursor)
  const start = clampToMap(onNexus ? openGroundNear(context, [], cursor) : cursor, context.terrain)
  const opened: BuildState = {
    cursor: start,
    camera: followCursor({ x: 0, y: 0 }, start, viewport, context.terrain, marginOf(context, viewport)),
    viewport,
    armed: null,
    buildRow: 0,
    noSpotFound: false,
    refusedTry: null,
    popup: null,
    popupHighlight: 0,
    popupUnder: [],
    message: null,
    dialog: null,
    planned: [],
    held: [],
    fitted: [],
    status: context.openingStatus ?? NO_STATUS,
    nextOrdinal: 1,
    nexusPick: null,
    bonusAllotment: 0,
    committed: false,
    roundNumber: context.round?.number ?? 1,
    experiments,
    settings,
    startCursor: cursor,
    startExperiments: experiments,
    restartWarned: [],
    activityFilter: 0,
    activityFrozen: [],
    activityExports: 0,
    saveField: context.saveName ?? "",
    saveRequests: 0,
    canReplay: false,
    replayRequests: 0,
    noteField: "",
    noteRequests: 0,
    rallyPoint: context.placedRallyPoint ?? null,
    rallyPointFrom: null,
  }
  // A round that opens with a scene opens on the dialog: a popup the player does not open.
  return (context.scene ?? []).length > 0 ? openDialog(context, opened) : opened
}

/** `context` without its scene: what a session that does not play scenes hands the reducer, so its rounds
 *  open on the menu (`BuildSession`'s `scenes`). */
export function withoutScene(context: BuildContext): BuildContext {
  if (context.scene === undefined) return context
  const { scene: _scene, ...rest } = context
  return rest
}

// --- The dialog ------------------------------------------------------------------------------------
//
// **The dialog** (a named pattern): a round's scene, a line at a time, in a popup docked at the bottom of
// the map. It opens by itself as the round opens — the one popup the player does not open — and holds the
// keyboard and the mouse like any popup: Enter, Space or a click shows the next line, Esc, `x` or a right
// click skip the rest. Each line takes the camera to what it looks at (the Pulse's own `look-at`); the map
// cursor is hidden, as under every popup. After the last line, or a skip, the round's cursor and camera
// come back and the Build Phase is exactly the one the round opened. The highlight around a line's focus
// and the words are the view's (`src/view/build-dialog.ts`); the clock that breathes it is the live loop's.

/** The tile the camera centres on and the cursor goes to: the Pulse's `look-at`, and each dialog line's. */
function lookAt(context: BuildContext, state: BuildState, tile: Coord): BuildState {
  return withCursor(context, state, tile, (_camera, cursor) => centreOn(cursor, state.viewport, context.terrain))
}

/** Line `line` of the scene on screen: the camera on what it looks at, or where it was for a line that
 *  looks at nothing. */
function showLine(context: BuildContext, state: BuildState, line: number): BuildState {
  if (state.dialog === null) return state
  const focus = context.scene?.[line]?.focus ?? null
  const shown: BuildState = { ...state, dialog: { ...state.dialog, line } }
  return focus === null ? shown : lookAt(context, shown, focus.tile)
}

/** The dialog opens on the scene's first line, remembering the cursor and camera to give back. */
function openDialog(context: BuildContext, state: BuildState): BuildState {
  const dialog = { line: 0, cursor: state.cursor, camera: state.camera }
  return showLine(context, { ...state, popup: "dialog", popupHighlight: 0, popupUnder: [], message: null, dialog }, 0)
}

/** The dialog gone, the round's own cursor and camera back — whatever closed it. */
function closeDialog(state: BuildState): BuildState {
  const { dialog } = state
  if (dialog === null) return state
  return { ...state, cursor: dialog.cursor, camera: dialog.camera, dialog: null }
}

/** Enter, Space or a click with the dialog open: the next line, or — after the last — the dialog closed. */
function nextLine(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== "dialog" || state.dialog === null) return state
  const next = state.dialog.line + 1
  if (next >= (context.scene ?? []).length) return closePopups(state)
  return showLine(context, state, next)
}

/**
 * Why a command that edits the build actions (arm, place, remove, undo) — or opens the Battle Round screen — is
 * refused right now, or `null` when none of these apply. Checked in priority order — most-final first,
 * exactly the way `legalityAt` checks affordability before a tile: a player told to answer the
 * confirmation when the real reason is "already committed" would be sent to fix the wrong thing. So
 * `armedPreview` draws no ghost behind a popup or the commit question.
 *
 * **A Nexus power still waiting to be picked is not one of these**, the commit included: for now a dealt
 * power may be left unpicked (the owner, round 5: "Nexus Powers should be optional for now"), so the menu's
 * "(1)" and the Battle Round screen say it is waiting, and nothing refuses for it.
 */
function editLock(state: BuildState): StatusMessage | null {
  if (state.committed) return status("The build actions are locked in.", "warning")
  if (state.popup !== null) return status("Close the popup first: [esc].", "warning")
  return null
}

/** Whether a building is armed on an editable build actions: its ghost at the cursor, its card in the panel, Select places it. */
export function isPlacing(state: Pick<BuildState, "committed" | "armed">): boolean {
  return !state.committed && state.armed !== null
}

/** The Nexus powers as the popup shows them: the hand still waiting for a pick (a few dealt, one to keep), and
 *  what is active — every power kept this mission that lasts, and this Build Phase's pick once made. */
export type NexusPowers = Readonly<{
  pending: readonly Readonly<{ index: number; option: NexusPowerOption }>[]
  active: readonly Readonly<{ name: string; description: string }>[]
}>

/** Whether what a power does lasts once kept — everything but credits and called-up units, spent where they are
 *  given: the credits on the build actions, the units set down as the round starts, to stay as units like any other. */
export const lasts = (card: PowerCard): boolean => effectLasts(card.effect)

export function nexusPowers(context: BuildContext, state: BuildState): NexusPowers {
  // What the shell has kept this mission (this Build Phase's pick among it, once made), lasting: a War Chest or a
  // Reserve Callup kept in an earlier round is spent, not active. An upgrade kept is listed in its power's place
  // (Drill Schedule II, not Drill Schedule beside it): what both do still adds up.
  const all = context.kept ?? []
  const kept = all.filter(lasts).filter((card) => !all.some((other) => other.upgrades === card.id))
  if (state.nexusPick === null) {
    return { pending: context.nexusDraft.map((option, index) => ({ index, option })), active: kept }
  }
  const picked = context.nexusDraft[state.nexusPick]
  // A pick the shell has not kept (a context with no mission), or this round's War Chest or Reserve Callup, shows
  // as well.
  const shown = picked === undefined || (lasts(picked.card) && kept.some((card) => card === picked.card)) ? [] : [picked]
  return { pending: [], active: [...kept, ...shown] }
}

/** How many picks are waiting — the "(1)" on the menu entry. A draft is one pick however many
 *  options it deals. */
export function pendingPicks(context: BuildContext, state: BuildState): number {
  return state.nexusPick === null && context.nexusDraft.length > 0 ? 1 : 0
}

/**
 * The cursor points at a building's **centre tile**, not its anchor — the same convention the
 * sandbox's start already uses for a placement symbol (`footprintCentre`, `src/engine/geometry/coords.ts`).
 * A 3x2 barracks under the cursor therefore straddles the cursor the way it looks like it does,
 * rather than hanging south-east of it.
 */
export function anchorForCursor(cursor: Coord, footprint: readonly Coord[]): Coord {
  const centre = footprintCentre(footprint)
  return { x: cursor.x - centre.x, y: cursor.y - centre.y }
}

function sameTile(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y
}

/**
 * Why a placement is refused, in a form a caller can lay out rather than only print. `reason` is
 * the sentence; `tile` is the one the reason is about, when it is about a tile, so "there is rock
 * here" can point at *which* here — the difference between a screen that says why and one that only
 * says no.
 */
export type Legality =
  | Readonly<{ ok: true }>
  | Readonly<{ ok: false; reason: string; tile?: Coord }>

export type Refusal = Readonly<{ reason: string; tile?: Coord }>

/**
 * The one sentence a refused placement is reported in — the reducer's own status after a refused
 * Enter, and the notice's live reading of the armed preview, word for word. Names the tile when
 * the reason is about one (the rule in docs/system-design/presentation.md: the player can fix it rather than guess).
 */
export function refusalText(refusal: Refusal): string {
  // Outside the build range, the answer is beside the cursor and short (the owner, 2026-12-20: "The in-line red message
  // 'Can't build here' should show when trying to place the ghost building (xxx) outside of bounds").
  if (refusal.reason === OUTSIDE_RANGE) return OUTSIDE_BASE
  return refusal.tile === undefined
    ? `Cannot build here: ${refusal.reason}.`
    : `Cannot build here: ${refusal.reason} at ${refusal.tile.x},${refusal.tile.y}.`
}

/** Every tile build actions already claims, planned and standing alike, keyed `x,y`. Rebuilt per check
 *  rather than cached: a Build Phase's build actions are a handful of buildings, and a stale cache is a bug that
 *  costs more than the scan ever could. */
function claimedTiles(
  context: BuildContext,
  planned: readonly PlannedPlacement[],
): Map<string, string> {
  const claimed = new Map<string, string>()
  // Every building on the map, a scripted side's included: it blocks a placement like the player's own. A unit, the
  // player's or the enemy's, walks out from under a new building as the Pulse starts (`makeRoom`, `src/between-rounds/make-room.ts`),
  // so it claims nothing here.
  for (const { contentId, anchor } of buildingsOn(context, planned)) {
    for (const tile of tilesOf(anchor, context.registry.get(contentId).footprint)) claimed.set(`${tile.x},${tile.y}`, contentId)
  }
  return claimed
}

/** The short, plain name a message uses for a content id — "barracks", not
 *  "building.citizen.barracks". */
export function shortName(context: BuildContext, contentId: string): string {
  return context.registry.get(contentId).short
}

/** The menu's row for a content id, or `undefined` for content the menu does not sell (the standing
 *  buildings). The one build menu lookup by content. */
export function buildMenuItem(context: Pick<BuildContext, "buildMenu">, contentId: string): BuildMenuItem | undefined {
  return context.buildMenu.find((row) => row.contentId === baseContentId(contentId))
}

/** A building's name as the menu writes it ("Barracks"), for a sentence that starts with it; for anything
 *  the menu does not sell, its card's title ("Citizen Nexus"), or its short name when it has no card. */
export function displayName(context: BuildContext, contentId: string): string {
  return buildMenuItem(context, contentId)?.label ?? cardTextFor(contentId)?.title ?? shortName(context, contentId)
}

/**
 * **The tech tree's lock**: the buildings a menu row still needs standing for the player before it can be built,
 * none when it can. What stands is what stood as the Build Phase opened — a building planned this round unlocks
 * what it leads to next round, once it stands — so a row is locked or open for the whole phase.
 */
export function missingFor(context: Pick<BuildContext, "standing">, item: BuildMenuItem): string[] {
  const standing = new Set(context.standing.map((building) => baseContentId(building.contentId)))
  return (item.needs ?? []).filter((contentId) => !standing.has(contentId))
}

/** What a locked row needs, in words: "a Barracks standing", "a Barracks and a Hatchery standing". */
export function needsText(context: BuildContext, missing: readonly string[]): string {
  const names = missing.map((contentId) => `a ${displayName(context, contentId)}`)
  const listed = names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
  return `${listed} standing`
}

/**
 * **The army's supply** as the round will start (`src/content/supply.ts`): the places taken by the player's units that
 * stand on the field and arrive as the round starts, and what the player's buildings give — standing and planned,
 * since a planned Supply Depot stands when the Battle Round begins. `cap` is `null` when no building gives any.
 */
export function buildSupply(context: BuildContext, state: Pick<BuildState, "planned">): Supply {
  const ours = [
    ...(context.field ?? []).filter((entity) => entity.player === "A"),
    ...(context.incoming ?? []).filter((entity) => entity.player === "A" && entity.tick === 0),
    ...context.standing,
    ...state.planned,
  ]
  return supplyOf(ours.map((entity) => context.registry.get(entity.contentId)))
}

/** A building's place, as the held list keys it: `x,y` of its anchor. */
export const anchorKey = (anchor: Coord): string => `${anchor.x},${anchor.y}`

/**
 * One thing a building lets the player do, under its own key: what the card lists for a building of the
 * player's (the owner, 2026-10-16: "When a building is selected ... it should show the available actions, with
 * hotkeys as usual"; 2026-10-22: "in that panel you can see a button to add a new feature to the building"). Its
 * card's own action (`BuildingActionCard`), as its row says it now: its label, and at its right end its price, `on`
 * for the mode in force, or `undo` for an upgrade bought this Build Phase — with why taking it now is refused, when it
 * is (its row is drawn dim).
 */
export type BuildingAction = Readonly<{
  action: BuildingActionCard
  hotkey: string
  label: string
  value?: string
  refusal?: string
}>

/** A building's actions as its card lists them, by its content id — what it carries or not: its base's. */
export function actionsOf(context: Pick<BuildContext, "buildMenu">, contentId: string): readonly BuildingActionCard[] {
  return buildMenuItem(context, baseContentId(contentId))?.actions ?? []
}

/** The building of the player's, standing or planned, whose anchor is `key` (`anchorKey`). */
function buildingAnchoredAt(context: BuildContext, planned: readonly PlannedPlacement[], key: string): Readonly<{ contentId: string; anchor: Coord }> | undefined {
  return [...planned, ...context.standing].find((building) => anchorKey(building.anchor) === key)
}

/** What a building carries as this Build Phase leaves it: what it carried as the phase opened (its content id), with
 *  every upgrade and mode taken on it since, in its card's order (`fittingsWith`). */
function fittingsNow(context: BuildContext, state: Pick<BuildState, "fitted">, building: Readonly<{ contentId: string; anchor: Coord }>): string[] {
  const actions = actionsOf(context, building.contentId)
  const key = anchorKey(building.anchor)
  let fittings = fittingsOf(building.contentId)
  for (const taken of state.fitted) {
    const action = taken.anchor === key ? actions.find((each) => each.id === taken.action) : undefined
    if (action !== undefined) fittings = fittingsWith(actions, fittings, action)
  }
  return fittings
}

/**
 * **The content id a building of the player's starts the Battle Round with**: its base's, carrying every upgrade it has
 * and the mode it is in once this Build Phase's are taken (`fittedId`, `src/content/fitted.ts`) — its own id for one
 * that carries nothing, so build actions that takes no action starts every building exactly as before.
 */
export function fittedContentOf(context: BuildContext, state: Pick<BuildState, "fitted">, building: Readonly<{ contentId: string; anchor: Coord }>): string {
  return fittedId(baseContentId(building.contentId), fittingsNow(context, state, building))
}

/** Every building of the player's whose content this Build Phase changes — an upgrade bought on it, its mode switched
 *  — and the content id it starts the Battle Round with: what the opening gives it (`refits`, `src/between-rounds/opening.ts`). */
export function refitsOf(context: BuildContext, state: Pick<BuildState, "fitted" | "planned">): Readonly<{ anchor: Coord; contentId: string }>[] {
  const keys = new Set(state.fitted.map((taken) => taken.anchor))
  return [...context.standing, ...state.planned].flatMap((building) => {
    if (!keys.has(anchorKey(building.anchor))) return []
    const contentId = fittedContentOf(context, state, building)
    return contentId === building.contentId ? [] : [{ anchor: building.anchor, contentId }]
  })
}

/** What the upgrades bought and the modes switched this Build Phase cost, together. */
function fittedCost(context: BuildContext, state: Pick<BuildState, "fitted" | "planned">): number {
  return state.fitted.reduce((total, taken) => {
    const building = buildingAnchoredAt(context, state.planned, taken.anchor)
    const action = building === undefined ? undefined : actionsOf(context, building.contentId).find((each) => each.id === taken.action)
    return total + (action?.cost ?? 0)
  }, 0)
}

/** Why `action` cannot be taken on a building carrying `fittings` now, or `null`: an upgrade it needs not yet taken, a
 *  building it needs not standing as the Build Phase opened, or its price past what is left. */
function actionRefusal(context: BuildContext, state: BuildState, actions: readonly BuildingActionCard[], fittings: readonly string[], action: BuildingActionCard): string | null {
  const needed = (action.requires?.actions ?? []).filter((id) => !fittings.includes(id))
  if (needed.length > 0) return `${action.label} needs ${needed.map((id) => actions.find((each) => each.id === id)?.label ?? id).join(" and ")} first.`
  const cards = context.buildingCards ?? []
  const missing = (action.requires?.buildings ?? []).flatMap((id) => cards.find((card) => card.id === id)?.contentId ?? []).filter(
    (building) => !context.standing.some((standing) => baseContentId(standing.contentId) === building),
  )
  if (missing.length > 0) return `${action.label} needs ${needsText(context, missing)}.`
  const left = remaining(context, state)
  const cost = action.cost ?? 0
  return cost > left ? `${action.label} costs ${cost}, ${left} left.` : null
}

/**
 * **The actions a building of the player's offers now**, each under its key, in its card's order: an order given or
 * not (Hold production, or Resume once held); each upgrade it does not yet carry for good — bought this Build Phase,
 * it says `undo` — and each of its modes, the one in force saying `on`. An upgrade bought in an earlier round is not
 * offered again: its card says it carries it. None for a building whose card lists none.
 */
export function buildingActions(context: BuildContext, state: BuildState, building: Readonly<{ contentId: string; anchor: Coord }>): BuildingAction[] {
  const actions = actionsOf(context, building.contentId)
  const key = anchorKey(building.anchor)
  const carried = fittingsOf(building.contentId)
  const now = fittingsNow(context, state, building)
  const rows: BuildingAction[] = []
  for (const action of actions) {
    const hotkey = actionKey(actions, action)
    if (hotkey === undefined) continue
    if (action.kind === "order") {
      const order = ORDERS[action.order ?? ""]
      const given = state.held.includes(key)
      rows.push({ action, hotkey, label: given && order !== undefined ? order.undoLabel : action.label })
      continue
    }
    if (action.kind === "upgrade") {
      if (carried.includes(action.id)) continue
      if (now.includes(action.id)) {
        rows.push({ action, hotkey, label: action.label, value: "undo" })
        continue
      }
      const refusal = actionRefusal(context, state, actions, now, action)
      rows.push({ action, hotkey, label: action.label, value: String(action.cost ?? 0), ...(refusal === null ? {} : { refusal }) })
      continue
    }
    // A set of modes: one row under its key, at its first mode, saying the mode in force; its key steps to the set's
    // next mode, which is what the row's action is (with its price in the notice, and its refusal).
    const set = modeSet(action)
    const modes = actions.filter((each) => each.kind === "mode" && modeSet(each) === set)
    if (modes[0] !== action) continue
    const current = modes.findIndex((each) => each.id === modeIn(actions, now, set))
    const next = modes[(current + 1) % modes.length] ?? action
    const refusal = modeIn(actions, carried, set) === next.id ? null : actionRefusal(context, state, actions, now, next)
    rows.push({ action: next, hotkey, label: setLabel(set), value: modes[current]?.label ?? action.label, ...(refusal === null ? {} : { refusal }) })
  }
  return rows
}

/**
 * What the upgrades a building carries for good say on its card, a row each after its numbers: `UPGRADE  Production
 * line` — one bought in an earlier round, which its actions no longer list. One bought this Build Phase is said by its
 * own row, `[c] Production line  undo`, and the mode in force by its row's `on`, so a card says each once and the
 * tallest still fits the panel at 80 x 24.
 */
export function carriedStats(context: BuildContext, building: Readonly<{ contentId: string }>): Readonly<{ label: string; value: string }>[] {
  const carried = fittingsOf(building.contentId)
  return actionsOf(context, building.contentId)
    .filter((action) => action.kind === "upgrade" && carried.includes(action.id))
    .map((action) => ({ label: "UPGRADE", value: action.label }))
}

/** What a build menu row costs, or 0 for content the build menu does not sell (the standing buildings). */
export function costOf(context: BuildContext, contentId: string): number {
  return buildMenuItem(context, contentId)?.cost ?? 0
}

/**
 * **The build range** in force: the construction territory the standing buildings give the player at the
 * "Build range" Experiment's radius (`src/build/territory.ts`) — what a new building must have a tile inside,
 * and what the map shows while one is armed. Nothing planned adds to it: a building gives its range from the
 * round after it is planned, so the range is the same all phase long.
 */
export function buildRange(context: BuildContext, state: SettingSource): Territory {
  return territoryOf(context, setting(state, "buildRange"))
}

/** A building on the map: what it is, and where. */
export type Footing = Readonly<{ contentId: string; anchor: Coord }>

/** Every building on the map — the player's standing and planned ones, and the raid's. */
export function buildingsOn(context: BuildContext, planned: readonly PlannedPlacement[]): Footing[] {
  const buildings: Footing[] = [...context.standing, ...planned]
  for (const entity of context.field ?? []) {
    if (isBuilding(context.registry.get(entity.contentId))) buildings.push(entity)
  }
  return buildings
}

/**
 * Why a placement is refused, in a sentence a player can act on — and **never a silent correction**.
 * Nothing here moves a building to a legal tile: build actions the player did not draw are worse than a
 * refusal they can understand.
 *
 * Order matters, and it is cheapest-answer-first only by coincidence; what it really is, is
 * *most-informative*-first. Affordability is checked before the tiles because "you cannot afford
 * this" is true wherever the cursor is, and reporting a rock the player could just move off would
 * send them to fix the wrong thing. **The build range comes next, for the same reason**: it is about a
 * region, a rock or a building about one tile, so a ghost far from the range is sent toward the range
 * rather than off the rock it happens to sit on. One tile of the footprint inside it is enough
 * (`src/build/territory.ts`); when none is, the first of its tiles on the battlefield is named. Then each tile's own
 * problem — off the battlefield, rock, a building already there (a unit, anyone's, walks out from under a new building as the
 * round begins). Buildings may touch: one that makes units sets them on its
 * roof (pulse.md), so it keeps no room round it. `radius` is the "Build range" Experiment's value — its default when
 * the caller has no state to read it from.
 */
export function legalityAt(
  context: BuildContext,
  planned: readonly PlannedPlacement[],
  contentId: string,
  anchor: Coord,
  remaining?: number,
  radius: number = defaultValue("buildRange"),
): Legality {
  const item = buildMenuItem(context, contentId)
  if (item !== undefined && remaining !== undefined && item.cost > remaining) {
    return { ok: false, reason: `costs ${item.cost}, ${remaining} left` }
  }
  const footprint = context.registry.get(contentId).footprint
  const territory = territoryOf(context, radius)
  if (!territory.rooted) return { ok: false, reason: "there is no Nexus to build from" }
  const tiles = tilesOf(anchor, footprint)
  if (!anyInside(territory, anchor, footprint)) {
    const first = tiles.find((tile) => inBounds(context.terrain, tile))
    return { ok: false, reason: OUTSIDE_RANGE, ...(first === undefined ? {} : { tile: first }) }
  }
  const claimed = claimedTiles(context, planned)
  for (const tile of tiles) {
    if (!inBounds(context.terrain, tile)) {
      return { ok: false, reason: "it would hang off the battlefield" }
    }
    const terrainId = context.terrain.tiles[tile.y * context.terrain.width + tile.x]
    if (terrainId !== undefined && TERRAIN[terrainId].impassable) {
      return { ok: false, reason: "rock in the way", tile }
    }
    const occupant = claimed.get(`${tile.x},${tile.y}`)
    if (occupant !== undefined) {
      return { ok: false, reason: `the ${displayName(context, occupant)} is here`, tile }
    }
  }
  return { ok: true }
}

/**
 * Where arming puts the cursor (replacing a smart cursor that put it beside the last thing planned):
 * **where the cursor already is**, whenever the building
 * can go there, so a player who found a good spot and pressed the building's key places it there.
 * Otherwise the nearest spot within `TUNING.armSearchTiles` of the cursor along each axis where it can:
 *
 * 1. first among spots that leave **one free tile** between it and every other building — "leaving
 *    1 space with the previous building if possible" (rock and the map's edge may touch it; only
 *    buildings need the gap);
 * 2. then, when no such spot is in range, among spots that merely fit, touching or not.
 *
 * "Nearest" is the cheapest cursor move, where a tile sideways costs 1 and a tile up or down costs
 * `TUNING.armVerticalCost` — a cost of the cursor's, tuned by feel so a run of the same building grows into a row,
 * not a distance: the owner expects the cursor to move "only a few tiles to the right" in
 * most cases; ties go to the more horizontal move, then east before west, then south before north — a
 * total order, so there is exactly one answer, and a pure function of the build actions and the cursor, so the
 * reducer owns it and a driver can assert it. **Never chosen from the last building placed**: the
 * typical run — place a Barracks, press its key again — finds the spot nearest the cursor, which is
 * sitting on the new Barracks, so the next one lands a gap from it — to its right where the build range
 * reaches that far, and where it does not, the nearest way it does.
 *
 * **A building's spot is one Enter would take** (`rules`, `src/build/territory.ts`): a tile of it inside the
 * build range (`territory`), and the room a building that makes units keeps left free, its own and its
 * neighbours' (`room`). One tile of open ground (`ONE_TILE`) passes neither, since looking is not building.
 *
 * `found: false` when nothing within range fits: the cursor then steps one tile right and one down,
 * so the player sees something happened, and the preview is drawn as the building rather than the
 * refusal (`BuildState.noSpotFound`).
 *
 * Affordability is not a tile question and is left out: an unaffordable row is refused before it is
 * armed (`armItem`).
 *
 * **Over a footprint, not a building** (the owner: "Explore Map should use the (stale-ok: his words)
 * same smart cursor placement as then placing a building ... it's guaranteed to have high contrast
 * with the background"): arming passes the building's footprint; asking whether a tile is open ground passes one
 * tile (`ONE_TILE`, `openGround`), by exactly the same rule.
 */
export type ArmingSpot = Readonly<{ tile: Coord; found: boolean }>

/**
 * The rule a spot is held to beyond fitting on open ground: a tile inside the build range (`territory`). None, for
 * one tile of open ground.
 */
export type ArmingRules = Readonly<{
  territory?: Territory
  /** Where to lean when spots are near alike: a spot on the far side of the cursor from it costs as if it were
   *  `armSearchTiles` further, and between spots that cost the same the one more toward it wins. */
  toward?: Coord
}>

/** One tile: the footprint open ground is looked for by. */
export const ONE_TILE: readonly Coord[] = [{ x: 0, y: 0 }]

export function armingSpot(
  context: BuildContext,
  planned: readonly PlannedPlacement[],
  footprint: readonly Coord[],
  cursor: Coord,
  rules: ArmingRules = {},
): ArmingSpot {
  const size = footprintExtent(footprint)
  const offset = footprintCentre(footprint)
  const claimed = claimedTiles(context, planned)
  const { terrain } = context
  const { territory, toward } = rules

  const anchorOf = (tile: Coord): Coord => ({ x: tile.x - offset.x, y: tile.y - offset.y })
  const fits = (anchor: Coord): boolean => {
    let inRange = territory === undefined
    for (const tile of tilesOf(anchor, footprint)) {
      if (!inBounds(terrain, tile)) return false
      const terrainId = terrain.tiles[tile.y * terrain.width + tile.x]
      if (terrainId !== undefined && TERRAIN[terrainId].impassable) return false
      if (claimed.has(`${tile.x},${tile.y}`)) return false
      if (!inRange && territory?.has(tile) === true) inRange = true
    }
    return inRange
  }
  // One free tile between buildings: nothing claimed on the ring around the footprint's box.
  const spaced = (anchor: Coord): boolean => {
    for (let y = anchor.y - 1; y <= anchor.y + size.height; y += 1) {
      for (let x = anchor.x - 1; x <= anchor.x + size.width; x += 1) {
        if (claimed.has(`${x},${y}`)) return false
      }
    }
    return true
  }

  if (fits(anchorOf(cursor))) return { tile: cursor, found: true }

  // The order candidates are ranked in: cost (sideways tiles plus `armVerticalCost` for each vertical one), then
  // the more horizontal move, then east, then south. Written as a comparison of the move (dx, dy) alone,
  // so the answer cannot depend on the order the square is scanned in.
  const lean = toward === undefined ? null : { x: toward.x - cursor.x, y: toward.y - cursor.y }
  const ahead = (move: Coord): number => (lean === null ? 0 : move.x * lean.x + move.y * lean.y)
  const cost = (move: Coord): number =>
    Math.abs(move.x) + TUNING.armVerticalCost * Math.abs(move.y) + (ahead(move) < 0 ? TUNING.armSearchTiles : 0)
  const better = (a: Coord, b: Coord): boolean => {
    const da = cost(a)
    const db = cost(b)
    if (da !== db) return da < db
    if (ahead(a) !== ahead(b)) return ahead(a) > ahead(b)
    if (Math.abs(a.y) !== Math.abs(b.y)) return Math.abs(a.y) < Math.abs(b.y)
    if (a.x !== b.x) return a.x > b.x
    return a.y > b.y
  }
  for (const needSpace of [true, false]) {
    let best: Coord | null = null
    const around = TUNING.armSearchTiles
    for (let dy = -around; dy <= around; dy += 1) {
      for (let dx = -around; dx <= around; dx += 1) {
        const anchor = anchorOf({ x: cursor.x + dx, y: cursor.y + dy })
        if (!fits(anchor) || (needSpace && !spaced(anchor))) continue
        const move = { x: dx, y: dy }
        if (best === null || better(move, best)) best = move
      }
    }
    if (best !== null) return { tile: { x: cursor.x + best.x, y: cursor.y + best.y }, found: true }
  }
  return { tile: clampToMap({ x: cursor.x + 1, y: cursor.y + 1 }, terrain), found: false }
}

/**
 * What Enter would do right now with the armed building, derived in one place: `place()` acts on
 * it, and the view draws it — the ghost under the cursor, the notice's live refusal. "What you
 * see is what Enter does" is then one function rather than several copies that have to agree (they
 * once disagreed about the budget).
 */
export type ArmedPreview = Readonly<{
  item: BuildMenuItem
  footprint: readonly Coord[]
  anchor: Coord
  /** Why Enter would be refused here, or `null` when it would place. */
  refusal: Refusal | null
}>

/** `null` when there is nothing to place: nothing armed, or the build actions cannot be edited right now (an
 *  open popup, the commit confirmation, a committed Build Phase), where no ghost should be drawn
 *  either. */
export function armedPreview(context: BuildContext, state: BuildState): ArmedPreview | null {
  if (state.armed === null || editLock(state) !== null) return null
  const item = context.buildMenu[state.armed]
  if (item === undefined) return null
  const footprint = context.registry.get(item.contentId).footprint
  const anchor = anchorForCursor(state.cursor, footprint)
  // The same call, budget, build range and all, whichever side is asking.
  const legality = legalityAt(
    context,
    state.planned,
    item.contentId,
    anchor,
    remaining(context, state),
    setting(state, "buildRange"),
  )
  const refusal: Refusal | null =
    legality.ok
      ? null
      : { reason: legality.reason, ...(legality.tile === undefined ? {} : { tile: legality.tile }) }
  return { item, footprint, anchor, refusal }
}

/** The planned placement covering this tile, if any — what Backspace removes. */
export function plannedAt(
  context: BuildContext,
  planned: readonly PlannedPlacement[],
  tile: Coord,
): PlannedPlacement | null {
  for (let index = planned.length - 1; index >= 0; index -= 1) {
    const placement = planned[index] as PlannedPlacement
    const footprint = context.registry.get(placement.contentId).footprint
    for (const occupied of tilesOf(placement.anchor, footprint)) {
      if (occupied.x === tile.x && occupied.y === tile.y) return placement
    }
  }
  return null
}

/**
 * Moves the cursor and lets it drag the camera — the one place scrolling ever happens. Every move gets
 * the scroll margin's follow rule; `placeCamera`, when given, places the camera first — centred on a
 * tile, or brought to an edge-zone click — and the follow rule holds on top of it, so the margin still
 * holds wherever the camera can scroll.
 */
function withCursor(
  context: BuildContext,
  state: BuildState,
  tile: Coord,
  placeCamera?: (camera: Camera, cursor: Coord) => Camera,
): BuildState {
  const cursor = clampToMap(tile, context.terrain)
  const placed = placeCamera === undefined ? state.camera : placeCamera(state.camera, cursor)
  const camera = followCursor(placed, cursor, state.viewport, context.terrain, marginOf(context, state.viewport))
  return { ...state, cursor, camera }
}

/**
 * A click on a tile, as a cursor move: the view comes to the click — a click inside
 * an edge zone (`TUNING.clickZone` deep) scrolls, further the nearer the edge it lands, and the middle
 * of the view does not scroll. **With a building armed it scrolls the same way** (the owner: "keep
 * clicking on the grid with the ghost building placement cursor to keep scrolling, and double click
 * will place"), rather than not scrolling at all: a view that slid under the pointer would make a
 * slow second click land on a different tile, so a quick **double click** places where the first click
 * pointed — the input path's call, since only it knows when the clicks came (`BuildSession`). Both were
 * Experiments, beside "centres every click", "margin only" and "armed clicks never scroll", until the
 * owner settled them.
 */
function withClickedCursor(context: BuildContext, state: BuildState, tile: Coord): BuildState {
  return withCursor(context, state, tile, (camera, cursor) => edgeClickCamera(camera, cursor, state.viewport, context.terrain, TUNING.clickZone))
}

/** Nothing armed: the bare cursor on the map, where everything starts and comes back to. */
function disarm(state: BuildState): BuildState {
  return { ...state, armed: null }
}

/**
 * Arms build menu row `index`: the one path a digit, the menu's own Enter/Space and a click on the row
 * share. Focus moves to the battlefield, where the placing happens, and the menu highlight follows the row.
 * `from` is where it was started — the menu (Enter/Space or a click on the row, or a digit while the
 * menu had the keyboard) or the map (a digit there) — and is where a placement or Esc goes back to.
 * The cursor stays where it is when the building can go there, and otherwise moves to the nearest
 * spot that can take it (`armingSpot`). A row that costs more than is left is refused
 * here, with the reason, rather than armed to be refused later.
 *
 * Armed, the notice says nothing: the panel is the building's card, which says
 * what it is and what it costs. Only when no spot was in range does it warn.
 *
 * **With a building already armed, it holds the keyboard**: its own key
 * cancels it, exactly as Esc does, and any other building's is refused (`refuseWhileArmed`).
 */
function armItem(context: BuildContext, state: BuildState, index: number): BuildState {
  const lock = editLock(state)
  if (lock !== null) return { ...state, status: lock }
  const item = context.buildMenu[index]
  if (item === undefined) return state
  if (state.armed === index) return cancel(state)
  const refused = refuseWhileArmed(context, state)
  if (refused !== null) return refused
  const left = remaining(context, state)
  const missing = missingFor(context, item)
  if (missing.length > 0) {
    // Locked by the tech tree: refused the way an unaffordable row is, saying what it needs.
    return {
      ...state,
      status: status(`${item.label} is locked: it needs ${needsText(context, missing)}.`, "warning"),
    }
  }
  if (item.cost > left) {
    // A disabled row: the key was understood, and nothing happens — the row flickers and the status
    // line says why, affordability first (docs/system-design/presentation.md).
    return {
      ...state,
      status: status(refusalText({ reason: `costs ${item.cost}, ${left} left` }), "warning"),
    }
  }
  const armed: BuildState = { ...state, armed: index, buildRow: index }
  const footprint = context.registry.get(item.contentId).footprint
  const spot = armingSpot(context, state.planned, footprint, state.cursor, { territory: buildRange(context, state) })
  const moved = withCursor(context, armed, spot.tile)
  if (!spot.found) {
    // Room nearby, none of it in the build range — or no room at all: said apart, since only the first is
    // answered by moving toward the range the map now shows.
    const roomNearby = armingSpot(context, state.planned, footprint, state.cursor).found
    const why = roomNearby ? "no room in your build range nearby" : `no room within ${TUNING.armSearchTiles} tiles`
    return { ...moved, noSpotFound: true, status: status(`${item.label} selected - ${why}, move to find one.`, "warning") }
  }
  return { ...moved, noSpotFound: false, status: NO_STATUS }
}

/**
 * **While a building is armed, the menu stays on it** (the owner: "the current
 * building ghost needs to be placed, or canceled, before the menu can select another one"): another
 * building's key, `e` and `s` answer with this — nothing changes, the armed row (the card's header)
 * flickers "refused", and the notice says, as a warning, how to go on, naming the keys. `null`
 * when nothing is armed, or a popup or a committed build actions already answers the key. The popups that
 * belong to no row choice — the Nexus powers, the game menu, Controls, Settings — still open over the
 * building and give it back when they close.
 */
function refuseWhileArmed(context: BuildContext, state: BuildState): BuildState | null {
  if (state.armed === null || state.popup !== null || state.committed) return null
  const item = context.buildMenu[state.armed]
  if (item === undefined) return null
  return {
    ...state,
    status: status(`Place the ${item.label} or cancel it first: [enter] or [esc].`, "warning"),
  }
}

/** `s`, or the Start Battle Round entry: open the Battle Round confirmation over the battlefield, the menu lit behind
 *  it. Its row flashes "pressed" however it was reached — or, refused (a popup or a committed build actions hold
 *  it), a flicker beside the notice's reason. A Nexus power still waiting is no reason while the pick is
 *  optional (the "Nexus pick" Experiment): the screen says it is waiting, and the round can start without it;
 *  required, it is refused until one is kept. With a building armed, the building comes first
 *  (`refuseWhileArmed`). */
function openBattleRound(context: BuildContext, state: BuildState): BuildState {
  // A battle over has no next round: refused, the reason in a notice.
  if (context.battleOver !== undefined) return { ...state, status: status(`${capitalised(context.battleOver)}.`, "warning") }
  // Spectating, there is nothing to confirm: Start next round begins it at once.
  if (context.spectating === true) {
    const lock = editLock(state)
    if (lock !== null) return { ...state, status: lock }
    return {
      ...closePopups(disarm(state)),
      committed: true,
      status: status(`Battle Round ${state.roundNumber}: both scripts' build actions revealed.`, "success"),
    }
  }
  const refused = refuseWhileArmed(context, state)
  if (refused !== null) return refused
  const lock = editLock(state)
  if (lock !== null) return { ...state, status: lock }
  if (setting(state, "powerPick") === "required" && pendingPicks(context, state) > 0) {
    return { ...state, status: status("Pick a Nexus power first: [n].", "warning") }
  }
  return moveRallyPoint(context, state)
}

// --- The rally point ---------------------------------------------------------------------------------
//
// **The rally point** (the owner's idea, 2026-10-31, made simpler after he played it,
// 2026-11-25: "as soon as the user clicks on Start Battle, the cursor should go straight into the banner and the user
// can move the banner around and press Enter ... And when you accept, then the battle begins"). Start Battle Round
// makes the cursor the rally point (the `rally-point` popup, which draws no box: the menu stays as it is, its Start
// row lit, and the map is left clear), on the tile it stood on last, or the round's default. The arrows and
// the mouse move it; the notice, after the banner's flag, says where it stands and what Enter does, or why troops
// could not get there — nothing is written beside it on the map (`rallyPointLine`, `src/build/help.ts`). Enter,
// Space, `s`, the menu's Start row or a second click on the tile it stands on places it there and starts the Battle
// Round at once. Esc, Backspace, `x` and a right click give back the cursor, the camera and the keyboard as they were,
// the build actions untouched (the owner, 2026-11-26: "Canceling (esc/backspace) in the middle of the banner placement should
// go back to the build mode, pressing enter begins the battle").

/** Start Battle: the cursor becomes the rally point, the camera on it, and where the cursor and the camera were is kept
 *  for Esc to give back. */
function moveRallyPoint(context: BuildContext, state: BuildState): BuildState {
  const rallyPointFrom = { cursor: state.cursor, camera: state.camera }
  const looked = lookAt(context, disarm(state), currentRallyPoint(context, state).tile)
  return { ...pushPopup(looked, "rally-point", 0), rallyPointFrom }
}

/** Esc while the cursor is the rally point: back to the Build Phase exactly as it was before Start — the rally point
 *  where it stood, the cursor, the camera and the keyboard where they were. */
function cancelRallyPoint(state: BuildState): BuildState {
  const from = state.rallyPointFrom
  const closed: BuildState = { ...closePopups(state), rallyPointFrom: null }
  return from === null ? closed : { ...closed, cursor: from.cursor, camera: from.camera }
}

/** The build actions committed: the Battle Round starts. The keyboard goes to the battlefield, where the arrows look around it
 *  — a committed build actions locks every edit but not the cursor — and nothing is armed or being explored. */
function commitPlan(state: BuildState): BuildState {
  return {
    ...closePopups(disarm(state)),
    committed: true,
    rallyPointFrom: null,
    status: status(`Build committed - ${state.planned.length} planned.`, "success"),
  }
}

/** Place the rally point at the cursor and start the Battle Round — or, where troops could not get, refuse and say
 *  why. Back on the round's own default tile it is the default again, so the round plays as it always did. */
function placeRallyPoint(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== "rally-point") return state
  const tile = state.cursor
  const spot = rallyCandidate(context, state, tile)
  if (spot.refusal !== null) {
    return {
      ...state,
      status: status(rallyPointLine(spot), "danger", tile),
      refusedTry: { seq: (state.refusedTry?.seq ?? 0) + 1, tile },
    }
  }
  const fallback = defaultRallyPoint(context)
  return commitPlan({ ...state, rallyPoint: fallback.tile.x === tile.x && fallback.tile.y === tile.y ? null : tile })
}

/** Spectating, the Nexus Pulse is the scripts' to pick: `n` says so and changes nothing. */
function refuseSpectating(state: BuildState): BuildState {
  return { ...state, status: status("Watching: the scripts pick their own powers. [s] starts the round.", "warning") }
}

/** The Nexus Pulse popup, opened. */
function openNexus(state: BuildState): BuildState {
  return openPopup(state, "nexus-powers")
}

/** Whether the building under a tile is the player's own Nexus. */
export function nexusUnder(context: BuildContext, planned: readonly PlannedPlacement[], tile: Coord): boolean {
  const nexus = nexusTile(context)
  const building = buildingAtTile(context, planned, tile)
  if (nexus === null || building === null) return false
  return tilesOf(building.anchor, context.registry.get(building.contentId).footprint).some((t) => t.x === nexus.x && t.y === nexus.y)
}

/** Whether a tile is open ground: on the map, passable, with no building or unit on it, so the panel shows its
 *  card as ground and a building could start there. */
function openGround(context: BuildContext, planned: readonly PlannedPlacement[], tile: Coord): boolean {
  if (!armingSpot(context, planned, ONE_TILE, tile).found) return false
  const spot = armingSpot(context, planned, ONE_TILE, tile).tile
  if (spot.x !== tile.x || spot.y !== tile.y) return false
  if (buildingAtTile(context, planned, tile) !== null) return false
  const on = (entity: Readonly<{ contentId: string; anchor: Coord }>): boolean =>
    tilesOf(entity.anchor, context.registry.get(entity.contentId).footprint).some((t) => t.x === tile.x && t.y === tile.y)
  return !(context.field ?? []).some(on) && !(context.incoming ?? []).some(on)
}

/** The nearest open ground to a tile, ring by ring, or the tile itself when there is none near. */
export function openGroundNear(context: BuildContext, planned: readonly PlannedPlacement[], from: Coord, rings = 8): Coord {
  if (rings === 0) return openGround(context, planned, from) ? from : { x: -1, y: -1 }
  return nearestTile(from, rings, (tile) => openGround(context, planned, tile)) ?? from
}

/** The nearest tile to `from` that passes `test`, ring by ring out to `rings`, or `null`. East first, then round: the
 *  side the eye looks to from the Nexus. */
function nearestTile(from: Coord, rings: number, test: (tile: Coord) => boolean): Coord | null {
  for (let ring = 1; ring <= rings; ring += 1) {
    for (let dy = -ring; dy <= ring; dy += 1) {
      for (const dx of [ring, -ring]) {
        const tile = { x: from.x + dx, y: from.y + dy }
        if (test(tile)) return tile
      }
    }
    for (let dx = -ring + 1; dx <= ring - 1; dx += 1) {
      for (const dy of [ring, -ring]) {
        const tile = { x: from.x + dx, y: from.y + dy }
        if (test(tile)) return tile
      }
    }
  }
  return null
}

/**
 * **Where the cursor goes after a placement**: the open tile touching the building just placed on the side its units walk
 * out (the owner, round 9: "the cursor will move to the closest thing adjacent to it. It doesn't need to go 2 steps
 * away ... the direction where the units walk out"): of the tiles beside its footprint, the one nearest the enemy's
 * Nexus (`outwardTile`, where a wave heads with no rally area), then nearest where the cursor stood. Failing that, the
 * nearest open ground inside the build range; failing that, the building itself.
 */
function afterPlacing(context: BuildContext, state: BuildState, contentId: string, anchor: Coord, from: Coord): Coord {
  const covered = tilesOf(anchor, context.registry.get(contentId).footprint)
  const on = new Set(covered.map((tile) => `${tile.x},${tile.y}`))
  const outward = outwardTile(context)
  const beside = covered
    .flatMap((tile) => [
      { x: tile.x + 1, y: tile.y },
      { x: tile.x - 1, y: tile.y },
      { x: tile.x, y: tile.y + 1 },
      { x: tile.x, y: tile.y - 1 },
    ])
    .filter((tile) => !on.has(`${tile.x},${tile.y}`) && openGround(context, state.planned, tile))
    .sort((a, b) => tileDistance(a, outward) - tileDistance(b, outward) || tileDistance(a, from) - tileDistance(b, from) || a.y - b.y || a.x - b.x)
  const inBase = (tile: Coord): boolean => openGround(context, state.planned, tile) && nearBase(context, state, tile)
  return beside[0] ?? nearestTile(from, 12, inBase) ?? from
}

/** **A building's main action**: its first upgrade, bought or not (the owner, round 9: on a Barracks, "the main building
 *  action, which in this case will be production line"). `undefined` for a building with none (a Garrison). */
export function mainBuildingAction(rows: readonly BuildingAction[]): BuildingAction | undefined {
  return rows.find((row) => row.action.kind === "upgrade")
}

/** A building's actions with its main building action first, the others after in their card's order. */
function mainFirst(rows: readonly BuildingAction[]): BuildingAction[] {
  const main = mainBuildingAction(rows)
  return main === undefined ? [...rows] : [main, ...rows.filter((row) => row !== main)]
}

/** The rows a building of the player's under the cursor offers: its actions, and Undo building while it is only planned
 *  (the owner, 2026-12-20: "would show the option '[U]ndo building' (instead of 'delete')"). */
export function tileActions(context: BuildContext, state: BuildState): readonly Readonly<{ hotkey: string; label: string; value?: string; refusal?: string; command: BuildCommand }>[] {
  const building = buildingAtTile(context, state.planned, state.cursor)
  if (building === null || nexusUnder(context, state.planned, state.cursor)) return []
  const rows = mainFirst(buildingActions(context, state, building)).map((row) => ({
    hotkey: row.hotkey,
    label: row.label,
    ...(row.value === undefined ? {} : { value: row.value }),
    ...(row.refusal === undefined ? {} : { refusal: row.refusal }),
    command: { kind: "building-action", key: row.hotkey } as BuildCommand,
  }))
  return building.planned ? [...rows, { hotkey: "u", label: "Undo building", command: { kind: "undo" } as BuildCommand }] : rows
}

/** A row of the panel's actions (`panelActions`). `main` marks the three main actions under the line. */
export type PanelAction = Readonly<{ hotkey: string; label: string; value?: string; dim?: true; command: BuildCommand; main: boolean }>

/** Start's words, on its main action: `Start Battle` (the owner, round 9: "rename it back to [s] Start Battle"). */
export const START_BATTLE = "Start Battle"

/** The keys of the main actions, which no building action may take. */
export const MAIN_ACTION_KEYS = ["b", "n", "s"] as const

/** Whether any building in the build menu can be bought now: affordable, and reached by the tech tree. */
export function anythingToBuild(context: BuildContext, state: BuildState): boolean {
  const left = remaining(context, state)
  return context.buildMenu.some((item) => item.cost <= left && missingFor(context, item).length === 0)
}

/**
 * **The main actions**, at the top of the info panel and always there in the Build Phase, in this order (the owner,
 * round 9): Start Battle, "kind of the main action", first; Nexus powers; and Build last, "which works better as the
 * default enter action", the build menu showing under it. All in one shade. **A main action is grey when it has
 * nothing left to do, and still taken** (round 7): Build once nothing in the menu can be bought (the credits spent; `u`
 * gives them back) or while a building is being placed; Nexus powers once the power is kept, where it still opens to
 * look or to undo. Watching two scripts, only Start.
 */
export function mainActions(context: BuildContext, state: BuildState): PanelAction[] {
  const start: PanelAction = { hotkey: "s", label: START_BATTLE, command: { kind: "open-battle-round" }, main: true }
  // Watching, and while the rally point is placed — when every other key waits — Start alone.
  if (context.spectating === true || state.popup === "rally-point") return [start]
  const buildDone = state.armed !== null || !anythingToBuild(context, state)
  const build: PanelAction = { hotkey: "b", label: "Build", command: { kind: "open-build" }, main: true, ...(buildDone ? { dim: true as const } : {}) }
  const nexus: PanelAction = { hotkey: "n", label: "Nexus powers", command: { kind: "open-nexus-powers" }, main: true, ...(pendingPicks(context, state) === 0 ? { dim: true as const } : {}) }
  return [start, nexus, build]
}

/** The undo row while the hand shows the power kept this round: `u` gives it back, to pick another. */
const UNDO_POWER: PanelAction = { hotkey: "u", label: "Undo power", command: { kind: "undo" }, main: false }

/** The row while a building is armed: Enter places it (Esc, as everywhere, cancels, and needs no row). */
const PLACE: PanelAction = { hotkey: "enter", label: "Place", command: { kind: "place" }, main: false }

/** **The context's actions**, which the panel lists under the main actions and a line, the card under them: those of the player's building
 *  under the cursor; while a building is armed, Place; while the hand shows this round's power, Undo power. None once
 *  the build actions are handed in. */
export function panelBuildingActions(context: BuildContext, state: BuildState): PanelAction[] {
  if (state.committed || context.spectating === true) return []
  if (state.popup === "nexus-powers") return state.nexusPick === null ? [] : [UNDO_POWER]
  if (state.armed !== null) return [PLACE]
  return tileActions(context, state).map(({ hotkey, label, value, refusal, command }) => ({
    hotkey,
    label,
    command,
    main: false,
    ...(value === undefined ? {} : { value }),
    ...(refusal === undefined ? {} : { dim: true as const }),
  }))
}

/** **The panel's actions**, in the order Up and Down walk them while they hold the keyboard (the `actions` popup): the
 *  main actions at the panel's top, then the context's under them. */
export function panelActions(context: BuildContext, state: BuildState): PanelAction[] {
  return [...mainActions(context, state), ...panelBuildingActions(context, state)]
}

/** **The default action**, the row Enter on the map puts the panel's actions on: Build, unless what is under the cursor
 *  names its own (the owner, round 7: "the default pre-selected action is always build, unless the selected tile ... has
 *  a defaultAction override"). The player's own Nexus names Nexus powers; a building of the player's names its main
 *  action, its first upgrade, bought or not (round 9: "if I am on the barracks, it will keep sending me to the barracks
 *  action"). */
function firstActionRow(context: BuildContext, state: BuildState): number {
  const rows = panelActions(context, state)
  const building = buildingAtTile(context, state.planned, state.cursor)
  const main =
    building === null || nexusUnder(context, state.planned, state.cursor) ? undefined : mainBuildingAction(buildingActions(context, state, building))
  const at = (match: (row: PanelAction) => boolean): number => rows.findIndex(match)
  const own = main === undefined ? -1 : at((row) => row.command.kind === "building-action" && row.command.key === main.hotkey)
  if (own >= 0) return own
  const kind = nexusUnder(context, state.planned, state.cursor) ? "open-nexus-powers" : "open-build"
  return Math.max(0, at((row) => row.command.kind === kind))
}

/** The build menu's rows in the info panel, in the order Up/Down walk them: every building in the build menu, and
 *  nothing else — Start Battle is not among them while a building is chosen (the owner, 2026-12-19: "During building
 *  selection, we can remove the bottom Start Battle button"; its `s` still works). */
export function buildRowCount(context: BuildContext): number {
  return context.buildMenu.length
}

/** What a tile outside the build range answers Build with, beside the cursor; the map shows the build range while it is
 *  the answer (the owner, 2026-12-20: "could be simply can't build here ... No need to explain more"). */
export const OUTSIDE_BASE = "Can't build here."

/** A placement's reason outside the build range, which the player reads as `OUTSIDE_BASE`. */
const OUTSIDE_RANGE = "outside your build range"

/** Every enemy build range worked out, by the context it is for: asked for at each Enter on open ground. */
const ENEMY_RANGES = new WeakMap<BuildContext, Map<number | "own", Territory>>()

/**
 * **The enemy's build range**: the ground round the other side's Nexus and the buildings linked to it, worked out as the
 * player's own is (`territoryOf`), from the enemy's buildings on the map. Enter there says nothing (the owner,
 * 2026-12-19: "if the cursor is on the enemy build area, we should just not say anything. That's just nothing to do in
 * there").
 */
export function enemyRange(context: BuildContext, state: SettingSource): Territory {
  const radius = setting(state, "buildRange")
  let kept = ENEMY_RANGES.get(context)
  if (kept === undefined) {
    kept = new Map()
    ENEMY_RANGES.set(context, kept)
  }
  const key = radius ?? "own"
  const known = kept.get(key)
  if (known !== undefined) return known
  const standing = (context.field ?? []).filter((entity) => entity.player === "B" && isBuilding(context.registry.get(entity.contentId)))
  const range = territoryOf({ terrain: context.terrain, registry: context.registry, standing: standing.map(({ contentId, anchor }) => ({ contentId, anchor })) }, radius)
  kept.set(key, range)
  return range
}

/** Whether a building started at `tile` could reach into the build range: the tile or one beside it is inside
 *  it, as a building's footprint round the cursor would be. */
export function nearBase(context: BuildContext, state: SettingSource, tile: Coord): boolean {
  const range = buildRange(context, state)
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (range.has({ x: tile.x + dx, y: tile.y + dy })) return true
  return false
}

/** The open ground inside the build range nearest `from`, or `null` when there is none. */
export function nearestInBase(context: BuildContext, state: BuildState, from: Coord): Coord | null {
  const range = buildRange(context, state)
  let best: Coord | null = null
  let bestDistance = Infinity
  for (let y = 0; y < context.terrain.height; y += 1) {
    for (let x = 0; x < context.terrain.width; x += 1) {
      const distance = (x - from.x) ** 2 + (y - from.y) ** 2
      if (distance >= bestDistance || !range.has({ x, y }) || !openGround(context, state.planned, { x, y })) continue
      best = { x, y }
      bestDistance = distance
    }
  }
  return best
}

/**
 * Where "outward" is, for the cursor after a placement: the other side's Nexus, or with none on the map the
 * map's middle. In doubt, a base grows toward the enemy.
 */
export function outwardTile(context: BuildContext): Coord {
  for (const entity of context.field ?? []) {
    const definition = context.registry.get(entity.contentId)
    if (entity.player === "A" || definition.nexus !== true) continue
    const centre = footprintCentre(definition.footprint)
    return { x: entity.anchor.x + centre.x, y: entity.anchor.y + centre.y }
  }
  return { x: Math.floor(context.terrain.width / 2), y: Math.floor(context.terrain.height / 2) }
}

/**
 * **The build menu takes the keyboard**, in the panel's top part (the owner, 2026-12-18: "When you press enter, the focus
 * goes to the left side, and you can see the building, one of the buildings is highlighted already"): the Build action
 * (Enter on it, or `b` from anywhere), or a click on one of the list's rows. The list is highlighted on the building
 * armed last (`row`, for a click, on that one); the cursor stays where it is, for the building to start from. **Away
 * from the base too** (the owner, 2026-12-20: "pressing enter still goes to that option for consistency ... if the
 * player insists on building, then the cursor would move to the closest buildable area"): choosing a building there
 * moves the cursor into the base (`arm`).
 */
function openBuild(context: BuildContext, state: BuildState, row?: number): BuildState {
  if (state.committed || context.spectating === true) return state
  if (state.popup === "build") return row === undefined ? state : { ...state, popupHighlight: stepListIndex(row, buildRowCount(context), 0) }
  if (state.popup !== null && state.popup !== "actions" && state.popup !== "nexus-powers") return state
  // While a building is armed, Build takes it back to the list, on its own row (the owner, round 7: "pressing b should
  // still work, it should just go back to the selection screen").
  const highlight = row ?? (state.armed ?? Math.min(state.buildRow, context.buildMenu.length - 1))
  return { ...pushPopup(closePopups(disarm(state)), "build", Math.max(0, highlight)), status: NO_STATUS }
}

/**
 * **The panel's actions take the keyboard** (the `actions` popup): Enter on the map, or a second click on the cursor's
 * tile (the owner, 2026-12-20: "when pressing enter anywhere on the map, the cursor moves to the main actions on the
 * left"), on its top row — a building's first action, or Build — or on Nexus powers on the player's own Nexus. Every
 * tile answers the same way, so Enter always does one thing.
 */
function selectTile(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== null || state.committed) return state
  return { ...pushPopup(state, "actions", firstActionRow(context, state)), status: NO_STATUS }
}

/** Whether the cursor's own tile is open ground a building could start on — in the build range or not — with no
 *  building, unit or rock on it: where the info panel is the build menu. */
export function isOpenGround(context: BuildContext, state: BuildState): boolean {
  return openGround(context, state.planned, state.cursor)
}

/** Select on the map — Enter, Space, or a second click on the cursor's tile: places what is armed, or opens what the
 *  tile offers (`selectTile`). */
function select(context: BuildContext, state: BuildState): BuildState {
  return isPlacing(state) ? place(context, state) : selectTile(context, state)
}

/** Back to base: from outside it, to the nearest open ground inside; from inside it, to the Nexus. A popup holds the
 *  keyboard. */
function goBase(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== null) return state
  const nexus = nexusTile(context)
  const target = nearBase(context, state, state.cursor) ? nexus : (nearestInBase(context, state, state.cursor) ?? nexus)
  if (target === null) return state
  return withCursor(context, { ...state, status: NO_STATUS }, target)
}

/** Enemy Nexus (`e`): the cursor onto the enemy's Nexus, the view following. A popup holds the keyboard. */
function goEnemyNexus(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== null) return state
  const target = enemyNexusTile(context)
  if (target === null) return state
  return withCursor(context, { ...state, status: NO_STATUS }, target)
}

/**
 * Opens `popup` over the open one, on row `highlight`; Esc then comes back to the open one on row
 * `returnTo` — the row that opened the new one (its current highlight unless the opener says). With no
 * popup open it opens alone, and Esc closes it.
 */
function pushPopup(state: BuildState, popup: Popup, highlight: number, returnTo = state.popupHighlight): BuildState {
  const under = state.popup === null ? [] : [...state.popupUnder, { popup: state.popup, highlight: returnTo }]
  return { ...state, popup, popupHighlight: highlight, popupUnder: under }
}

/** Esc in a popup: back to the one under it, on the row that opened this one — or, with none under,
 *  closed. A message's words go with it. */
function popPopup(state: BuildState): BuildState {
  const under = state.popupUnder[state.popupUnder.length - 1]
  if (under === undefined) return closePopups(state)
  return { ...state, popup: under.popup, popupHighlight: under.highlight, popupUnder: state.popupUnder.slice(0, -1), message: null }
}

/** Every popup closed at once — a click outside, a pick, the Pulse starting — and a message's words
 *  with them, and the dialog's scene if it was under them (the round's cursor and camera back). */
function closePopups(state: BuildState): BuildState {
  return closeDialog({ ...state, popup: null, popupHighlight: 0, popupUnder: [], message: null })
}

/** A popup that belongs to no other — the Nexus powers, the game menu — opened alone, over whatever
 *  was open. Over the dialog it opens on top, and going back from it comes back to the line. */
function openPopup(state: BuildState, popup: Popup): BuildState {
  // Placing the rally point and a committed Build Phase each own the whole screen; a popup over
  // either would be a second question on top of one. The game menu is the one exception: leaving can
  // always be asked about.
  if (popup !== "game-menu") {
    const lock = state.committed || state.popup === "rally-point" ? editLock(state) : null
    if (lock !== null) return { ...state, status: lock }
  }
  if (state.popup === "dialog") return pushPopup(state, popup, 0)
  return pushPopup(closePopups(state), popup, 0)
}

/** **Undo power**: this round's pick given back, the hand open to pick again. Refused while what it gave is spent — War
 *  Chest's credits on buildings since placed. What it changed in the round's context the shell takes back
 *  (`BuildSession`). */
function unpickNexus(context: BuildContext, state: BuildState): BuildState {
  if (state.committed) return { ...state, status: editLock(state) ?? state.status }
  const picked = state.nexusPick === null ? undefined : context.nexusDraft[state.nexusPick]
  if (picked === undefined) return { ...state, status: status("Nothing to undo.", "warning") }
  const back = { ...state, nexusPick: null, bonusAllotment: 0, popupHighlight: state.nexusPick ?? 0 }
  if (remaining(context, back) < 0) return { ...state, status: status(`Undo a building first: ${picked.name}'s credits are spent.`, "warning") }
  return { ...back, status: status(`${picked.name} undone.`) }
}

function pickNexus(context: BuildContext, state: BuildState, index: number): BuildState {
  // Defensively guarded like every other command: a driver script is free to send one anywhere, and
  // the answer must be the same refusal a player pressing an unavailable key gets. A pick is made in
  // the Nexus Pulse popup, or by a driver with no popup open; any other popup holds the keyboard, and a
  // committed build actions are past picking.
  if (state.committed || (state.popup !== null && state.popup !== "nexus-powers")) {
    return { ...state, status: editLock(state) ?? state.status }
  }
  if (state.nexusPick !== null) return { ...state, status: status("Already picked.", "warning") }
  const option = context.nexusDraft[index]
  if (option === undefined) return state
  // The hand stays open on the pick, shown added to the Nexus: Enter closes it, `u` gives it back (the owner, round 7:
  // "after selecting the right power, the screen should show the power added to the nexus, then the user can press "u"
  // to undo, or enter again to close the panel"). A driver's pick with nothing open leaves nothing open.
  return {
    ...state,
    popupHighlight: 0,
    nexusPick: index,
    bonusAllotment: option.bonusAllotment,
    status: status(`${option.name} picked.`, "success"),
  }
}

function place(context: BuildContext, state: BuildState): BuildState {
  const lock = editLock(state)
  if (lock !== null) return { ...state, status: lock }
  const preview = armedPreview(context, state)
  if (preview === null) {
    return { ...state, status: status("Nothing selected - pick a building from the menu first.", "warning") }
  }
  if (preview.refusal !== null) {
    // Refused, and nothing moved. Silently sliding a building to the nearest legal tile is the one
    // failure this check exists to prevent. The message names this tile, and its "danger" tone is how
    // the notice tells an attempt apart from merely looking.
    return {
      ...state,
      status: status(refusalText(preview.refusal), "danger", state.cursor),
      refusedTry: { seq: (state.refusedTry?.seq ?? 0) + 1, tile: state.cursor },
    }
  }
  const { item, anchor } = preview
  const placed: BuildState = {
    ...state,
    planned: [...state.planned, { ordinal: state.nextOrdinal, contentId: item.contentId, anchor }],
    nextOrdinal: state.nextOrdinal + 1,
  }
  // Disarmed, back on the map at rest, the cursor beside the building just placed, where the next would go (it was on
  // the building itself until the owner found Enter there opened Hold production rather than the build menu).
  const back = disarm(placed)
  return {
    ...withCursor(context, back, afterPlacing(context, back, item.contentId, anchor, state.cursor)),
    status: status(`${item.label} placed (credits: ${remaining(context, placed)}) - [u] undo`, "success"),
  }
}

/** Esc, the top bar's Esc label and a popup's Close: one step back — the rally point given back, the dialog skipped, a
 *  popup closed (or back to the one it opened from), a placement cancelled — and with nothing left to go back from, the
 *  game menu. */
function cancel(state: BuildState): BuildState {
  // The rally point: back to the Build Phase as it was before Start, nothing changed.
  if (state.popup === "rally-point") return cancelRallyPoint(state)
  // The dialog: the rest of the scene skipped, and the round as it opened.
  if (state.popup === "dialog") return closePopups(state)
  if (state.popup !== null) return popPopup(state)
  if (isPlacing(state)) return { ...disarm(state), status: status("Cancelled.") }
  return openPopup(state, "game-menu")
}

/**
 * Back from Backspace, Delete, `x` and a right click: Esc's walk back one step, every step of it but the last — on the
 * map with nothing open, or on a committed build actions, where Esc would open the game menu, nothing happens at all: no notice,
 * no flicker. Pressed over and over it lands on the map and stays, and a stray right click never opens a menu.
 */
function goBack(state: BuildState): BuildState {
  if (state.popup === null && !isPlacing(state)) return state
  return cancel(state)
}

/**
 * The Settings popup, from the game menu's `[s]` (at the player's settings) or from `d` (at the
 * experiments). Opens over nothing but the game menu, which it then goes back to — and over a
 * committed Build Phase, since starting over from there is exactly what a playtest wants.
 */
function openSettings(state: BuildState, section: "settings" | "experiments"): BuildState {
  // While the Battle Round is on screen, `d` opens the Experiments already at the placeholder Pulse's —
  // the raid and the crew, which someone watching it wants to change — rather than at the
  // Build Phase's first.
  const experiments = state.committed ? FIRST_PULSE_EXPERIMENT_ROW : FIRST_EXPERIMENT_ROW
  return openFromGameMenu(state, "settings", "settings", section === "settings" ? FIRST_SETTING_ROW : experiments)
}

/**
 * A popup the game menu has a row for — Settings, Controls — opened from the game menu, which Esc then
 * goes back to on that row; or from the game by its shortcut (`d`, `?`), which Esc closes. Over no
 * other popup.
 */
function openFromGameMenu(state: BuildState, popup: Popup, row: GameMenuRow, highlight: number): BuildState {
  if (state.popup !== null && state.popup !== "game-menu") return state
  return pushPopup(state, popup, highlight, GAME_MENU_ROWS.indexOf(row))
}

/** The longest name Save game takes. */
const SAVE_NAME_LIMIT = 60

/** How long a note's line may be: one line, typed. */
const NOTE_LIMIT = 200

/** Why Save game cannot write this round, or `null`: a round of a mode that saves (a Skirmish's), on a screen that can
 *  write a file, at its Build Phase (the owner, 2026-11-12: "saving and loading game is always for the build phase"). */
export function saveRefusal(context: BuildContext, state: Pick<BuildState, "committed">): string | null {
  if (context.saveName === undefined) return "Only a Skirmish can be saved."
  if (context.saveDestination === undefined) return "This screen cannot write a save file."
  if (state.committed) return "Save game waits for the next Build Phase."
  return null
}

/** The game menu's `[v] Save game`: the popup that names the file, over the game menu, the name it last had typed in. */
function openSaveGame(context: BuildContext, state: BuildState): BuildState {
  const refused = saveRefusal(context, state)
  if (refused !== null) return { ...state, status: status(refused, "warning") }
  if (state.popup !== null && state.popup !== "game-menu") return state
  return { ...pushPopup(state, "save-game", 0, GAME_MENU_ROWS.indexOf("save")), saveField: context.saveName ?? state.saveField }
}

/**
 * The Controls and hotkeys page: from the game menu's `[c]` row, which Esc then goes back
 * to, on that row; or from the game by `?`, which Esc closes. Over a committed Build Phase too — a Pulse
 * is watched with keys as well. Opens over no popup but the game menu.
 */
function openControls(state: BuildState): BuildState {
  return openFromGameMenu(state, "controls", "controls", 0)
}

/**
 * The Activity logs window: from the game menu's `[a]` row, which Esc
 * then goes back to, on that row; over a committed Build Phase too, so a playtester can export what a
 * Pulse logged. It opens on the filter, and **freezes the list** — a copy of the log's entries: what the
 * window shows holds still while it is read, though every key pressed in it is logged as well.
 */
function openActivityLogs(context: BuildContext, state: BuildState): BuildState {
  const opened = openFromGameMenu(state, "activity-logs", "activity", ACTIVITY_FILTER_ROW)
  if (opened.popup !== "activity-logs") return opened
  return { ...opened, activityFrozen: context.activity?.entries() ?? [] }
}

/** One step of the window's filter, said in the notice with how many events it shows. With the
 *  window open the highlight goes to the Filter row, as a setting's step goes to its row; a driver may
 *  step it with the window closed. */
function stepActivity(context: BuildContext, state: BuildState, step: -1 | 1): BuildState {
  const next: BuildState = {
    ...state,
    activityFilter: stepActivityFilter(state.activityFilter, step),
    ...(state.popup === "activity-logs" ? { popupHighlight: ACTIVITY_FILTER_ROW } : {}),
  }
  return { ...next, status: status(activityFilterStatus(activityFilter(next), shownEntries(next).length)) }
}

/**
 * The window's export: counted (`activityExports`), so the session hands the text to the shell, and
 * confirmed in a message over the window — how many events, from which filter, and where they went —
 * which Esc closes back to the export row. Only from the window, where the player can see what it holds.
 */
function exportActivity(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== "activity-logs") return state
  const count = shownEntries(state).length
  return {
    ...showMessage(state, activityExportMessage(count, activityFilter(state), context.activityExportDestination), ACTIVITY_EXPORT_ROW),
    activityExports: state.activityExports + 1,
    status: status(activityExportStatus(count), "success"),
  }
}

/**
 * One step of a setting Settings shows, said in the notice — whichever tier it stands on: an
 * Experiment's is said as one ("Experiment - ..."), and a number at the end of its range stays and says
 * so; a player setting is recorded here and nowhere else — the live loop sees the new value, draws with
 * it and saves it.
 */
function adjustShownSetting(state: BuildState, field: ShownName, step: -1 | 1): BuildState {
  const spec = shownSetting(field)
  const highlight = state.popup === "settings" ? { popupHighlight: settingRow(field) } : {}
  if (spec.tier === "player") {
    const settings = adjustSetting(state.settings, field as keyof Settings, step)
    return { ...state, ...highlight, settings, status: status(`${spec.label}: ${spec.format(setting({ ...state, settings }, field))}.`) }
  }
  const { flags, changed } = stepExperiment(state.experiments, field as keyof Experiments, step)
  if (!changed) {
    const end = step > 0 ? "largest" : "smallest"
    return {
      ...state,
      ...highlight,
      status: status(`Experiment - ${spec.label} is already ${spec.format(setting(state, field))}, the ${end} value.`, "warning"),
    }
  }
  const later = spec.applies === "restart" ? " - applies after a restart" : ""
  return {
    ...state,
    ...highlight,
    experiments: flags,
    status: status(`Experiment - ${spec.label}: ${spec.format(setting({ ...state, experiments: flags }, field))}${later}.`),
  }
}

/** Why Watch last battle has nothing to play: no round has ended since the screen opened. */
export const NO_REPLAY = "No battle to watch yet: one is kept when a round ends."

/** Starts the Build Phase over, keeping the settings and the experiments — how an experiment marked "restart" takes
 *  effect. The last refused try is carried over so its sequence keeps counting up and the live loop never mistakes a new
 *  one for one it has already shown. */
function restartBuildPhase(context: BuildContext, state: BuildState): BuildState {
  const fresh = createBuildState(context, state.startCursor, state.viewport, state.experiments, state.settings)
  return {
    ...fresh,
    refusedTry: state.refusedTry,
    activityFilter: state.activityFilter,
    activityExports: state.activityExports,
    canReplay: state.canReplay,
    replayRequests: state.replayRequests,
    status: status("Build Phase restarted with these settings."),
  }
}

/** The export popup: the settings as text, from Settings (which Esc goes back to) or a driver. */
function exportSettings(state: BuildState): BuildState {
  if (state.popup !== null && state.popup !== "settings") return state
  return {
    ...pushPopup(state, "export", 0, SETTINGS_EXPORT_ROW),
    status: status("Settings exported - paste them into the pull request.", "success"),
  }
}

/** The export's text for this state — what the popup shows and what the session copies. */
export function exportText(context: BuildContext, state: BuildState): string {
  return formatSettingsExport({ settings: state.settings, experiments: state.experiments }, context.buildId)
}

function exportLineCount(context: BuildContext, state: BuildState): number {
  return exportText(context, state).trimEnd().split("\n").length
}

/** How many rows the open popup's list has — what `popupHighlight` indexes, and where Up/Down stop:
 *  the Nexus powers waiting, the game menu's rows, Settings' rows, the export's lines, the Controls
 *  page's key lines, the Activity logs window's filter, export and the entries it froze, the Battle
 *  Round screen's one row, and none in a message. */
function popupRowCount(context: BuildContext, state: BuildState): number {
  switch (state.popup) {
    case "nexus-powers":
      // The hand.
      return nexusPowers(context, state).pending.length
    case "game-menu":
      return GAME_MENU_ROWS.length
    case "settings":
      return SETTINGS_ROWS.length
    case "export":
      return exportLineCount(context, state)
    case "controls":
      return controlsLineCount()
    case "activity-logs":
      return activityRowCount(state)
    case "actions":
      // A building's actions, then the main actions.
      return panelActions(context, state).length
    case "build":
      return buildRowCount(context)
    default:
      return 0
  }
}

/** Settings, or the export opened from it, is showing. */
function inSettings(popup: Popup | null): boolean {
  return popup === "settings" || popup === "export"
}

/**
 * The message popup over whatever is open — which Esc then goes back to, on row `returnTo` — or over
 * the game. Any warning the screen needs to give once is one of these.
 */
function showMessage(state: BuildState, message: PopupMessage, returnTo = state.popupHighlight): BuildState {
  return { ...pushPopup(state, "message", 0, returnTo), message }
}

/**
 * Settings has just closed — by Esc back to the game menu, by `q`, by a click outside, whichever way —
 * with a setting changed that only takes effect when the Build Phase starts over: say so, once, in a
 * message popup. **When Settings closes rather than as the value changes**, so a player
 * stepping through a setting's values is not interrupted at every press, and one who puts it back
 * hears nothing; and **once per change**, so closing Settings again later does not repeat it — the
 * player may keep playing and restart when they choose. The notice says "applies after a
 * restart" at the change itself.
 */
function warnIfRestartNeeded(before: BuildState, next: BuildState): BuildState {
  if (!inSettings(before.popup) || inSettings(next.popup)) return next
  const pending = pendingRestart(next.startExperiments, next.experiments)
  if (pending.length === 0 || pending.join("\n") === next.restartWarned.join("\n")) return next
  // Over the game menu, going back from it lands on Restart, the row it points at.
  const restartRow = next.popup === "game-menu" ? GAME_MENU_ROWS.indexOf("restart") : next.popupHighlight
  return { ...showMessage(next, restartMessage(pending), restartRow), restartWarned: pending }
}

/**
 * One command, applied. `quit` passes through untouched — leaving the screen is not a Build Phase
 * concern, and the session that owns the disposer decides what it means, exactly as
 * `src/title-menu/list.ts` already does for the menu.
 */
export function applyBuildCommand(
  context: BuildContext,
  state: BuildState,
  command: BuildCommand,
): BuildState {
  // The arming ghost lasts until the player moves the cursor or tries to place.
  const moves = command.kind === "move-cursor" || command.kind === "click-tile" || command.kind === "place"
  const base: BuildState = moves && state.noSpotFound ? { ...state, noSpotFound: false } : state
  const applied = applyCommand(context, base, command)
  // Nothing armed, nothing to draw as a ghost.
  const next = applied.armed === null && applied.noSpotFound ? { ...applied, noSpotFound: false } : applied
  const result = warnIfRestartNeeded(base, next)
  // The dialog says nothing of its own in the notice, and lapses nothing either: the answer the round
  // opened with — how the last round went — is still there when the scene is over.
  return state.popup === "dialog" ? result : lapseStatus(state, result)
}

/**
 * **A status is the answer of the command that set it** (the owner wants the bottom
 * line to "offer contextual help"): a command that answers sets a new message, so one that leaves the
 * incoming message in place said nothing, and the old answer lapses — the notice then shows the
 * hint for where the keyboard is (`src/build/help.ts`). Compared by identity, which is exactly "did this
 * command set a status". A refusal about a tile lapses with the next move like any answer.
 */
function lapseStatus(before: BuildState, after: BuildState): BuildState {
  return after.status === before.status && after.status.text !== "" ? { ...after, status: NO_STATUS } : after
}

/**
 * A click outside the open popup, wherever it lands: the popup closes (the ones under it with it), and
 * the Battle Round screen says it was cancelled, as Esc there does. What else the click does — only
 * focus, never a placement or a pick — is the caller's.
 */
function dismissPopup(state: BuildState): BuildState {
  return closePopups(state)
}

function applyCommand(context: BuildContext, state: BuildState, command: BuildCommand): BuildState {
  switch (command.kind) {
    case "go-base":
      return goBase(context, state)

    case "go-enemy-nexus":
      return goEnemyNexus(context, state)

    case "dismiss":
      return dismissPopup(state)

    case "move-cursor":
      // Every key move, the fast move's jump included, drags the view at the margin: a jump does not
      // re-centre it (the owner turned "Shift centres" off).
      return withCursor(context, state, { x: state.cursor.x + command.dx, y: state.cursor.y + command.dy })

    case "click-tile": {
      // The dialog is read, not chosen from: a click anywhere shows the next line, and a stray one never
      // skips the scene (the mouse sends the same for a click on it or off it).
      if (state.popup === "dialog") return nextLine(context, state)
      const target = clampToMap({ x: command.x, y: command.y }, context.terrain)
      // Moving the rally point: a click moves it there, and a second click on the tile it stands on places it and
      // starts the round, as a building is placed.
      if (state.popup === "rally-point") {
        return target.x === state.cursor.x && target.y === state.cursor.y ? placeRallyPoint(context, state) : withClickedCursor(context, state, target)
      }
      // A click outside an open popup closes it and moves the cursor to where it landed — and does nothing else, so a
      // click meant to dismiss never also places or picks.
      if (state.popup !== null) {
        const dismissed = dismissPopup(state)
        if (state.committed) return dismissed
        return withClickedCursor(context, dismissed, target)
      }
      // The first click points, the second selects: a click on a tile the cursor is not on is Move; a click on the tile
      // it is on is Select — it places what is armed, or opens what the tile offers. Compared by tile, never by screen
      // cell. Committed build actions only look: the click moves the cursor.
      const onCursor = target.x === state.cursor.x && target.y === state.cursor.y
      if (!onCursor || state.committed) return withClickedCursor(context, state, target)
      return select(context, state)
    }

    case "arm":
      // From the build menu the ghost goes to the tile it was opened on; a row refused (too dear, or locked by the
      // tech tree) leaves the list open on it, the reason in the notice.
      if (state.popup === "build") {
        // Away from the base the cursor first goes to the nearest open ground in it, where the building is looked for.
        const inside = nearBase(context, state, state.cursor) ? null : nearestInBase(context, state, state.cursor)
        const from = inside === null ? state : withCursor(context, state, inside)
        const armed = armItem(context, closePopups(from), command.index)
        return armed.armed === null ? { ...state, status: armed.status } : armed
      }
      return armItem(context, state, command.index)

    case "open-build":
      return openBuild(context, state, command.row)

    case "place":
      return place(context, state)

    case "select":
      return select(context, state)

    case "remove": {
      const lock = editLock(state)
      if (lock !== null) return { ...state, status: lock }
      const target = plannedAt(context, state.planned, state.cursor)
      if (target === null) return { ...state, status: status("Nothing planned under the cursor.", "warning") }
      // Nothing planned gives build range this phase, so no other building ever needs the one removed. What was taken
      // on it goes with it, its upgrades refunded.
      const gone = takenOn(context, state, target)
      return {
        ...state,
        ...gone.state,
        planned: state.planned.filter((placement) => placement.ordinal !== target.ordinal),
        status: status(`${displayName(context, target.contentId)} removed, ${costOf(context, target.contentId) + gone.refund} refunded.`),
      }
    }

    case "building-action":
      if (state.popup === "actions") return underActions(context, state, command)
      return buildingAction(context, state, command.key)

    case "undo": {
      // In the hand, `u` gives back this round's power, to pick another.
      if (state.popup === "nexus-powers") return unpickNexus(context, state)
      // The planned building under the cursor, or else the last one placed (the owner, 2026-12-20: "just doing 'u' would
      // undo the last building, but hovering over another building and doing 'u' would undo that building
      // specifically"). From the panel's actions, the keyboard goes back to the map: what they were for is gone.
      const from = state.popup === "actions" ? closePopups(state) : state
      const lock = editLock(from)
      if (lock !== null) return { ...state, status: lock }
      const here = plannedAt(context, from.planned, from.cursor)
      if (here !== null) {
        const gone = takenOn(context, from, here)
        return {
          ...from,
          ...gone.state,
          planned: from.planned.filter((placement) => placement.ordinal !== here.ordinal),
          status: status(`${displayName(context, here.contentId)} undone, ${costOf(context, here.contentId) + gone.refund} refunded.`),
        }
      }
      const last = from.planned[from.planned.length - 1]
      if (last === undefined) return { ...from, status: status("Nothing to undo.", "warning") }
      const gone = takenOn(context, from, last)
      return {
        ...from,
        ...gone.state,
        planned: from.planned.slice(0, -1),
        status: status(`${displayName(context, last.contentId)} undone, ${costOf(context, last.contentId) + gone.refund} refunded.`),
      }
    }

    case "cancel":
      return cancel(state)

    case "back":
      return goBack(state)

    case "open-game-menu":
      return openPopup(state, "game-menu")

    case "pick-nexus":
      return pickNexus(context, state, command.index)


    case "open-battle-round":
      // Pressed again with the cursor already the rally point — the card's `[s] Start Battle` clicked — it is what `s`
      // is there: the rally point placed where it stands, and the round started.
      if (state.popup === "rally-point") return placeRallyPoint(context, state)
      // From a popup's own Start Battle row.
      return openBattleRound(context, state.popup === "game-menu" || (state.popup !== null && PANEL_POPUPS.has(state.popup)) ? closePopups(state) : state)

    case "place-rally-point":
      return placeRallyPoint(context, state)

    case "start-pulse":
      // A driver's open-then-start: with the cursor as the rally point, Start is placing it where it stands.
      // Meaningless anywhere else, as a stray "3" is before anything is armed.
      return state.popup === "rally-point" ? placeRallyPoint(context, state) : state

    case "look-at":
      return lookAt(context, state, { x: command.x, y: command.y })

    case "dialog-next":
      return nextLine(context, state)

    case "pulse-failed":
      return {
        ...closePopups(state),
        committed: false,
        status: status(`The Battle Round could not start: ${command.reason}`, "danger"),
      }

    case "highlight": {
      // The panel's actions and the build menu are one menu (the owner, round 9: "a unique menu on the left that can
      // navigate up and down"): Down past the last action into the build menu under Build, Up past its first building
      // back onto Build. A tap past either end of the whole comes round.
      const crossed = crossPanel(context, state, command.delta, command.jump === true, command.wrap === true)
      if (crossed !== null) return crossed
      // A tap past an end comes round (`wrap`), so the last row is one Up from the top; a held key stops at the end — holding
      // a key down "should quickly move to the bottom and stay there" — with no flicker at each auto-repeat. The fast
      // move goes all the way to one end. A popup's window follows its highlight (`src/build/popup.ts`).
      const step = (index: number, count: number): number => stepListIndex(index, count, command.delta, command.jump === true, command.wrap === true)
      if (state.popup === null) return state
      return { ...state, popupHighlight: step(state.popupHighlight, popupRowCount(context, state)) }
    }

    case "activate": {
      // In a popup, Enter/Space send what the highlighted row names (`src/build/keyboard.ts`); this is
      // what is left when there is no row to press — the Nexus powers once the pick is made.
      // Enter on the power kept closes the hand; with nothing dealt it only says so.
      if (state.popup === "nexus-powers" && nexusPowers(context, state).pending.length === 0) {
        return state.nexusPick === null ? { ...state, status: status("No Nexus power waiting.", "warning") } : closePopups(state)
      }
      return state
    }

    case "open-nexus-powers": {
      if (context.spectating === true) return refuseSpectating(state)
      // The hand in the panel's top part, as the build menu is (the owner, 2026-12-20: "the nexus powers now would fit
      // naturally on the left-menu, just like selecting a building"); the cursor stays where it was, for Esc.
      if (state.popup === "nexus-powers") return state
      // Over an armed building too, which it gives back when it closes.
      if (state.popup === "actions" || state.popup === "build") return openNexus(closePopups(state))
      return openNexus(state)
    }

    case "open-settings":
      return openSettings(state, command.section)

    // A driver may change a setting with the popup closed; a player reaches these only through it.
    case "experiment-adjust":
    case "setting-adjust":
      return adjustShownSetting(state, command.field, command.step)

    case "select-row":
      if (state.popup === null) return state
      return { ...state, popupHighlight: stepListIndex(command.row, popupRowCount(context, state), 0) }

    case "restart":
      return restartBuildPhase(context, state)

    case "replay-battle":
      if (!state.canReplay) return { ...state, status: status(NO_REPLAY, "warning") }
      return { ...closePopups(state), replayRequests: state.replayRequests + 1 }

    case "export-settings":
      return exportSettings(state)

    case "open-controls":
      return openControls(state)

    case "open-activity-logs":
      return openActivityLogs(context, state)

    case "open-save-game":
      return openSaveGame(context, state)

    case "save-name":
      return state.popup !== "save-game" ? state : { ...state, saveField: command.text === undefined ? state.saveField.slice(0, -1) : `${state.saveField}${command.text}`.slice(0, SAVE_NAME_LIMIT) }

    case "save-game":
      if (state.popup !== "save-game") return state
      if (state.saveField.trim() === "") return { ...state, status: status("Name the save first.", "warning") }
      return { ...state, saveRequests: state.saveRequests + 1, status: status(`Saving ${state.saveField}...`) }

    case "open-note":
      // Over whatever is open, the Battle Round included: a note is about the moment, whatever it is.
      if (state.popup === "note" || state.popup === "save-game") return state
      return { ...pushPopup(state, "note", 0), noteField: "", status: status("Note: what did you notice? [enter] saves it with this moment.") }

    case "note-text":
      return state.popup !== "note" ? state : { ...state, noteField: command.text === undefined ? state.noteField.slice(0, -1) : `${state.noteField}${command.text}`.slice(0, NOTE_LIMIT) }

    case "save-note":
      return state.popup !== "note" ? state : { ...state, noteRequests: state.noteRequests + 1, status: status("Saving the note...") }

    case "note-result":
      return command.ok ? { ...popPopup(state), noteField: "", status: status(command.text, "success") } : { ...state, status: status(command.text, "danger") }

    case "save-result":
      return command.ok ? { ...closePopups(state), status: status(command.text, "success") } : { ...state, status: status(command.text, "danger") }

    case "activity-filter":
      return stepActivity(context, state, command.step)

    case "export-activity":
      return exportActivity(context, state)

    case "quit":
      return state

    default:
      return state
  }
}

/**
 * **The build menu shows under the main actions** while it holds the keyboard, and while Build is highlighted in the
 * panel's actions with no context's actions between (the owner, round 9: "having the build selected should already show
 * the buildings below. If the player presses down, that will move into the next selection").
 */
export function buildListShown(context: BuildContext, state: BuildState): boolean {
  if (state.popup === "build") return true
  if (state.popup !== "actions" || panelBuildingActions(context, state).length > 0) return false
  return panelActions(context, state)[state.popupHighlight]?.command.kind === "open-build"
}

/** Up or Down across the seam between the panel's actions and the build menu under them, or `null` to move inside the
 *  list as usual. A held key crosses the seam too; only a tap comes round from one end of the whole to the other. */
function crossPanel(context: BuildContext, state: BuildState, delta: number, jump: boolean, wrap: boolean): BuildState | null {
  if (jump || delta === 0 || context.buildMenu.length === 0) return null
  const actions = panelActions(context, state)
  const buildRow = actions.findIndex((row) => row.command.kind === "open-build")
  if (state.popup === "actions" && panelBuildingActions(context, state).length === 0 && buildRow === actions.length - 1) {
    const intoList = (index: number): BuildState => ({ ...pushPopup(closePopups(state), "build", index), status: NO_STATUS })
    if (delta > 0 && state.popupHighlight === buildRow) return intoList(0)
    if (delta < 0 && state.popupHighlight === 0 && wrap) return intoList(context.buildMenu.length - 1)
    return null
  }
  if (state.popup === "build") {
    const back = (row: number): BuildState => ({ ...pushPopup(closePopups(state), "actions", row), status: NO_STATUS })
    if (delta < 0 && state.popupHighlight === 0) return buildRow < 0 ? null : back(buildRow)
    if (delta > 0 && state.popupHighlight === context.buildMenu.length - 1 && wrap) return back(0)
  }
  return null
}

/** A building's action done from its row in the panel's actions: done as its key does on the map, then the keyboard
 *  back on the map; refused, the actions keep it on the same row. */
function underActions(context: BuildContext, state: BuildState, command: BuildCommand): BuildState {
  const done = applyCommand(context, { ...state, popup: null, popupUnder: [] }, command)
  // Taken, the keyboard goes back to the map, the building's card showing what changed (the owner, round 8: "You press
  // enter, and it goes back to the barracks, which is still showing the barracks information"). Refused, it stays.
  if (done.fitted !== state.fitted || done.held !== state.held) return { ...done, popupHighlight: 0 }
  const reopened: BuildState = { ...done, popup: "actions", popupUnder: state.popupUnder, popupHighlight: state.popupHighlight }
  return { ...reopened, popupHighlight: Math.min(state.popupHighlight, panelActions(context, reopened).length - 1) }
}

/** What was taken on a planned building that is going — its order given, its upgrades bought and its modes switched
 *  this Build Phase — gone with it: the state without them, and what they cost, refunded. */
function takenOn(context: BuildContext, state: BuildState, building: Readonly<{ anchor: Coord }>): Readonly<{ state: Pick<BuildState, "held" | "fitted">; refund: number }> {
  const key = anchorKey(building.anchor)
  const fitted = state.fitted.filter((taken) => taken.anchor !== key)
  return { state: { held: state.held.filter((each) => each !== key), fitted }, refund: fittedCost(context, state) - fittedCost(context, { ...state, fitted }) }
}

/**
 * **A building's action, by its key** (`building-action`), on the building of the player's the cursor is on: an order
 * given, or taken back (Hold production, Resume production); an upgrade bought, spending its price at once, or — bought
 * this Build Phase — undone and refunded; a mode switched to, its price spent, and switching back to the mode the
 * building opened the phase in refunds it. Refused, saying why, away from a building of the player's, for a key its
 * card does not list, for an upgrade or a mode it cannot afford or whose requirement is not met, and for the mode
 * already in force.
 */
function buildingAction(context: BuildContext, state: BuildState, hotkey: string): BuildState {
  const lock = editLock(state)
  if (lock !== null) return { ...state, status: lock }
  const target = state.armed === null ? buildingAtTile(context, state.planned, state.cursor) : null
  const row = target === null ? undefined : buildingActions(context, state, target).find((each) => each.hotkey === hotkey)
  if (target === null || row === undefined) {
    return { ...state, status: status("Move the cursor onto a building of yours to use its actions.", "warning") }
  }
  const key = anchorKey(target.anchor)
  const name = displayName(context, target.contentId)
  const { action } = row
  if (action.kind === "order") {
    const order = ORDERS[action.order ?? ""]
    const given = state.held.includes(key)
    return {
      ...state,
      held: given ? state.held.filter((each) => each !== key) : [...state.held, key],
      status: status(order === undefined ? "" : given ? order.undone(name) : order.given(name)),
    }
  }
  const actions = actionsOf(context, target.contentId)
  const mine = (taken: Readonly<{ anchor: string; action: string }>): boolean => taken.anchor === key
  if (action.kind === "upgrade" && row.value === "undo") {
    // Bought this Build Phase: undone, as a placed building is, and what was bought on top of it goes with it.
    const needs = (id: string): readonly string[] => actions.find((each) => each.id === id)?.requires?.actions ?? []
    const fitted = state.fitted.filter((taken) => !(mine(taken) && (taken.action === action.id || needs(taken.action).includes(action.id))))
    const refund = fittedCost(context, state) - fittedCost(context, { ...state, fitted })
    return { ...state, fitted, status: status(`${name}: ${action.label} undone, ${refund} refunded.`) }
  }
  if (row.value === "on") return { ...state, status: status(`${name} is already set to ${action.label}.`, "warning") }
  if (row.refusal !== undefined) return { ...state, status: status(row.refusal, "warning") }
  if (action.kind === "upgrade") {
    return {
      ...state,
      fitted: [...state.fitted, { anchor: key, action: action.id }],
      status: status(`${name}: ${action.label}, ${action.cost ?? 0} spent. It keeps it for the rest of the battle.`),
    }
  }
  // A mode: in place of whatever mode of its set was switched to this Build Phase — and nothing at all for the mode
  // the building opened the phase in, back where it was and refunded.
  const set = modeSet(action)
  const ofSet = (taken: Readonly<{ anchor: string; action: string }>): boolean =>
    mine(taken) && actions.some((each) => each.id === taken.action && each.kind === "mode" && modeSet(each) === set)
  const opened = modeIn(actions, fittingsOf(target.contentId), set) === action.id
  const fitted = [...state.fitted.filter((taken) => !ofSet(taken)), ...(opened ? [] : [{ anchor: key, action: action.id }])]
  const cost = action.cost ?? 0
  return { ...state, fitted, status: status(`${name} set to ${action.label}${opened || cost === 0 ? "" : `, ${cost} spent`}. It stays so until switched again.`) }
}

/** The building covering a tile, standing or planned, or `null` — what the card under the cursor shows. */
export function buildingAtTile(
  context: BuildContext,
  planned: readonly PlannedPlacement[],
  tile: Coord,
): Readonly<{ contentId: string; anchor: Coord; planned: boolean }> | null {
  const plannedHere = plannedAt(context, planned, tile)
  if (plannedHere !== null) return { contentId: plannedHere.contentId, anchor: plannedHere.anchor, planned: true }
  for (const building of context.standing) {
    const footprint = context.registry.get(building.contentId).footprint
    if (tilesOf(building.anchor, footprint).some((t) => sameTile(t, tile))) {
      return { contentId: building.contentId, anchor: building.anchor, planned: false }
    }
  }
  return null
}

/**
 * A new terminal size: re-fit the viewport and let the camera settle inside it, keeping the cursor
 * where it was. A resize is not a command — nobody pressed anything — so it is its own entry point
 * rather than a member of the vocabulary.
 */
export function withViewport(
  context: BuildContext,
  state: BuildState,
  viewport: Viewport,
): BuildState {
  const margin = marginOf(context, viewport)
  const { dialog } = state
  return {
    ...state,
    viewport,
    camera: followCursor(state.camera, state.cursor, viewport, context.terrain, margin),
    // The camera the dialog gives back fits the new view too.
    ...(dialog === null ? {} : { dialog: { ...dialog, camera: followCursor(dialog.camera, dialog.cursor, viewport, context.terrain, margin) } }),
  }
}
