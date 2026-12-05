// The Build Phase's pure reducer: a command in, the next state out. No terminal, no frame, no
// clock — the same separation `src/title-menu/list.ts` draws for the menu, so every claim about scrolling
// and placement is checkable without a TTY.

import type { Supply } from "../content/supply.ts"
import { supplyOf } from "../content/supply.ts"
import type { LogEntry } from "../log/logger.ts"
import { footprintCentre, footprintExtent, inBounds, tilesOf } from "../engine/geometry/coords.ts"
import type { ContentRegistry } from "../content/index.ts"
import { baseContentId, fittedId, fittingsOf } from "../content/fitted.ts"
import { stepListIndex } from "../terminal/list-keys.ts"
import type { Coord, MapTerrain } from "../engine/geometry/types.ts"
import { TERRAIN } from "../engine/geometry/types.ts"
import type { MatchState } from "../engine/state/types.ts"
import type { BuildingActionCard, BuildingCard, PowerCard, Schedule } from "../armies/types.ts"
import { ORDERS, actionKey, fittingsWith, modeIn, modeSet } from "../armies/actions.ts"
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
  Ack,
  BuildCommand,
  CommanderAbsence,
  ConstructItem,
  FieldEntity,
  Focus,
  IncomingEntity,
  MapEdgeStyle,
  MenuEntry,
  NexusPowerOption,
  Popup,
  PlannedPlacement,
  PopupMessage,
  StandingStructure,
  DialogLine,
  BannerStance,
  PlantedBanner,
} from "./types.ts"
import { bannerSpot, capitalised, currentBanner, defaultBanner } from "./banner.ts"

/** Everything about the screen that never changes while it is open. Split from the state proper so
 *  the reducer's signature says plainly which half a command can move. */
export type BuildContext = Readonly<{
  terrain: MapTerrain
  registry: ContentRegistry
  catalog: readonly ConstructItem[]
  standing: readonly StandingStructure[]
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
   * Which round of a mission this Build Phase plans, and how many the mission has: the Battle
   * Round screen's number and the top bar's "round 2 of 3". Absent: round 1 of a Build Phase with no
   * mission — every context the tests build by hand.
   */
  round?: Readonly<{
    number: number
    of: number
    /** Where the round's match stands in the mode that plays it, when the mode says — a mode's own stage, as the retired runs said "battle 2 of
     *  3" — said in the top bar before the round. Absent: a story mission's round, which needs no more. */
    stage?: string
  }>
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
  carried?: MatchState | null
  /** What else is on the map: survivors of both sides, and a scripted side's structures. */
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
  /** The bottom line's first answer when this Build Phase opens — how the last round ended. */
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
   * sides are scripts — so the menu is only Explore Map and Start next round: no Nexus Pulse row, no credits line, no
   * buildings, and Start begins the round at once. Absent: a player plans it.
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
   * **The battle banner's default** (the Battle banner Experiment): where the round sends the player's troops when the
   * player plants no banner — the enemy's Nexus, aggressive; or the place the level sends them, defensive, since
   * they hold it — with its name in the player's words. Worked out by the shell (`src/cli/pulse-run.ts`). Absent: the
   * enemy's Nexus on the map, or else the nearest enemy (`defaultBanner`, `banner.ts`).
   */
  bannerDefault?: Readonly<{ tile: Coord; name: string; stance: BannerStance }>
  /** The places on the map with a name the player reads ("the line"): what the banner says it stands on. Absent: none. */
  landmarks?: readonly Readonly<{ name: string; x: number; y: number; width: number; height: number }>[]
  /** The banner planted last round, which this round's opens with (`BuildState.banner`). Absent: the default. */
  placedBanner?: PlantedBanner | null
}>

/** A popup under the open one, and the row of it to come back to (`BuildState.popupUnder`). */
export type PopupLevel = Readonly<{ popup: Popup; highlight: number }>

export type BuildState = Readonly<{
  cursor: Coord
  camera: Camera
  viewport: Viewport
  /**
   * Index into `catalog`, or `null` for nothing armed. **A structure is armed only while the battlefield has
   * focus**: every way focus leaves the battlefield — Tab, Esc, a placement from the
   * menu — disarms, so the screen is always in one of a few plain modes: the menu (no cursor), placing
   * (a row marked active, the cursor carrying its ghost), Explore Map (the bare cursor, and the side
   * panel showing what is under it — `exploring`), or plain navigation (the bare cursor, the menu
   * still drawn beside it).
   */
  armed: number | null
  /**
   * Where the battlefield's current activity — placing, or Explore Map — was started from, and so where
   * finishing it goes back to: `map` when it began on the map (a
   * digit pressed there, Enter/Space or `e` in plain navigation) — a placement and Esc then leave the
   * keyboard on the map in plain navigation; `menu` when it began on the menu (Enter/Space or a click
   * on its row, a digit while the menu had the keyboard) — they go back to the menu. Meaningless while
   * nothing is under way.
   */
  returnTo: Focus
  /**
   * Arming found no spot for the building within reach of the cursor (`TUNING.armSearchTiles`), so the
   * cursor stepped one tile right and one down and the preview is drawn as the building itself rather
   * than the refusal's block of `x` — until the player moves the
   * cursor or tries to place, after which the refusal is drawn as usual. Pure: set by arming, cleared
   * by the next move, click or placement.
   */
  noSpotFound: boolean
  /** Which half of the screen the arrow keys and Enter/Space belong to (docs/system-design/input.md).
   *  Reducer state, not adapter state, so a driver can assert it and the bottom line's hint can say it. */
  focus: Focus
  /**
   * **Explore Map**: the panel is a
   * card for what is under the cursor, following it as it moves, headed by the Explore Map row in the
   * active style, `[e] Explore Map  >`, over a separator. Reached only by `e`, the menu's first entry,
   * and Enter/Space in plain navigation; `e` again, Esc, `x` or a click on the panel go back to where
   * it was opened from (`returnTo`). Only ever true while the battlefield has focus and nothing is armed (read
   * it through `mapMode` or `exploring`).
   *
   * **Tab and a click on the map do not open it**: they arrive in plain navigation,
   * with the menu still drawn beside the map, so a player who clicks around the map with the mouse can
   * still click a building on the menu and have it armed at once.
   */
  exploreMap: boolean
  /** The last thing a command asked to have acknowledged on screen — see `Ack`. */
  ack: Ack | null
  /**
   * The last placement that was tried and refused, with a sequence number and no clock, the way `ack`
   * is: the live loop flashes the cursor there for a moment from when it first sees a new `seq`
   * (for `TUNING.refusedCursorMs`). Counts up across a restart.
   */
  refusedTry: Readonly<{ seq: number; tile: Coord }> | null
  /**
   * The last time a menu row handed the keyboard to the map — a building armed, or Explore Map opened,
   * from the menu — with a sequence number and no clock, the way
   * `ack` is: the live loop flies the **focus arrow** from that row to the cursor and then blinks the
   * cursor, from when it first sees a new `seq`. Not bumped by Tab, a click on the map, a digit or `e`
   * while the map already has the keyboard, or anything on the way back. Counts up across a restart.
   */
  handoff: Readonly<{ seq: number; entry: number }> | null
  /** Index into `menuEntries(context)` — the side panel's highlighted entry. Drawn only while the
   *  menu has focus; kept while it does not, so Tab returns to the same row. */
  menuHighlight: number
  /**
   * The menu highlight is not drawn: the last thing that worked the menu was the mouse (the owner:
   * "the selected state only makes sense when using the keyboard, but using the
   * mouse should activate what is being clicked"). A click activates rather than selects, so after
   * one the menu shows no "highlighted, not yet chosen" bar. The first menu key after it (Up, Down,
   * Left, Right, Enter, Space) only shows the bar again, on the row it remembers, and does nothing
   * else — a key that acted on a row the player could not see would be a surprise.
   */
  highlightHidden: boolean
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
  /** The last command's answer, which the bottom line shows: what just happened, or why it did not.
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
  /** The Build Phase is done: the plan is frozen and every state-changing command is refused from here
   *  on. With a Pulse to start (`BuildSession`'s `startPulse`) the Battle Round plays from this moment. */
  committed: boolean
  /** Which Pulse of the mission this Build Phase is planning — "Battle Round 1" — from the context's
   *  round (the mission's loop counts it up), 1 without one. */
  pulseNumber: number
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
  /** How many times Save game has been asked to write, counting up: the session hands the round, the plan and the name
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
  /** **The rally point** the player placed (the Battle banner Experiment), or `null` for the round's default
   *  (`defaultBanner`): where Start Battle Round puts the cursor, and what starting the round hands the match. */
  banner: PlantedBanner | null
  /** While the cursor is the rally point (the `banner-place` popup): where the keyboard, the cursor and the camera
   *  were when Start Battle Round was pressed, given back by Esc, as the dialog gives back the round's. */
  bannerFrom: Readonly<{ cursor: Coord; camera: Camera; focus: Focus; exploreMap: boolean }> | null
}>

