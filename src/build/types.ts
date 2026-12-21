// The Build Phase command vocabulary — the RULE in docs/system-design/input.md that everything a player can do is a
// named command whose effect never depends on which adapter produced it.
//
// Keyboard, mouse and driver all produce exactly these, and nothing downstream knows a key code or a
// terminal cell. That is what makes "the same build actions, entered by hotkeys or by clicks, is the same
// build actions" assertable.

import type { BuildingActionCard, BuildingSpawns, PowerCard } from "../armies/types.ts"
import type { Coord } from "../engine/geometry/types.ts"
import type { PlaybackControl } from "../terminal/playback.ts"
import type { ShownName } from "./all-settings.ts"

/**
 * One building on the Build Phase menu, in build menu order (it has no group headings). `hotkey` addresses
 * the row's position in the **whole menu**: the first convention in docs/system-design/input.md is
 * that digits always address the list and never mean anything else, so should the menu grow groups
 * again — a faction's common buildings and one Commander's own — one digit sequence runs through them.
 */
export type BuildMenuItem = Readonly<{
  hotkey: string
  contentId: string
  label: string
  /** What it costs out of the Build Phase's starting allotment. */
  cost: number
  /** What it spawns in each battle, in waves, as its army's card says (`BuildingSpawns`): what its card
   *  shows, and what the shell gives it to spawn when a battle starts (`src/cli/pulse-run.ts`). Absent: it
   *  spawns nothing. */
  spawns?: BuildingSpawns
  /** The buildings, by content id, that must stand for the player as the Build Phase opens before it can be built:
   *  its place in the tech tree (`requires` on its card). Absent: none, open from the start. */
  needs?: readonly string[]
  /** What a building of it lets the player do once it is planned or stands, selected with the cursor, as its army's card
   *  lists them (`BuildingActionCard`): its upgrades, modes and orders (`buildingActions`, `state.ts`). Absent: none. */
  actions?: readonly BuildingActionCard[]
  // What it is *for* is not here: a building's card words — title, subtitle, description — are written
  // with the content (`src/content/cards.ts`) and read through `cardText` (`card.ts`).
}>

