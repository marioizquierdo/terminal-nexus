// The Battle Round as the live screen plays it — the one place a resolved Pulse meets a clock.
//
// The battle engine resolved the whole Pulse before the first frame (`src/cli/pulse-run.ts`); what is left is
// **when to show what**, and that is presentation: a playback clock the player can pause, slow, step and
// restart (`Playback`), and from it the ending's moments (`ending.ts`), every one a
// pure function of the Pulse's presentation time. The clock is read in one place — the caller hands in
// `now` as a number, as `BuildAnimation` is handed it — so a test drives a whole Pulse, its last seconds
// and its walk home included, without waiting a second.
//
// Two things reach back into the Build Phase's state, both as ordinary named commands (`due`): the view
// is centred on the player's Nexus when the Pulse starts and again when its ending begins. Nothing
// here can change what the Pulse did — presentation never can (`docs/system-design/architecture.md`).
//
// Two more things the presenter works out for the scene, the same way: what the player's Commander says and
// when (`pulse-voice.ts`, planned once from the resolved Pulse, shown beside her, or in the panel while she is out
// of view), and the range of her aura while the fight is on — both read off the Pulse, neither able to touch it.

import type { FallFrame } from "./commander-moments.ts"
import { commanderArt, vignetteLengthMs } from "./commander-moments.ts"
import { auraOf } from "../engine/abilities/index.ts"
import type { Barks } from "../armies/barks.ts"
import type { BuildCommand, CommanderAbsence } from "../build/types.ts"
import type { Camera, Viewport, VisibleRange } from "../build/camera.ts"
import { lookAtMost, visibleRange } from "../build/camera.ts"
import { TUNING } from "../build/tuning.ts"
import type { Coord } from "../engine/geometry/types.ts"
import type { RegroupResult } from "../between-rounds/types.ts"
import type { Outcome, PlayerId } from "../engine/state/types.ts"
import { endingTimes, missionResultOf, nexusStrain, phaseAt, redAlert, resultOf } from "./ending.ts"
import type { EndingPhase, EndingTimes, NexusStrain, PulseResult } from "./ending.ts"
import type { ColorDepth } from "./roles.ts"
import { FRAME_MS } from "./build-live.ts"
import type { ActiveEffect } from "./effects/index.ts"
import { EFFECT_RECIPES } from "./effects/recipes.ts"
import { Playback } from "../terminal/playback.ts"
import type { PlaybackControl } from "../terminal/playback.ts"
import type { AuraFrame, PulseFrame, VoiceFrame } from "./pulse-scene.ts"
import type { Speaker, SpokenLine } from "./pulse-voice.ts"
import { VOICE, commanderOf, labelPlace, planVoice, shippedBarks, speakerOf, voiceAt, voiceLight, voiceMoments } from "./pulse-voice.ts"
import { DEFAULT_PRESENTATION, createView } from "./snapshot.ts"
import type { RallyPlan } from "./rally-arrows.ts"
import { rallyEndMs, rallyMarksAt, rallyPlan } from "./rally-arrows.ts"
import type { Clash, KnownMap, PreludePlan } from "./prelude.ts"
import { NO_PRELUDE, preludeAt, preludePlan } from "./prelude.ts"
import type { FastForwardWindow } from "./fast-forward.ts"
import { fastForwardStep, fastForwardWindow, settledTick } from "./fast-forward.ts"
import type { PresentationOptions, PulseTimeline, PulseView } from "./snapshot.ts"
import { isBuilding } from "../content/types.ts"

/** A Pulse the battle engine has resolved, and the regroup that follows it — everything the screen needs to play it, built by
 *  the application shell (`src/cli/pulse-run.ts`, `src/cli/skirmish-play.ts`) and never by the view. */
