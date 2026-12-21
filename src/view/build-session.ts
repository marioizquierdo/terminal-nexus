// The Build Phase's dispatch core — the state plus the one function a live terminal's stdin handler,
// a test, and an agent playtest all call. It *is* the real adapter dispatch rather than a parallel
// copy for tests, which is what makes the rule in docs/system-design/input.md ("the driver injects raw key and mouse
// events into the real adapters") true. `src/title-menu/session.ts` is the same shape for the menu.
//
// No stdin, no ANSI, no backend: composing the frame is `src/view/build.ts`'s job and wiring it to a
// terminal is `src/cli/build-phase.ts`'s. It lives in the view because it owns the Pulse's presenter
// (`pulse-live.ts`); the reducer it drives (`src/build/`) never imports the view.
//
// **It records what happens into the Activity Logs**: every command and the notice's answer, a
// refusal and why, a building placed or removed, a popup opening, a setting changed, an export, the Pulse
// starting and its result, and how far each timed cursor key moved. All of it is read off the states
// before and after a command, never fed back in, so a log can never change what the reducer does; and a
// logger never throws.

import { commanderName } from "../content/cards.ts"
import type { ActivityLog } from "../log/activity.ts"
import type { PowerCard } from "../armies/types.ts"
import { activity as globalActivity } from "../log/activity.ts"
import { resultOf } from "./ending.ts"
import { decodeKeyEvent } from "../terminal/key-events.ts"
import type { KeyPhase } from "../terminal/key-events.ts"
import { keysFromChunk } from "../terminal/playback.ts"
import { PulsePresenter, outcomeOf } from "./pulse-live.ts"
import type { KnownMap } from "./prelude.ts"
import type { BarksOf, ResolvedPulse } from "./pulse-live.ts"
import type { PulseFrame } from "./pulse-scene.ts"
import type { SpokenLine } from "./pulse-voice.ts"
import type { BuildLayout } from "../build/layout.ts"
import { escLabel } from "../build/layout.ts"
import { popupSpec, placePopup } from "../build/popup.ts"
import type { Camera, Viewport } from "../build/camera.ts"
import { visibleRange } from "../build/camera.ts"
import type { CursorKey } from "../terminal/list-keys.ts"
import { cursorKeyOf } from "../terminal/list-keys.ts"
import { buildKeyboardCommand } from "../build/keyboard.ts"
import type { Move, MoveTuning } from "../build/motion.ts"
import { KeyMotion, listTuning, moveTuning, pressTiles } from "../build/motion.ts"
import type { MouseEvent } from "../build/mouse.ts"
import { moveStateChanges, moveStateEntry } from "../report/move-states.ts"
import { buildMouseCommand, parseMouseEvent } from "../build/mouse.ts"
import type { BuildContext, BuildState } from "../build/state.ts"
import { applyBuildCommand, buildingActions, createBuildState, displayName, exportText, nexusTile, remaining, buildingAtTile, withViewport, withoutScene } from "../build/state.ts"
import { currentCard } from "../build/card.ts"
import { cardActionRows } from "./build-card.ts"
import { SHOWN_SETTINGS, setting } from "../build/all-settings.ts"
import { activityExportText, loggedTile, shownEntries } from "../build/activity.ts"
import { TUNING } from "../build/tuning.ts"
import { status } from "../build/status.ts"
import type { BuildCommand, ExportKind, RaidForecast } from "../build/types.ts"
import type { Coord } from "../engine/geometry/types.ts"
import type { Settings } from "../settings/types.ts"

/** How long a button is drawn pressed when the terminal cannot say when its key was let go. */
export const BUTTON_FLASH_MS = 140

/** A command pressed on a Build Phase, and when, in milliseconds since the round opened: what a note replays. */
export type PressedCommand = Readonly<{ at: number; command: BuildCommand }>

/**
 * **The moment a note is about** (`!`): the line typed; the round as its Build Phase opened (its context and state, a
 * draft laid included) and every command pressed since, with their times — enough to reach this moment again by
 * replaying them (`BuildSession.replay`) — how long after the round opened it was; and the screen as it stood when `!`
 * was pressed (its context and state, for the shell to draw as text).
 */
export type NoteMoment = Readonly<{
  line: string
  opened: Readonly<{ context: BuildContext; state: BuildState }>
  pressed: readonly PressedCommand[]
  at: number
  screen: Readonly<{ context: BuildContext; state: BuildState }>
  /** The screen as text when `!` was pressed, Battle Round and all, when the shell can draw it (`captureScreen`). */
  screenText?: string
}>

/** Why a round is recorded (`BuildSessionOptions.onRecord`): its Build Phase opened, its Battle Round began, its result
 *  stood, or the player quit during it. */
export type RecordedAt = "opened" | "battle" | "result" | "quit"

/**
 * **A round, recorded** (`onRecord`): the round as its Build Phase opened and every command pressed since, with their
 * times — a note's moment with no line typed, so the record opens as a note does (`--note`) — and why it was recorded.
 */
export type RoundRecord = Readonly<{
  why: RecordedAt
  opened: Readonly<{ context: BuildContext; state: BuildState }>
  pressed: readonly PressedCommand[]
  at: number
}>