export type BuildCommand =
  /**
   * Arrows, and the fast move: one command, a different distance. **How far is the input path's
   * decision, never the reducer's**: how far a held arrow goes comes from key timing the
   * reducer never sees, and arrives here as an ordinary distance. The fast move (Shift, Option,
   * PageUp/Home and the like, a jump) is just a longer one: it carried a `fast` mark so the reducer could
   * re-centre the view on it, until the owner turned "Shift centres" off.
   */
  | Readonly<{ kind: "move-cursor"; dx: number; dy: number }>
  /**
   * `g`, Back to base: from outside the base, the cursor goes to the nearest open ground inside it; from inside it,
   * to the player's Nexus. The keyboard goes to the map.
   */
  | Readonly<{ kind: "go-base" }>
  /** `e`, Enemy Nexus: the cursor goes onto the enemy's Nexus, when the map has one. The keyboard goes to the map. */
  | Readonly<{ kind: "go-enemy-nexus" }>
  /**
   * A click on a tile. What it does is the reducer's to decide, from what is on screen — so the driver reproduces a
   * click exactly (docs/system-design/input.md). **The first click points, the second selects**: with a popup open it
   * closes the popup and moves the cursor there, nothing more; on a tile the cursor is not on it is Move; on the tile
   * the cursor is on it is Select (`select`) — compared by tile, never by screen position.
   */
  | Readonly<{ kind: "click-tile"; x: number; y: number }>
  /** Arm building *n* of the build menu — its row in the info panel's list, or a driver's `arm`. The cursor stays where it is when the
   *  building can go there, and otherwise moves to the nearest spot in the base that can take it. **While a building is
   *  armed it stays armed** until it is placed or cancelled (Esc). */
  | Readonly<{ kind: "arm"; index: number }>
  /** Place the armed building at the cursor. */
  | Readonly<{ kind: "place" }>
  /** **Select**, the controller action on the map — Enter, Space, or a second click on the cursor's tile: places what is
   *  armed, or opens what the tile offers (the build menu on open ground, a building's popup, the Nexus Pulse). */
  | Readonly<{ kind: "select" }>
  /** `b`, Enter on open ground, a click on `[b] Build`, or a click on a row of the build menu: the build menu takes
   *  the keyboard, on row `row` when given (a click on a row), else on the building armed last. */
  | Readonly<{ kind: "open-build"; row?: number }>
  /** Remove the planned, uncommitted placement under the cursor — Backspace or Delete. Refused on the
   *  menu, where the cursor is hidden, with the flicker of a key that had nothing to do there. */
  | Readonly<{ kind: "remove" }>
  | Readonly<{ kind: "undo" }>
  /**
   * The action under `key` on the building the cursor is on (`buildingActions`): its card lists each under its own
   * key, the same on every building — Hold production `z`, its upgrades and modes `c`, `v`, `b` ... in its card's order
   * — so a key, a click on its row and a driver all name it by the key the card shows. An upgrade is bought, or undone
   * the same Build Phase; a mode is switched to; an order given, or taken back.
   */
  | Readonly<{ kind: "building-action"; key: string }>
  /**
   * Esc, and a click on the top bar's `menu [esc]`: Back, one level — close a popup (Settings opened from the game
   * menu goes back to it), stop placing (disarming) — and on the map with nothing open, open the game menu.
   */
  | Readonly<{ kind: "cancel" }>
  /**
   * Backspace, Delete, `x` and a right click: every step `cancel` takes **but the last** — on the map with nothing
   * open it does nothing at all, so `x x x` from anywhere lands on the map and stays, and a stray right click never
   * opens a menu. Its own command rather than a flag on `cancel`, so a driver says which it means and the reducer
   * has one place where the two differ.
   */
  | Readonly<{ kind: "back" }>
  /** A click outside an open popup, on the info panel or the frame: close every popup, and do nothing more. (A click
   *  outside on the map is `click-tile`, which also moves the cursor there.) */
  | Readonly<{ kind: "dismiss" }>
  /** Leave the screen. Only the game menu's `[q]` (or Ctrl+C) sends it; the session decides what
   *  leaving means. */
  | Readonly<{ kind: "quit" }>
  /** `q` anywhere but the game menu: open the game menu — Settings, Controls, Activity logs, Restart and
   *  Quit — rather than quit outright and lose build actions. */
  | Readonly<{ kind: "open-game-menu" }>
  /** Pick Nexus power *n* — a digit or a click while the Nexus Pulse popup is open. */
  | Readonly<{ kind: "pick-nexus"; index: number }>
  /** The game menu's `[v] Save game`: the popup that names the save file, over the game menu. Refused, with the reason,
   *  where nothing can be saved: outside a Skirmish, or once the build actions are locked in for the Battle Round. */
  | Readonly<{ kind: "open-save-game" }>
  /** A key typed into the save's name (`text`), or Backspace taking the last character off (`text` absent). */
  | Readonly<{ kind: "save-name"; text?: string }>
  /** Enter, or the `[enter] Save` row: write the save under the name typed (`BuildState.saveRequests`), which the session
   *  hands to the shell. */
  | Readonly<{ kind: "save-game" }>
  /** What the shell answers once it has written the save, or failed to: the line the bottom says. A save written closes
   *  the popups; one that failed leaves the name to change. Sent by the session, never by a key. */
  | Readonly<{ kind: "save-result"; ok: boolean; text: string }>
  /** `!`, on every screen: the note popup, one line to type about this moment, over whatever is open. */
  | Readonly<{ kind: "open-note" }>
  /** A key typed into the note's line (`text`), or Backspace taking the last character off (`text` absent). */
  | Readonly<{ kind: "note-text"; text?: string }>
  /** Enter in the note: save it (`BuildState.noteRequests`), which the session hands to the shell with the moment. */
  | Readonly<{ kind: "save-note" }>
  /** What the shell answers once the note is written, or not: the notice's words. Sent by the session. */
  | Readonly<{ kind: "note-result"; ok: boolean; text: string }>
  /** `s` (or `p`), or the menu's last row, `[s] Start Battle` — the cursor becomes the rally point
   *  (the `rally-point` popup). Refused while a Nexus power must be picked first, and while a building is armed. */
  | Readonly<{ kind: "open-battle-round" }>
  /** A driver's start: with the cursor as the rally point it is `place-rally-point`: placed where it stands, and the round
   *  starts. Nothing anywhere else. */
  | Readonly<{ kind: "start-pulse" }>
  /** **Place the rally point**, while Start Battle has made the cursor the rally point:
   *  Enter, Space, `s`, a click on the menu's Start row, or a second click on the tile it stands on. It is placed there
   *  and the Battle Round starts at once — or, where troops could not get, refused, saying why beside it. */
  | Readonly<{ kind: "place-rally-point" }>
  /**
   * Up/Down inside a popup's list: move its highlight `delta` rows (negative is up). **A tap at either end comes
   * round** (`wrap`: the owner, 2026-12-05, "Pressing up from the top option on the modal should go to the bottom
   * (cycle), so it is easy to always find the close option"); **a held key stops there** (the owner, earlier:
   * "if I keep down pressed, it should quickly move to the bottom and stay there"). A tap is
   * one row; how far a held arrow goes is the input path's decision, the map cursor's own ramp
   * (`src/build/motion.ts`), and arrives here as an ordinary distance. `jump` is the fast move — Shift,
   * Option, PageUp/PageDown, Home/End — which goes all the way: to the first row for a negative
   * `delta`, the last for a positive one.
   */
  | Readonly<{ kind: "highlight"; delta: number; jump?: boolean; wrap?: boolean }>
  /** Enter/Space in a popup with no row to press (the Nexus Pulse once the pick is made): the reducer says why. */
  | Readonly<{ kind: "activate" }>
  /** `n`, or the Nexus quick action: the cursor goes to the Nexus and the Nexus Pulse opens. */
  | Readonly<{ kind: "open-nexus-powers" }>
  /**
   * The Settings popup: every setting Settings shows, in sections. `[s]` in the
   * game menu opens it at its first row; `d` opens it at its first Experiment.
   */
  | Readonly<{ kind: "open-settings"; section: "settings" | "experiments" }>
  /**
   * One step of a setting Settings shows, a player setting or an Experiment alike: Left (`-1`) or Right
   * (`+1`) on its row, or a click on the left or right half of its value. Named by field rather than by
   * the popup's highlight, so a driver script can set one without walking the list — and without caring
   * which tier it stands on; with the popup open it also moves the highlight there.
   */
  | Readonly<{ kind: "setting-adjust"; field: ShownName; step: -1 | 1 }>
  /** The same, by its older name, which driver scripts written before the tiers met still send. */
  | Readonly<{ kind: "experiment-adjust"; field: ShownName; step: -1 | 1 }>
  /**
   * A click on a popup's row away from what the row does (a setting's name rather than its value), or
   * on the popup's scroll bar: highlight row `row` of its list, clamped to the list, so what the row is
   * for shows and the list scrolls to it. `row` counts the list as `popupHighlight` does — Settings'
   * rows, the export's lines, the Controls page's key lines.
   */
  | Readonly<{ kind: "select-row"; row: number }>
  /** `r` in the game menu, or its `[r] Restart` row (it lives in the game menu, not Settings): start
   *  the Build Phase over, keeping every setting and experiment — how one that applies only after a
   *  restart takes effect. */
  | Readonly<{ kind: "restart" }>
  /** The game menu's `[w] Watch last battle`: the last Battle Round again, its result going back to this Build Phase
   *  (`BuildState.replayRequests`, which the session plays). Refused, with the reason, before any battle was played. */
  | Readonly<{ kind: "replay-battle" }>
  /**
   * `e` in the Settings popup, or its export row: show the settings and experiments as text to paste
   * into a pull request comment. The reducer only opens the popup that shows it; copying the text to
   * the clipboard and a file is the session's side effect (`BuildSession`'s `onExport`).
   */
  | Readonly<{ kind: "export-settings" }>
  /**
   * The Controls and hotkeys page (the owner: "an option for 'Controls and
   * hotkeys' that opens a section that explains how to use the keyboard, hotkeys and mouse clicks"):
   * `c` or its row in the game menu, which Esc then goes back to, or `?` from the game, which Esc
   * closes. Opens over nothing but the game menu.
   */
  | Readonly<{ kind: "open-controls" }>
  /**
   * The Activity logs window: `a` or its row in the game menu, which Esc then goes back to. Opening it freezes a copy of the list
   * (`BuildState.activityFrozen`), so what it shows holds still while it is read.
   */
  | Readonly<{ kind: "open-activity-logs" }>
  /**
   * One step of the Activity logs window's filter: Left
   * (`-1`) or Right (`+1`) on its Filter row, or a click on the left or right half of its value. A
   * filter is a choice, so it comes round at both ends, as every choice in Settings does.
   */
  | Readonly<{ kind: "activity-filter"; step: -1 | 1 }>
  /**
   * `e` in the Activity logs window, or its `[e] Export logs` row: export what the filter shows. The
   * reducer counts the export (`BuildState.activityExports`) and says so in a message popup; copying the
   * text out is the session's side effect, as the settings export's is (`BuildSession`'s `onExport`).
   */
  | Readonly<{ kind: "export-activity" }>
  /**
   * A Battle Round playback control — Space, `[`, `]`, `.`, `,` and `r` while a Pulse is on screen, or a
   * click on the panel's control rows: the playback's vocabulary, one keymap across
   * both. The reducer has nothing to change for it — the Pulse's clock is the presenter's, never the
   * state's — so it passes through like `quit`, and the session hands it to the Pulse it belongs to.
   */
  | Readonly<{ kind: "pulse"; control: PlaybackControl }>
  /**
   * Centre the view on a tile and put the cursor there. Sent by the Pulse when it starts and when its
   * ending begins ("the camera is centred at the nexus"): a state change like
   * any other move, so what the player does next — scrolling, looking around — starts from where the
   * story left the view, and the view's slide is the presentation's to draw.
   */
  | Readonly<{ kind: "look-at"; x: number; y: number }>
  /** The shell could not start the Pulse the player just committed: the commit is undone, so they can fix
   *  the build actions, and the reason is said in the notice. */
  | Readonly<{ kind: "pulse-failed"; reason: string }>
  /**
   * Once a round's result stands: the next round's Build Phase, or — the mission over — the mission again
   * from round 1. Enter, Space, `n` or a click on the result's row; or the Pulse itself a moment
   * after the result, when the Next round Experiment says so. Like `pulse`, the reducer never sees it: the
   * session swaps in the next round's context, which the shell works out (`src/cli/pulse-run.ts`).
   */
  | Readonly<{ kind: "next-round"; alternative?: boolean; setup?: boolean }>
  /**
   * **The dialog**: the next line of the round's scene — Enter, Space, or a click anywhere while the dialog
   * is open — or, after its last line, the dialog closes and the Build Phase is exactly as the round opened
   * it. Esc, `x` and a right click skip the rest instead (`cancel` and `back`, as every popup closes).
   */
  | Readonly<{ kind: "dialog-next" }>