export type ResolvedPulse = Readonly<{
  timeline: PulseTimeline
  /** The survivors' regroup after it (`src/between-rounds/regroup.ts`): where the next Build Phase finds them, and their walk
   *  there, which that Build Phase plays. Nothing walks on the Battle Round's own screen: once the shooting stops the
   *  survivors stand where the fight left them. */
  regroup: RegroupResult
  /** The tile the player's Nexus stands on, where the view looks at the start and the end; `null`
   *  for a map with none. */
  nexus: Coord | null
  /** How the mission stands after this Pulse: which round it was, and whether the mission goes
   *  on or a trigger ended it. Absent for a Pulse with no mission. */
  mission?: MissionRound
  /** What the Battle Round calls the other side, in its force bar, its notice and its result: "raid" unless the
   *  mode names it — a Skirmish's "enemy", a Commander's army rather than a raid. */
  enemy?: string
  /** Both sides' names when nobody at the screen plays either (a Skirmish watched, two scripts): the Battle Round then
   *  says "Vasse" and "Averno" where it would say "yours" and "the enemy", and who won rather than VICTORY. */
  watched?: Readonly<Record<PlayerId, string>>
  /** The building clashes of the round (`RoundReport.clashes`: both sides built on the same ground, so neither stands),
   *  as the Skirmish hands them on: each is thrown down, with the removal's sparks, at the start of the prelude. */
  clashes?: readonly Clash[]
}>

/** How the battle stands after a round: it goes on to the next Build Phase, or it is over, won or lost. */
export type RoundVerdict = Readonly<{ kind: "continue" }> | Readonly<{ kind: "won" | "lost"; trigger: string }>

/** A battle's round, as the result reads it. */
export type MissionRound = Readonly<{
  verdict: RoundVerdict
  round: number
  of: number
  /** The mission's own line for a won or lost mission. */
  endText?: Readonly<{ won: string; lost: string }>
  /** The Commanders who fell this round, and the round each is back for (`src/between-rounds/commander.ts`). */
  fell?: readonly CommanderAbsence[]
  /** The words for a round that ends its battle, when the mode has its own rather than a mission's: a Skirmish's
   *  battle won, lost or drawn, and its two ways on (`MissionEnding`). Absent: "MISSION COMPLETE" and "Play again". */
  ending?: MissionEnding
}>

/** How a battle's last round reads when the mode says it in its own words: the headline, the line under it, its
 *  tone, and what the result's row goes on to ("BATTLE WON", "Dob Hunter's Nexus fell.", "Next battle"). */
export type MissionEnding = Readonly<{
  headline: string
  reason: string
  tone: "success" | "danger" | "neutral"
  /** What Enter (and the row above Replay) goes on to: "Same battle again". */
  goOn: string
  /** The other way on, under `n`, when there is one: a Skirmish's "New seed". */
  alternative?: string
  /** The way back to the setup screen, under `m`, when there is one: a Skirmish's "Setup screen". */
  setup?: string
}>

/** Frames a second the playback's own single-frame step is worth. */
const STEP_FRAMES_PER_SECOND = 30

/** How a frame is drawn: the player's display settings, and — for her voice — the part of the map in view (her
 *  words go to the panel when she is out of it). */
export type PulseFrameOptions = Readonly<{
  colors: ColorDepth
  reducedMotion: boolean
  /** The part of the map on screen. Absent: all of it. */
  view?: Readonly<{ camera: Camera; viewport: Viewport }>
}>

/** The player's Commander in a resolved Pulse, as her aura and her voice read her: her ordinal, her unit, and
 *  her aura's range in tiles (`null` without one). */
type Bearer = Readonly<{ ordinal: number; contentId: string; player: PlayerId; aura: number | null }>

/** Her voice in one Pulse, planned once: who speaks, what she says when, where she fell (her last words are
 *  said there), and where on the map each line beside her is shown, worked out the first time it is drawn. */
type VoicePlan = Readonly<{ speaker: Speaker; lines: readonly SpokenLine[]; fellAt: Coord | null; places: Map<SpokenLine, Coord> }>

/** How the presenter finds a Commander's lines: by her unit's id, in the armies the game ships unless a test
 *  hands it others. */
export type BarksOf = (contentId: string) => Barks

/** A unit rather than a building: buildings sit on the obstacles layer, and a force bar leaves them out
 *  (a 400-point Nexus would swamp it). */
const isMobile = (timeline: PulseTimeline, contentId: string): boolean => !isBuilding(timeline.registry.get(contentId))

const finalStateOf = (timeline: PulseTimeline) => timeline.states[timeline.states.length - 1]