/**
 * The tile the cursor opens on when nothing has been pointed at yet: the player's Nexus — its
 * centre tile, the way the cursor points at every structure (the owner: "or on
 * top of the nexus by default"). Found by the Nexus flag on its content definition, never by an id;
 * `null` for a map with no Nexus standing on it.
 */
export function nexusTile(context: Pick<BuildContext, "registry" | "standing">): Coord | null {
  const nexus = context.standing.find((structure) => context.registry.get(structure.contentId).nexus === true)
  if (nexus === undefined) return null
  const centre = footprintCentre(context.registry.get(nexus.contentId).footprint)
  return { x: nexus.anchor.x + centre.x, y: nexus.anchor.y + centre.y }
}

/**
 * What the plan has cost so far, summed from the plan itself rather than tracked beside it. Two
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
  // Map-first: the Build Phase opens with the keyboard on the map, the cursor beside the player's Nexus.
  const nexus = nexusTile(context)
  const beside = nexus === null ? cursor : openGroundNear(context, [], nexus)
  const start = clampToMap(beside, context.terrain)
  const opened: BuildState = {
    cursor: start,
    camera: followCursor({ x: 0, y: 0 }, start, viewport, context.terrain, marginOf(context, viewport)),
    viewport,
    armed: null,
    returnTo: "map",
    noSpotFound: false,
    exploreMap: true,
    ack: null,
    refusedTry: null,
    handoff: null,
    // The menu, on its first entry, Explore Map (the owner: "When the build mode
    // is launched, the focus should be on the Menu, at the Explore Map option").
    focus: "map",
    menuHighlight: entryOfConstruct(0),
    highlightHidden: false,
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
    pulseNumber: context.round?.number ?? 1,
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
    banner: context.placedBanner ?? null,
    bannerFrom: null,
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
 * Why a command that edits the plan (arm, place, remove, undo) — or opens the Battle Round screen — is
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
  if (state.committed) return status("The plan is locked in.", "warning")
  if (state.popup !== null) return status("Close the popup first: [esc].", "warning")
  return null
}

/**
 * The side panel's menu, in the order Up/Down walk it — Explore Map first, then the Nexus Pulse row, every building row, and Start Battle Round last.
 * Derived from the catalog rather than stored, so the highlight and the rows drawn can
 * never disagree about how many there are.
 */
export function menuEntries(context: BuildContext): readonly MenuEntry[] {
  return [
    { kind: "explore" },
    { kind: "nexus" },
    ...context.catalog.map((_, index) => ({ kind: "construct" as const, index })),
    { kind: "start" },
  ]
}

/** Where the two entries above the building rows sit in `menuEntries`. */
export const EXPLORE_ENTRY = 0
export const NEXUS_ENTRY = 1

/**
 * **Where the keyboard is** — the menu, or the map in one of its three modes (docs/system-design/ui-patterns.md, "The
 * screen and the keyboard"): **placing** a building (its ghost at the cursor, its card in the panel),
 * **Explore Map** (the panel describes what is under the cursor), or **plain navigation** (the bare
 * cursor, the menu beside it). Derived from the stored fields — `focus`, `armed`, `exploreMap` — in
 * this one place, so every reader agrees. A committed plan's map is only looked at: plain navigation.
 */
export type MapMode = "menu" | "placing" | "explore" | "plain"

export function mapMode(state: Pick<BuildState, "focus" | "committed" | "armed" | "exploreMap">): MapMode {
  if (state.focus === "menu") return "menu"
  if (state.committed) return "plain"
  if (state.armed !== null) return "placing"
  // Map-first: the cursor is the hover; there is no plain navigation any more.
  return "explore"
}

/** Whether the screen is in **Explore Map**: the side panel shows what is under the cursor in place
 *  of the menu. */
export function exploring(state: BuildState): boolean {
  return mapMode(state) === "explore"
}

/**
 * Whether the side panel is a **card** rather than the menu: Explore
 * Map's, for what is under the cursor, or — while a building is being placed — that building's own,
 * "to allow players to read more details about the thing that is going to be placed". Either way the
 * row that opened it heads the card, drawn active, and a click anywhere on the panel goes back, as Esc
 * does.
 */
export function cardShowing(state: BuildState): boolean {
  return cardEntry(state) !== null
}

/** The menu entry the showing card belongs to — the building being placed, or Explore Map — or `null`
 *  while the panel shows the menu. The card's header is that row, drawn active. */
export function cardEntry(state: BuildState): number | null {
  const mode = mapMode(state)
  if (mode === "placing" && state.armed !== null) return entryOfConstruct(state.armed)
  return mode === "explore" ? EXPLORE_ENTRY : null
}

/** How many entries sit above the building rows. */
const ENTRIES_BEFORE_CONSTRUCT = 2

/** The menu entry a building row is — so arming by digit moves the highlight onto its row, and focus
 *  back on the menu lands where the player's attention already is. */
export function entryOfConstruct(index: number): number {
  return index + ENTRIES_BEFORE_CONSTRUCT
}

/** The menu's last entry, Start Battle Round: the one after the last building row of a catalog this long. */
export function startEntry(catalogSize: number): number {
  return entryOfConstruct(catalogSize)
}

/** The Nexus powers as the popup shows them: the hand still waiting for a pick (a few dealt, one to keep), and
 *  what is active — every power kept this mission that lasts, and this Build Phase's pick once made. */
export type NexusPowers = Readonly<{
  pending: readonly Readonly<{ index: number; option: NexusPowerOption }>[]
  active: readonly Readonly<{ name: string; description: string }>[]
}>

/** Whether what a power does lasts once kept — everything but credits and called-up units, spent where they are
 *  given: the credits on the plan, the units set down as the round starts, to stay as units like any other. */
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
 * The cursor points at a structure's **centre tile**, not its anchor — the same convention the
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
 * Enter, and the bottom line's live reading of the armed preview, word for word. Names the tile when
 * the reason is about one (the rule in docs/system-design/presentation.md: the player can fix it rather than guess).
 */
export function refusalText(refusal: Refusal): string {
  return refusal.tile === undefined
    ? `Cannot build here: ${refusal.reason}.`
    : `Cannot build here: ${refusal.reason} at ${refusal.tile.x},${refusal.tile.y}.`
}

/** Every tile a plan already claims, planned and standing alike, keyed `x,y`. Rebuilt per check
 *  rather than cached: a Build Phase's plan is a handful of structures, and a stale cache is a bug that
 *  costs more than the scan ever could. */
function claimedTiles(
  context: BuildContext,
  planned: readonly PlannedPlacement[],
): Map<string, string> {
  const claimed = new Map<string, string>()
  // Every building on the map, a scripted side's included: it blocks a placement like the player's own. A unit, the
  // player's or the enemy's, walks out from under a new building as the Pulse starts (`makeRoom`, `src/match/make-room.ts`),
  // so it claims nothing here.
  for (const { contentId, anchor } of buildingsOn(context, planned)) {
    for (const tile of tilesOf(anchor, context.registry.get(contentId).footprint)) claimed.set(`${tile.x},${tile.y}`, contentId)
  }
  return claimed
}

/** The short, plain name a message uses for a content id — "barracks", not
 *  "structure.citizen.barracks". */
export function shortName(context: BuildContext, contentId: string): string {
  return context.registry.get(contentId).short
}

/** The menu's row for a content id, or `undefined` for content the menu does not sell (the standing
 *  structures). The one catalog lookup by content. */
export function catalogItem(context: Pick<BuildContext, "catalog">, contentId: string): ConstructItem | undefined {
  return context.catalog.find((row) => row.contentId === baseContentId(contentId))
}