export type BuildSessionOptions = Readonly<{
  context: BuildContext
  cursor: Coord
  viewport: Viewport
  onQuit?: () => void
  /**
   * The export's side effects — copying the text to the clipboard, writing it to a file — which the
   * reducer never has (the owner: "export settings, and copy-paste them into a PR comment").
   * Called with the text and which export it is: the settings' each time their export popup opens, the
   * Activity Logs' each time the Activity logs window exports.
   */
  onExport?: (text: string, kind: ExportKind) => void
  /**
   * The log the session records what happens into: the game's global `activity`
   * unless a test, or a scripted playtest on its own clock, passes its own. What the Activity logs window
   * *shows* is the context's `activity`, which the live loop points at this same log.
   */
  activity?: ActivityLog
  /** The player changed a setting in the Settings popup: the live loop redraws with it and saves it. */
  onSettingsChange?: (settings: Settings) => void
  /**
   * Resolves the Battle Round the player has just committed to, or `null` when there is none to
   * start. **Injected, because `src/build` may never reach the battle engine** (`tests/architecture.test.ts`):
   * the application shell owns that connection (`src/cli/pulse-run.ts`), and the session only hands it the
   * build actions and plays what comes back. Absent — a hand-built session in a test — committing freezes the build actions
   * and nothing more.
   */
  startPulse?: (context: BuildContext, state: BuildState) => ResolvedPulse | null
  /**
   * The Build Phase that follows a round the mission goes on from: the map the regroup left, the
   * credits not spent, the next round's arrivals — or `null` when the mission is over. Injected for the
   * same reason as `startPulse`. Absent: a round's result is where the screen stops.
   */
  nextRound?: (context: BuildContext, state: BuildState, resolved: ResolvedPulse, alternative?: boolean) => BuildContext | null
  /**
   * What each group of the raid the round brings goes for first, and the way it would go, on the build actions as
   * it stands — the battle engine's own first choice. Injected for the same reason as `startPulse`, and asked
   * only when the screen draws it (`raid`). Absent: no raid is foreseen.
   */
  foresee?: (context: BuildContext, state: BuildState) => RaidForecast
  /**
   * The round's context once a Nexus power is kept (`MissionPlay.keep`, `src/cli/pulse-run.ts`): asked the moment a
   * pick is made, so what the power does is on screen at once — the building it adds to the menu, the card it
   * changes, the units it calls up arriving — and lasts the rest of the mission. Injected for the same reason as
   * `startPulse`. Absent: the power is only recorded as kept.
   */
  keep?: (context: BuildContext, card: PowerCard) => BuildContext
  /**
   * The Build Phase as it first opens, with build actions already laid on it: a Skirmish save's draft (`LevelPlay.resume`,
   * `src/cli/levels.ts`), so loading returns to exactly where the player stopped. Asked once, as the session is made.
   * Absent: the first round opens with nothing planned, as every later one does.
   */
  resume?: (context: BuildContext, state: BuildState) => Readonly<{ context: BuildContext; state: BuildState }>
  /**
   * **Save game's side effect**: the round, the build actions as it stands and the name typed, to be written by the shell, which
   * says how it went in a line for the notice, and may hand back the round's context as it stands now (the file it
   * was saved to, which Save game then offers again). Called each time Save game asks (`BuildState.saveRequests`).
   * Absent: nothing is written, and the notice says so.
   */
  onSave?: (context: BuildContext, state: BuildState, name: string) => Readonly<{ ok: boolean; text: string; context?: BuildContext }>
  /**
   * **The setup screen, from a battle's result** (`[m] Setup screen`): the shell leaves this screen for the title menu's
   * New game, with this round's context to take the battle's setup from. Absent: the result offers no such row.
   */
  onSetup?: (context: BuildContext) => void
  /**
   * **A note's side effect** (`!`): the moment, to be written by the shell as a note file, which says how it went in a
   * line for the notice. Absent: nothing is written, and the notice says so.
   */
  onNote?: (moment: NoteMoment) => Readonly<{ ok: boolean; text: string }>
  /** The screen as text right now, as the shell draws it: asked the moment `!` is pressed, for the note. */
  captureScreen?: () => string
  /**
   * **The round recorded** (the recent games, `src/cli/recent-files.ts`): handed the round each time its Build Phase
   * opens (at the first time heard after), its Battle Round begins, its result stands, and when the player quits. A
   * failure is the shell's to swallow; it never stops the screen. Absent: nothing is recorded.
   */
  onRecord?: (record: RoundRecord) => void
  /**
   * Whether a round that opens with a scene (`BuildContext.scene`: the mission's lines, a Commander's
   * return) plays it in the dialog before the player has the keyboard: on in the game, the browser page and
   * the scripted playtest. Off unless asked — a session a test builds directly — so every test that starts
   * on round 1 starts on the menu, as the screen did before scenes; the rounds open exactly as they would
   * have after the scene.
   */
  scenes?: boolean
  /**
   * A Commander's lines in battle, by her unit's id: the armies the game ships unless a test hands it others
   * — none at all, for a test that needs her silent (her voice has no off switch for the player: the owner
   * settled it beside her).
   */
  barksOf?: BarksOf
  /** How many times faster a settled Battle Round plays (`src/view/fast-forward.ts`): the tuned value unless a test,
   *  reading its screens at instants of the round's own clock, hands it 1. */
  fastForwardSpeed?: number
  /** Whether a round whose battle goes on opens the next Build Phase the moment its fight stops, as the game does (the
   *  owner's, 2026-11-25), unless a test hands it `false` to read the ending and the result a battle's last round and
   *  Watch last battle show. Not a setting: the player has no switch for it. */
  straight?: boolean
}>

/**
 * What a live input path knows about a key that a driver script does not have to: when it arrived
 * (milliseconds on any steady clock — the live loop's own, a test's injected number), which decides
 * how far a cursor key moves (taps counted, holds on the game's cadence, `src/build/motion.ts`) and how
 * often a held Shift+arrow jumps; and the camera the screen is drawing right now, which differs from
 * the state's while the view slides, so a click lands where the player saw it. Whether a key
 * was a press, a repeat or a release travels in its own bytes (`src/terminal/key-events.ts`).
 */
export type KeyTiming = Readonly<{ now?: number; camera?: Camera }>

export class BuildSession {
  private buildState: BuildState
  /** This round's context — replaced when the mission moves on to its next round. */
  private context: BuildContext
  /** The round's context before this round's Nexus power was kept, for Undo power to go back to. */
  private beforePick: BuildContext | null = null
  /** Round 1's, which Restart and "Play again" go back to. */
  private readonly firstContext: BuildContext
  private readonly onQuit: () => void
  private readonly onExport: (text: string, kind: ExportKind) => void
  private readonly onSettingsChange: (settings: Settings) => void
  /** Where what happens is recorded (`BuildSessionOptions.activity`). */
  private readonly log: ActivityLog
  /** The Pulse on screen has had its result recorded, so watching it again does not record it twice. */
  private resultLogged = false
  /** The lines of the Commander's on screen already recorded (or passed over whole by the clock), so
   *  watching the Pulse again does not record them twice. */
  private voiced = new Set<SpokenLine>()
  /** How far cursor keys move — taps counted, holds on the game's cadence: input-path state, beside the
   *  reducer and never in it. */
  private readonly motion = new KeyMotion()
  /** Whether the terminal is marking presses, repeats and releases right now (the kitty keyboard
   *  protocol, pushed by the live loop): then a plain press is known to be a press, not guessed. */
  private keyReleases = false
  /** The last left click on a tile with a building armed: where on screen, when, and the tile it
   *  pointed at — so a double click places there even if the first click scrolled the view. */
  private lastArmedClick: Readonly<{ column: number; row: number; at: number; tile: Coord }> | null = null
  /** The last left click that placed a building: where on screen and when — so the second half of a
   *  double click on the ghost's own tile, which the first half already placed by the second-click
   *  rule, is swallowed rather than read as a fresh click on the map. */
  private lastPlacingClick: Readonly<{ column: number; row: number; at: number }> | null = null
  private readonly startPulse: (context: BuildContext, state: BuildState) => ResolvedPulse | null
  private readonly nextRound: (context: BuildContext, state: BuildState, resolved: ResolvedPulse, alternative?: boolean) => BuildContext | null
  /** The Battle Round on screen, from the moment the build actions are committed until the Build Phase starts over. */
  private presenter: PulsePresenter | null = null
  /** The last Battle Round played, as it resolved: what the game menu's Watch last battle plays again. */
  private lastBattle: ResolvedPulse | null = null
  /** What the Build Phase's map showed as the last Battle Round began, so watching it again plays its reveal again. */
  private lastKnown: KnownMap | undefined = undefined
  /** Whether the Battle Round on screen is a replay: its result goes back to the Build Phase it was opened from. */
  private replaying = false
  /** The screen's clock at the last thing the session heard of it, so a Pulse begun by a key press is at
   *  zero when that key arrived. `undefined` for a driver that never says. */
  private now: number | undefined
  private readonly foresee: ((context: BuildContext, state: BuildState) => RaidForecast) | null
  private readonly keep: (context: BuildContext, card: PowerCard) => BuildContext
  private readonly onSave: NonNullable<BuildSessionOptions["onSave"]>
  private readonly onSetup: ((context: BuildContext) => void) | null
  private readonly onNote: NonNullable<BuildSessionOptions["onNote"]>
  private readonly onRecord: ((record: RoundRecord) => void) | null
  /** A round has opened and is not yet recorded: it is, at the first time heard, once the shell is ready to draw it. */
  private openingUnrecorded = true
  /** The round as its Build Phase opened, and what has been pressed since, with when: what a note carries. */
  private opened: Readonly<{ context: BuildContext; state: BuildState }>
  private pressed: PressedCommand[] = []
  /** The screen's clock when the round opened; `null` until the first time is heard. */
  private openedAt: number | null = null
  /** The screen as `!` found it, kept while the note is typed: what the note shows as the screen. */
  private beforeNote: Readonly<{ context: BuildContext; state: BuildState; at: number; text?: string }> | null = null
  private readonly captureScreen: (() => string) | null
  /** Where a Commander's lines come from (`BuildSessionOptions.barksOf`); `undefined`: her army's. */
  private readonly barksOf: BarksOf | undefined
  /** `BuildSessionOptions.fastForwardSpeed`; `undefined`: the tuned value. */
  private readonly fastForwardSpeed: number | undefined
  /** `BuildSessionOptions.straight`; true unless a test says otherwise. */
  private readonly straight: boolean
  /** The raid last foreseen, and the round and build actions it was foreseen on. */
  private foreseen: Readonly<{ context: BuildContext; planned: BuildState["planned"]; rallyPoint: BuildState["rallyPoint"]; raid: RaidForecast }> | null = null