/** How the resolved Pulse ended. Always one: the resolver only stops on an outcome, and the tick limit is
 *  one. A timeline with none (a hand-built one) reads as the tick limit at its last tick. */
export function outcomeOf(timeline: PulseTimeline): Outcome {
  const last = finalStateOf(timeline)
  return last?.outcome ?? { winner: null, reason: "tick-limit", tick: last?.tick ?? 0 }
}

export class PulsePresenter {
  readonly resolved: ResolvedPulse
  private readonly view: PulseView
  private readonly playback: Playback
  private readonly result: PulseResult
  /** What happened to the player's Nexus, read once: the red flashes are timed from it. */
  private readonly strain: NexusStrain
  /** How many mobile units the player has once the fight is over. It never changes, so it is counted once. */
  private readonly home: number
  /** The ending's moments: when the warning starts, the fight stops, the walk home starts and ends. The
   *  timings are the owner's tuned ones and fixed for a Pulse, so they are worked out once. */
  readonly times: EndingTimes
  private lastNow: number | null = null
  /** The commands already sent this run, so each is sent once: the camera's `start` (`reveals`: to the prelude's new
   *  buildings), `fight` (back from them, as the fight's first tick comes) and `end`, and the move on to the next round. */
  private fired = new Set<"start" | "reveals" | "fight" | "end" | "next">()

  /** How long after the result appears the next round begins on its own, or `null`: it waits for the
   *  player (the Next round Experiment). */
  private readonly autoNextMs: number | null
  /** Whether the next round begins the moment the fight stops, with no result shown, when the battle goes on (the Next
   *  round Experiment's `straight`). A battle won or lost still shows its result. */
  private readonly straight: boolean

  /** The player's Commander in this Pulse, or `null` when she is not on the battlefield in it. */
  private readonly bearer: Bearer | null
  /** What she says in this Pulse and when, or `null` when she says nothing in it (`pulse-voice.ts`). */
  private readonly voice: VoicePlan | null
  /** Where and when she fell in this Pulse, or `null` when she did not: her vignette and her dim glyph beside the
   *  Nexus are drawn from it (`commander-moments.ts`). */
  private readonly fall: FallFrame | null
  /** Where each side's troops head and the way there, walked once from the round's opening: the rally arrows
   *  (`rally-arrows.ts`). `null` for a timeline with no opening state. */
  private readonly rally: RallyPlan | null
  /** The enemy's new buildings and units revealed before the fight's first tick, and how long that takes
   *  (`prelude.ts`): the fight's own clock (`timeMs`) starts at its end. */
  readonly prelude: PreludePlan
  /** What the Build Phase's map showed as the round began, kept so watching it again reveals the same. */
  readonly known: KnownMap | undefined

  constructor(
    resolved: ResolvedPulse,
    presentation: PresentationOptions = DEFAULT_PRESENTATION,
    options: Readonly<{
      autoNextMs?: number | null
      straight?: boolean
      replay?: boolean
      barksOf?: BarksOf
      /** How many times faster a settled round plays (`fast-forward.ts`). Absent: the tuned value. */
      fastForwardSpeed?: number
      /** What the Build Phase's map showed when the round began: the enemy's entities in the opening that were not on
       *  it are revealed one by one before the fight (`prelude.ts`). Absent: no reveal. */
      known?: KnownMap
    }> = {},
  ) {
    this.resolved = resolved
    this.autoNextMs = options.autoNextMs ?? null
    this.straight = options.straight === true && resolved.mission?.verdict.kind === "continue"
    this.view = createView(resolved.timeline, presentation)
    this.times = endingTimes(this.view.lastTick * this.view.tickDurationMs, this.view.effectsEndMs, TUNING)
    const result = missionResultOf(watchedResult(resultOf(outcomeOf(resolved.timeline), "A", resolved.enemy), outcomeOf(resolved.timeline), resolved.watched), resolved.mission)
    // A replay (the game menu's Watch last battle) goes nowhere but back to the Build Phase it was opened from.
    this.result = options.replay === true ? replayResult(result, resolved.mission?.round) : result
    if (options.replay === true) this.straight = false
    this.strain = nexusStrain(resolved.timeline)
    this.home = resolved.regroup.state.entities.filter(
      (entity) => entity.player === "A" && isMobile(resolved.timeline, entity.contentId),
    ).length
    this.playback = new Playback({
      tickDurationMs: this.view.tickDurationMs,
      frameDurationMs: 1000 / STEP_FRAMES_PER_SECOND,
    })
    this.bearer = bearerOf(resolved.timeline)
    this.voice = this.planLines(options.barksOf ?? shippedBarks, presentation.cosmeticSeed)
    this.fall = this.fallOf()
    const opening = resolved.timeline.states[0]
    this.known = options.known
    this.prelude = opening === undefined || options.known === undefined ? NO_PRELUDE : preludePlan(opening, resolved.timeline.registry, options.known, resolved.clashes ?? [])
    // The arrows run from the round's first instant, the prelude included: on the presentation clock (`elapsedMs`).
    this.rally = opening === undefined ? null : rallyPlan(opening, resolved.timeline.registry, { count: TUNING.rallyArrowsCount, stopMs: this.times.stopMs + this.prelude.lengthMs })
    // Fast forward: worked out once, from the whole resolved round.
    this.settled = settledTick(resolved.timeline)
    this.fastWindow = fastForwardWindow(this.settled, this.view.tickDurationMs, this.times)
    this.fastFactor = options.fastForwardSpeed ?? TUNING.fastForwardSpeed
  }

