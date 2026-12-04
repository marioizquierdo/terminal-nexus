// What the live Build Phase screen draws *between* commands — everything on it that depends on time.
// The reducer has no clock and never will; this is where the screen's clock is read, as a
// number the caller passes in, so every animation here is a pure function of the state and the time
// and a test can drive it without waiting:
//
//   - **the view slides** (`docs/system-design/battlefield.md` asks for
//     "camera moves eased over a few frames"): whenever the
//     state's camera changes — a click, an arrow at the margin, a Shift jump, arming that moved the
//     cursor, anything — the drawn camera eases from wherever it was drawn toward it over `easeMs`
//     milliseconds, whole tiles at a time, fast at first and settling at the end. Only a resize snaps
//     (`snap`);
//   - **the cursor glides** (Mario: "interpolations are easy and powerful"): whenever the
//     state's cursor changes, the drawn cursor eases from the tile it was drawn on to the new one over
//     `cursorGlideMs`, so a Shift jump or a far click reads as motion rather than a teleport. The glide
//     is of the cursor's place **in the view** (its tile less the camera's), added to the drawn camera:
//     when only the camera moves — the cursor dragging it at the margin — the cursor rides along with
//     the slide, and a gliding cursor can never be drawn outside the view it is gliding across. The
//     armed preview and the refused flash move with it;
//   - **a menu row flashes** "pressed" or flickers "refused", for `pressedFlashMs` or
//     `refusedFlashMs`;
//   - **the cursor flashes** where a placement was just tried and refused, for
//     `refusedCursorMs`;
//   - **a building goes up**: each planned placement plays its frames, light and sparks
//     for `placeFramesMs` and `placeGlowMs`, timed from the frame that first drew it;
//   - **a building comes down**: one that leaves the plan — undone, or removed with
//     Backspace/Delete — throws the same sparks where it stood, timed from the first frame without it;
//   - **a hand-off flies, and the cursor blinks**: when a menu row hands the keyboard
//     to the map (`BuildState.handoff`), the focus arrow — or, from Explore Map's row, the see-through
//     cursor — flies from the row to the cursor for the "Focus arrow" Experiment's milliseconds,
//     and when it lands the cursor blinks `cursorBlinks` times in the pressed flash's look and at its
//     speed. Keys work throughout; it all stops the moment the keyboard leaves the map, a popup opens or
//     the plan is committed. One flight, two travellers: which one flies is the view's to draw;
//   - **the menu turns into a card**: whenever the panel goes from the menu to a card —
//     Explore Map opened, a building armed from the menu or with a digit on the map — or from one card
//     to another armed building, the view plays the "Card reveal" Experiment's transition (the other
//     rows fade, the chosen row slides up to the header, the card types in). The reducer never hears
//     of it: this loop watches the state turn into a card the way it watches the plan grow. Closing a
//     card is instant;
//   - **a popup's border moves**: timed from the frame that first showed the popup
//     — any popup, and again whenever another replaces it — its border plays the popup's **opening**
//     if it has one (`POPUP_OPENINGS`: none today, since the Battle Round screen went; `popupFlash`), drawn
//     every frame, and then **breathes**, slowly a little lighter and a little darker, one breath every
//     "Popup pulse" Experiment milliseconds, from rest. The breath is the one thing here that
//     never settles, so while it is the only thing moving the frame timer runs at `BREATH_FRAME_MS`
//     rather than every frame (`frameMs`), and it stops the frame the last popup closes. Reduced motion
//     and monochrome keep the border still, and monochrome has no flash either (no colour to move);
//     the Experiment at 0 stops only the breath;
//   - **the intro highlight breathes**: while the dialog shows a line of the round's scene, the ring of
//     light around what the line looks at breathes from the frame that first showed that line, at the
//     border's own "Popup pulse" pace and on its slow frames (`src/view/build-dialog.ts`). Reduced
//     motion, monochrome and the Experiment at 0 hold it still;
//   - **the raid's trail moves**: while the raid's intent is in view and nothing holds it still, its
//     arrows step a tile on toward what the raid goes for every `trailStepMs`, each leaving a copy behind
//     that fades (`trailMarks`, `src/view/build-map.ts`), timed from the first frame that drew it moving
//     (`TrailClock`). It never settles, like the border's breath, so while it is the only thing moving the
//     frame timer asks for a frame only when the trail next looks different (`nextTrailChange`) — three
//     times a step where colours blend, twice in monochrome — never every frame. A popup
//     open, reduced motion and a committed plan hold it still, and it asks for nothing then; it moves again
//     from the still trail when they let it go.
//
// The numbers in backticks are the owner's tuned values (`src/build/tuning.ts`), which a `BuildAnimation`
// is handed when it is made (a test hands it others).
//
// `busyUntil` says whether anything is still moving, and until when: the live loop runs its frame
// timer only while it is not `null`, and otherwise draws once per input, as the screen always has.
// `frameMs`, when present, says the timer may wait that long before the next frame (the breath, or the
// trail, alone).
//
// Under reduced motion both snap: the view jumps and the cursor jumps.
//
// Presentation only (`docs/system-design/architecture.md`: "presentation may interpolate... without changing
// simulation"): state, commands and a scripted playtest all use the state's own camera and cursor —
// the state is already where things are going. The one place the drawn camera reaches input is the
// mouse, so a click lands on the tile drawn under the pointer while the view is still sliding. The
// drawn cursor never reaches input: a click names a tile, and a second click on the tile the cursor
// is heading for places there even mid-glide.