  constructor(options: BuildSessionOptions) {
    // Without scenes, no round is handed one: each opens on the menu, as it would after its scene.
    const staged = (context: BuildContext): BuildContext => (options.scenes === true ? context : withoutScene(context))
    this.context = staged(options.context)
    this.firstContext = this.context
    this.buildState = createBuildState(this.context, options.cursor, options.viewport)
    // A save's build actions, laid on the round it was saved at: the context it leaves (a power kept) is the round's from now on,
    // and Restart still goes back to the round as it opened, with nothing planned.
    if (options.resume !== undefined) {
      const resumed = options.resume(this.context, this.buildState)
      this.context = resumed.context
      this.buildState = resumed.state
    }
    this.onQuit = options.onQuit ?? ((): void => {})
    this.onExport = options.onExport ?? ((): void => {})
    this.onSettingsChange = options.onSettingsChange ?? ((): void => {})
    this.startPulse = options.startPulse ?? ((): null => null)
    this.log = options.activity ?? globalActivity
    const nextRound = options.nextRound ?? ((): null => null)
    this.nextRound = (context, state, resolved, alternative) => {
      const next = nextRound(context, state, resolved, alternative)
      return next === null ? null : staged(next)
    }
    this.onSave = options.onSave ?? ((): ReturnType<NonNullable<BuildSessionOptions["onSave"]>> => ({ ok: false, text: "This screen cannot write a save file." }))
    this.foresee = options.foresee ?? null
    this.onSetup = options.onSetup ?? null
    this.onNote = options.onNote ?? ((): Readonly<{ ok: boolean; text: string }> => ({ ok: false, text: "This screen cannot write a note." }))
    this.opened = { context: this.context, state: this.buildState }
    this.captureScreen = options.captureScreen ?? null
    this.onRecord = options.onRecord ?? null
    this.keep = options.keep ?? ((context, card) => ({ ...context, kept: [...(context.kept ?? []), card] }))
    this.barksOf = options.barksOf
    this.fastForwardSpeed = options.fastForwardSpeed
    this.straight = options.straight ?? true
    this.recordDialog(null)
  }

  /**
   * The raid this round brings and what each group goes for first, on the build actions as it stands — for the
   * composer, which draws it in the Build Phase only. Worked out when first asked and kept until the round
   * or the build actions changes, so a frame costs nothing more and placing, undoing or removing a building is seen
   * at once. `undefined` when the session was given no way to foresee one; empty when it cannot be
   * foreseen (build actions that leaves the raid no room says why when the Pulse is started).
   */
  raid(): RaidForecast | undefined {
    if (this.foresee === null) return undefined
    const { planned, rallyPoint } = this.buildState
    const last = this.foreseen
    if (last !== null && last.context === this.context && last.planned === planned && last.rallyPoint === rallyPoint) return last.raid
    let raid: RaidForecast
    try {
      raid = this.foresee(this.context, this.buildState)
    } catch {
      raid = []
    }
    this.foreseen = { context: this.context, planned, rallyPoint, raid }
    return raid
  }

  get state(): BuildState {
    return this.buildState
  }

  /** This round's context: what stands on the map, the credits, the round's number. */
  get round(): BuildContext {
    return this.context
  }

  /** The Battle Round on screen, or `null` — before the build actions are committed, and after a restart. */
  get pulse(): PulsePresenter | null {
    return this.presenter
  }

  /**
   * Time passes (`now` is the screen's own clock, in milliseconds — never read here): the Pulse on screen
   * moves on with it, and whatever it asks of the screen in return — to look at the player's Nexus — is
   * done as the ordinary command it is. `hold` keeps the Pulse still while the clock moves on: the
   * terminal is too small to draw it.
   */
  advance(now: number, hold = false): void {
    this.now = now
    this.openedAt ??= now
    if (this.openingUnrecorded) {
      this.openingUnrecorded = false
      this.recordRound("opened")
    }
    if (this.presenter === null) return
    this.presenter.advance(now, hold)
    // The prelude is looked at, with the view's size, then the view goes back to the Nexus for the fight.
    for (const command of this.presenter.due(this.buildState.viewport)) this.dispatch(command)
    this.noteVoice()
    this.noteResult()
  }

  /** What the Pulse on screen is showing right now, for the composer — or `undefined` when there is
   *  none. Her voice beside her, or in the panel while she is out of the part of the map in view. */
  pulseFrame(): PulseFrame | undefined {
    if (this.presenter === null) return undefined
    const { settings, camera, viewport } = this.buildState
    return this.presenter.frame({
      colors: settings.colors,
      reducedMotion: settings.reducedMotion,
      view: { camera, viewport },
    })
  }

