// The Build Phase frame — `docs/system-design/presentation.md`'s composition, on the same band compositor, style roles and
// glyph packs as the Pulse view and the menu, so monochrome and the colour tiers come free.
//
// The map is a **window onto a battlefield larger than itself**: every tile is drawn at
// `tile - camera` and clipped to the viewport, and the signal `docs/system-design/battlefield.md` requires in place of a
// minimap — the weight of the lines around the map — comes from the same camera the cursor moved
// (the only signal: no position readout).
//
// This file puts the frame together; each part the design names is drawn in a file of its own: the
// frame and the two bars (`build-frame.ts`), the map (`build-map.ts`), the menu and its rows
// (`build-menu.ts`), cards and the card reveal (`build-card.ts`), hand-offs to the map
// (`build-handoff.ts`) and popups (`build-popup.ts`).

import type { BuildCommand } from "../build/types.ts"
import { drawNexusShine } from "./nexus-shine.ts"
import { drawNotice } from "./notice.ts"
import { commanderHidden, drawAppearance, drawExploredCommander, drawOutInBattle, drawOutInBuild, drawVignette } from "./commander-moments.ts"
import { footprintCentre } from "../engine/geometry/coords.ts"
import type { Coord } from "../engine/geometry/types.ts"
import type { Camera } from "../build/camera.ts"
import type { BuildLayout } from "../build/layout.ts"
import type { BuildContext, BuildState } from "../build/state.ts"
import { armedPreview, cardShowing } from "../build/state.ts"
import type { Ack, RaidForecast } from "../build/types.ts"
import type { BandCell, ReadonlyCellFrame } from "./frame.ts"
import { BANDS, composeBands } from "./frame.ts"
import { text } from "./draw.ts"
import { drawTerrain } from "./map-layers.ts"
import type { PulseFrame } from "./pulse-scene.ts"
import { drawFrameLight, drawPulseEffects, drawPulseEntities, drawPulseFire, drawPulsePanel } from "./pulse-scene.ts"
import type { ColorDepth } from "./roles.ts"
import type { GlyphPack } from "./theme.ts"
import type { PlacementClock, PlacementTuning, RemovalClock } from "./placement.ts"
import { drawChrome, drawTopBarAndBottomLine } from "./build-frame.ts"
import { animatingPlacements, drawMapTiles, drawEffects, drawPreview, drawCursor, drawRefusedTry, drawRaidIntent } from "./build-map.ts"
import { drawPanel } from "./build-menu.ts"
import type { CardReveal } from "./build-card.ts"
import { drawCard } from "./build-card.ts"
import { drawHandoff } from "./build-handoff.ts"
import type { PopupBorder } from "./build-popup.ts"
import { drawPopup } from "./build-popup.ts"
import { drawDialog } from "./build-dialog.ts"
import { drawBanner } from "./banner-marks.ts"
import type { RallyCall } from "./banner-marks.ts"

// What tests and scripts import from here, wherever it now lives.
export { ACTIVE_VALUE } from "./build-menu.ts"
export { CARD_BEATS } from "./build-card.ts"
export type { CardReveal } from "./build-card.ts"
export type { PopupBorder, PopupBreath } from "./build-popup.ts"
export { SEE_THROUGH_TRAIL } from "./build-handoff.ts"