import { NOTICE_CHAR_MS, NOTICE_HOLD_MS } from "./notice.ts"
import { cursorNextChangeMs } from "./cursor-pulse.ts"
import { SHINE_EVERY_MS, SHINE_MS } from "./nexus-shine.ts"
import type { Camera } from "../build/camera.ts"
import type { Coord } from "../engine/geometry/types.ts"
import type { BuildState } from "../build/state.ts"
import type { FieldEntity } from "../build/types.ts"
import { REGROUP_TICKS } from "../match/types.ts"
import { TICKS_PER_SECOND } from "../engine/state/types.ts"
import { cardEntry } from "../build/state.ts"
import type { Tuning } from "../build/tuning.ts"
import { TUNING } from "../build/tuning.ts"
import type { BuildCompositionInput, CardReveal, RowAck } from "./build.ts"
import type { PopupBorder, PopupFlash } from "./build-popup.ts"
import { POPUP_FLASH, POPUP_OPENINGS, openingLengthMs } from "./build-popup.ts"
import type { ColorDepth } from "./roles.ts"
import type { Footprint } from "../engine/geometry/types.ts"
import type { PlacedStructure, PlacementClock, PlacementTuning, RemovalClock } from "./placement.ts"
import { placementRequest, removalSchedule } from "./placement.ts"
import { scheduleTrack, trackBusyAt } from "./animation.ts"
import type { Point, Tween } from "./tween.ts"
import { retarget, samePoint, still, tileAt, tweenActive, tweenEnd } from "./tween.ts"
import { nextTrailChange } from "./build-map.ts"
import type { RallyCall } from "./banner-marks.ts"
import { rallyCallAt, rallyCallTiming } from "./banner-marks.ts"

/**
 * What a live frame hands the composer — the fields of `BuildCompositionInput` that depend on time, and
 * only those (each documented there), so the live screen, the browser page and the capture scripts turn
 * a `LiveFrame` into a frame the same way and a new field reaches all of them at once.
 */
export type LivePresentation = Pick<
  BuildCompositionInput,
  | "camera"
  | "cursor"
  | "ack"
  | "refusedTry"
  | "placing"
  | "removing"
  | "placementTuning"
  | "handoffFlight"
  | "cursorBlink"
  | "notice"
  | "cursorIdle"
  | "nexusShine"
  | "popupHeld"
  | "cardReveal"
  | "popupBorder"
  | "dialogLight"
  | "raidTrail"
  | "banner"
  | "roundElapsed"
  | "regroup"
  | "room"
>

/** Everything time-dependent the frame at one instant shows — always a camera and a cursor, the state's
 *  own once they have finished moving — and when the last thing still moving ends, or `null` when
 *  nothing is. `frameMs` is present only when what is moving is slow enough to be drawn less often than
 *  every frame — a popup border's breath, the raid's trail — and says how long until the next frame it
 *  needs: `busyUntil` is then that long from now. */
export type LiveFrame = LivePresentation &
  Readonly<{ camera: Camera; cursor: Coord; busyUntil: number | null; frameMs?: number }>

export function livePresentation(live: LiveFrame): LivePresentation {
  const { busyUntil: _busyUntil, frameMs: _frameMs, ...presentation } = live
  return presentation
}

/** Whether a colour depth blends: tint and fade are continuous at 256 colours and millions; monochrome has
 *  no colour to move. A popup border's breath and its opening flash show only there, and only there does
 *  the copy the raid's trail leaves behind fade by more than one look. */
const blends = (colors: ColorDepth | undefined): boolean => colors !== "monochrome"

/**
 * What the open popup's border plays in this frame — its opening, from
 * `POPUP_OPENINGS` and timed by `flash`, and the length of one breath — with `null` for a part this frame
 * does not show; `null` altogether when the border is still: no popup, reduced motion, or neither part
 * showing. The breath's length is the "Popup pulse" Experiment's, for every popup; at 0 it stops.
 */
export function popupBorderEffect(
  state: BuildState,
  reducedMotion: boolean,
  colors?: ColorDepth,
  flash: PopupFlash = POPUP_FLASH,
): Pick<PopupBorder, "opening" | "breathMs"> | null {
  if (state.popup === null || reducedMotion) return null
  const opening = POPUP_OPENINGS[state.popup] === "double-flash" && flash.flashMs > 0 && blends(colors) ? flash : null
  const lengthMs = state.experiments.popupPulseMs
  const breathMs = lengthMs > 0 && blends(colors) ? lengthMs : null
  const effect = { opening, breathMs }
  return breathMs === null && openingLengthMs(effect) === 0 ? null : effect
}

/**
 * The card reveal `elapsedMs` after the panel turned into a card, or `null` once it is over (or never
 * plays: its tuned length 0, or reduced motion). `fromMenu` says what the panel showed before: the menu,
 * whose rows fade and whose chosen row slides up, or another card, which gives way at once.
 */
export function cardRevealAt(
  tuning: Pick<Tuning, "cardRevealMs">,
  reducedMotion: boolean,
  elapsedMs: number,
  fromMenu: boolean,
): CardReveal | null {
  const lengthMs = reducedMotion ? 0 : Math.max(0, tuning.cardRevealMs)
  if (lengthMs <= 0 || elapsedMs < 0 || elapsedMs >= lengthMs) return null
  return { elapsedMs, lengthMs, fromMenu }
}