  /** The driver's direct-command path — "a scripted list of commands" (docs/system-design/input.md). */
  dispatch(command: BuildCommand): void {
    if (command.kind === "quit") {
      this.log.log("build.command", { command: command.kind })
      this.recordRound("quit")
      this.onQuit()
      return
    }
    // A playback control belongs to the Pulse's clock, not to the state: handed on like a quit. Pause has
    // nothing to pause once the result stands — and no row is drawn for it there — so it is not handed on.
    if (command.kind === "pulse") {
      // A driver's playback control is a key pressed: it returns a fast-forwarding round to normal speed too.
      this.endFastForward()
      const over = this.presenter?.phase() === "home"
      if (!(over && command.control === "toggle")) this.presenter?.apply(command.control)
      this.log.log("build.command", { command: command.kind })
      // A step can be what reaches the result.
      this.noteResult()
      return
    }
    if (command.kind === "next-round") {
      if (command.setup === true) this.toSetup()
      else this.moveOn(command.alternative === true)
      return
    }
    // Restart is the mission's, from round 1: the reducer starts a Build Phase over on the context it is
    // given, so it is given the first round's.
    if (command.kind === "restart") this.context = this.firstContext
    // The note about to open: the screen as it stands, drawn by the shell before the popup covers it.
    const screenBefore = command.kind === "open-note" && this.buildState.popup !== "note" ? this.captureScreen?.() : undefined
    const before = this.buildState
    this.buildState = applyBuildCommand(this.context, before, command)
    // A Nexus power was just picked: it is kept, and what it does is in the round's context from now on.
    if (before.nexusPick === null && this.buildState.nexusPick !== null) {
      const picked = this.context.nexusDraft[this.buildState.nexusPick]
      if (picked !== undefined) {
        this.beforePick = this.context
        this.context = this.keep(this.context, picked.card)
      }
    }
    // Given back (Undo power): the round's context as it was before the pick — unless a building it added is planned,
    // which goes first.
    if (command.kind === "restart") this.beforePick = null
    if (command.kind === "undo" && before.nexusPick !== null && this.buildState.nexusPick === null && this.beforePick !== null) {
      const menu = new Set(this.beforePick.buildMenu.map((item) => item.contentId))
      const added = this.buildState.planned.find((placement) => !menu.has(placement.contentId))
      if (added !== undefined) {
        const name = this.context.buildMenu.find((item) => item.contentId === added.contentId)?.label ?? "that building"
        this.buildState = { ...before, status: status(`Undo the ${name} first: the power added it.`, "warning") }
      } else {
        this.context = this.beforePick
        this.beforePick = null
      }
    }
    // Side effects the reducer only records, handed to the adapter that owns them.
    if (this.buildState.settings !== before.settings) this.onSettingsChange(this.buildState.settings)
    if (this.buildState.popup === "export" && before.popup !== "export") {
      this.onExport(exportText(this.context, this.buildState), "settings")
    }
    if (this.buildState.activityExports > before.activityExports) {
      this.onExport(activityExportText(this.context, this.buildState), "activity")
    }
    // Before the Pulse starts, so the log reads in the order it happened: the command, then the Pulse.
    this.record(before, command)
    // The build actions were just committed: the Battle Round starts. Or the Build Phase started over: it is gone.
    if (!before.committed && this.buildState.committed) this.beginPulse()
    else if (before.committed && !this.buildState.committed) this.presenter = null
    // Save game asked to write: the shell writes it and says how it went, which the notice says.
    if (this.buildState.saveRequests > before.saveRequests) this.save()
    // Watch last battle: the last Battle Round on screen again.
    if (this.buildState.replayRequests > before.replayRequests && this.replayLastBattle()) this.log.log("build.command", { command: "replay-battle" })
    // The note opened: the screen as it stood is what the note shows. Saved: the shell writes the moment.
    if (this.buildState.popup === "note" && before.popup !== "note") this.beforeNote = { context: this.context, state: before, at: this.sinceOpened(), ...(screenBefore === undefined ? {} : { text: screenBefore }) }
    if (this.buildState.noteRequests > before.noteRequests) this.note()
  }

  /**
   * What a command did, into the Activity Logs — read off the states before and after
   * it, never off how the reducer got there, so recording can never change what the reducer does:
   *
   * - `build.command` always, with the notice's answer when the command gave a new one;
   * - `build.refused` when that answer is a refusal (`isRefusal`), with its tile when it names one;
   * - `build.placed` and `build.removed` from the build actions' difference — a restart's emptied build actions are the
   *   restart's own line, not one removal per building;
   * - `popup.open` when a popup opens — not when going back reveals the one under it;
   * - `setting.change` for every shown setting whose value changed, by the name an export writes;
   * - `export` for either export, and `session.error` when the Pulse could not start.
   */
  private record(before: BuildState, command: BuildCommand): void {
    try {
      const after = this.buildState
      const log = this.log
      const answer = after.status !== before.status && after.status.text !== "" ? after.status.text : null
      log.log("build.command", answer === null ? { command: command.kind } : { command: command.kind, answer })
      if (answer !== null && isRefusal(before, after, command)) {
        const tile = after.status.tile
        log.log("build.refused", { command: command.kind, reason: answer, ...(tile === undefined ? {} : { x: tile.x, y: tile.y }) })
      }
      if (command.kind === "pulse-failed") log.log("session.error", { where: "pulse", message: command.reason })
      if (command.kind !== "restart" && after.planned !== before.planned) this.recordPlan(before, after)
      if (command.kind === "building-action" && (after.fitted !== before.fitted || after.held !== before.held)) this.recordAction(before, after, command.key)
      if (after.popup !== null && opened(before, after)) log.log("popup.open", { popup: after.popup })
      if (after.settings !== before.settings || after.experiments !== before.experiments) {
        for (const spec of SHOWN_SETTINGS) {
          const value = setting(after, spec.field)
          if (value === setting(before, spec.field)) continue
          log.log("setting.change", { setting: spec.field, value: spec.format(value), tier: spec.tier })
        }
      }
      if (after.popup === "export" && before.popup !== "export") log.log("export", { kind: "settings" })
      if (after.activityExports > before.activityExports) {
        log.log("export", { kind: "activity", events: shownEntries(after).length })
      }
      this.recordDialog(before)
    } catch {
      // A log that could break the game would not be worth having.
    }
  }

  /**
   * The dialog's lines, into the Activity Logs, read off the states like everything `record` logs:
   * `dialog.line` each time a line comes on screen — the scene opening with a round (`before` `null`), the
   * next line, a restart's — and `dialog.skip` when the dialog closes with lines still unread.
   */
  private recordDialog(before: BuildState | null): void {
    try {
      const after = this.buildState
      const scene = this.context.scene ?? []
      const was = before?.dialog ?? null
      const shown = after.dialog === null || after.dialog === was ? undefined : scene[after.dialog.line]
      if (after.dialog !== null && shown !== undefined) {
        this.log.log("dialog.line", { round: after.roundNumber, line: after.dialog.line + 1, of: scene.length, speaker: shown.speaker ?? "game" })
      }
      if (before !== null && was !== null && after.dialog === null && was.line < scene.length - 1) {
        this.log.log("dialog.skip", { round: before.roundNumber, line: was.line + 1, of: scene.length })
      }
    } catch {
      // A log that could break the game would not be worth having.
    }
  }

  /** A building's action that changed the build actions (`build.action`): the row its key was on before it, and whether it was
   *  taken or taken back — an upgrade bought this phase undone, an order given withdrawn. */
  private recordAction(before: BuildState, after: BuildState, key: string): void {
    const building = buildingAtTile(this.context, before.planned, before.cursor)
    const row = building === null ? undefined : buildingActions(this.context, before, building).find((each) => each.hotkey === key)
    if (building === null || row === undefined) return
    const tile = loggedTile(building.anchor, this.context.registry.get(building.contentId).footprint)
    const back = row.value === "undo" || (row.action.kind === "order" && before.held.length > after.held.length)
    this.log.log("build.action", {
      building: displayName(this.context, building.contentId),
      action: row.action.label,
      kind: row.action.kind,
      taken: !back,
      x: tile.x,
      y: tile.y,
      credits: remaining(this.context, after),
    })
  }

  /** The build actions' difference, as buildings placed and taken off it, each with its tile and what is left. */
  private recordPlan(before: BuildState, after: BuildState): void {
    const now = new Set(after.planned.map((placement) => placement.ordinal))
    const was = new Set(before.planned.map((placement) => placement.ordinal))
    const credits = remaining(this.context, after)
    const entry = (placement: BuildState["planned"][number]) => {
      const tile = loggedTile(placement.anchor, this.context.registry.get(placement.contentId).footprint)
      return { building: displayName(this.context, placement.contentId), x: tile.x, y: tile.y, credits }
    }
    for (const placement of before.planned) if (!now.has(placement.ordinal)) this.log.log("build.removed", entry(placement))
    for (const placement of after.planned) if (!was.has(placement.ordinal)) this.log.log("build.placed", entry(placement))
  }