export type BuildCompositionInput = Readonly<{
  context: BuildContext
  state: BuildState
  layout: BuildLayout
  glyphPack?: GlyphPack
  /** A menu row's brief acknowledgement (`BuildState.ack`), while the live loop is showing it — the
   *  "pressed" flash or the "refused" flicker. Presentation only; absent in every still frame. */
  ack?: RowAck
  /**
   * The camera the battlefield is drawn through, while the live loop is sliding the view toward the state's
   * own camera. Presentation only: absent, the state's camera is drawn — every still frame,
   * every test, every scripted playtest.
   */
  camera?: Camera
  /**
   * The tile the cursor is drawn on, while the live loop glides it toward the state's own cursor
   * (after the owner's 2026-09-28 playtest). Presentation only: the armed preview and a refused try's
   * flash are drawn shifted along with it, but what they say — legal or not, and why — is about the
   * state's cursor, where Enter would act. Absent, the state's cursor is drawn.
   */
  cursor?: Coord
  /** A **refused try** (`BuildState.refusedTry`): the footprint flashes where a placement was just tried
   *  and refused, while the live loop shows it (for the tuned `refusedCursorMs`). Presentation
   *  only. */
  refusedTry?: boolean
  /**
   * A **hand-off's flight** (Mario's idea): a menu row has just handed the keyboard
   * to the map, and something flies from where the row is on the menu to the cursor — the focus
   * arrow from a building's row, the see-through cursor from Explore Map's. `progress` runs 0 to
   * 1, linear in time; the view eases it. The live loop supplies it (the "Focus arrow" Experiment times
   * both); absent — every still frame — nothing flies.
   */
  handoffFlight?: Readonly<{ progress: number }>
  /** The cursor is in the "on" half of its blink, after the flight lands (the tuned
   *  `cursorBlinks`): drawn in a menu row's pressed look. Absent — every still frame — the plain cursor. */
  cursorBlink?: boolean
  /** The notice's clock (`src/view/notice.ts`): how long the answer on show has been showing. Absent — every still
   *  frame — the whole line. */
  notice?: Readonly<{ elapsedMs: number }>
  /** How long the cursor has stood still, for its pulse (`src/view/cursor-pulse.ts`). Absent — still frames — steady. */
  cursorIdle?: Readonly<{ elapsedMs: number }>
  /** The open popup not drawn yet: the cursor is still gliding to what opened it (`n` from open ground). */
  popupHeld?: boolean
  /** The Nexus's shine while a power waits to be picked: its clock. Absent — still frames — at rest. */
  nexusShine?: Readonly<{ elapsedMs: number }>
  /** The button held down, or just pressed (`BuildSession.pressedLook`): its command and its key's label — `enter`,
   *  `esc`, a letter — so every row that sends it, or is under that key, is drawn pressed. */
  pressed?: Readonly<{ command: BuildCommand; label: string }>
  /**
   * The menu turning into a card (the "Card reveal" Experiment): the
   * live loop's clock on it, from the frame the panel first became a card. Absent — every still frame —
   * the finished card, exactly as it stands.
   */
  cardReveal?: CardReveal
  /**
   * The open popup's border moving (the "Popup pulse" Experiment): the live loop's clock on it,
   * from the frame the popup first showed, with the opening it plays first (the Battle Round screen's
   * double flash) and the length of the breath after it. The live loop supplies it for every popup while
   * motion is not reduced and the colour depth can show it; absent — every still frame — the border is at
   * rest.
   */
  popupBorder?: PopupBorder
  /**
   * Planned placements still animating, by ordinal, with how long ago each was placed. The
   * live loop supplies it; a still frame names whatever instant it wants to draw. Absent — every
   * test, every scripted playtest — each building is drawn finished. A clock whose ordinal is no
   * longer planned (undone, removed) draws nothing: the plan decides what stands, the clock only how.
   */
  placing?: readonly PlacementClock[]
  /** Buildings that just left the plan, with how long ago each went: their sparks. The
   *  live loop supplies it; absent — every still frame — nothing is drawn for a removal. */
  removing?: readonly RemovalClock[]
  /** The numbers the live loop timed `placing` and `removing` by, so their tracks are drawn as the loop
   *  scheduled them. Absent, the owner's tuned ones (`TUNING`). */
  placementTuning?: PlacementTuning
  /** The player's reduced-motion setting: a placement then shows its finished building at once. */
  reducedMotion?: boolean
  /**
   * **The intro highlight's clock**: how long ago the dialog's line on screen first appeared, so its ring
   * of light breathes from that moment (`src/view/build-dialog.ts`). The live loop supplies it; absent —
   * every still frame — the ring is drawn as the line appears, lit.
   */
  dialogLight?: Readonly<{ elapsedMs: number }>
  /**
   * A Battle Round is on screen: what it is showing at this instant, worked out by the presenter
   * (`pulse-live.ts`). Present, the battlefield shows the fight and the panel the forces and the ending, in this
   * same frame and under the same popups; absent — every Build Phase frame, and every test that never
   * starts a Pulse — the frame is the Build Phase's, exactly as it always was.
   */
  pulse?: PulseFrame
  /** The raid the round brings and what each group goes for first, on the plan as it stands
   *  (`BuildSession.raid`): drawn on the map and said in the panel during the Build Phase. Absent — a
   *  session with no mission — nothing is foreseen. */
  raid?: RaidForecast
  /**
   * **The raid's trail moving**: how far into its motion it is, from the first frame that drew it moving
   * (`TrailClock`, `src/view/build-live.ts` — the live loop's, or a scripted playtest's on the script's clock).
   * Its arrows step on toward the target and fade behind them as a pure function of it (`trailMarks`). Absent —
   * every still frame, a popup open, reduced motion — the trail is drawn still.
   */
  raidTrail?: Readonly<{ elapsedMs: number }>
  /**
   * **The round's clock**: how long ago this round's Build Phase first drew — what the Commander's appearance is
   * timed from (`commander-moments.ts`: she is set down a moment after the round opens, a ring closing on her, and
   * says her line). The live loop supplies it; absent — every still frame — she stands where she is, her line said.
   */
  roundElapsed?: Readonly<{ elapsedMs: number }>
  /**
   * **The regroup's clock**: how far into the survivors' regroup the Build Phase is, from the first frame that drew the
   * round (`RegroupClock`, `src/view/build-live.ts` — the live loop's, or a scripted playtest's on the script's clock).
   * Each survivor with a walk (`FieldEntity.walk`) is drawn where its walk has it at that instant. Absent — every still
   * frame, reduced motion, once the regroup has played — each stands where the walk ends, where the round finds it.
   */
  regroup?: Readonly<{ elapsedMs: number }>
  /**
   * **The room clock**: for each building of the plan whose units may still be walking out from under it, its ordinal
   * and how long ago it was first drawn (`RoomClock`, `src/view/build-live.ts`). A unit a building stands on is drawn
   * along its way out (`makeRoom`, `src/match/make-room.ts`) at that instant. Absent — every still frame, reduced motion
   * — each stands where its walk ends.
   */
  room?: readonly Readonly<{ ordinal: number; elapsedMs: number }>[]
  /**
   * **The rally point's clock** (`BannerClock`, `src/view/build-live.ts`): how long ago it became the cursor — its pulse
   * and its march line's arrows moving — and what its call shows now (`rallyCallAt`, `src/view/banner-marks.ts`): the
   * four arrows, a flash, the bottom line's keys blanked. Absent — every still frame — it is drawn on the beat, its four
   * arrows standing, its line still; under reduced motion `pulseMs` is absent and the call is the arrows alone.
   */
  banner?: Readonly<{ pulseMs?: number; call?: RallyCall }>
  /** Draw no Commander on the map this frame: she is still to appear (`commanderHidden`). Set by the composer. */
  commanderHidden?: boolean
}>