/**
 * How the sides of the map rectangle that have reached the map's own edge are drawn — **the map's
 * own style**, named in its definition (`BuildContext.edgeStyle`; the solid bar when it names none).
 * The owner chose this over one style for every map after trying both (the owner:
 * "using map-specific borders looks a lot better... allowing the map to define different styles will
 * be awesome"). Every style keeps the rectangle's rule — the same weight on all four sides and the
 * same meaning in every glyph pack — and is a name, not glyphs: `src/view/edge.ts` draws them.
 *
 * - `solid`: an inverse-video cell — the wall the design chose, and what a map that names none gets;
 * - `half`: a half block on the map's side of the cell (quadrants at the corners);
 * - `heavy`: a heavy box line, joined to the frame's light lines with mixed-weight junctions;
 * - `double`: a double box line;
 * - `shade`: a light shade, a dotted band;
 * - `fence`: a dashed heavy line with posts.
 */
export type MapEdgeStyle = "solid" | "half" | "heavy" | "double" | "shade" | "fence"

/** Every style a map may name, in the order the tests walk them. */
export const MAP_EDGE_STYLES: readonly MapEdgeStyle[] = ["solid", "half", "heavy", "double", "shade", "fence"]

/** The popups this screen has — one popup shape for all of them (`src/build/popup.ts`): the Nexus
 *  powers, the game menu (Settings, Controls, Activity logs, Restart,
 *  Quit), Settings, the export, a message — `BuildState.message`, a title and text with nothing to
 *  choose — the Controls and hotkeys page, the Activity logs window, and **the dialog**: a round's scene,
 *  a line at a time, docked at the bottom of the map — the one popup the player does not open
 *  (`BuildState.dialog`) — **Save game**, a name to type over the game menu, the note, and **the rally point**
 *  being moved (`rally-point`), which draws no popup: the cursor is the rally point, its words beside it on the map. */