  /**
   * Her lines that have begun on screen since the last look, each recorded once (`voice.line`): what she said,
   * at which moment and second, and where it showed — beside her when she was in view, in the panel when she
   * was not. A line the clock passed over whole (a jump past it) was never on screen, and is not recorded;
   * watching the Pulse again says nothing new.
   */
  private noteVoice(): void {
    const presenter = this.presenter
    if (presenter === null) return
    try {
      const timeMs = presenter.timeMs
      for (const line of presenter.spoken) {
        if (line.startMs > timeMs || this.voiced.has(line)) continue
        this.voiced.add(line)
        if (timeMs >= line.endMs) continue
        const at = presenter.speakerTileAt(line.startMs)
        const range = visibleRange(this.buildState.camera, this.buildState.viewport)
        const inView = at !== null && at.x >= range.firstX && at.x <= range.lastX && at.y >= range.firstY && at.y <= range.lastY
        this.log.log("voice.line", {
          speaker: presenter.speakerName ?? "",
          round: this.buildState.roundNumber,
          second: Math.round(line.startMs / 100) / 10,
          moment: line.moment,
          line: line.text,
          shown: inView ? "beside" : "panel",
        })
      }
    } catch {
      // A log that could break the game would not be worth having.
    }
  }

  /** The Pulse on screen has reached its result, the first time, or moves on straight before it stands (`movingOn`):
   *  recorded once (`pulse.end`). */
  private noteResult(movingOn = false): void {
    const presenter = this.presenter
    if (presenter === null || this.resultLogged || (!movingOn && presenter.phase() !== "home")) return
    this.resultLogged = true
    try {
      const result = resultOf(outcomeOf(presenter.resolved.timeline))
      this.log.log("pulse.end", { result: RESULT_WORDS[result.headline] ?? result.headline.toLowerCase(), reason: result.reason })
      const of = this.context.round?.of
      for (const fell of presenter.resolved.mission?.fell ?? []) {
        if (fell.player !== "A") continue
        this.log.log("commander.fell", { name: commanderName(fell.contentId), round: fell.fellInRound, back: of === undefined || fell.returnsInRound <= of ? fell.returnsInRound : 0 })
      }
      const trained = trainedIn(presenter.resolved)
      if (trained.buildings > 0) this.log.log("pulse.trained", { round: this.buildState.roundNumber, ...trained })
      const { timeline } = presenter.resolved
      for (const change of moveStateChanges(timeline)) this.log.log("unit.state", moveStateEntry(change, this.buildState.roundNumber, timeline.ticksPerSecond))
    } catch {
      // Never let a log line stop a Pulse.
    }
    // Recorded after its lines, so the record's Activity Logs end on the result.
    if (!this.replaying) this.recordRound("result")
  }

  /**
   * The result stands, and the player (or the Pulse, on its own) goes on: to the next round's Build Phase
   * if the mission goes on, or to the mission again from round 1 if it is over. A fresh Build Phase either
   * way — the settings, the Experiments and the view carried over, the cursor on the Nexus — and the
   * Pulse is gone. Before the result stands it is nothing: a key must never skip the ending.
   */
  /** The result's way back to the setup screen: the shell leaves this screen for it, with the round's context. Only
   *  once the result stands, and only when the round offers it and the shell can go there. */
  private toSetup(): void {
    const presenter = this.presenter
    if (presenter === null || presenter.phase() !== "home" || this.onSetup === null) return
    if (presenter.resolved.mission?.ending?.setup === undefined) return
    this.log.log("build.command", { command: "setup-screen" })
    this.onSetup(this.context)
  }

  private moveOn(alternative: boolean): void {
    const presenter = this.presenter
    if (presenter === null || !presenter.canMoveOn()) return
    // A replay's result goes back to the Build Phase it was opened from, as it stood.
    if (this.replaying) {
      this.presenter = null
      this.replaying = false
      return
    }
    // A round going straight on may never have been seen at its result: noted now, once, before it goes.
    this.noteResult(true)
    this.lastBattle = presenter.resolved
    this.lastKnown = presenter.known
    // The result's other way on is only there when the round that ended offers one.
    if (alternative && presenter.resolved.mission?.ending?.alternative === undefined) return
    const next = this.nextRound(this.context, this.buildState, presenter.resolved, alternative)
    if (next === null && presenter.resolved.mission === undefined) return
    this.startRound(next ?? this.firstContext)
    this.noteCommander()
  }

  /**
   * Save game: the shell writes the round, the build actions and the name, and its answer is the notice's (`save-result`), the
   * popups closed when it was written. A context it hands back (the file the round now belongs to) is the round's from
   * now on. Recorded as `game.save`, with where it went or why it did not.
   */
  private save(): void {
    const name = this.buildState.saveField.trim()
    let answer: ReturnType<NonNullable<BuildSessionOptions["onSave"]>>
    try {
      answer = this.onSave(this.context, this.buildState, name)
    } catch (error) {
      answer = { ok: false, text: `Not saved: ${error instanceof Error ? error.message : String(error)}` }
    }
    if (answer.context !== undefined) this.context = answer.context
    this.buildState = applyBuildCommand(this.context, this.buildState, { kind: "save-result", ok: answer.ok, text: answer.text })
    try {
      this.log.log("game.save", { name, saved: answer.ok, answer: answer.text, round: this.buildState.roundNumber })
    } catch {
      // A log that could break the game would not be worth having.
    }
  }

  /** The screen moves on to `context`: a fresh Build Phase on it, the settings, the Experiments and the view carried over, the
   *  cursor on the Nexus, and no Pulse. A next round's way in, and a settled draft's. */
  private startRound(context: BuildContext): void {
    const before = this.buildState
    this.context = context
    this.beforePick = null
    const cursor = nexusTile(this.context) ?? before.startCursor
    const fresh = createBuildState(this.context, cursor, before.viewport, before.experiments, before.settings)
    // The refused try's sequence keeps counting up, so the live loop never mistakes a new one for one it has shown.
    this.buildState = { ...fresh, refusedTry: before.refusedTry, canReplay: this.lastBattle !== null, replayRequests: before.replayRequests }
    this.presenter = null
    this.recordDialog(null)
    // A new round: a note from here on replays from its opening.
    this.opened = { context: this.context, state: this.buildState }
    this.pressed = []
    this.openedAt = this.now ?? null
    this.openingUnrecorded = true
  }

  /** A fast-forwarding round back to normal speed for the rest of it (`PulsePresenter.endFastForward`), logged. */
  private endFastForward(): void {
    if (this.presenter?.endFastForward() === true) this.log.log("build.command", { command: "normal-speed" })
  }

  /** A command from a key or a click, kept with its time for a note — not the note's own keys, which a replay would
   *  open the note again with. */
  /**
   * Map-first's **buttons** (the owner, 2026-12-04: "every hotkey displayed on the menus ... should have the same
   * interactivity: unselected, selected (active), pressed (when clicking down with the mouse, or pressing the key) and
   * should activate when releasing"). A command that does something — anything but a move, a highlight or a click on
   * the map — is held while its key or button is down, drawn pressed, and sent on release; a terminal that does not
   * report key releases sends it at once, and it is drawn pressed for a flash. `pressedLook` says what is pressed.
   */
  private held: Readonly<{ command: BuildCommand; key: string; label: string; mouse?: Readonly<{ column: number; row: number }> }> | null = null
  private flashed: Readonly<{ command: BuildCommand; label: string; until: number }> | null = null