/**
 * When a menu row hands the keyboard to the map: its flight — the focus arrow, or the
 * see-through cursor — lasts `flightMs`, then the cursor blinks `blinks` times — each blink "on" for
 * `pulseMs` (the pressed flash's own duration, so it has the menu's speed), with an "off" gap of
 * `pulseMs` between two — and everything is over at `endMs`, counted from the hand-off. Under reduced
 * motion nothing flies and the blink plays at once; with the flight off it plays at once too; with no
 * blinks, or a pressed flash of 0, there is none.
 */
export type HandoffSchedule = Readonly<{ flightMs: number; pulseMs: number; blinks: number; endMs: number }>

/** What the hand-off is timed from: the "Focus arrow" Experiment (which times both travellers' flight),
 *  and the pressed flash and the blink count, which are tuned values. */
export type HandoffTiming = Readonly<{ focusArrowMs: number; pressedFlashMs: number; cursorBlinks: number }>

export function handoffSchedule(timing: HandoffTiming, reducedMotion: boolean): HandoffSchedule {
  const flightMs = reducedMotion ? 0 : Math.max(0, timing.focusArrowMs)
  const pulseMs = Math.max(0, timing.pressedFlashMs)
  const blinks = pulseMs > 0 ? Math.max(0, timing.cursorBlinks) : 0
  return { flightMs, pulseMs, blinks, endMs: flightMs + (blinks > 0 ? (2 * blinks - 1) * pulseMs : 0) }
}

/** What the hand-off shows `elapsedMs` after it: the flight's progress while it flies, and whether the
 *  cursor is in a blink's "on" half. A pure function of the time, like every effect. */
export function handoffAt(
  schedule: HandoffSchedule,
  elapsedMs: number,
): Readonly<{ flight: number | null; blink: boolean }> {
  if (elapsedMs < 0 || elapsedMs >= schedule.endMs) return { flight: null, blink: false }
  if (elapsedMs < schedule.flightMs) return { flight: elapsedMs / schedule.flightMs, blink: false }
  const phase = Math.floor((elapsedMs - schedule.flightMs) / schedule.pulseMs)
  return { flight: null, blink: phase % 2 === 0 }
}

/** How to time a frame beyond what the state says: whether motion is reduced — the live screen passes
 *  the player's setting (`state.settings.reducedMotion`), a test whatever it tests — and each
 *  structure's footprint. */
export type LiveOptions = Readonly<{
  reducedMotion?: boolean
  /** The colour depth the frame is drawn at — the player's setting on the live screen. In monochrome a
   *  popup border's breath and its opening flash cannot show, so what cannot show neither ticks the
   *  frame timer nor is handed to the view. Absent (a test), a depth that
   *  shows everything. */
  colors?: ColorDepth
  /** A structure's footprint, for the placement tracks. Only their shape depends on it — when each
   *  one settles, all this loop reads, depends on the timings alone — so without it (a test) every
   *  structure is scheduled as one tile. */
  footprintOf?: (contentId: string) => Footprint
  /** Whether some of the raid's intent trail is in view this frame (`hasTrail`, of the forecast the composer is
   *  handed and the part of the map on screen): only then does it move and ask for frames. Absent (a test of
   *  something else), no trail. */
  raidTrail?: boolean
  /** How long the Commander's appearance runs as this round's Build Phase opens, her line included
   *  (`appearanceLengthMs`, `commander-moments.ts`), or absent when she does not appear this round: only then is the
   *  round's clock handed to the view, and frames asked for until it has run. */
  appearsForMs?: number
  /** This round's survivors, when they regroup as it opens (`BuildContext.field`, its walks): their regroup plays from
   *  the first frame that shows them, and frames are asked for until it has played (`RegroupClock`). Absent: none. */
  regroupOf?: readonly FieldEntity[]
  /** A Nexus power waits to be picked: the Nexus shines now and then (`src/view/nexus-shine.ts`). */
  nexusWaiting?: boolean
  /** When a button's pressed flash ends: a frame then, to draw it back up. */
  pressedUntil?: number
}>

/** How long after a building is planned the units it stands on may still be walking out from under it, at most: the
 *  room clock forgets a placement after it (a walk out is a few steps; a long ripple, a few seconds). */
export const ROOM_MS = 6000

/**
 * **The room clock**: when each building of the plan was first drawn, so the units it stands on walk out from under it
 * from that moment (`makeRoom`, `src/match/make-room.ts`; the view works out the walks from the plan). A placement
 * undone and placed again starts again. Presentation only, like the regroup's clock; the live loop keeps one, a scripted
 * playtest its own on the script's clock. Under reduced motion, none: the units stand where they end.
 */
export class RoomClock {
  private seen = new Map<number, Readonly<{ key: string; at: number }>>()

  /** Each planned building's ordinal and how long ago it was first drawn, while its walks may still run. */
  at(planned: BuildState["planned"], now: number, reducedMotion: boolean): readonly Readonly<{ ordinal: number; elapsedMs: number }>[] {
    const next = new Map<number, Readonly<{ key: string; at: number }>>()
    for (const placement of planned) {
      const key = `${placement.contentId}@${placement.anchor.x},${placement.anchor.y}`
      const known = this.seen.get(placement.ordinal)
      next.set(placement.ordinal, known !== undefined && known.key === key ? known : { key, at: now })
    }
    this.seen = next
    if (reducedMotion) return []
    return [...next.entries()].filter(([, entry]) => now - entry.at < ROOM_MS).map(([ordinal, entry]) => ({ ordinal, elapsedMs: now - entry.at }))
  }
}