/** A menu row's acknowledgement as the live loop shows it: the state's `ack` without its sequence
 *  number — which row, and whether it was **pressed** or **refused**. */
export type RowAck = Readonly<Pick<Ack, "kind" | "entry">>

/** The panel once the plan is committed with no Battle Round to show (the session was given no way to
 *  start one, as in a test): what was committed. */
function drawCommittedPanel(cells: BandCell[], input: BuildCompositionInput): void {
  const { context, state, layout } = input
  const band = BANDS.chrome
  const column = layout.panelColumn
  const limit = layout.panelLimit
  const picked = state.nexusPick === null ? null : context.nexusDraft[state.nexusPick]
  text(cells, band, column, layout.panelRow, "BUILD COMMITTED", "chrome.label", { limit })
  if (picked !== undefined && picked !== null) {
    text(cells, band, column, layout.panelRow + 2, `Nexus: ${picked.name}`, "chrome.value", { limit })
  }
  const count = state.planned.length
  text(cells, band, column, layout.panelRow + 3, `${count} structure${count === 1 ? "" : "s"} planned`, "chrome.value", {
    limit,
  })
  text(cells, band, column, layout.panelRow + 5, "[esc] menu", "chrome.muted", { limit })
}

export function composeBuildFrame(
  given: BuildCompositionInput,
  colors: ColorDepth,
): ReadonlyCellFrame {
  // A sliding view is drawn through the camera it has reached, not the one it is heading for: the
  // battlefield, the preview, the cursor and the edge weights all move together.
  const input: BuildCompositionInput =
    given.camera === undefined ? given : { ...given, state: { ...given.state, camera: given.camera } }
  const pack: GlyphPack = input.glyphPack ?? "ascii"
  const cells: BandCell[] = []

  // A Battle Round on screen replaces what the Build Phase drew on the battlefield and in the panel with the fight
  // and its forces; the frame, the top and bottom bars, the cursor and every popup are the same code.
  if (input.pulse !== undefined) {
    const view = { camera: input.state.camera, viewport: input.state.viewport, layout: input.layout, terrain: input.context.terrain }
    drawTerrain(cells, view, pack)
    const occupied = drawPulseEntities(cells, view, input.pulse)
    drawPulseFire(cells, view, input.pulse, occupied, pack)
    drawPulseEffects(cells, view, input.pulse, occupied, pack)
    // When she falls: her dim glyph beside the Nexus, and the vignette over the battle.
    drawOutInBattle(cells, view, input.pulse.fall, input.pulse.timeMs, nexusIn(input.pulse), occupied)
    drawVignette(cells, view, input.pulse.fall, input.pulse.timeMs, input.pulse.reducedMotion, pack, occupied, input.pulse.voice)
    drawCursor(cells, input)
    drawChrome(cells, input, pack)
    drawFrameLight(cells, input.layout, input.pulse)
    drawTopBarAndBottomLine(cells, input, null, pack)
    const panel: BandCell[] = []
    drawPulsePanel(panel, input.layout, input.pulse, input.state.pulseNumber)
    for (const cell of panel) if (cell.y <= input.layout.panelLastRow) cells.push(cell)
    drawNotice(cells, input, null)
    if (input.popupHeld !== true) drawPopup(cells, input, pack)
    return composeBands(input.layout.frame.width, input.layout.frame.height, cells)
  }

  // What Enter would do at the cursor, derived once and read by the ghost, the bottom line and the
  // panel alike — the reducer's `place()` acts on the very same derivation.
  const preview = armedPreview(input.context, input.state)
  const animating = animatingPlacements(input)
  const hidden = commanderHidden(input.context, input.roundElapsed?.elapsedMs, input.reducedMotion === true)
  drawMapTiles(cells, hidden ? { ...input, commanderHidden: true } : input, pack, animating)
  drawOutInBuild(cells, input)
  drawExploredCommander(cells, input, colors)
  drawRaidIntent(cells, input, pack)
  drawBanner(cells, input, pack)
  drawNexusShine(cells, input)
  drawEffects(cells, input, animating, colors)
  drawPreview(cells, input, preview)
  drawCursor(cells, input)
  drawRefusedTry(cells, input, preview)
  drawChrome(cells, input, pack)
  drawTopBarAndBottomLine(cells, input, preview, pack)

  // The panel shows the menu, or a card — Explore Map's, or the armed building's — or the committed
  // summary. Clipped to the panel's own rows: on a terminal too short for the whole menu, a row that
  // does not fit is left off rather than drawn over the rule and the bottom bar.
  const panel: BandCell[] = []
  if (input.state.committed) drawCommittedPanel(panel, input)
  else if (cardShowing(input.state)) drawCard(panel, input, pack, colors)
  else drawPanel(panel, input, pack, colors)
  for (const cell of panel) if (cell.y <= input.layout.panelLastRow) cells.push(cell)
  // The hand-off crosses from the panel into the map, so it is drawn over both — and under any popup.
  drawHandoff(cells, input, pack, preview)
  drawNotice(cells, input, preview)
  if (input.popupHeld !== true) drawPopup(cells, input, pack)
  // The dialog's speaker on its border, and its light on the map.
  drawDialog(cells, input, colors)
  // Her appearance as the round opens: over the map, under nothing but the frame.
  if (input.state.popup === null || input.state.popup === "dialog") drawAppearance(cells, input)

  return composeBands(input.layout.frame.width, input.layout.frame.height, cells)
}

/** The tile in the middle of the player's Nexus in a Battle Round's frame, or `null` without one standing. */
function nexusIn(pulse: PulseFrame): Coord | null {
  const nexus = pulse.sample.state.entities.find((entity) => entity.player === "A" && pulse.registry.get(entity.contentId).nexus === true)
  if (nexus === undefined) return null
  const centre = footprintCentre(pulse.registry.get(nexus.contentId).footprint)
  return { x: nexus.anchor.x + centre.x, y: nexus.anchor.y + centre.y }
}