  /** The tick from which the round has settled (`settledTick`), or `null`: it never does. */
  readonly settled: number | null
  /** The part of the fight that plays fast, on its own clock, or `null`: none (`fastForwardWindow`). */
  readonly fastWindow: FastForwardWindow | null
  /** How many times faster it plays there. */
  private readonly fastFactor: number
  /** A key or a click came while it played fast: normal speed for the rest of the round. */
  private fastEnded = false

  /** Whether the round is in its fast part and nothing has ended it: what the label shows. */
  get fastForward(): boolean {
    if (this.fastWindow === null || this.fastEnded) return false
    const time = this.playback.presentationTimeMs - this.prelude.lengthMs
    return time >= this.fastWindow.fromMs && time < this.fastWindow.untilMs
  }

  /** **Any key or click returns to normal speed** while it plays fast, for the rest of the round (Replay from the top
   *  starts it over). A key before the fast part ends nothing. Whether it ended it. */
  endFastForward(): boolean {
    if (!this.fastForward) return false
    this.fastEnded = true
    return true
  }

  /** Where and when the player's Commander fell, in presentation time: her death's tick, at the Pulse's own pace. */
  private fallOf(): FallFrame | null {
    const bearer = this.bearer
    if (bearer === null) return null
    const died = this.resolved.timeline.events.find((event) => event.kind === "entity.died" && event.ordinal === bearer.ordinal)
    if (died?.kind !== "entity.died") return null
    return { at: died.at, atMs: died.tick * this.view.tickDurationMs, contentId: bearer.contentId, player: bearer.player }
  }

  /** Her voice in this Pulse, planned once from the resolved fight: its moments, and the lines she says at the
   *  ones there is room for. The round's number steps the line each moment picks (`pickLine`). */
  private planLines(barksOf: BarksOf, cosmeticSeed: number): VoicePlan | null {
    const { timeline } = this.resolved
    const speaker = speakerOf(timeline, barksOf)
    if (speaker === null) return null
    const end = { resultMs: this.times.homeMs, won: this.result.tone === "success" }
    const lines = planVoice(voiceMoments(timeline, speaker, end), speaker.barks, { round: this.resolved.mission?.round ?? 1, cosmeticSeed })
    if (lines.length === 0) return null
    const fell = timeline.events.find((event) => event.kind === "entity.died" && event.ordinal === speaker.ordinal)
    return { speaker, lines, fellAt: fell?.kind === "entity.died" ? fell.at : null, places: new Map() }
  }

  /** What she says in this Pulse, in the order she says it — none when she says nothing. What the session
   *  records in the Activity Logs as each one starts. */
  get spoken(): readonly SpokenLine[] {
    return this.voice?.lines ?? []
  }

  /** Her name as the screen gives it, when she says anything in this Pulse. */
  get speakerName(): string | null {
    return this.voice?.speaker.name ?? null
  }