export type Popup =
  | "nexus-powers"
  | "game-menu"
  | "settings"
  | "export"
  | "message"
  | "controls"
  | "activity-logs"
  | "dialog"
  | "save-game"
  | "note"
  | "rally-point"
  | "actions"
  | "build"

/** The popups beside the cursor, which leave the map and the cursor in sight, as against the modal ones in the middle
 *  of the screen: none now, since a building's actions moved into the info panel (the owner, 2026-12-20: "buildings no
 *  longer use popups, and we keep all interaction consistent on the left-menu"). */
export const CONTEXT_POPUPS: ReadonlySet<Popup> = new Set<Popup>()

/**
 * **The panel's parts that hold the keyboard**, which draw no box: the info panel is their list. `actions`: the actions at
 * the panel's bottom, a building's over the main actions (Build, Nexus powers, Start round), which Enter on the map
 * gives the keyboard; `build`: the build menu in the panel's top part; `nexus-powers`: the hand, there too. While one
 * holds the keyboard the cursor is a `<` just right of the panel, level with the row it points at (the owner,
 * 2026-12-20: "the cursor always stays on the map, but this time it is 'hovering' and pointing to the right option on
 * the left").
 */
export const PANEL_POPUPS: ReadonlySet<Popup> = new Set<Popup>(["actions", "build", "nexus-powers"])