/** How long the survivors' regroup plays as a Build Phase opens: its ticks, at the Battle Round's own pace — 10 seconds
 *  (`REGROUP_TICKS`, `src/match/regroup.ts`). */
export const REGROUP_MS = (REGROUP_TICKS * 1000) / TICKS_PER_SECOND

/** Whether any of `field` walks as the round opens. */
export const regroups = (field: readonly FieldEntity[] | undefined): boolean => (field ?? []).some((entity) => entity.walk !== undefined)

/**
 * **The regroup's own clock.** The survivors of the last Battle Round walk to their formation over the first
 * `REGROUP_MS` of the Build Phase (`FieldEntity.walk`): timed from the first frame that showed this round's field — a new
 * round's field is a new list, so each round plays its own once — and gone once it has played, or at once under reduced
 * motion, when the survivors simply stand where the walk ends. Presentation only: the round already holds them there,
 * and a placement reads where they end. Watched, not recorded. The live loop keeps one (`BuildAnimation`); a scripted
 * playtest keeps its own on the script's clock, so `wait` steps show it.
 */
export class RegroupClock {
  private seen: Readonly<{ field: readonly FieldEntity[] | undefined; at: number }> | null = null

  /** How far into the regroup the frame at `now` is, or `null` when nothing walks. */
  at(field: readonly FieldEntity[] | undefined, now: number, reducedMotion: boolean): Readonly<{ elapsedMs: number }> | null {
    const seen = this.seen?.field === field && this.seen !== null ? this.seen : { field, at: now }
    this.seen = seen
    if (reducedMotion || !regroups(field)) return null
    const elapsedMs = Math.max(0, now - seen.at)
    return elapsedMs < REGROUP_MS ? { elapsedMs } : null
  }

  /** When the regroup under way ends, on the clock `at` is read on, or `null` with none. */
  endsAt(): number | null {
    return this.seen === null ? null : this.seen.at + REGROUP_MS
  }
}

/**
 * **The raid's trail's own clock.** The trail moves while it is in view and nothing holds it still; it holds
 * still — drawn as every still frame draws it — with no trail in view, a popup open (the popup holds the eye,
 * and the trail waits under it), motion reduced, or the plan committed (a Pulse shows what happens, not what
 * was foreseen). Its clock runs from the first frame that drew it moving, and starts over the next time it
 * moves after holding still — so the motion always begins from the still trail, with no jump: as a round opens,
 * as a popup closes, as the view comes back to it. Watched, not recorded, like the popup's border. The live loop keeps one
 * (`BuildAnimation`); a scripted playtest keeps its own on the script's clock, so the same keys draw the same
 * moving trail and a screen opened by a route draws what one reached by playing does.
 */
export class TrailClock {
  /** The first frame of the motion under way, or `null` while the trail holds still. */
  private since: number | null = null

  /** How far into its motion the trail is in the frame at `now`, or `null` when it holds still. */
  at(state: BuildState, now: number, options: Pick<LiveOptions, "reducedMotion" | "raidTrail">): Readonly<{ elapsedMs: number }> | null {
    if (options.raidTrail !== true || options.reducedMotion === true || state.popup !== null || state.committed) {
      this.since = null
      return null
    }
    this.since ??= now
    return { elapsedMs: Math.max(0, now - this.since) }
  }
}

const ONE_TILE: Footprint = [{ x: 0, y: 0 }]

const cameraAtTime = (tween: Tween<Camera>, now: number): Camera => tileAt(tween, now)

const offsetOf = (tile: Coord, camera: Camera): Point => ({ x: tile.x - camera.x, y: tile.y - camera.y })

/** The tuned values the live loop times things by — and the popup opening's flash, the view's own table
 *  (`POPUP_FLASH`) unless a test hands in another. */
export type LiveTuning = Pick<
  Tuning,
  | "easeMs"
  | "cursorGlideMs"
  | "focusArrowMs"
  | "cardRevealMs"
  | "pressedFlashMs"
  | "refusedFlashMs"
  | "refusedCursorMs"
  | "cursorBlinks"
  | "placeFramesMs"
  | "placeGlowMs"
  | "placeSparks"
> &
  Readonly<{ popupFlash?: PopupFlash }>