  /** The tile she stands on at a presentation instant, by the resolved states (not the drawn glide), or where
   *  she fell once she has: where a line of hers is said, for the Activity Logs. `null` when she is not on the
   *  battlefield. */
  speakerTileAt(timeMs: number): Coord | null {
    const voice = this.voice
    if (voice === null) return null
    const standing = this.stateAt(timeMs).entities.find((entity) => entity.ordinal === voice.speaker.ordinal)
    return standing?.anchor ?? voice.fellAt
  }

  /** What stands where at a presentation instant, by the resolved states: the fight's state at that tick, its last
   *  once it has stopped. */
  private stateAt(timeMs: number): PulseTimeline["states"][number] {
    const { states } = this.resolved.timeline
    return states[Math.max(0, Math.min(this.view.lastTick, Math.floor(timeMs / this.view.tickDurationMs)))] ?? this.resolved.regroup.state
  }

  /** How long the round has been on screen, in presentation milliseconds: from the moment Enter placed the rally
   *  point, the prelude included. */
  get elapsedMs(): number {
    return this.playback.presentationTimeMs
  }

  /** Where in the fight the screen is, in presentation milliseconds: 0 through the prelude, then the fight's own
   *  clock — what the timer, the ending, the voice and every effect read. */
  get timeMs(): number {
    return Math.max(0, this.playback.presentationTimeMs - this.prelude.lengthMs)
  }

  get paused(): boolean {
    return this.playback.paused
  }

  get speed(): number {
    return this.playback.speed
  }

  /**
   * Time passes: `now` is the screen's own clock in milliseconds. The first call only starts the clock —
   * a Pulse is at zero when it begins, however long ago the screen did. `hold` keeps the presentation
   * still while the clock moves on (the terminal is too small to draw it), so resizing back resumes from
   * the same instant.
   */
  advance(now: number, hold = false): void {
    if (this.lastNow === null) {
      this.lastNow = now
      return
    }
    const elapsed = Math.max(0, now - this.lastNow)
    this.lastNow = now
    if (hold) return
    // In the settled part of the round, the fight's clock runs `fastFactor` times as fast (`fastForwardStep`), the
    // prelude never: its time is before the fight's.
    const window = this.fastEnded ? null : this.fastWindow
    const speed = this.playback.speed
    const step = fastForwardStep(this.playback.presentationTimeMs - this.prelude.lengthMs, elapsed, speed, window, this.fastFactor)
    this.playback.advance(step / speed)
  }

  /** A playback control: pause, speed, a step, or watching it again from the top. */
  apply(control: PlaybackControl): void {
    this.playback.apply(control)
    // From the top, the camera moves are due again: the story starts over, and so does the view — and fast forward,
    // which plays again as it did the first time.
    if (control === "restart") {
      this.fired.clear()
      this.fastEnded = false
    }
  }

  /**
   * What the Pulse asks of the screen now: to centre on the player's Nexus when it starts, and again when
   * its last seconds begin (or the stop, when there is no warning) — "the camera is centred at the nexus",
   * so the next Build Phase starts where the base is. Each once per run.
   *
   * **The prelude's camera**: given the view's size (`reveals`, the Prelude camera Experiment on), a round with a
   * prelude starts by looking at the view that shows the most of the enemy's new buildings (`lookAtMost`), as they
   * come in, and goes back to the Nexus as the fight's first tick comes. Given `null`, or with nothing new, the view
   * goes to the Nexus at once, as it always did.
   */
  due(reveals: Viewport | null = null): BuildCommand[] {
    const commands: BuildCommand[] = []
    // Straight on: the next Build Phase begins as the fight stops, its opening showing the survivors regroup.
    if (this.straight && !this.fired.has("next") && this.timeMs >= this.times.stopMs) {
      this.fired.add("next")
      commands.push({ kind: "next-round" })
      return commands
    }
    // The next round begins on its own a moment after the result, when the Next round Experiment says so.
    // Sent once; a paused Pulse's clock does not move, so it waits with it.
    if (this.autoNextMs !== null && !this.fired.has("next") && this.timeMs >= this.times.homeMs + this.autoNextMs) {
      this.fired.add("next")
      commands.push({ kind: "next-round" })
    }
    const { nexus } = this.resolved
    if (nexus === null) return commands
    const look: BuildCommand = { kind: "look-at", x: nexus.x, y: nexus.y }
    if (!this.fired.has("start")) {
      this.fired.add("start")
      const opening = this.resolved.timeline.states[0]
      const reveal =
        reveals === null || opening === undefined ? null : lookAtMost(this.prelude.steps.map((step) => step.anchor), reveals, opening.terrain)
      if (reveal === null) commands.push(look)
      else {
        this.fired.add("reveals")
        commands.push({ kind: "look-at", x: reveal.x, y: reveal.y })
      }
    }
    // The prelude over: the view goes back to the Nexus, where the fight is seen from.
    if (this.fired.has("reveals") && !this.fired.has("fight") && this.elapsedMs >= this.prelude.lengthMs) {
      this.fired.add("fight")
      commands.push(look)
    }
    if (!this.fired.has("end") && this.timeMs >= (this.times.warnMs ?? this.times.stopMs)) {
      this.fired.add("end")
      commands.push(look)
    }
    return commands
  }