/**
 * Where a line of dialog looks, on this round's map: the tile the camera centres on, and the focus's own
 * tiles — a unit's one, each of a group's units', a region's — which the intro highlight lights around
 * (`src/view/build-dialog.ts`). Worked out by the shell when the round opens (`src/cli/pulse-run.ts`).
 */
export type DialogFocus = Readonly<{ tile: Coord; own: readonly Coord[] }>

/**
 * One line of a round's scene as the dialog shows it (`BuildContext.scene`): who says it — their name, or
 * `null` for the game's own voice, which has none — the side they speak for (their name's colour, `null`
 * for none), the unit they are when they stand on this round's map (their glyph beside their name), the
 * words, and where the camera looks while it is shown. Plain data: the mission's `say`, resolved on the
 * round's own map.
 */
export type DialogLine = Readonly<{
  speaker: string | null
  side: "A" | "B" | null
  unit: string | null
  text: string
  focus: DialogFocus | null
}>

/**
 * Which export a text is, so the shell that copies it out knows where it goes: the settings and
 * Experiments, or the Activity Logs. The terminal writes each to its own file beside the settings; the
 * browser page puts each in its own text box under the screen.
 */
export type ExportKind = "settings" | "activity"

/**
 * A message popup's words (the owner: "This popup does not have an action, it's
 * just a warning message ... clicking outside or pressing esc should close it"). Any warning the screen
 * needs to give once, and out of the way of the notice, is one of these.
 */
export type PopupMessage = Readonly<{ title: string; text: string }>

/** A building the player has planned but not committed. Nothing here ever reaches the battle engine: a
 *  build actions are build actions on a screen, and committing it is what turns it into one. */
export type PlannedPlacement = Readonly<{
  ordinal: number
  contentId: string
  anchor: Coord
}>

/** Something already standing on the battlefield when the screen opens. The starter map has two, so there is
 *  something to build next to and something a placement can illegally overlap. */
export type StandingBuilding = Readonly<{
  contentId: string
  anchor: Coord
}>

/**
 * Something on the map the player did not build and does not own build actions for: a unit of
 * either side that survived the last round, or a scripted side's building. Drawn in its side's colour,
 * read by the card under the cursor; a building blocks a placement, a unit steps aside for one when the Pulse
 * starts (`src/between-rounds/opening.ts`).
 */