  /** The command drawn pressed now, and the key's label (`enter`, `esc`, a letter), or `null`. */
  pressedLook(now: number | undefined): Readonly<{ command: BuildCommand; label: string; until: number | null }> | null {
    if (this.held !== null) return { command: this.held.command, label: this.held.label, until: null }
    if (this.flashed !== null && now !== undefined && now < this.flashed.until) return this.flashed
    return null
  }

  /** Whether a command is a button's: held while down, sent on release. */
  private static isButton(command: BuildCommand): boolean {
    return !["move-cursor", "highlight", "click-tile", "select-row", "look-at", "dialog-next", "note-text", "save-name"].includes(command.kind)
  }

  /** The label a key's press shows under: Enter and Space are `enter`, Esc is `esc`, the other back keys press
   *  `x` (a popup's `[x]`), anything else itself. */
  private static keyLabel(key: string): string {
    if (key === "\r" || key === "\n" || key === " ") return "enter"
    if (key === "\u001b") return "esc"
    if (key === "\u007f" || key === "\b" || key === "\u001b[3~") return "x"
    return key
  }

  /** A button's command sent: the one it held, now its key or button is up. */
  private release(): void {
    const held = this.held
    this.held = null
    if (held !== null) this.press(held.command)
  }

  private press(command: BuildCommand): void {
    const own = command.kind === "open-note" || command.kind === "note-text" || command.kind === "save-note"
    if (!own && this.buildState.popup !== "note") this.pressed.push({ at: this.sinceOpened(), command })
    this.dispatch(command)
  }

  /** The round handed to the shell to record, as it opened and with every command pressed since; never stops the screen. */
  private recordRound(why: RecordedAt): void {
    if (this.onRecord === null) return
    try {
      this.onRecord({ why, opened: this.opened, pressed: [...this.pressed], at: this.sinceOpened() })
    } catch {
      // A record that could break the game would not be worth having.
    }
  }

  /** Milliseconds since the round opened, on the screen's clock. */
  private sinceOpened(): number {
    return Math.max(0, (this.now ?? 0) - (this.openedAt ?? this.now ?? 0))
  }

  /**
   * **A note's moment, reached again**: each command pressed since the round opened, at its time after `base` (the
   * screen's clock as the round opened here), and the clock moved on to `until` after it. The commands are kept as
   * pressed, so a note made after a replay carries them too.
   */
  replay(pressed: readonly PressedCommand[], until: number, base: number = this.now ?? 0): void {
    this.advance(base)
    this.openedAt = base
    for (const { at, command } of pressed) {
      this.advance(base + at)
      this.pressed.push({ at, command })
      this.dispatch(command)
    }
    this.advance(base + until)
  }

  /** The note's line saved: the shell writes the moment and says how it went. Recorded as `game.note`. */
  private note(): void {
    const line = this.buildState.noteField.trim()
    const screen = this.beforeNote ?? { context: this.context, state: this.buildState, at: this.sinceOpened() }
    let answer: Readonly<{ ok: boolean; text: string }>
    try {
      answer = this.onNote({ line, opened: this.opened, pressed: [...this.pressed], at: screen.at, screen: { context: screen.context, state: screen.state }, ...(screen.text === undefined ? {} : { screenText: screen.text }) })
    } catch (error) {
      answer = { ok: false, text: `Note not saved: ${error instanceof Error ? error.message : String(error)}` }
    }
    this.buildState = applyBuildCommand(this.context, this.buildState, { kind: "note-result", ok: answer.ok, text: answer.text })
    if (answer.ok) this.beforeNote = null
    try {
      this.log.log("game.note", { line, saved: answer.ok, answer: answer.text })
    } catch {
      // A log that could break the game would not be worth having.
    }
  }

  /** A round has opened: whether the player's Commander sits it out (`commander.out`) or the Nexus Pulse that opened
   *  it brought her back (`commander.restored`). */
  private noteCommander(): void {
    try {
      const round = this.context.round
      if (round === undefined) return
      for (const absence of this.context.absent ?? []) {
        if (absence.player !== "A") continue
        this.log.log("commander.out", { name: commanderName(absence.contentId), round: round.number, back: absence.returnsInRound <= round.of ? absence.returnsInRound : 0 })
      }
      for (const back of this.context.restored ?? []) {
        if (back.player === "A") this.log.log("commander.restored", { name: commanderName(back.contentId), round: round.number })
      }
    } catch {
      // A log that could break the game would not be worth having.
    }
  }

  /** Whether there is a battle to replay: a Battle Round played since the screen opened, and none on screen now. */
  canReplay(): boolean {
    return this.lastBattle !== null && this.presenter === null && !this.buildState.committed
  }

  /** **Watch last battle** (the game menu): the last Battle Round again, from its start, with its result going back
   *  to this Build Phase, its build actions as it stands. Nothing about the round changes. */
  replayLastBattle(): boolean {
    const last = this.lastBattle
    if (last === null || !this.canReplay()) return false
    this.presenter = new PulsePresenter(last, undefined, {
      replay: true,
      ...(this.lastKnown === undefined ? {} : { known: this.lastKnown }),
      ...(this.barksOf === undefined ? {} : { barksOf: this.barksOf }),
      ...(this.fastForwardSpeed === undefined ? {} : { fastForwardSpeed: this.fastForwardSpeed }),
    })
    this.replaying = true
    this.resultLogged = true
    this.voiced = new Set()
    if (this.now !== undefined) this.presenter.advance(this.now)
    return true
  }

  /** Resolve the committed build actions and put its Pulse on screen. A Pulse that cannot start — build actions that
   *  leaves no room for the units — undoes the commit and says why, so the player can fix the build actions. */
  private beginPulse(): void {
    let resolved: ResolvedPulse | null
    try {
      resolved = this.startPulse(this.context, this.buildState)
    } catch (error) {
      this.dispatch({ kind: "pulse-failed", reason: error instanceof Error ? error.message : String(error) })
      return
    }
    if (resolved === null) return
    this.presenter = new PulsePresenter(resolved, undefined, {
      // What this Build Phase's map showed: the enemy's entities in the round's opening that were not on it are
      // revealed before the fight (`prelude.ts`).
      known: { standing: this.context.standing, field: this.context.field ?? [], incoming: this.context.incoming ?? [] },
      // When the fight stops and the battle goes on, the next Build Phase begins at once (the owner's, 2026-11-25).
      straight: this.straight,
      ...(this.barksOf === undefined ? {} : { barksOf: this.barksOf }),
      ...(this.fastForwardSpeed === undefined ? {} : { fastForwardSpeed: this.fastForwardSpeed }),
    })
    this.resultLogged = false
    this.voiced = new Set()
    this.log.log("pulse.start", { round: this.buildState.roundNumber, buildings: this.buildState.planned.length })
    this.recordRound("battle")
    // Started by a key that arrived at a known time: the Pulse is at zero from that moment.
    if (this.now !== undefined) this.presenter.advance(this.now)
  }