export class BuildAnimation {
  /** The tuned timings — the owner's (`TUNING`), unless a test hands in others. */
  private readonly tuning: LiveTuning
  /** The part of them a placement's track is timed by, handed to the view with the tracks it times. */
  private readonly placementTuning: PlacementTuning
  /** The flash a popup that opens with one plays. */
  private readonly popupFlash: PopupFlash | null
  private ease: Tween<Camera> | null = null
  /** The cursor's place in the view — its tile less the camera's — on its way somewhere. */
  private glide: Tween<Point> | null = null
  private seenAck: Readonly<{ seq: number; at: number }> | null = null
  private seenRefusal: Readonly<{ seq: number; at: number }> | null = null
  /** The last hand-off seen, when it was first seen, and whether it has been cut short — the
   *  keyboard left the map, a popup opened, the plan was committed — after which it never resumes. */
  private seenHandoff: Readonly<{ seq: number; at: number; stopped: boolean }> | null = null
  /** The menu entry whose card the panel showed at the last frame (`cardEntry`, `null` for the menu),
   *  when it turned into it, and whether the menu was there before it. `at` is `null` for a card
   *  already showing when the screen first drew, which never plays a reveal — like a placement already
   *  planned then. */
  private seenCard: Readonly<{ entry: number | null; at: number | null; fromMenu: boolean }> | null = null
  /** The popup open at the last frame and the first frame that showed it — what its border's opening and
   *  breath are timed from — or `null` with none open, so a popup opened again, or another
   *  replacing it, starts again from its opening. Watched, not recorded: the reducer never hears of it. */
  private seenPopup: Readonly<{ popup: NonNullable<BuildState["popup"]>; at: number }> | null = null
  /** The dialog's line on screen at the last frame and the first frame that showed it — what the intro
   *  highlight breathes from — or `null` with no line showing, so the next line, or the next round's
   *  scene, starts its light afresh. Watched, not recorded, like the popup's border. */
  private seenLine: Readonly<{ line: number; at: number }> | null = null
  /** The round whose Build Phase the last frame showed, and the first frame that showed it: what the Commander's
   *  appearance is timed from. Watched, not recorded. */
  private seenRound: Readonly<{ round: number; at: number }> | null = null
  /** The survivors' regroup as the round opens. */
  private readonly regroupClock = new RegroupClock()
  /** The units walking out from under the buildings planned. */
  private readonly roomClock = new RoomClock()
  /**
   * Each planned ordinal's animation track (`animation.ts`), by the one thing about it that varies:
   * when its `play` was requested — the first frame that drew it — or `null` for what was already
   * planned when the screen first drew, which never animates. The request itself is rebuilt every
   * frame from the timings (`placementRequest`). A different structure or anchor
   * under the same ordinal (a restart numbers the plan from 1 again) is a new target, with
   * a new track.
   */
  private tracks = new Map<number, Readonly<{ key: string; placement: PlacedStructure; playedAt: number | null }>>()
  /** Buildings that left the plan while the screen was showing them, and when: kept
   *  until their sparks settle. Presentation's own memory — the plan never hears of it. */
  private removals: Readonly<{ placement: PlacedStructure; removedAt: number }>[] = []
  /** False until the first frame: whatever is already planned then was not placed just now. */
  private primed = false
  /** The raid's trail's clock: from the first frame that drew it moving. */
  private readonly trail = new TrailClock()
  /** The battle banner's pulse and planting. */
  private readonly bannerClock = new BannerClock()
  /** When the answer on show first showed, for the notice's typing and hold. */
  private seenStatus: Readonly<{ status: BuildState["status"]; at: number }> | null = null
  /** When the cursor last moved (or what it stands for changed), for its idle pulse. */
  private seenCursor: Readonly<{ key: string; at: number }> | null = null
  /** When the Nexus started waiting for a pick, for its shine. */
  private shineFrom: number | null = null

  constructor(tuning: LiveTuning = TUNING) {
    this.tuning = tuning
    this.placementTuning = { placeFramesMs: tuning.placeFramesMs, placeGlowMs: tuning.placeGlowMs, placeSparks: tuning.placeSparks }
    this.popupFlash = tuning.popupFlash ?? null
  }

  /**
   * The camera drawn at `now`. A new target starts a slide from wherever the view is drawn at that
   * moment, so a second scroll in the middle of the first continues smoothly rather than snapping.
   */
  cameraAt(state: BuildState, now: number, options: LiveOptions = {}): Camera {
    const target = state.camera
    if (this.ease === null) {
      this.ease = still(target, now)
      return target
    }
    const duration = options.reducedMotion === true ? 0 : this.tuning.easeMs
    this.ease = retarget(this.ease, target, now, duration, cameraAtTime, samePoint)
    return tileAt(this.ease, now)
  }

  /**
   * The tile the cursor is drawn on at `now`, through the drawn `camera`. A new cursor or camera
   * starts a glide of the cursor's place in the view from wherever it is drawn at that moment, like
   * the camera's own slide.
   */
  cursorAt(state: BuildState, now: number, camera: Camera, options: LiveOptions = {}): Coord {
    const target = offsetOf(state.cursor, state.camera)
    if (this.glide === null) this.glide = still(target, now)
    else {
      const duration = options.reducedMotion === true ? 0 : this.tuning.cursorGlideMs
      this.glide = retarget(this.glide, target, now, duration, tileAt, samePoint)
    }
    const offset = tileAt(this.glide, now)
    return { x: camera.x + offset.x, y: camera.y + offset.y }
  }

  /** Stop any slide or glide and draw the state's own camera and cursor — after a resize, when a
   *  slide from a view of another size would mean nothing. */
  snap(state: BuildState, now: number): void {
    this.ease = still(state.camera, now)
    this.glide = still(offsetOf(state.cursor, state.camera), now)
  }