  /** Whether the screen may go on to the next round now: once the result is up, or, going straight on, once the fight
   *  has stopped. */
  canMoveOn(): boolean {
    return this.phase() === "home" || (this.straight && this.timeMs >= this.times.stopMs)
  }

  /** Where the Pulse is in its ending right now. */
  phase(): EndingPhase {
    return phaseAt(this.times, this.timeMs)
  }

  /** When the last thing still moving finishes, or `null` when nothing is: the frame timer runs until
   *  then. While it runs the picture changes every frame — a fight, a timer's flash, a walk home. */
  busyUntil(now: number): number | null {
    if (this.playback.paused) return null
    if (this.phase() !== "home") return now + FRAME_MS
    // A line of hers still typing, being read or thinning out over the result: every frame until it is gone.
    if (this.voice !== null && this.voice.lines.some((line) => this.timeMs < line.endMs)) return now + FRAME_MS
    // Her vignette still open over the result.
    if (this.fall !== null && this.timeMs < this.fall.atMs + vignetteLengthMs(commanderArt(this.fall.contentId)?.falls.length ?? 0)) return now + FRAME_MS
    // The result stands still; the timer runs on only to begin the next round on its own, when it will.
    if (this.straight && !this.fired.has("next")) return now + Math.max(FRAME_MS, this.times.stopMs - this.timeMs)
    if (this.autoNextMs === null || this.fired.has("next")) return null
    return now + Math.max(FRAME_MS, this.times.homeMs + this.autoNextMs - this.timeMs)
  }