export type FieldEntity = Readonly<{
  contentId: string
  /** Where it stands: where the next round finds it, what placement reads. */
  anchor: Coord
  /** Its ordinal in the state the round carries (`BuildContext.carried`), when it has one: how the view finds the walk a
   *  building planned on it makes it take (`makeRoom`, `src/between-rounds/make-room.ts`). */
  ordinal?: number
  player: "A" | "B"
  hp: number
  /** The walk that brought it there, when the survivors regrouped as the round ended (a battle's, a run's:
   *  `src/between-rounds/regroup.ts`): where it stood when the last Battle Round ended, and each step, by the tick of the regroup
   *  it lands on (12 a second). The Build Phase plays it over its first seconds; nothing reads it but the picture. */
  walk?: FieldWalk
}>

/** A survivor's regroup, as the Build Phase draws it (`FieldEntity.walk`). */
export type FieldWalk = Readonly<{ from: Coord; steps: readonly Readonly<{ tick: number; to: Coord }>[] }>

/**
 * A unit the next round's triggers will bring (the owner's "see what is coming"): where it will
 * arrive, when, and the line of intention its group carries. Always drawn, see-through; nothing about it
 * is state — the Pulse decides where it actually lands.
 */
export type IncomingEntity = Readonly<{
  contentId: string
  anchor: Coord
  player: "A" | "B"
  /** The tick of the round it arrives at: 0 is when the round starts. */
  tick: number
  intent: string | null
}>

/**
 * A Commander who fell and sits a round out: whose, which, the round she fell in and the round the Nexus
 * restores her at the start of (the rule is one of the rules between rounds, `src/between-rounds/commander.ts`). Plain data, so
 * the Build Phase can say she is absent without reaching the rules.
 */
export type CommanderAbsence = Readonly<{
  player: "A" | "B"
  contentId: string
  fellInRound: number
  returnsInRound: number
}>

/**
 * One option of the Nexus Pulse: a Nexus power as the popup offers it, "a name and one plain line of
 * description" (docs/game-design/commander-armies.md), its key, and the card it came from — what it does once
 * kept, which the reducer never reads beyond its credits.
 */
export type NexusPowerOption = Readonly<{
  hotkey: string
  name: string
  description: string
  /** Added to the starting allotment the moment this option is picked: War Chest's credits, 0 for the rest. */
  bonusAllotment: number
  card: PowerCard
}>

/**
 * What a group of the coming raid goes for first: the entity, where it stands as the round starts, and
 * every tile it covers — so the map can mark it and the panel can name it.
 */
export type RaidTarget = Readonly<{
  contentId: string
  player: "A" | "B"
  anchor: Coord
  tiles: readonly Coord[]
}>

/**
 * One group the coming round brings, and its intent as the battle engine will act on it (the owner: "reading
 * the enemy intent is very important"): how many and of what, when it arrives, where it stands, what it
 * goes for first and the way it would go — worked out by the shell on the build actions as it stands
 * (`src/match/intent.ts`), so placing, undoing or removing a building can change it. Plain data, so the
 * Build Phase draws and says it without reaching the rules.
 */
export type RaidGroup = Readonly<{
  /** The mission's name for the group. */
  group: string
  player: "A" | "B"
  /** Each kind that arrives, in the order the mission lists them, and how many. */
  units: readonly Readonly<{ contentId: string; count: number }>[]
  /** The tick of the round it arrives at: 0 is as the round starts. */
  tick: number
  /** The mission's one line of what it means to do, or `null`. */
  intent: string | null
  /** Every tile its units stand on as they arrive. */
  tiles: readonly Coord[]
  /** The tile of the group nearest its middle. */
  centre: Coord
  /** What most of its units go for first, or `null` when there is nothing to go for. */
  target: RaidTarget | null
  /** The way it would go to the target by the battle engine's own steps, a tile a step, ending next to it — or,
   *  when none of its units can get there, pressed on what stops them. */
  path: readonly Coord[]
}>

/** Every group of the raid the coming round brings, in order of arrival — empty when it brings none. */
export type RaidForecast = readonly RaidGroup[]