/** A structure's name as the menu writes it ("Barracks"), for a sentence that starts with it; for anything
 *  the menu does not sell, its card's title ("Citizen Nexus"), or its short name when it has no card. */
export function displayName(context: BuildContext, contentId: string): string {
  return catalogItem(context, contentId)?.label ?? cardTextFor(contentId)?.title ?? shortName(context, contentId)
}

/**
 * **The tech tree's lock**: the structures a menu row still needs standing for the player before it can be built,
 * none when it can. What stands is what stood as the Build Phase opened — a building planned this round unlocks
 * what it leads to next round, once it stands — so a row is locked or open for the whole phase.
 */
export function missingFor(context: Pick<BuildContext, "standing">, item: ConstructItem): string[] {
  const standing = new Set(context.standing.map((structure) => baseContentId(structure.contentId)))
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
 * One thing a building lets the player do, under its own key: what Explore Map's card lists for a building of the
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
export function actionsOf(context: Pick<BuildContext, "catalog">, contentId: string): readonly BuildingActionCard[] {
  return catalogItem(context, baseContentId(contentId))?.actions ?? []
}

/** The building of the player's, standing or planned, whose anchor is `key` (`anchorKey`). */
function structureAt(context: BuildContext, planned: readonly PlannedPlacement[], key: string): Readonly<{ contentId: string; anchor: Coord }> | undefined {
  return [...planned, ...context.standing].find((structure) => anchorKey(structure.anchor) === key)
}

/** What a building carries as this Build Phase leaves it: what it carried as the phase opened (its content id), with
 *  every upgrade and mode taken on it since, in its card's order (`fittingsWith`). */
function fittingsNow(context: BuildContext, state: Pick<BuildState, "fitted">, structure: Readonly<{ contentId: string; anchor: Coord }>): string[] {
  const actions = actionsOf(context, structure.contentId)
  const key = anchorKey(structure.anchor)
  let fittings = fittingsOf(structure.contentId)
  for (const taken of state.fitted) {
    const action = taken.anchor === key ? actions.find((each) => each.id === taken.action) : undefined
    if (action !== undefined) fittings = fittingsWith(actions, fittings, action)
  }
  return fittings
}

/**
 * **The content id a building of the player's starts the Battle Round with**: its base's, carrying every upgrade it has
 * and the mode it is in once this Build Phase's are taken (`fittedId`, `src/content/fitted.ts`) — its own id for one
 * that carries nothing, so a plan that takes no action starts every building exactly as before.
 */
export function fittedContentOf(context: BuildContext, state: Pick<BuildState, "fitted">, structure: Readonly<{ contentId: string; anchor: Coord }>): string {
  return fittedId(baseContentId(structure.contentId), fittingsNow(context, state, structure))
}

/** Every building of the player's whose content this Build Phase changes — an upgrade bought on it, its mode switched
 *  — and the content id it starts the Battle Round with: what the opening gives it (`refits`, `src/match/opening.ts`). */
export function refitsOf(context: BuildContext, state: Pick<BuildState, "fitted" | "planned">): Readonly<{ anchor: Coord; contentId: string }>[] {
  const keys = new Set(state.fitted.map((taken) => taken.anchor))
  return [...context.standing, ...state.planned].flatMap((structure) => {
    if (!keys.has(anchorKey(structure.anchor))) return []
    const contentId = fittedContentOf(context, state, structure)
    return contentId === structure.contentId ? [] : [{ anchor: structure.anchor, contentId }]
  })
}

/** What the upgrades bought and the modes switched this Build Phase cost, together. */
function fittedCost(context: BuildContext, state: Pick<BuildState, "fitted" | "planned">): number {
  return state.fitted.reduce((total, taken) => {
    const structure = structureAt(context, state.planned, taken.anchor)
    const action = structure === undefined ? undefined : actionsOf(context, structure.contentId).find((each) => each.id === taken.action)
    return total + (action?.cost ?? 0)
  }, 0)
}

/** Why `action` cannot be taken on a building carrying `fittings` now, or `null`: an upgrade it needs not yet taken, a
 *  building it needs not standing as the Build Phase opened, or its price past what is left. */
function actionRefusal(context: BuildContext, state: BuildState, actions: readonly BuildingActionCard[], fittings: readonly string[], action: BuildingActionCard): string | null {
  const needed = (action.requires?.actions ?? []).filter((id) => !fittings.includes(id))
  if (needed.length > 0) return `${action.label} needs ${needed.map((id) => actions.find((each) => each.id === id)?.label ?? id).join(" and ")} first.`
  const cards = context.buildingCards ?? []
  const missing = (action.requires?.buildings ?? []).flatMap((id) => cards.find((card) => card.id === id)?.structure ?? []).filter(
    (structure) => !context.standing.some((standing) => baseContentId(standing.contentId) === structure),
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
export function buildingActions(context: BuildContext, state: BuildState, structure: Readonly<{ contentId: string; anchor: Coord }>): BuildingAction[] {
  const actions = actionsOf(context, structure.contentId)
  const key = anchorKey(structure.anchor)
  const carried = fittingsOf(structure.contentId)
  const now = fittingsNow(context, state, structure)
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
    // A mode: the one in force says so; another says its price, when switching to it costs.
    if (modeIn(actions, now, modeSet(action)) === action.id) {
      rows.push({ action, hotkey, label: action.label, value: "on" })
      continue
    }
    const cost = action.cost ?? 0
    const refusal = modeIn(actions, carried, modeSet(action)) === action.id ? null : actionRefusal(context, state, actions, now, action)
    rows.push({ action, hotkey, label: action.label, ...(cost === 0 ? {} : { value: String(cost) }), ...(refusal === null ? {} : { refusal }) })
  }
  return rows
}

/**
 * What the upgrades a building carries for good say on its card, a row each after its numbers: `UPGRADE  Production
 * line` — one bought in an earlier round, which its actions no longer list. One bought this Build Phase is said by its
 * own row, `[c] Production line  undo`, and the mode in force by its row's `on`, so a card says each once and the
 * tallest still fits the panel at 80 x 24.
 */
export function carriedStats(context: BuildContext, structure: Readonly<{ contentId: string }>): Readonly<{ label: string; value: string }>[] {
  const carried = fittingsOf(structure.contentId)
  return actionsOf(context, structure.contentId)
    .filter((action) => action.kind === "upgrade" && carried.includes(action.id))
    .map((action) => ({ label: "UPGRADE", value: action.label }))
}

/** What a catalog row costs, or 0 for content the catalog does not sell (the standing structures). */
export function costOf(context: BuildContext, contentId: string): number {
  return catalogItem(context, contentId)?.cost ?? 0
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
    if (context.registry.get(entity.contentId).layer === "obstacles") buildings.push(entity)
  }
  return buildings
}

/**
 * Why a placement is refused, in a sentence a player can act on — and **never a silent correction**.
 * Nothing here moves a structure to a legal tile: a plan the player did not draw is worse than a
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
  const item = catalogItem(context, contentId)
  if (item !== undefined && remaining !== undefined && item.cost > remaining) {
    return { ok: false, reason: `costs ${item.cost}, ${remaining} left` }
  }
  const footprint = context.registry.get(contentId).footprint
  const territory = territoryOf(context, radius)
  if (!territory.rooted) return { ok: false, reason: "there is no Nexus to build from" }
  const tiles = tilesOf(anchor, footprint)
  if (!anyInside(territory, anchor, footprint)) {
    const first = tiles.find((tile) => inBounds(context.terrain, tile))
    return { ok: false, reason: "outside your build range", ...(first === undefined ? {} : { tile: first }) }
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
 * 1. first among spots that leave **one free tile** between it and every other structure — "leaving
 *    1 space with the previous building if possible" (rock and the map's edge may touch it; only
 *    structures need the gap);
 * 2. then, when no such spot is in reach, among spots that merely fit, touching or not.
 *
 * "Nearest" is the cheapest cursor move, where a tile sideways costs 1 and a tile up or down costs
 * `TUNING.armVerticalCost` — a cost of the cursor's, tuned by feel so a run of the same building grows into a row,
 * not a distance: the owner expects the cursor to move "only a few tiles to the right" in
 * most cases; ties go to the more horizontal move, then east before west, then south before north — a
 * total order, so there is exactly one answer, and a pure function of the plan and the cursor, so the
 * reducer owns it and a driver can assert it. **Never chosen from the last building placed**: the
 * typical run — place a Barracks, press its key again — finds the spot nearest the cursor, which is
 * sitting on the new Barracks, so the next one lands a gap from it — to its right where the build range
 * reaches that far, and where it does not, the nearest way it does.
 *
 * **A building's spot is one Enter would take** (`rules`, `src/build/territory.ts`): a tile of it inside the
 * build range (`territory`), and the room a building that makes units keeps left free, its own and its
 * neighbours' (`room`). Explore Map's one tile passes neither, since looking is not building.
 *
 * `found: false` when nothing within reach fits: the cursor then steps one tile right and one down,
 * so the player sees something happened, and the preview is drawn as the building rather than the
 * refusal (`BuildState.noSpotFound`).
 *
 * Affordability is not a tile question and is left out: an unaffordable row is refused before it is
 * armed (`armItem`).
 *
 * **Over a footprint, not a building** (the owner: "Explore Map should use the
 * same smart cursor placement as then placing a building ... it's guaranteed to have high contrast
 * with the background"): arming passes the building's footprint; opening Explore Map from the menu
 * passes one tile (`ONE_TILE`), so its cursor starts on clear ground by exactly the same rule — and,
 * where nothing in reach is clear, stays where it is rather than stepping aside.
 */
export type ArmingSpot = Readonly<{ tile: Coord; found: boolean }>

/**
 * The rule a spot is held to beyond fitting on open ground: a tile inside the build range (`territory`). None, for
 * Explore Map's tile.
 */
export type ArmingRules = Readonly<{
  territory?: Territory
  /** Where to lean when spots are near alike: a spot on the far side of the cursor from it costs as if it were
   *  `armSearchTiles` further, and between spots that cost the same the one more toward it wins. */
  toward?: Coord
}>

/** The footprint Explore Map's cursor is placed by, opened from the menu: one tile. */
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
  // One free tile between structures: nothing claimed on the ring around the footprint's box.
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
    const reach = TUNING.armSearchTiles
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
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
 * What Enter would do right now with the armed structure, derived in one place: `place()` acts on
 * it, and the view draws it — the ghost under the cursor, the bottom line's live refusal. "What you
 * see is what Enter does" is then one function rather than several copies that have to agree (they
 * once disagreed about the budget).
 */