  /** What the scene draws at the Pulse's current time, the red flashes on the border when the player's
   *  Nexus is hurt included (the owner kept them, 2026-09-30), and — while she is on the battlefield — her aura's
   *  range and what she is saying. */
  frame(options: PulseFrameOptions): PulseFrame {
    const { colors, reducedMotion } = options
    const timeMs = this.timeMs
    const times = this.times
    const elapsedMs = this.elapsedMs
    const opening = this.view.sampleAt(timeMs, colors, reducedMotion)
    // The prelude: the enemy's new things rising one by one over the fight's first tick, their light and sparks
    // painted with every other effect.
    const prelude = preludeAt(this.prelude, elapsedMs, this.resolved.timeline.registry, reducedMotion, colors)
    const drawn = prelude === null ? opening : { ...opening, effects: [...opening.effects, ...prelude.effects] }
    const positions = drawn.positions
    const forces = { A: { units: 0, hp: 0 }, B: { units: 0, hp: 0 } }
    for (const entity of drawn.state.entities) {
      // What the prelude has not revealed yet is not counted either.
      if (!isMobile(this.resolved.timeline, entity.contentId) || prelude?.hidden.has(entity.ordinal) === true) continue
      forces[entity.player].units += 1
      forces[entity.player].hp += entity.hp
    }
    const phase = phaseAt(times, timeMs)
    const aura = this.auraAt(drawn.state.entities, positions, phase)
    const voice = this.voiceFrame(options, drawn.state.entities, drawn.heldCorpses, positions)
    // The light on her as she starts to speak, painted with every other effect, under the corruption law.
    const light = voice === null ? null : this.lightOn(voice, options)
    const sample = light === null ? drawn : { ...drawn, effects: [...drawn.effects, light] }
    const rally = this.rally === null ? [] : rallyMarksAt(this.rally, elapsedMs, drawn.state.rallyAreas, reducedMotion)
    // On Enter the cursor goes (the owner: "The lines are removed, the cursor goes away"): not drawn while the prelude
    // and the rally arrows play, then back for looking round.
    const cursorHidden = elapsedMs < Math.max(this.prelude.lengthMs, this.rally === null ? 0 : rallyEndMs(this.rally, reducedMotion))
    return {
      ...(rally.length === 0 ? {} : { rally }),
      ...(prelude === null ? {} : { prelude }),
      ...(cursorHidden ? { cursorHidden } : {}),
      ...(aura === null ? {} : { aura }),
      ...(voice === null ? {} : { voice: voice.frame }),
      ...(this.fall === null ? {} : { fall: this.fall }),
      sample,
      registry: this.resolved.timeline.registry,
      openingHealth: this.view.openingHealth,
      ticksPerSecond: this.resolved.timeline.ticksPerSecond,
      paused: this.playback.paused,
      speed: this.fastForward ? this.playback.speed * this.fastFactor : this.playback.speed,
      ...(this.fastForward ? { fastForward: true } : {}),
      phase,
      timeMs,
      times,
      reducedMotion,
      redAlert: redAlert(this.strain, times, this.result.tone === "danger", timeMs, reducedMotion),
      positions,
      result: this.result,
      forces,
      home: this.home,
      ...(this.resolved.enemy === undefined ? {} : { enemy: this.resolved.enemy }),
      ...(this.resolved.watched === undefined ? {} : { watched: this.resolved.watched }),
    }
  }

  /**
   * Her aura's range, while the fight is on and she stands in it: the tile she is drawn on, and the radius the
   * content gives her aura. Gone at cease fire — it protects in a fight, and the walk home is not one — and
   * gone when she falls.
   */
  private auraAt(standing: readonly Readonly<{ ordinal: number }>[], positions: ReadonlyMap<number, Coord>, phase: EndingPhase): AuraFrame | null {
    const bearer = this.bearer
    if (bearer === null || bearer.aura === null || bearer.aura <= 0) return null
    if (phase !== "fighting" && phase !== "final") return null
    if (!standing.some((entity) => entity.ordinal === bearer.ordinal)) return null
    const at = positions.get(bearer.ordinal)
    return at === undefined ? null : { at, radius: bearer.aura, player: bearer.player }
  }

  /**
   * What she is saying at this instant, as the scene draws it, or `null` when she is saying nothing. Said where
   * she is drawn, or where she fell for her last words: beside her on the map, or in the panel while she, or the
   * row her line sits on, is out of the part of the map on screen.
   */
  private voiceFrame(
    options: PulseFrameOptions,
    standing: readonly Readonly<{ ordinal: number }>[],
    held: readonly Readonly<{ ordinal: number }>[],
    positions: ReadonlyMap<number, Coord>,
  ): Readonly<{ frame: VoiceFrame; line: SpokenLine; at: Coord }> | null {
    const voice = this.voice
    if (voice === null) return null
    const now = voiceAt(voice.lines, this.timeMs, options.reducedMotion)
    if (now === null) return null
    const { speaker } = voice
    const here = standing.some((entity) => entity.ordinal === speaker.ordinal) || held.some((entity) => entity.ordinal === speaker.ordinal)
    const at = here ? (positions.get(speaker.ordinal) ?? voice.fellAt) : voice.fellAt
    if (at === null) return null
    const place = this.placeFor(now.line, options.view)
    // Beside her only while she, and the row her line sits on, are in the part of the map on screen.
    const range = options.view === undefined ? null : visibleRange(options.view.camera, options.view.viewport)
    const seen =
      place !== null && (range === null || (inRange(at, range) && place.y >= range.firstY && place.y <= range.lastY))
    const frame: VoiceFrame = {
      text: now.line.text,
      typed: now.typed,
      fading: now.fading,
      name: speaker.name,
      contentId: speaker.contentId,
      player: speaker.player,
      where: seen ? "map" : "panel",
      at,
      place: place ?? at,
    }
    return { frame, line: now.line, at }
  }