  /** A whole script at once, which is what an agent playtest actually looks like. */
  run(commands: readonly BuildCommand[]): void {
    for (const command of commands) this.dispatch(command)
  }

  /**
   * One already-split raw key or mouse report through both real adapters: tried first as an SGR
   * mouse report, then as a key, and whichever recognises it produces the command. Exposed
   * separately from `handleData` so a caller juggling more than one screen can re-check which screen
   * is current between keys of the same chunk — a bug once found and fixed for the menu, which
   * would be exactly as easy to reintroduce here.
   */
  handleKey(key: string, layout: BuildLayout, timing: KeyTiming = {}): void {
    // Time passes before the key does: a pause pressed a second into a Pulse pauses it a second in.
    if (timing.now !== undefined) this.advance(timing.now)
    // The kitty keyboard protocol's forms become the keys the adapters read, with the phase they carry;
    // a terminal's answer to the live loop's question is not a key at all.
    const event = decodeKeyEvent(key)
    if (event === null) return
    const mouse = parseMouseEvent(event.key)
    // Fast forward: any key pressed, or any click, returns the round to normal speed; the key then does what it does.
    if ((mouse === null && event.phase !== "release") || mouse?.press === true) this.endFastForward()
    if (mouse === null) {
      this.handleKeyEvent(event.key, event.phase ?? (this.reportsReleases() ? "press" : null), timing.now, event.phase !== undefined && event.phase !== null)
      return
    }
    // A release is read as a click where it lands, to see whether it is still on the button pressed.
    const clicked = this.mouseCommand(mouse.press ? mouse : { ...mouse, press: true }, layout, timing.camera)
    // Anything but a cursor key: the next arrow starts from scratch (the owner's "doing anything else
    // returns to normal").
    if (clicked !== null) this.motion.reset()
    // A button under the mouse: pressed on the way down, sent on the way up — if it is still over the same button.
    if (mouse.press && clicked !== null && BuildSession.isButton(clicked) && mouse.button === 0) {
      if (this.held !== null) this.release()
      this.held = { command: clicked, key: "mouse", label: "mouse", mouse: { column: mouse.column, row: mouse.row } }
      return
    }
    if (!mouse.press) {
      const held = this.held
      if (held?.mouse !== undefined) {
        this.held = null
        if (clicked !== null && JSON.stringify(clicked) === JSON.stringify(held.command)) this.press(held.command)
      }
      return
    }
    const command = mouse.press ? this.resolveDoubleClick(mouse, clicked, timing.now) : clicked
    if (command === null) return
    const before = this.buildState
    this.press(command)
    if (mouse.press && timing.now !== undefined && this.buildState.planned.length > before.planned.length) {
      this.lastPlacingClick = { column: mouse.column, row: mouse.row, at: timing.now }
    }
  }

  /**
   * The host says whether the terminal is marking presses, repeats and releases right now — the live
   * loop, once the kitty keyboard protocol's flags are pushed (or popped again). It counts only while
   * the Key releases Experiment is on `auto`: `off` means timing decides, whatever the terminal does.
   */
  setKeyReleases(reported: boolean): void {
    this.keyReleases = reported
  }

  /** Whether a plain press is known to be a press: the terminal marks key events, and the player has
   *  not switched that off. */
  private reportsReleases(): boolean {
    return this.keyReleases && this.buildState.experiments.keyReleases === "auto"
  }

  /**
   * One key, and the phase the terminal gave it (or `null`: timing decides). **A release sends no
   * command**: it only ends the hold of the key it names (`src/build/motion.ts`), and a release of any
   * other key is nothing at all — never a second press. A repeat of anything but a cursor key is a press
   * again, as a classic terminal's auto-repeat always was.
   */
  private handleKeyEvent(key: string, phase: KeyPhase | null, now: number | undefined, marked = false): void {
    if (phase === "release") {
      // A button held by this key: sent now, on its release.
      if (this.held !== null && this.held.key === key) {
        this.release()
        return
      }
      const cursor = cursorKeyOf(key)
      if (cursor !== null && now !== undefined) {
        this.motion.step(cursor, now, phase, moveTuning(this.buildState))
        this.logMove(cursor)
      }
      return
    }
    // The terminal repeating the button held down: it is still one press, sent on its release.
    if (phase === "repeat" && this.held !== null && this.held.key === key) return
    const command = this.keyCommand(key, now, phase)
    if (command === null) return
    // Another key while a button is down: the held one goes first.
    if (this.held !== null) this.release()
    if (!BuildSession.isButton(command)) {
      this.press(command)
      return
    }
    const label = BuildSession.keyLabel(key)
    // Back by its key acts on the way down (the owner, 2026-12-05: "pressing esc ... should close immediately (it's a
    // hotkey, not a move to the option)"); its release then finds nothing held. A click on Close still waits for the
    // button to come up, as every click does.
    if (command.kind === "cancel" || command.kind === "back") {
      if (phase === "repeat" && marked) return
      this.flashed = { command, label, until: (now ?? 0) + BUTTON_FLASH_MS }
      this.press(command)
      return
    }
    // Releases reported: held, drawn pressed, sent on the release. A repeat while held changes nothing.
    // Only a press the terminal marked as one: its release will come. A key in the old form never says when it is up.
    if (phase === "press" && marked) {
      this.held = { command, key, label }
      return
    }
    if (phase === "repeat" && marked) return
    // No releases: sent now, drawn pressed for a flash.
    this.flashed = { command, label, until: (now ?? 0) + BUTTON_FLASH_MS }
    this.press(command)
  }

  /**
   * A key through the keyboard adapter. **How far a cursor key moves, and how many rows Up or Down
   * move a list, is the motion rules' call** when the key's arrival time is known — a live terminal
   * (`src/build/motion.ts`: taps counted, holds on the game's own cadence); otherwise every key is a
   * press on its own, so a driver script and every test that sends keys without a clock sees each as its
   * own press. Up and Down in a list follow the map cursor's own rules, with the same numbers (the owner:
   * "Use the same timings, consistency here will be very useful"; "The same is happening with the menu
   * now") — so a first tap is always one row and every row stays
   * reachable. Any other key starts the rules over.
   */
  private keyCommand(key: string, now: number | undefined, phase: KeyPhase | null): BuildCommand | null {
    const state = this.buildState
    const tuning = moveTuning(state)
    let moved = false
    // The map cursor and a list's highlight share one memory and every number but the step: an arrow
    // moves the map cursor `tapStep` tiles, and a list's highlight one row.
    const move = (cursor: CursorKey, rules: MoveTuning = tuning): number => {
      moved = true
      const tiles = this.motion.step(cursor, now as number, phase, rules)
      this.logMove(cursor)
      return tiles
    }
    const command = buildKeyboardCommand(key, {
      itemCount: this.context.buildMenu.length,
      armed: state.armed !== null,
      popup: state.popup,
      popupSpec: popupSpec(this.context, state),
      pulse: this.presenter !== null,
      pulseOver: this.presenter?.phase() === "home",
      pulseAlternative: this.presenter?.phase() === "home" && this.presenter.resolved.mission?.ending?.alternative !== undefined,
      pulseSetup: this.presenter?.phase() === "home" && this.presenter.resolved.mission?.ending?.setup !== undefined && this.onSetup !== null,
      // Without a clock every key is a press on its own — a tap, or the fast move's jump as far as the
      // setting says now.
      ...(now === undefined
        ? { moveTiles: (cursor: CursorKey) => pressTiles(cursor, tuning) }
        : {
            moveTiles: (cursor: CursorKey) => move(cursor),
            listRows: (direction: -1 | 1) => move({ dx: 0, dy: direction, jump: false }, listTuning(tuning)),
            listTap: () => this.motion.move?.kind === "tap",
          }),
    })
    if (command !== null && !moved) this.motion.reset()
    return command
  }