  /**
   * The planned placements still going up at `now` — each one's track, scheduled and asked whether it
   * has settled. Each is timed from the first frame that drew it — the frame the key press that placed
   * it produced — and forgotten the moment it leaves the plan, so an undo or a removal mid-animation
   * draws nothing at once, and a placement put back later starts over.
   */
  placementsAt(
    state: BuildState,
    now: number,
    options: LiveOptions = {},
  ): { placing: PlacementClock[]; removing: RemovalClock[]; until: number | null } {
    const planned = new Map<number, BuildState["planned"][number]>()
    for (const placement of state.planned) {
      const key = `${placement.contentId}@${placement.anchor.x},${placement.anchor.y}`
      const seen = this.tracks.get(placement.ordinal)
      if (seen === undefined || seen.key !== key) {
        // The same ordinal under a different building (a restart numbers the plan from 1 again): the
        // one it replaced has left the plan.
        if (seen !== undefined) this.removals.push({ placement: seen.placement, removedAt: now })
        this.tracks.set(placement.ordinal, { key, placement, playedAt: this.primed ? now : null })
      }
      planned.set(placement.ordinal, placement)
    }
    for (const [ordinal, track] of [...this.tracks]) {
      if (planned.has(ordinal)) continue
      this.tracks.delete(ordinal)
      this.removals.push({ placement: track.placement, removedAt: now })
    }
    this.primed = true

    const reducedMotion = options.reducedMotion === true
    const timing = this.placementTuning
    const placing: PlacementClock[] = []
    let until: number | null = null
    for (const [ordinal, track] of this.tracks) {
      const placement = planned.get(ordinal)
      if (track.playedAt === null || placement === undefined) continue
      const footprint = options.footprintOf?.(placement.contentId) ?? ONE_TILE
      const schedule = scheduleTrack([placementRequest(placement, footprint, reducedMotion, track.playedAt, timing)])
      if (!trackBusyAt(schedule, now)) continue
      placing.push({ ordinal, elapsedMs: now - track.playedAt })
      until = Math.max(until ?? 0, schedule.settlesAtMs)
    }

    const removing: RemovalClock[] = []
    this.removals = this.removals.filter(({ placement, removedAt }) => {
      const footprint = options.footprintOf?.(placement.contentId) ?? ONE_TILE
      const schedule = removalSchedule(placement, footprint, reducedMotion, timing)
      const elapsedMs = now - removedAt
      if (!trackBusyAt(schedule, elapsedMs)) return false
      removing.push({ ...placement, elapsedMs })
      until = Math.max(until ?? 0, removedAt + schedule.settlesAtMs)
      return true
    })
    return { placing, removing, until }
  }