  /** Where on the map a line beside her is shown (`labelPlace`): worked out the first time the line is drawn,
   *  from where she stands as it begins, everything it will be shown over and the part of the map in view then,
   *  and kept while it is said. `null` when she is nowhere to say it from. */
  private placeFor(line: SpokenLine, view: PulseFrameOptions["view"]): Coord | null {
    const voice = this.voice
    if (voice === null) return null
    const known = voice.places.get(line)
    if (known !== undefined) return known
    const { timeline } = this.resolved
    // Everything the line is shown over: the fight's states from its start to its end.
    const tickOf = (ms: number): number => Math.max(0, Math.min(this.view.lastTick, Math.floor(ms / this.view.tickDurationMs)))
    const over = timeline.states.slice(tickOf(line.startMs), tickOf(line.endMs) + 1)
    const her = this.speakerTileAt(line.startMs)
    const opening = timeline.states[0]
    if (her === null || opening === undefined) return null
    const within = view === undefined ? undefined : visibleRange(view.camera, view.viewport)
    const place = labelPlace(line.text, her, over, timeline.registry, opening.terrain, within)
    voice.places.set(line, place)
    return place
  }

  /** The light on her as a line starts (`voiceLight`), while it lasts: none for her last words — she is gone
   *  from the tile — and none with the effects off. */
  private lightOn(voice: Readonly<{ line: SpokenLine; at: Coord }>, options: PulseFrameOptions): ActiveEffect | null {
    const { line, at } = voice
    if (line.moment === "falls" || !this.view.presentation.effects) return null
    if (this.timeMs >= line.startMs + VOICE.lightMs) return null
    const instance = voiceLight(line, at)
    const recipe = EFFECT_RECIPES[instance.recipe]
    if (recipe === undefined) return null
    const cells = recipe(instance, {
      timeMs: this.timeMs,
      cosmeticSeed: this.view.presentation.cosmeticSeed,
      reducedMotion: options.reducedMotion,
      colors: options.colors,
    })
    return { instance, cells }
  }
}

/** Whether a tile is in the part of the map on screen. */
function inRange(tile: Coord, range: VisibleRange): boolean {
  return tile.x >= range.firstX && tile.x <= range.lastX && tile.y >= range.firstY && tile.y <= range.lastY
}

/** The player's Commander in a resolved Pulse, with her aura's range, or `null` when she is not on the battlefield in it. */
function bearerOf(timeline: PulseTimeline): Bearer | null {
  const commander = commanderOf(timeline)
  if (commander === null) return null
  const aura = auraOf(timeline.registry.get(commander.contentId))?.radius ?? null
  return { ordinal: commander.ordinal, contentId: commander.contentId, player: commander.player, aura }
}

/** The result of a replayed round: what happened, and Enter back to the Build Phase it was replayed from. */
function replayResult(result: PulseResult, round: number | undefined): PulseResult {
  const { alternative: _alternative, setup: _setup, commander: _commander, ...rest } = result
  const which = round === undefined ? "the last round" : `round ${round}`
  return { ...rest, mission: `A replay of ${which}.`, goOn: "Build Phase", line: `${result.headline} - a replay of ${which}. Enter: back to the Build Phase.` }
}

/** A result as a watched battle says it: who won, by name, rather than VICTORY or DEFEAT, which are a player's words. */
function watchedResult(result: PulseResult, outcome: ReturnType<typeof outcomeOf>, watched: Readonly<Record<PlayerId, string>> | undefined): PulseResult {
  if (watched === undefined || outcome.winner === null) return result
  const winner = watched[outcome.winner]
  const loser = watched[outcome.winner === "A" ? "B" : "A"]
  const reason = outcome.reason === "nexus-destroyed" ? `${loser}'s Nexus was destroyed.` : `${loser}'s force was wiped out.`
  return { headline: `${winner.toUpperCase()} WINS`, reason, tone: "neutral" }
}