export type ArmedPreview = Readonly<{
  item: ConstructItem
  footprint: readonly Coord[]
  anchor: Coord
  /** Why Enter would be refused here, or `null` when it would place. */
  refusal: Refusal | null
}>

/** `null` when there is nothing to place: nothing armed, or the plan cannot be edited right now (an
 *  open popup, the commit confirmation, a committed Build Phase), where no ghost should be drawn
 *  either. */
export function armedPreview(context: BuildContext, state: BuildState): ArmedPreview | null {
  if (state.armed === null || editLock(state) !== null) return null
  const item = context.catalog[state.armed]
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
 * of the view does not scroll. **With a structure armed it scrolls the same way** (the owner: "keep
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

/** The next acknowledgement: a new sequence number, so the live loop sees a fresh one even when two
 *  in a row are for the same row. */
function acknowledge(state: BuildState, kind: Ack["kind"], entry: number): Ack {
  return { seq: (state.ack?.seq ?? 0) + 1, kind, entry }
}

/** Gives the keyboard to the menu. A structure is armed only while the battlefield has focus, so this
 *  disarms, and Explore Map — a battlefield-side view — gives way to the menu with it. */
function toMenu(state: BuildState): BuildState {
  return { ...state, focus: "menu", armed: null, exploreMap: false }
}

/** The first menu key after the mouse worked the menu: show the highlight where it is, and nothing
 *  else (`BuildState.highlightHidden`). */
function revealHighlight(state: BuildState): BuildState {
  return { ...state, highlightHidden: false }
}

/**
 * A key that reached the menu with nothing to do there — Left, Right, Backspace: the highlighted row
 * flickers "refused" to say the key arrived, and the keyboard stays on the menu, however many come
 * (a second Right once moved focus to the battlefield; Tab and a click on the map still do). After the mouse, it only shows the highlight again.
 */
function refuseOnMenu(state: BuildState): BuildState {
  if (state.highlightHidden) return revealHighlight(state)
  return { ...state, ack: acknowledge(state, "refused", state.menuHighlight) }
}

/** Gives the keyboard to the battlefield in **plain navigation**: nothing armed, no Explore Map — the bare
 *  cursor with the menu drawn beside it. Where Tab, a click on the map and finishing something begun
 *  on the map all arrive. */
function toMap(state: BuildState): BuildState {
  return { ...state, focus: "map", armed: null, exploreMap: true }
}

/** Finishing what the battlefield was doing — a placement, or Esc while placing or exploring: back to where
 *  it was started from (`BuildState.returnTo`), one level. */
function backToOrigin(state: BuildState): BuildState {
  // Map-first: everything starts from a tile, so everything goes back to the map.
  return toMap(state)
}

/** The next hand-off of the keyboard from menu row `entry` to the map (`BuildState.handoff`), when
 *  what was started began on the menu; otherwise the last one, unchanged. */
function handOff(state: BuildState, from: Focus, entry: number): BuildState["handoff"] {
  if (from !== "menu") return state.handoff
  return { seq: (state.handoff?.seq ?? 0) + 1, entry }
}

/**
 * Arms catalog row `index`: the one path a digit, the menu's own Enter/Space and a click on the row
 * share. Focus moves to the battlefield, where the placing happens, and the menu highlight follows the row.
 * `from` is where it was started — the menu (Enter/Space or a click on the row, or a digit while the
 * menu had the keyboard) or the map (a digit there) — and is where a placement or Esc goes back to.
 * The cursor stays where it is when the building can go there, and otherwise moves to the nearest
 * spot that can take it (`armingSpot`). A row that costs more than is left is refused
 * here, with the reason, rather than armed to be refused later.
 *
 * Armed, the bottom line says nothing: the panel is the building's card, which says
 * what it is and what it costs. Only when no spot was in reach does it warn. Armed from the menu, the
 * row hands the keyboard to the map (`BuildState.handoff`).
 *
 * **With a building already armed, the menu stays on it**: its own row's key
 * cancels it, exactly as Esc does, and any other building's is refused (`refuseWhileArmed`).
 */
function armItem(context: BuildContext, state: BuildState, index: number, from: Focus): BuildState {
  const lock = editLock(state)
  if (lock !== null) return { ...state, status: lock }
  const item = context.catalog[index]
  if (item === undefined) return state
  if (state.armed === index) return cancel(state)
  const refused = refuseWhileArmed(context, state)
  if (refused !== null) return refused
  const entry = entryOfConstruct(index)
  const left = remaining(context, state)
  const missing = missingFor(context, item)
  if (missing.length > 0) {
    // Locked by the tech tree: refused the way an unaffordable row is, saying what it needs.
    return {
      ...state,
      menuHighlight: entry,
      ack: acknowledge(state, "refused", entry),
      status: status(`${item.label} is locked: it needs ${needsText(context, missing)}.`, "warning"),
    }
  }
  if (item.cost > left) {
    // A disabled row: the key was understood, and nothing happens — the row flickers and the status
    // line says why, affordability first (docs/system-design/presentation.md).
    return {
      ...state,
      menuHighlight: entry,
      ack: acknowledge(state, "refused", entry),
      status: status(refusalText({ reason: `costs ${item.cost}, ${left} left` }), "warning"),
    }
  }
  const armed: BuildState = {
    ...state,
    armed: index,
    returnTo: from,
    focus: "map",
    exploreMap: false,
    menuHighlight: entry,
    ack: acknowledge(state, "pressed", entry),
    handoff: handOff(state, from, entry),
  }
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
 * flickers "refused", and the bottom line says, as a warning, how to go on, naming the keys. `null`
 * when nothing is armed, or a popup or a committed plan already answers the key. The popups that
 * belong to no row choice — the Nexus powers, the game menu, Controls, Settings — still open over the
 * building and give it back when they close.
 */
function refuseWhileArmed(context: BuildContext, state: BuildState): BuildState | null {
  if (state.armed === null || state.popup !== null || state.committed) return null
  const item = context.catalog[state.armed]
  if (item === undefined) return null
  return {
    ...state,
    ack: acknowledge(state, "refused", entryOfConstruct(state.armed)),
    status: status(`Place the ${item.label} or cancel it first: [${item.hotkey}] or [esc].`, "warning"),
  }
}

/** Enter/Space on the highlighted menu row, or a click on a row (from the menu or from plain
 *  navigation — a card covers the menu otherwise): whatever the row is for. It is the menu's doing
 *  either way, so whatever it starts goes back to the menu when it is done. */
function activateEntry(context: BuildContext, state: BuildState, entry: number): BuildState {
  const target = menuEntries(context)[entry]
  if (target === undefined) return state
  const highlighted: BuildState = { ...state, menuHighlight: entry }
  if (target.kind === "construct") return armItem(context, highlighted, target.index, "menu")
  // The keyboard goes to the menu, where a click from the map landed, before the popup takes it — so
  // the pick hands the player back to the menu.
  if (target.kind === "nexus") return context.spectating === true ? refuseSpectating(state) : openNexus(toMenu(highlighted))
  if (target.kind === "start") return openBattleRound(context, highlighted)
  return openExplore(context, highlighted, "menu")
}

/** `s`, or the Start Battle Round entry: open the Battle Round confirmation over the battlefield, the menu lit behind
 *  it. Its row flashes "pressed" however it was reached — or, refused (a popup or a committed plan holds
 *  it), a flicker beside the bottom line's reason. A Nexus power still waiting is no reason while the pick is
 *  optional (the "Nexus pick" Experiment): the screen says it is waiting, and the round can start without it;
 *  required, it is refused until one is kept. With a building armed, the building comes first
 *  (`refuseWhileArmed`). */
function openBattleRound(context: BuildContext, state: BuildState): BuildState {
  const entry = startEntry(context.catalog.length)
  // A battle over has no next round: refused the way a disabled row is, the reason on the bottom line.
  if (context.battleOver !== undefined) return { ...state, menuHighlight: entry, ack: acknowledge(state, "refused", entry), status: status(`${capitalised(context.battleOver)}.`, "warning") }
  // Spectating, there is no plan to confirm: Start next round begins it at once.
  if (context.spectating === true) {
    const lock = editLock(state)
    if (lock !== null) return { ...state, status: lock, ack: acknowledge(state, "refused", entry) }
    return {
      ...closePopups(toMap(state)),
      menuHighlight: entry,
      ack: acknowledge(state, "pressed", entry),
      committed: true,
      status: status(`Battle Round ${state.pulseNumber}: both scripts' plans revealed.`, "success"),
    }
  }
  const refused = refuseWhileArmed(context, state)
  if (refused !== null) return refused
  const lock = editLock(state)
  if (lock !== null) return { ...state, status: lock, ack: acknowledge(state, "refused", entry) }
  if (setting(state, "powerPick") === "required" && pendingPicks(context, state) > 0) {
    return { ...state, status: status("Pick a Nexus power first: [n].", "warning"), ack: acknowledge(state, "refused", entry) }
  }
  return moveRallyPoint(context, state, entry)
}

// --- The rally point ---------------------------------------------------------------------------------
//
// **The rally point** (the owner's idea, 2026-10-31, made simpler after he played it,
// 2026-11-25: "as soon as the user clicks on Start Battle, the cursor should go straight into the banner and the user
// can move the banner around and press Enter ... And when you accept, then the battle begins"). Start Battle Round
// makes the cursor the rally point (the `banner-place` popup, which draws no box: the menu stays as it is, its Start
// row lit, and the map is left clear), on the rally point where it stood last, or the round's default. The arrows and
// the mouse move it; the bottom line, after the banner's flag, says where it stands and what Enter does, or why troops
// could not get there — nothing is written beside it on the map (`rallyPointLine`, `src/build/help.ts`). Enter,
// Space, `s`, the menu's Start row or a second click on the tile it stands on places it there and starts the Battle
// Round at once. Esc, Backspace, `x` and a right click give back the cursor, the camera and the keyboard as they were,
// the plan untouched (the owner, 2026-11-26: "Canceling (esc/backspace) in the middle of the banner placement should
// go back to the build mode, pressing enter begins the battle"). No stance is asked: the troops hold it.

/** Start Battle Round: the cursor becomes the rally point, the camera on it, and what was there before is kept for
 *  Esc to give back. Its row flashes "pressed", as every way of reaching it does, and **hands the keyboard to the map**
 *  (`BuildState.handoff`), whichever half had it: the menu's Start row is where the rally point is sent from, so the
 *  view flies the focus arrow from that row to the rally point, as it does for a building armed, and then calls the eye
 *  there (`src/view/banner-marks.ts`). */
function moveRallyPoint(context: BuildContext, state: BuildState, entry: number): BuildState {
  const bannerFrom = { cursor: state.cursor, camera: state.camera, focus: state.focus, exploreMap: state.exploreMap }
  const looked = lookAt(context, toMap(state), currentBanner(context, state).tile)
  return {
    ...pushPopup(looked, "banner-place", 0),
    menuHighlight: entry,
    ack: acknowledge(state, "pressed", entry),
    handoff: handOff(state, "menu", entry),
    bannerFrom,
  }
}

/** Esc while the cursor is the rally point: back to the Build Phase exactly as it was before Start — the rally point
 *  where it stood, the cursor, the camera and the keyboard where they were. */
function cancelRallyPoint(state: BuildState): BuildState {
  const from = state.bannerFrom
  const closed: BuildState = { ...closePopups(state), bannerFrom: null }
  return from === null ? closed : { ...closed, cursor: from.cursor, camera: from.camera, focus: from.focus, exploreMap: from.exploreMap }
}

/** The plan committed: the Battle Round starts. The keyboard goes to the battlefield, where the arrows look around it
 *  — a committed plan locks every edit but not the cursor — and nothing is armed or being explored. */
function commitPlan(state: BuildState): BuildState {
  return {
    ...closePopups(toMap(state)),
    committed: true,
    bannerFrom: null,
    status: status(`Build committed - ${state.planned.length} planned.`, "success"),
  }
}

/** Place the rally point at the cursor and start the Battle Round — or, where troops could not get, refuse and say
 *  why. Back on the round's own default tile it is the default again, so the round plays as it always did. */
function bannerPlace(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== "banner-place") return state
  const tile = state.cursor
  const spot = bannerSpot(context, state, tile)
  if (spot.refusal !== null) {
    return {
      ...state,
      status: status(rallyPointLine(spot), "danger", tile),
      refusedTry: { seq: (state.refusedTry?.seq ?? 0) + 1, tile },
    }
  }
  const fallback = defaultBanner(context)
  const banner: PlantedBanner | null = fallback.tile.x === tile.x && fallback.tile.y === tile.y ? null : { tile, stance: "defensive" }
  return commitPlan({ ...state, banner })
}

/** Spectating, the Nexus Pulse is the scripts' to pick: `n` says so and changes nothing. */
function refuseSpectating(state: BuildState): BuildState {
  return { ...state, status: status("Watching: the scripts pick their own powers. [s] starts the round.", "warning") }
}

/** `n`, or the Nexus entry: open its popup. Its row flashes "pressed", however it was reached — a
 *  hotkey is the row's own activation, the same as Enter on it or a click. **Over a card** — a
 *  building being placed, or Explore Map — the menu is not drawn, so its highlight stays on the row the
 *  card came from: closing the popup gives the building (or Explore Map) back, and going back from
 *  that lands on its row. */
function openNexus(state: BuildState): BuildState {
  const opened = openPopup(state, "nexus-powers")
  if (opened.popup !== "nexus-powers") return opened
  if (cardShowing(state)) return opened
  return { ...opened, menuHighlight: NEXUS_ENTRY, ack: acknowledge(state, "pressed", NEXUS_ENTRY) }
}

/**
 * `e`, the Explore Map entry, or Enter/Space in plain navigation: the battlefield with nothing armed, and
 * the side panel showing what is under the cursor. `from` is where Esc, `e` again or
 * a click on its row go back to. The bottom line says nothing: the card and its active header say
 * where the player is. Opened from the menu, the row hands the keyboard to the map
 * (`BuildState.handoff`).
 *
 * **Opened from the menu, the cursor starts on clear ground** (the owner: "Having
 * the cursor on a clear background when starting the movement is easier to follow"): the arming rule
 * for a one-tile footprint (`armingSpot` with `ONE_TILE`) — where it is when that tile is free,
 * otherwise the nearest free tile with a free tile around it within reach, and where it is when there
 * is none. The camera follows as it does for arming. **Only on that hand-off**, when the keyboard jumps
 * from the menu to the map and the eye has to find the cursor: opened from the map — Enter/Space in
 * plain navigation, or `e` while the map has the keyboard — the cursor stays put, since pointing at a
 * building and pressing Enter is how a player reads it. Refused while a building is armed.
 */
function openExplore(context: BuildContext, state: BuildState, from: Focus): BuildState {
  if (state.popup !== null || state.committed) return state
  const refused = refuseWhileArmed(context, state)
  if (refused !== null) return refused
  const opened: BuildState = {
    ...state,
    focus: "map",
    armed: null,
    exploreMap: true,
    returnTo: from,
    menuHighlight: EXPLORE_ENTRY,
    ack: acknowledge(state, "pressed", EXPLORE_ENTRY),
    handoff: handOff(state, from, EXPLORE_ENTRY),
    status: NO_STATUS,
  }
  if (from !== "menu") return opened
  const spot = armingSpot(context, state.planned, ONE_TILE, state.cursor)
  return spot.found ? withCursor(context, opened, spot.tile) : opened
}

/** Whether the structure under a tile is the player's own Nexus. */
export function nexusUnder(context: BuildContext, planned: readonly PlannedPlacement[], tile: Coord): boolean {
  const nexus = nexusTile(context)
  const structure = structureAtTile(context, planned, tile)
  if (nexus === null || structure === null) return false
  return tilesOf(structure.anchor, context.registry.get(structure.contentId).footprint).some((t) => t.x === nexus.x && t.y === nexus.y)
}

/** Whether a tile is open ground: on the map, passable, with no building or unit on it, so the panel shows its
 *  card as ground and a building could start there. */
function openGround(context: BuildContext, planned: readonly PlannedPlacement[], tile: Coord): boolean {
  if (!armingSpot(context, planned, ONE_TILE, tile).found) return false
  const spot = armingSpot(context, planned, ONE_TILE, tile).tile
  if (spot.x !== tile.x || spot.y !== tile.y) return false
  if (structureAtTile(context, planned, tile) !== null) return false
  const on = (entity: Readonly<{ contentId: string; anchor: Coord }>): boolean =>
    tilesOf(entity.anchor, context.registry.get(entity.contentId).footprint).some((t) => t.x === tile.x && t.y === tile.y)
  return !(context.field ?? []).some(on) && !(context.incoming ?? []).some(on)
}

/** The nearest open ground to a tile, ring by ring, or the tile itself when there is none near. */
export function openGroundNear(context: BuildContext, planned: readonly PlannedPlacement[], from: Coord, rings = 8): Coord {
  if (rings === 0) return openGround(context, planned, from) ? from : { x: -1, y: -1 }
  for (let ring = 1; ring <= rings; ring += 1) {
    // East first, then round: the side the eye looks to from the Nexus.
    for (let dy = -ring; dy <= ring; dy += 1) {
      for (const dx of [ring, -ring]) {
        const tile = { x: from.x + dx, y: from.y + dy }
        if (openGround(context, planned, tile)) return tile
      }
    }
    for (let dx = -ring + 1; dx <= ring - 1; dx += 1) {
      for (const dy of [ring, -ring]) {
        const tile = { x: from.x + dx, y: from.y + dy }
        if (openGround(context, planned, tile)) return tile
      }
    }
  }
  return from
}

/** The rows a building of the player's under the cursor offers: its actions, and Remove while it is only planned. */
export function tileActions(context: BuildContext, state: BuildState): readonly Readonly<{ hotkey: string; label: string; value?: string; refusal?: string; command: BuildCommand }>[] {
  const structure = structureAtTile(context, state.planned, state.cursor)
  if (structure === null || nexusUnder(context, state.planned, state.cursor)) return []
  const rows = buildingActions(context, state, structure).map((row) => ({
    hotkey: row.hotkey,
    label: row.label,
    ...(row.value === undefined ? {} : { value: row.value }),
    ...(row.refusal === undefined ? {} : { refusal: row.refusal }),
    command: { kind: "building-action", key: row.hotkey } as BuildCommand,
  }))
  return structure.planned ? [...rows, { hotkey: "d", label: "Delete", command: { kind: "remove" } as BuildCommand }] : rows
}

/** The build popup's rows, in the order Up/Down walk them: every building, then Start Battle and Close. */
export function buildRowCount(context: BuildContext): number {
  return context.catalog.length + 2
}

/** What a tile outside the build range answers Build with; the map shows the build range while it is the answer. */
export const OUTSIDE_BASE = "This ground is outside your base. Move the cursor into your base to build."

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

/** Map-first: the list of buildings beside the cursor, on Close — `b`, Enter on open ground, Build on the panel. */
function openBuild(context: BuildContext, state: BuildState): BuildState {
  if (state.committed || context.spectating === true) return state
  if (state.popup !== null && state.popup !== "build") return state
  const refused = refuseWhileArmed(context, state)
  if (refused !== null) return refused
  // Outside the base nothing can start: say so, and the map shows the build range while it is said.
  if (state.popup === null && !nearBase(context, state, state.cursor)) return { ...state, status: status(OUTSIDE_BASE, "warning", state.cursor) }
  return { ...pushPopup(closePopups(toMap(state)), "build", 0), status: NO_STATUS }
}

/**
 * Map-first: Enter on the tile under the cursor gives the keyboard to the panel, which offers what can be
 * done there. Open ground opens the list of buildings at once, on the last building placed (or the first);
 * the player's Nexus is the Nexus Pulse; a building of the player's, its actions; anything else, nothing.
 */
function selectTile(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== null || state.committed) return state
  const structure = structureAtTile(context, state.planned, state.cursor)
  if (structure !== null) {
    if (nexusUnder(context, state.planned, state.cursor)) return context.spectating === true ? refuseSpectating(state) : openNexus(state)
    // A building of the player's: its actions in a popup beside it, the first one highlighted.
    if (tileActions(context, state).length === 0) return { ...state, status: status("Nothing to do with it this round.", "warning") }
    return pushPopup(state, "building-actions", 0)
  }
  // A unit or anything else that is not ground: nothing to do; its card is already showing.
  if (!openGround(context, state.planned, state.cursor) && !armingSpot(context, state.planned, ONE_TILE, state.cursor).found) return state
  // Outside the base, Enter is the panel's first action there: Back to base.
  if (!nearBase(context, state, state.cursor)) return goBase(context, state)
  return openBuild(context, state)
}

/** Back to base: from outside it, to the nearest open ground inside; from inside it, to the Nexus. A popup holds the
 *  keyboard. */
function goBase(context: BuildContext, state: BuildState): BuildState {
  if (state.popup !== null) return state
  const nexus = nexusTile(context)
  const target = nearBase(context, state, state.cursor) ? nexus : (nearestInBase(context, state, state.cursor) ?? nexus)
  if (target === null) return state
  return withCursor(context, { ...state, focus: "map", status: NO_STATUS }, target)
}

/** `e`: Explore Map is a toggle — open it from wherever the keyboard is, or, open, go back one level
 *  exactly as Esc does (the owner: "Pressing [e] again, or [esc], should be
 *  equivalent"). */
function toggleExplore(context: BuildContext, state: BuildState): BuildState {
  if (exploring(state) && state.popup === null) return state
  if (state.focus === "menu" && state.popup === null && state.armed === null) return toMap(state)
  return openExplore(context, state, state.focus)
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
    const lock = state.committed || state.popup === "banner-place" ? editLock(state) : null
    if (lock !== null) return { ...state, status: lock }
  }
  if (state.popup === "dialog") return pushPopup(state, popup, 0)
  return pushPopup(closePopups(state), popup, 0)
}