  /** Everything time-dependent the frame at `now` shows. */
  frame(state: BuildState, now: number, options: LiveOptions = {}): LiveFrame {
    const camera = this.cameraAt(state, now, options)
    const cursor = this.cursorAt(state, now, camera, options)
    const ends: number[] = []
    for (const tween of [this.ease, this.glide]) {
      if (tween !== null && tweenActive(tween, now)) ends.push(tweenEnd(tween))
    }

    let ack: RowAck | undefined
    if (state.ack !== null) {
      const { seq, kind, entry } = state.ack
      if (this.seenAck?.seq !== seq) this.seenAck = { seq, at: now }
      const end = this.seenAck.at + (kind === "pressed" ? this.tuning.pressedFlashMs : this.tuning.refusedFlashMs)
      if (now < end) {
        ack = { kind, entry }
        ends.push(end)
      }
    }

    let refusedTry = false
    const refused = state.refusedTry
    if (refused !== null) {
      if (this.seenRefusal?.seq !== refused.seq) this.seenRefusal = { seq: refused.seq, at: now }
      const end = this.seenRefusal.at + this.tuning.refusedCursorMs
      // Only while the cursor is still on the tile that was refused: moving off it ends the flash.
      if (now < end && refused.tile.x === state.cursor.x && refused.tile.y === state.cursor.y) {
        refusedTry = true
        ends.push(end)
      }
    }

    const { placing, removing, until } = this.placementsAt(state, now, options)
    if (until !== null) ends.push(until)

    let handoffFlight: Readonly<{ progress: number }> | undefined
    let cursorBlink = false
    const handoff = state.handoff
    if (handoff !== null) {
      if (this.seenHandoff?.seq !== handoff.seq) this.seenHandoff = { seq: handoff.seq, at: now, stopped: false }
      const onMap = state.focus === "map" && state.popup === null && !state.committed
      if (!onMap) this.seenHandoff = { ...this.seenHandoff, stopped: true }
      if (!this.seenHandoff.stopped) {
        const { focusArrowMs, pressedFlashMs, cursorBlinks } = this.tuning
        const timing = { focusArrowMs, pressedFlashMs, cursorBlinks }
        const schedule = handoffSchedule(timing, options.reducedMotion === true)
        const look = handoffAt(schedule, now - this.seenHandoff.at)
        if (look.flight !== null) handoffFlight = { progress: look.flight }
        cursorBlink = look.blink
        const end = this.seenHandoff.at + schedule.endMs
        if (now < end) ends.push(end)
      }
    }

    // The menu turning into a card. Watched, not recorded: the card's entry changes the frame the
    // state first shows a new card, and the reveal plays from that frame. Closing a card is instant.
    const entry = cardEntry(state)
    if (this.seenCard === null) this.seenCard = { entry, at: null, fromMenu: entry === null }
    else if (this.seenCard.entry !== entry) this.seenCard = { entry, at: now, fromMenu: this.seenCard.entry === null }
    let cardReveal: CardReveal | undefined
    const card = this.seenCard
    if (card.entry !== null && card.at !== null) {
      const reveal = cardRevealAt(this.tuning, options.reducedMotion === true, now - card.at, card.fromMenu)
      if (reveal !== null) {
        cardReveal = reveal
        ends.push(card.at + reveal.lengthMs)
      }
    }

    // The open popup's border: timed from the first frame that showed the popup. Its opening
    // is drawn every frame until it ends; the breath after it never settles, so it asks for a frame only
    // every `BREATH_FRAME_MS` — and only when nothing faster is moving, whose own ends keep the timer at
    // every frame until they pass.
    if (state.popup === null) this.seenPopup = null
    else if (this.seenPopup?.popup !== state.popup) this.seenPopup = { popup: state.popup, at: now }
    let popupBorder: PopupBorder | undefined
    let breathing = false
    const effect = popupBorderEffect(state, options.reducedMotion === true, options.colors, this.popupFlash ?? undefined)
    if (effect !== null && this.seenPopup !== null) {
      const elapsedMs = now - this.seenPopup.at
      const openingMs = openingLengthMs(effect)
      if (elapsedMs < openingMs) {
        popupBorder = { elapsedMs, ...effect }
        ends.push(this.seenPopup.at + openingMs)
      } else if (effect.breathMs !== null) {
        popupBorder = { elapsedMs, ...effect }
        breathing = true
      }
    }
    // The intro highlight: timed from the first frame that showed the dialog's line. It breathes for as
    // long as the line is shown, so like the border's breath it asks for a frame only every
    // `BREATH_FRAME_MS`; under reduced motion, at a depth that cannot blend a light, or with the breath at
    // 0, it holds still and asks for none.
    let dialogLight: Readonly<{ elapsedMs: number }> | undefined
    if (state.popup === "dialog" && state.dialog !== null) {
      if (this.seenLine?.line !== state.dialog.line) this.seenLine = { line: state.dialog.line, at: now }
      dialogLight = { elapsedMs: now - this.seenLine.at }
      if (options.reducedMotion !== true && blends(options.colors) && state.experiments.popupPulseMs > 0) breathing = true
    } else this.seenLine = null

    // The Commander's appearance: timed from the first frame of the round's Build Phase, and drawn every frame until
    // it — her line included — has run.
    if (this.seenRound?.round !== state.pulseNumber) this.seenRound = { round: state.pulseNumber, at: now }
    const roundMs = now - this.seenRound.at
    let roundElapsed: Readonly<{ elapsedMs: number }> | undefined
    if (options.appearsForMs !== undefined && roundMs < options.appearsForMs) {
      roundElapsed = { elapsedMs: roundMs }
      ends.push(this.seenRound.at + options.appearsForMs)
    }

    // The survivors' regroup: drawn every frame until it has played.
    const regroup = this.regroupClock.at(options.regroupOf, now, options.reducedMotion === true)
    const regroupEnd = this.regroupClock.endsAt()
    if (regroup !== null && regroupEnd !== null) ends.push(regroupEnd)
    // The units walking out from under a building just planned: drawn every frame while any may still walk.
    const room = options.regroupOf === undefined ? [] : this.roomClock.at(state.planned, now, options.reducedMotion === true)
    if (room.length > 0) ends.push(now - Math.min(...room.map((each) => each.elapsedMs)) + ROOM_MS)

    // The raid's trail, timed from the first frame that drew it moving. It never settles either, so it asks for
    // a frame only when it next looks different — never every frame — and none at all while it holds still.
    const raidTrail = this.trail.at(state, now, options)
    // The rally point: the focus arrow's flight to it and each group of flashes every frame until they end; between
    // them its pulse, which never settles, at the breath's pace — which also catches the reminder's start.
    const bannerNow = this.bannerClock.at(state, now, options.reducedMotion === true, this.tuning.focusArrowMs)
    if (bannerNow.until !== null) ends.push(bannerNow.until)
    if (bannerNow.pulseMs !== undefined) breathing = true
    const { until: _bannerUntil, ...banner } = bannerNow
    if (bannerNow.call?.flight !== null && bannerNow.call?.flight !== undefined) handoffFlight = { progress: bannerNow.call.flight }
    // The slow things moving — a breath, the trail — and the first frame either needs: the timer's pace while
    // nothing faster is moving, whose own ends keep it at every frame until they pass.
    let slowUntil: number | null = breathing ? now + BREATH_FRAME_MS : null
    if (raidTrail !== null) {
      const next = now - raidTrail.elapsedMs + nextTrailChange(raidTrail.elapsedMs, blends(options.colors))
      slowUntil = slowUntil === null ? next : Math.min(slowUntil, next)
    }
    // Map-first's clocks. The notice: typed, then held (`src/view/notice.ts`).
    if (this.seenStatus?.status !== state.status) this.seenStatus = { status: state.status, at: now }
    const notice = { elapsedMs: now - this.seenStatus.at }
    const noticeEnd = this.seenStatus.at + state.status.text.length * NOTICE_CHAR_MS + NOTICE_HOLD_MS
    if (state.status.text !== "" && now < noticeEnd) ends.push(Math.min(noticeEnd, now + 1000))
    // The cursor's idle pulse: from its last move, the next change of its blink.
    const cursorKey = `${state.cursor.x},${state.cursor.y},${state.popup},${state.armed},${state.committed}`
    if (this.seenCursor?.key !== cursorKey) this.seenCursor = { key: cursorKey, at: now }
    const idleMs = now - this.seenCursor.at
    const cursorIdle = { elapsedMs: idleMs }
    const wake = (at: number): void => {
      slowUntil = slowUntil === null ? at : Math.min(slowUntil, at)
    }
    if (options.reducedMotion !== true) wake(now + cursorNextChangeMs(idleMs))
    // The Nexus's shine while a power waits: a short burst every few seconds.
    let nexusShine: Readonly<{ elapsedMs: number }> | undefined
    if (options.nexusWaiting === true && !state.committed && options.reducedMotion !== true) {
      this.shineFrom ??= now
      const elapsedMs = now - this.shineFrom
      nexusShine = { elapsedMs }
      const into = elapsedMs % SHINE_EVERY_MS
      wake(into < SHINE_MS ? now + BREATH_FRAME_MS : now + (SHINE_EVERY_MS - into))
    } else this.shineFrom = null
    if (options.pressedUntil !== undefined && now < options.pressedUntil) ends.push(options.pressedUntil)
    // A popup a quick action opened somewhere else (`n` from open ground): held back until the cursor's glide there lands.
    const glideEnd = this.glide === null ? now : this.glide.startMs + this.glide.durationMs
    const popupHeld = state.popup === "nexus-powers" && glideEnd > now
    if (popupHeld) ends.push(glideEnd)
    const slowOnly = slowUntil !== null && ends.length === 0

    return {
      camera,
      cursor,
      ...(ack === undefined ? {} : { ack }),
      ...(refusedTry ? { refusedTry } : {}),
      ...(placing.length === 0 ? {} : { placing }),
      ...(removing.length === 0 ? {} : { removing }),
      ...(placing.length === 0 && removing.length === 0 ? {} : { placementTuning: this.placementTuning }),
      ...(handoffFlight === undefined ? {} : { handoffFlight }),
      ...(cursorBlink ? { cursorBlink } : {}),
      notice,
      cursorIdle,
      ...(nexusShine === undefined ? {} : { nexusShine }),
      ...(popupHeld ? { popupHeld } : {}),
      ...(cardReveal === undefined ? {} : { cardReveal }),
      ...(popupBorder === undefined ? {} : { popupBorder }),
      ...(dialogLight === undefined ? {} : { dialogLight }),
      ...(raidTrail === null ? {} : { raidTrail }),
      ...(banner.call === undefined ? {} : { banner }),
      ...(roundElapsed === undefined ? {} : { roundElapsed }),
      ...(regroup === null ? {} : { regroup }),
      ...(room.length === 0 ? {} : { room }),
      busyUntil: slowOnly ? slowUntil : ends.length === 0 ? null : Math.max(...ends),
      ...(slowOnly && slowUntil !== null ? { frameMs: slowUntil - now } : {}),
    }
  }
}