  /** A mouse report through the mouse adapter, against what is on screen: the open popup, placed; the card's quick
   *  actions; the top bar's Esc label; and the camera as drawn — while the view is still
   *  sliding, a click lands on the tile drawn under the pointer, not the target's. */
  private mouseCommand(mouse: MouseEvent, layout: BuildLayout, camera: Camera | undefined): BuildCommand | null {
    const state = this.buildState
    const spec = popupSpec(this.context, state)
    const card = currentCard(this.context, state)
    const actions = card === null ? [] : cardActionRows({ context: this.context, state, layout }, card)
    return buildMouseCommand(mouse, camera ?? state.camera, layout, {
      ...(spec === null ? {} : { popup: placePopup(layout, spec, state.camera) }),
      ...(actions.length === 0 ? {} : { actions }),
      escLabel: escLabel(state),
      pulse: this.presenter !== null,
      pulseOver: this.presenter?.phase() === "home",
      pulseAlternative: this.presenter?.phase() === "home" && this.presenter.resolved.mission?.ending?.alternative !== undefined,
      pulseSetup: this.presenter?.phase() === "home" && this.presenter.resolved.mission?.ending?.setup !== undefined && this.onSetup !== null,
    })
  }

  /**
   * A double click, resolved from when the presses came — the input path's call, since only it knows.
   * The reducer places on a second click of the tile the cursor is on, so for a click on the map:
   *
   * - the second half of a double click whose first half already placed — a double click on the ghost's
   *   own tile, where one click is enough — is swallowed: read as a fresh click it would take the
   *   keyboard to the map and lapse the placement's answer;
   * - the second half of a quick double click on the same screen cell with a building armed is sent as
   *   a click on the first one's tile — exactly what a driver would send for "click it again" —
   *   whatever the view did in between.
   */
  private resolveDoubleClick(mouse: MouseEvent, command: BuildCommand | null, now: number | undefined): BuildCommand | null {
    const placing = this.lastPlacingClick
    const armedClick = this.lastArmedClick
    this.lastPlacingClick = null
    this.lastArmedClick = null
    if (command?.kind !== "click-tile" || now === undefined) return command
    const again = (last: Readonly<{ column: number; row: number; at: number }> | null): boolean =>
      last !== null && last.column === mouse.column && last.row === mouse.row && now - last.at <= TUNING.doubleClickMs
    if (again(placing)) return null
    if (this.buildState.armed === null) return command
    if (armedClick !== null && again(armedClick)) return { kind: "click-tile", x: armedClick.tile.x, y: armedClick.tile.y }
    this.lastArmedClick = { column: mouse.column, row: mouse.row, at: now, tile: { x: command.x, y: command.y } }
    return command
  }

  /** The driver's raw-bytes path — "a scripted list of... raw key and mouse events" — and what a
   *  live terminal's `data` handler calls. */
  handleData(rawChunk: string, layout: BuildLayout, timing: KeyTiming = {}): void {
    for (const key of keysFromChunk(rawChunk)) this.handleKey(key, layout, timing)
  }

  /** The move the last timed cursor key made — a tap at its run's speed, a hold's move, a jump, a
   *  release — and how many tiles or rows; `null` before any, and once anything else was pressed. */
  get lastMove(): Move | null {
    return this.motion.move
  }

  /** The motion rules' call on the timed cursor key just read, into the Activity Logs (`move.step`): how
   *  far it moved the map cursor or a list's highlight, and why — tap, hold, jump or release. */
  private logMove(key: CursorKey): void {
    const move = this.motion.move
    // A held key repeats faster than the game's pace, and most repeats move nothing: logging those would
    // fill the log's memory in a couple of minutes of holding an arrow.
    if (move === null || (move.kind === "hold" && move.tiles === 0)) return
    this.log.log("move.step", { key: directionOf(key), move: move.kind, tiles: move.tiles })
  }

  /** A new terminal size. Not a command: nobody pressed anything. */
  resize(viewport: Viewport): void {
    this.buildState = withViewport(this.context, this.buildState, viewport)
  }
}

/**
 * Whether a command's answer is a refusal, for `build.refused`: an answer in a warning or danger tone —
 * the tones the reducer refuses in (`editLock`, an unaffordable row, a refused placement, "already
 * picked") — except arming that found no room nearby, which warns but did arm, and the Pulse failing to
 * start, which is the shell's failure rather than the player's refusal (`session.error` says it).
 */
function isRefusal(before: BuildState, after: BuildState, command: BuildCommand): boolean {
  const tone = after.status.tone
  if (tone !== "warning" && tone !== "danger") return false
  if (command.kind === "pulse-failed") return false
  return !(after.armed !== null && after.armed !== before.armed)
}

/** Whether a popup opened — over nothing, over another, or in place of one — rather than coming back into
 *  view because the one over it closed. */
function opened(before: BuildState, after: BuildState): boolean {
  if (after.popup === null || after.popup === before.popup) return false
  const wentBack = before.popupUnder.length === after.popupUnder.length + 1 && before.popupUnder.at(-1)?.popup === after.popup
  return !wentBack
}

/** A Pulse's result as `pulse.end` names it, by the headline the player read. */
const RESULT_WORDS: Readonly<Record<string, string>> = {
  VICTORY: "won",
  DEFEAT: "lost",
  DRAW: "drawn",
  "TIME'S UP": "timed out",
}

/** A cursor key's direction, as `move.step` names it. */
function directionOf(key: CursorKey): string {
  if (key.dy !== 0) return key.dy < 0 ? "up" : "down"
  return key.dx < 0 ? "left" : "right"
}

/** What the player's buildings spawned in a resolved Pulse, read from its events and its states as the
 *  `pulse.trained` entry records it: how many buildings could spawn, how many units their waves brought, the
 *  second the first came, how many of them are left to regroup, and the second the fighting stopped. */
function trainedIn(resolved: ResolvedPulse): Readonly<{ buildings: number; trained: number; first?: number; home: number; ended: number }> {
  const { timeline } = resolved
  const opening = timeline.states[0]
  const final = timeline.states[timeline.states.length - 1]
  const buildings = (opening?.entities ?? []).filter(
    (entity) => entity.player === "A" && timeline.registry.get(entity.contentId).production !== undefined,
  ).length
  const trained = timeline.events.filter((event) => event.kind === "entity.spawned" && event.trainedBy !== undefined && event.player === "A")
  const ordinals = new Set(trained.map((event) => (event.kind === "entity.spawned" ? event.ordinal : -1)))
  const home = resolved.regroup.paths.filter((path) => ordinals.has(path.ordinal)).length
  const seconds = (tick: number): number => Math.round(tick / timeline.ticksPerSecond)
  const first = trained[0]
  return {
    buildings,
    trained: trained.length,
    ...(first === undefined ? {} : { first: seconds(first.tick) }),
    home,
    ended: seconds(final?.tick ?? 0),
  }
}