function pickNexus(context: BuildContext, state: BuildState, index: number): BuildState {
  // Defensively guarded like every other command: a driver script is free to send one anywhere, and
  // the answer must be the same refusal a player pressing an unavailable key gets. A pick is made in
  // the Nexus Pulse popup, or by a driver with no popup open; any other popup holds the keyboard, and a
  // committed plan is past picking.
  if (state.committed || (state.popup !== null && state.popup !== "nexus-powers")) {
    return { ...state, status: editLock(state) ?? state.status }
  }
  if (state.nexusPick !== null) return { ...state, status: status("Already picked.", "warning") }
  const option = context.nexusDraft[index]
  if (option === undefined) return state
  // The popup closes on the pick: open, pick, and the player is
  // back where they were. The confirmation is the bottom line, and the menu's "(1)" going out.
  return {
    ...closePopups(state),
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
    // Refused, and nothing moved. Silently sliding a structure to the nearest legal tile is the one
    // failure this check exists to prevent. The message names this tile, and its "danger" tone is how
    // the bottom line tells an attempt apart from merely looking.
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
  // Back to where the arming came from, disarmed (not always the menu): a
  // building armed on the map leaves the keyboard on the map in plain navigation, the cursor on what
  // was just placed; one armed from the menu goes back to the menu, with the building's row flashing
  // once, "to help bring the eye back to the building selection".
  const footprint = context.registry.get(item.contentId).footprint
  // The cursor steps off what was placed onto the next spot that takes the same building, outward first.
  const next = armingSpot(context, placed.planned, footprint, state.cursor, { territory: buildRange(context, placed), toward: outwardTile(context) })
  const back = next.found ? withCursor(context, backToOrigin(placed), next.tile) : backToOrigin(placed)
  const entry = entryOfConstruct(state.armed as number)
  return {
    ...back,
    ...(back.focus === "menu" ? { ack: acknowledge(state, "pressed", entry) } : {}),
    status: status(`${item.label} placed (credits: ${remaining(context, placed)}) - [u] undo`, "success"),
  }
}

/** The screen's "back" — Esc (and `x`, a right click, until their last step: `goBack`). One level per
 *  press: a popup goes back to the one it was opened from (Settings to the game menu, the export to
 *  Settings), or closes; placing or Explore Map goes back to where it began; the map to the menu; and
 *  on the menu, the game menu opens. */
function cancel(state: BuildState): BuildState {
  // The rally point: back to the Build Phase as it was before Start, nothing changed.
  if (state.popup === "banner-place") return cancelRallyPoint(state)
  // The dialog: the rest of the scene skipped, and the round as it opened.
  if (state.popup === "dialog") return closePopups(state)
  if (state.popup !== null) return popPopup(state)
  if (state.committed) return openPopup(state, "game-menu")
  switch (mapMode(state)) {
    // Placing or exploring: back one level, to where it was started from.
    case "placing":
      return { ...backToOrigin(state), status: status("Cancelled.") }
    case "explore":
    case "plain":
      // Nothing left to go back from: Esc is the pad's Start, the game menu.
      return openPopup(state, "game-menu")
    case "menu":
      // From the panel's rows back to the map, the cursor where it was.
      return toMap(state)
  }
}

/**
 * Back from Backspace, Delete, `x` and a right click: Esc's walk back one step, every step of it but the last — on the
 * map with nothing open, or on a committed plan, where Esc would open the game menu, nothing happens at all: no notice,
 * no flicker. Pressed over and over it lands on the map and stays, and a stray right click never opens a menu.
 */
function goBack(state: BuildState): BuildState {
  if (state.popup === null && (state.committed || mapMode(state) === "explore" || mapMode(state) === "plain")) return state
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

/** One step of the window's filter, said on the bottom line with how many events it shows. With the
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
 * One step of a setting Settings shows, said on the bottom line — whichever tier it stands on: an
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

/** Starts the Build Phase over, keeping the settings and the experiments — how an experiment marked
 *  "restart" takes effect. The last acknowledgement is carried over so its sequence keeps counting up
 *  and the live loop never mistakes a new one for one it has already shown. */
/** Why Watch last battle has nothing to play: no round has ended since the screen opened. */
export const NO_REPLAY = "No battle to watch yet: one is kept when a round ends."

function restartBuildPhase(context: BuildContext, state: BuildState): BuildState {
  const fresh = createBuildState(context, state.startCursor, state.viewport, state.experiments, state.settings)
  return {
    ...fresh,
    ack: state.ack,
    refusedTry: state.refusedTry,
    handoff: state.handoff,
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
      // The hand, then Start Battle and Close.
      return nexusPowers(context, state).pending.length + 2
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
    case "building-actions":
      // Its actions (Delete among them, below the line), then Start Battle and Close.
      return tileActions(context, state).length + 2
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
 * player may keep playing and restart when they choose. The bottom line says "applies after a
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
  // The dialog says nothing of its own on the bottom line, and lapses nothing either: the answer the round
  // opened with — how the last round went — is still there when the scene is over.
  return state.popup === "dialog" ? result : lapseStatus(state, result)
}

/**
 * **A status is the answer of the command that set it** (the owner wants the bottom
 * line to "offer contextual help"): a command that answers sets a new message, so one that leaves the
 * incoming message in place said nothing, and the old answer lapses — the bottom line then shows the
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
      if (state.popup === "banner-place") {
        return target.x === state.cursor.x && target.y === state.cursor.y ? bannerPlace(context, state) : withClickedCursor(context, state, target)
      }
      // A click outside an open popup closes it and brings focus to where it landed — and does
      // nothing else, so a click meant to dismiss never also places or picks.
      if (state.popup !== null) {
        const dismissed = dismissPopup(state)
        if (state.committed) return dismissed
        return withClickedCursor(context, { ...dismissed, focus: "map" }, target)
      }
      // A committed plan locks every edit but not looking: a click on the map moves the cursor there and
      // scrolls the view as it does while exploring (the Pulse's map is a map to look around).
      // Nothing is armed once committed, so no second click can place anything.
      // Two clicks, not one. A click on a tile that is not already where the cursor sits only
      // moves the cursor there and shows the armed preview; a second click **on that same tile** is
      // what places. Checked against `state.cursor` (tile identity), never the click's screen cell.
      const confirming =
        state.focus === "map" && state.armed !== null && target.x === state.cursor.x && target.y === state.cursor.y
      // A click on the battlefield is attention on the battlefield: it takes keyboard focus there too. With nothing
      // armed it only moves the cursor: in Explore Map the panel follows it; from the menu it arrives
      // in plain navigation with the menu still drawn, so the next click can arm a building from it.
      const moved = { ...withClickedCursor(context, state, target), focus: "map" as const }
      // Map-first: a second click on the tile the cursor is on, with nothing armed, is Enter: it selects it.
      const selecting = state.focus === "map" && state.armed === null && !state.committed && target.x === state.cursor.x && target.y === state.cursor.y
      if (selecting) return selectTile(context, toMap(state))
      // From the panel, a click on the map goes back to the map with the cursor there.
      if (!confirming) return state.armed === null && !state.committed ? toMap(moved) : moved
      // Placed by the mouse: back where the arming came from — for a building clicked on the menu,
      // the menu with nothing looking chosen ("get back to the menu, focused but
      // unselected").
      const placed = place(context, moved)
      return placed.focus === "menu" ? { ...placed, highlightHidden: true } : placed
    }

    case "click-menu": {
      if (state.popup === "dialog") return nextLine(context, state)
      if (state.committed) return state
      // Moving the rally point the menu stays drawn, its Start row lit: a click on that row is Enter, and a click on
      // any other row goes back, as Esc does, and chooses nothing.
      if (state.popup === "banner-place") {
        return menuEntries(context)[command.entry]?.kind === "start" ? bannerPlace(context, state) : cancelRallyPoint(state)
      }
      // A click anywhere outside a popup dismisses it first — and only that, plus focus.
      if (state.popup !== null) {
        const dismissed = dismissPopup(state)
        // Over a card the menu is not drawn, so the click chooses nothing (a click can only choose what
        // it could see): it closes the popup and hands the card back — the building still armed, the
        // menu's highlight where it was.
        if (cardShowing(state)) return dismissed
        return { ...toMenu(dismissed), menuHighlight: command.entry, highlightHidden: true }
      }
      // A card — Explore Map's, or the armed building's — covers the menu below its
      // header row: a click on that row, drawn active, goes back, as Esc (and `e` for Explore Map) does,
      // and so does a click anywhere else on the panel, where the row under the click
      // was not drawn: it chooses nothing, whatever `entry` says. Either way the menu is drawn again.
      // Map-first: a click on the panel while it shows the card under the cursor selects that tile, as Enter does.
      if (mapMode(state) === "explore") return selectTile(context, state)
      if (cardShowing(state)) return { ...cancel(state), highlightHidden: true }
      // Otherwise a click activates what it lands on, whatever had focus: a building
      // arms at once, its ghost at the cursor; Nexus opens its popup; Explore Map opens the map.
      return { ...activateEntry(context, state, command.entry), highlightHidden: true }
    }

    case "arm":
      // Map-first: from the build popup the ghost goes to the tile it was opened on.
      if (state.popup === "build") return armItem(context, closePopups(state), command.index, "map")
      return armItem(context, state, command.index, state.focus)

    case "open-build":
      return openBuild(context, state)

    case "place": {
      // Placed by the keyboard: back on the menu with its highlight showing, for the next key.
      const placed = place(context, state)
      return placed.focus === "menu" ? { ...placed, highlightHidden: false } : placed
    }

    case "open-explore":
      // Map-first: Enter on a tile selects it — the panel offers what can be done there.
      if (mapMode(state) !== "explore") return state
      return selectTile(context, state)

    case "remove": {
      if (state.popup === "building-actions") return underActions(context, state, command)
      const lock = editLock(state)
      if (lock !== null) return { ...state, status: lock }
      // What the menu hides — the map cursor, and what is under it — it cannot remove.
      if (mapMode(state) === "menu") return refuseOnMenu(state)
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
      if (state.popup === "building-actions") return underActions(context, state, command)
      return buildingAction(context, state, command.key)

    case "undo": {
      const lock = editLock(state)
      if (lock !== null) return { ...state, status: lock }
      const last = state.planned[state.planned.length - 1]
      if (last === undefined) return { ...state, status: status("Nothing to undo.", "warning") }
      const gone = takenOn(context, state, last)
      return {
        ...state,
        ...gone.state,
        planned: state.planned.slice(0, -1),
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
      // From the Nexus Pulse's own Start Battle row.
      return openBattleRound(context, state.popup === "nexus-powers" || state.popup === "build" || state.popup === "building-actions" ? closePopups(state) : state)

    case "banner-place":
      return bannerPlace(context, state)

    case "start-pulse":
      // A driver's open-then-start: with the cursor as the rally point, Start is placing it where it stands.
      // Meaningless anywhere else, as a stray "3" is before anything is armed.
      return state.popup === "banner-place" ? bannerPlace(context, state) : state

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

    case "focus":
      if (state.popup !== null || state.committed || state.focus === command.target) return state
      // To the battlefield, Tab arrives in plain navigation — Explore Map is `e`'s.
      return command.target === "menu" ? { ...toMenu(state), highlightHidden: false } : toMap(state)

    case "highlight": {
      // Every list stops at its ends — no list comes round — and the fast move goes all the way to one.
      // Up at the top and Down at the bottom do nothing at all, not
      // even a flicker: holding a key down "should quickly move to the bottom and stay there", and a
      // flicker at every auto-repeat would read as something happening. A popup's window follows its
      // highlight (`src/build/popup.ts`).
      const step = (index: number, count: number): number => stepListIndex(index, count, command.delta, command.jump === true)
      if (state.popup !== null) return { ...state, popupHighlight: step(state.popupHighlight, popupRowCount(context, state)) }
      if (state.focus !== "menu") return state
      if (state.highlightHidden) return revealHighlight(state)
      const next = step(state.menuHighlight, menuEntries(context).length)
      // Spectating, the Nexus Pulse row is not drawn: the walk steps over it.
      if (context.spectating === true && next === NEXUS_ENTRY) return { ...state, menuHighlight: command.delta < 0 ? EXPLORE_ENTRY : startEntry(context.catalog.length) }
      return { ...state, menuHighlight: next }
    }

    case "activate": {
      // In a popup, Enter/Space send what the highlighted row names (`src/build/keyboard.ts`); this is
      // what is left when there is no row to press — the Nexus powers once the pick is made.
      if (state.popup === "nexus-powers" && nexusPowers(context, state).pending.length === 0) {
        return { ...state, status: status("No Nexus power waiting.", "warning") }
      }
      if (state.popup !== null || state.focus !== "menu" || state.committed) return state
      if (state.highlightHidden) return revealHighlight(state)
      return activateEntry(context, state, state.menuHighlight)
    }

    case "refuse-row":
      if (state.popup !== null || state.committed || mapMode(state) !== "menu") return state
      return refuseOnMenu(state)

    case "open-nexus-powers": {
      if (context.spectating === true) return refuseSpectating(state)
      // Map-first: from anywhere on the map, the cursor goes to the Nexus first (the view glides it there and
      // holds the popup until it lands), so the Pulse always opens on the Nexus it belongs to.
      const nexus = nexusTile(context)
      const onIt = nexusUnder(context, state.planned, state.cursor)
      const there = nexus === null || onIt || state.popup !== null || state.armed !== null ? state : withCursor(context, { ...state, focus: "map" }, nexus)
      return openNexus(there)
    }

    case "explore":
      return toggleExplore(context, state)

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

/** A building's action done from its rows on the panel: done as its key does on the map, and the rows stay open on
 *  it — or, the building removed, the keyboard back on the map. */
function underActions(context: BuildContext, state: BuildState, command: BuildCommand): BuildState {
  const done = applyCommand(context, { ...state, popup: null, popupUnder: [] }, command)
  const reopened: BuildState = { ...done, popup: "building-actions", popupUnder: state.popupUnder, popupHighlight: state.popupHighlight }
  if (tileActions(context, reopened).length === 0) return { ...done, popup: null, popupUnder: [] }
  return { ...reopened, popupHighlight: Math.min(state.popupHighlight, tileActions(context, reopened).length + 1) }
}

/** What was taken on a planned building that is going — its order given, its upgrades bought and its modes switched
 *  this Build Phase — gone with it: the state without them, and what they cost, refunded. */
function takenOn(context: BuildContext, state: BuildState, structure: Readonly<{ anchor: Coord }>): Readonly<{ state: Pick<BuildState, "held" | "fitted">; refund: number }> {
  const key = anchorKey(structure.anchor)
  const fitted = state.fitted.filter((taken) => taken.anchor !== key)
  return { state: { held: state.held.filter((each) => each !== key), fitted }, refund: fittedCost(context, state) - fittedCost(context, { ...state, fitted }) }
}

/**
 * **A building's action, by its key** (`building-action`), on the building of the player's Explore Map is on: an order
 * given, or taken back (Hold production, Resume production); an upgrade bought, spending its price at once, or — bought
 * this Build Phase — undone and refunded; a mode switched to, its price spent, and switching back to the mode the
 * building opened the phase in refunds it. Refused, saying why, away from a building of the player's, for a key its
 * card does not list, for an upgrade or a mode it cannot afford or whose requirement is not met, and for the mode
 * already in force.
 */
function buildingAction(context: BuildContext, state: BuildState, hotkey: string): BuildState {
  const lock = editLock(state)
  if (lock !== null) return { ...state, status: lock }
  const target = mapMode(state) === "explore" ? structureAtTile(context, state.planned, state.cursor) : null
  const row = target === null ? undefined : buildingActions(context, state, target).find((each) => each.hotkey === hotkey)
  // Map-first: `b` is Build wherever no building of the player's answers it.
  if (hotkey === "b" && row === undefined) return openBuild(context, state)
  if (target === null || row === undefined) {
    return { ...state, status: status("Explore Map ([e]) onto a building of yours to use its actions.", "warning") }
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
      status: status(`${name}: ${action.label}, ${action.cost ?? 0} spent. It keeps it for the rest of the match.`),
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

/** The structure covering a tile, standing or planned, or `null` — what Explore Map's card shows. */
export function structureAtTile(
  context: BuildContext,
  planned: readonly PlannedPlacement[],
  tile: Coord,
): Readonly<{ contentId: string; anchor: Coord; planned: boolean }> | null {
  const plannedHere = plannedAt(context, planned, tile)
  if (plannedHere !== null) return { contentId: plannedHere.contentId, anchor: plannedHere.anchor, planned: true }
  for (const structure of context.standing) {
    const footprint = context.registry.get(structure.contentId).footprint
    if (tilesOf(structure.anchor, footprint).some((t) => sameTile(t, tile))) {
      return { contentId: structure.contentId, anchor: structure.anchor, planned: false }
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