/**
 * **The rally point's clock**: from the first frame that showed the cursor as the rally point (Start Battle Round), and
 * from the last frame its tile changed — the two times the call and the reminder are a pure function of
 * (`rallyCallAt`, `src/view/banner-marks.ts`): the focus arrow's flight to it, the four arrows and three flashes as it
 * lands, the reminder a second after it last moved and every five seconds; its pulse and its march line moving
 * between them. `until` is when the flight or the flash group under way ends, for the frame timer. Under reduced motion
 * the call is the arrows standing still, and nothing else runs: no pulse, nothing to time.
 */
export class BannerClock {
  private shownAt: number | null = null
  private moved: Readonly<{ at: number; tile: Coord }> | null = null

  at(
    state: BuildState,
    now: number,
    reducedMotion: boolean,
    focusArrowMs: number = TUNING.focusArrowMs,
  ): Readonly<{ pulseMs?: number; call?: RallyCall; until: number | null }> {
    if (state.popup !== "banner-place") {
      this.shownAt = null
      this.moved = null
      return { until: null }
    }
    if (this.shownAt === null) this.shownAt = now
    if (this.moved === null || this.moved.tile.x !== state.cursor.x || this.moved.tile.y !== state.cursor.y) {
      // The first frame is no move: the rally point arrived there, the player did not move it.
      this.moved = { at: this.moved === null ? this.shownAt : now, tile: state.cursor }
    }
    const timing = rallyCallTiming(focusArrowMs, state.experiments.rallyFlashMs, reducedMotion)
    const call = rallyCallAt(timing, now - this.shownAt, now - this.moved.at)
    if (reducedMotion) return { call, until: null }
    const until = call.flight !== null ? this.shownAt + timing.flightMs : call.groupEndsMs === null ? null : this.shownAt + call.groupEndsMs
    return { pulseMs: now - this.shownAt, call, until }
  }
}

/** A terminal redraws at about 60 frames a second; the frame timer never asks for more. */
export const FRAME_MS = 16

/**
 * How often the frame timer draws while a popup border's breath is the only thing moving: 20
 * frames a second, a third of the fast rate. One breath lasts seconds and moves the border's colour by a
 * few dozen steps of 255, so that is still smooth, and it runs for as long as the popup stays open — the
 * ANSI writer sends the whole screen every frame, so a breath at 60 frames a second would triple what the
 * terminal receives for nothing the eye can see. (The raid's trail, which runs whenever no popup is open,
 * asks for fewer still: only the frames on which it changes, `nextTrailChange`.)
 */
export const BREATH_FRAME_MS = 50

/** How long the frame timer waits before the next frame: a frame's length (`frameMs`, every frame
 *  unless the live frame said otherwise), or less when the last animation ends sooner — so the frame
 *  that shows it over is drawn on time. `null`: stop. */
export function nextFrameDelay(busyUntil: number | null, now: number, frameMs: number = FRAME_MS): number | null {
  if (busyUntil === null) return null
  return Math.max(1, Math.min(frameMs, busyUntil - now))
}
