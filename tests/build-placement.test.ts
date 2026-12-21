// Placement juice. A building plays its own frames as it goes up, is lit as it
// finishes, and throws off a few sparks — all of it presentation, a pure function of the build actions and the
// time since the placement, every number a tuned value the owner settled (2026-09-30; Experiments until
// then). The claims here are made against an injected time, a number: nothing waits.

import { testBasePlaytest } from "./starter-fixture.ts"
import { test } from "node:test"
import assert from "node:assert/strict"
import { CONTENT_ART, PLACEMENT_ART, artExtent } from "../src/content/art.ts"
import { FIXTURE_REGISTRY } from "../src/content/index.ts"
import { footprintExtent, tilesOf } from "../src/engine/geometry/coords.ts"
import type { Coord } from "../src/engine/geometry/types.ts"
import { TUNING } from "../src/build/tuning.ts"
import { cellForTile } from "../src/build/layout.ts"
import { visibleRange } from "../src/build/camera.ts"
import type { BuildState } from "../src/build/state.ts"
import { parseKeyScript } from "../src/playtest/keys.ts"
import { runBuildPlaytest } from "../src/playtest/build.ts"
import type { BuildPlaytest } from "../src/playtest/build.ts"
import { foresee } from "../src/cli/starter.ts"
import { composeBuildFrame } from "../src/view/build.ts"
import type { BuildCompositionInput } from "../src/view/build.ts"
import { BuildAnimation, livePresentation } from "../src/view/build-live.ts"
import { NO_STATUS } from "../src/build/status.ts"
import { cellAt, frameToAnsi, frameToText } from "../src/view/frame.ts"
import type { ReadonlyCellFrame } from "../src/view/frame.ts"
import { paintOps } from "../src/view/backends/canvas.ts"
import { placementCell, placementEffectContext, placementRequest, placementRun, placementSchedule, placementTiming, removalSchedule } from "../src/view/placement.ts"
import type { PlacementClock, RemovalClock } from "../src/view/placement.ts"
import { EFFECT_RECIPES } from "../src/view/effects/recipes.ts"
import { COLOR_DEPTHS, RAINBOW_ROLES } from "../src/view/roles.ts"
import { rgbFor, sgrFor } from "./color-helpers.ts"

/** The placement's numbers as the game plays them. */
const FLAGS = TUNING
const BARRACKS = "building.citizen.barracks"
/** The Nexus power picked, then the Barracks armed from the build menu and placed with Space where the cursor opens,
 *  on open ground beside the Nexus. */
const PLACE_BARRACKS = "n Enter build:1 Space"
/** The same, armed and not yet placed. */
const ARMED = "n Enter build:1"
/** The Barracks just placed (its anchor 21,9), deleted: the cursor onto it (placing moved it beside, where the next
 *  would go), Select for its popup, and `[d] Delete`. */
const DELETE_BARRACKS = `${PLACE_BARRACKS} click:21,9 Enter u`

/** A state with no answer on show, so the notice's own clock is out of the way of the one measured. */
const quiet = (state: BuildState): BuildState => ({ ...state, status: NO_STATUS })

/** Whether the live loop asks for no more full-rate frames: nothing at all, or only the cursor's slow blink. */
const settled = (live: Readonly<{ busyUntil: number | null; frameMs?: number }>): boolean => live.busyUntil === null || live.frameMs !== undefined

function placed(keys = PLACE_BARRACKS): { run: BuildPlaytest; state: BuildState } {
  const run = runBuildPlaytest({ ...testBasePlaytest(), scenes: false, steps: parseKeyScript(keys) })
  const last = run.frames[run.frames.length - 1]
  assert.ok(last !== undefined)
  return { run, state: last.state }
}

function lastPlacement(state: BuildState): BuildState["planned"][number] {
  const placement = state.planned[state.planned.length - 1]
  assert.ok(placement !== undefined, "nothing was placed")
  return placement
}

function compose(
  run: BuildPlaytest,
  state: BuildState,
  extra: Partial<BuildCompositionInput> = {},
  colors: (typeof COLOR_DEPTHS)[number] = "truecolor",
): ReadonlyCellFrame {
  return composeBuildFrame({ context: run.context, state, layout: run.layout, ...extra }, colors)
}

/** The screen cells a placement's footprint is drawn on. */
function footprintCells(run: BuildPlaytest, state: BuildState, contentId: string, anchor: Coord): Coord[] {
  return tilesOf(anchor, FIXTURE_REGISTRY.get(contentId).footprint).map((tile) => cellForTile(run.layout, state.camera, tile))
}

// --- Content ---------------------------------------------------------------------------------------

test("every placement frame is exactly as big as its building's footprint, and the three menu buildings have their own", () => {
  for (const [contentId, frames] of Object.entries(PLACEMENT_ART)) {
    assert.ok(FIXTURE_REGISTRY.has(contentId), `PLACEMENT_ART draws "${contentId}", which no content declares`)
    assert.ok(frames.length > 0, `${contentId}'s placement frames are empty`)
    const shape = footprintExtent(FIXTURE_REGISTRY.get(contentId).footprint)
    frames.forEach((frame, index) => {
      assert.deepEqual(artExtent(frame), shape, `${contentId} frame ${index + 1} is not its footprint's size`)
      for (const row of frame) assert.equal(row.length, shape.width, `${contentId} frame ${index + 1} has a ragged row`)
    })
  }
  for (const contentId of [BARRACKS, "building.bench.hatchery", "building.bench.beamturret"]) {
    assert.ok(PLACEMENT_ART[contentId] !== undefined, `${contentId} has no authored placement frames`)
  }
})

test("a building nobody drew frames for still goes up: footings, then its own rows from the ground", () => {
  for (const contentId of ["building.citizen.nexus", "building.ravel.den"]) {
    assert.equal(PLACEMENT_ART[contentId], undefined)
    const footprint = FIXTURE_REGISTRY.get(contentId).footprint
    const run = placementRun(contentId, footprint)
    const { width, height } = footprintExtent(footprint)
    assert.equal(run.length, height)
    assert.deepEqual(run[0], [" ".repeat(width), ".".repeat(width)])
    // The last frame before it finishes has its bottom row finished and footings above.
    const art = CONTENT_ART[contentId]
    assert.ok(art !== undefined)
    assert.deepEqual(run[1], [".".repeat(width), art[1]])
  }
})

// --- Frames, light, and the finished building --------------------------------------------------------

test("a placed Barracks plays footings, walls, roof beam, then stands finished, lit, and settles", () => {
  const { run, state } = placed()
  const placement = lastPlacement(state)
  assert.equal(placement.contentId, BARRACKS)
  const cells = footprintCells(run, state, BARRACKS, placement.anchor)
  const rowsAt = (elapsedMs: number): string[] => {
    const frame = compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs }] })
    const top = cells.slice(0, 3).map((c) => cellAt(frame, c.x, c.y).glyph).join("")
    const bottom = cells.slice(3).map((c) => cellAt(frame, c.x, c.y).glyph).join("")
    return [top, bottom]
  }
  const authored = PLACEMENT_ART[BARRACKS]
  assert.ok(authored !== undefined)
  const step = FLAGS.placeFramesMs / authored.length
  authored.forEach((frame, index) => {
    const [top, bottom] = rowsAt(index * step + 1)
    // A space in a frame is the ground showing through, so compare only what the frame stands up.
    ;[...(frame[0] ?? "")].forEach((glyph, x) => glyph !== " " && assert.equal(top?.[x], glyph))
    ;[...(frame[1] ?? "")].forEach((glyph, x) => glyph !== " " && assert.equal(bottom?.[x], glyph))
  })
  assert.deepEqual(rowsAt(FLAGS.placeFramesMs), ["[b]", "|_|"])

  // The scaffold is drawn plain; the finished building bold and, at the moment it finishes, lit
  // toward the theme's strongest ink; by the end of the glow the light is gone.
  const midFrames = compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs: step * 2 + 1 }] })
  const corner = cells[0]
  assert.ok(corner !== undefined)
  assert.notEqual(cellAt(midFrames, corner.x, corner.y).style.bold, true)
  const impact = compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs: FLAGS.placeFramesMs }] })
  const lit = cellAt(impact, corner.x, corner.y).style
  assert.equal(lit.bold, true)
  assert.deepEqual(lit.tint, { role: "fx.flash", amount: 1 })
  const settling = compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs: FLAGS.placeFramesMs + FLAGS.placeGlowMs / 2 }] })
  const half = cellAt(settling, corner.x, corner.y).style.tint
  assert.ok(half !== undefined && half.amount > 0 && half.amount < 1, "the light does not settle")
  // Once it is over it is exactly the still frame every test and playtest has always drawn.
  const over = compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs: placementTiming(false).totalMs }] })
  assert.equal(frameToAnsi(over, "truecolor"), frameToAnsi(compose(run, state), "truecolor"))
})

test("the light recipe's rainbow walks the theme's own hues across a footprint and fades", () => {
  // A placement lights with the plain flash since the owner settled "Lighting" (2026-09-30); the rainbow
  // stays the recipe's own palette, for anything that asks for it.
  const footprint = FIXTURE_REGISTRY.get(BARRACKS).footprint
  const { width, height } = footprintExtent(footprint)
  const recipe = EFFECT_RECIPES["fx.light.flash"]
  assert.ok(recipe !== undefined)
  const durationMs = 400
  const instance = {
    recipe: "fx.light.flash",
    band: "highlights" as const,
    startMs: 0,
    durationMs,
    origin: { x: 0, y: 0 },
    family: "neutral" as const,
    params: { width, height, palette: "rainbow" },
  }
  const tintAt = (t: number, offset: Coord) =>
    recipe(instance, placementEffectContext(t, false)).find((cell) => cell.tile.x === offset.x && cell.tile.y === offset.y)?.tint
  const seen = new Set<string>()
  for (let t = 0; t < durationMs; t += 20) {
    for (const offset of footprint) {
      const tint = tintAt(t, offset)
      assert.ok(tint !== undefined)
      assert.ok((RAINBOW_ROLES as readonly string[]).includes(tint.role))
      seen.add(tint.role)
    }
  }
  assert.equal(seen.size, RAINBOW_ROLES.length, "the rainbow skipped hues")
  const early = tintAt(10, { x: 0, y: 0 })
  const late = tintAt(durationMs - 10, { x: 0, y: 0 })
  assert.ok(early !== undefined && late !== undefined && early.amount > late.amount)
})

test("with no glow (the card's rising icon) the building plays its frames, then stands finished and unlit", () => {
  const footprint = FIXTURE_REGISTRY.get(BARRACKS).footprint
  const tuning = { ...FLAGS, placeGlowMs: 0 }
  for (const t of [FLAGS.placeFramesMs, FLAGS.placeFramesMs + 50, FLAGS.placeFramesMs + 200]) {
    assert.deepEqual(placementCell(BARRACKS, footprint, { x: 1, y: 0 }, t, false, tuning), { glyph: "b", bold: true })
  }
})

test("reduced motion: the finished building at once, no light, and the sparks a still mark at the corners", () => {
  const { run, state } = placed()
  const placement = lastPlacement(state)
  const at = (elapsedMs: number): ReadonlyCellFrame =>
    compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs }], reducedMotion: true })
  const timing = placementTiming(true)
  assert.equal(timing.framesMs, 0)
  const cells = footprintCells(run, state, BARRACKS, placement.anchor)
  for (const t of [0, 100, 300]) {
    const frame = at(t)
    assert.deepEqual(
      cells.map((c) => cellAt(frame, c.x, c.y).glyph).join(""),
      "[b]|_|",
      `reduced motion drew a frame at ${t} ms`,
    )
    for (const c of cells) assert.equal(cellAt(frame, c.x, c.y).style.tint, undefined)
  }
  // Nothing moves: the marks are the same at every instant of the glow.
  assert.equal(frameToText(at(0)), frameToText(at(timing.glowMs - 1)))
  assert.notEqual(frameToText(at(0)), frameToText(compose(run, state)), "no mark at all under reduced motion")
})

// --- Sparks --------------------------------------------------------------------------------------

test("sparks fly in the effects band and never land on a building: the corruption law holds", () => {
  const { run, state } = placed()
  const placement = lastPlacement(state)
  const buildings = [...run.context.standing, ...state.planned].flatMap((s) => footprintCells(run, state, s.contentId, s.anchor))
  let sparks = 0
  const timing = placementTiming(false)
  for (let t = 0; t < timing.totalMs; t += 10) {
    const frame = compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs: t }] })
    const still = compose(run, state)
    for (const c of buildings) {
      const role = cellAt(frame, c.x, c.y).style.fgRole
      assert.ok(role === undefined || role === "player.a" || role.startsWith("terrain."), `a spark replaced a building at ${t} ms`)
    }
    for (let i = 0; i < frame.cells.length; i += 1) {
      const role = frame.cells[i]?.style.fgRole
      if (role === "fx.critical" || role === "fx.debris") {
        sparks += 1
        assert.notDeepEqual(frame.cells[i], still.cells[i])
      }
    }
  }
  assert.ok(sparks > 0, "no spark was ever drawn")
})

test("a placement's sparks are a hash of which placement it is, never of when it happened", () => {
  const { run, state } = placed()
  const placement = lastPlacement(state)
  const at = (elapsedMs: number, ordinal = placement.ordinal): string =>
    frameToText(compose(run, { ...state, planned: state.planned.map((p) => (p === placement ? { ...p, ordinal } : p)) }, { placing: [{ ordinal, elapsedMs }] }))
  const t = FLAGS.placeFramesMs + 120
  // Placed at two different moments of the live clock, drawn at the same time since placement.
  const early = new BuildAnimation()
  early.frame({ ...state, planned: state.planned.filter((p) => p !== placement) }, 0)
  const late = new BuildAnimation()
  late.frame({ ...state, planned: state.planned.filter((p) => p !== placement) }, 50_000)
  early.frame(state, 1_000)
  late.frame(state, 91_000)
  const fromEarly = early.frame(state, 1_000 + t).placing
  const fromLate = late.frame(state, 91_000 + t).placing
  assert.deepEqual(fromEarly, fromLate)
  assert.equal(at(t), at(t))
  // A different placement — another ordinal — scatters differently.
  assert.notEqual(at(t), at(t, placement.ordinal + 7))
})

// --- On the presentation toolkit ---------------------------------------------------------------------

test("a placement is one play on its track: its frames, then light and sparks as follow-ups at their end", () => {
  const footprint = FIXTURE_REGISTRY.get(BARRACKS).footprint
  const placement = { ordinal: 3, contentId: BARRACKS, anchor: { x: 10, y: 4 } }
  const request = placementRequest(placement, footprint, false)
  assert.equal(request.policy, "replace")
  assert.equal(request.animation.durationMs, FLAGS.placeFramesMs)
  assert.deepEqual(request.animation.frames.map((frame) => frame.rows), PLACEMENT_ART[BARRACKS])
  const schedule = placementSchedule(placement, footprint, false)
  const timing = placementTiming(false)
  assert.deepEqual(
    schedule.effects.map((effect) => [effect.recipe, effect.band, effect.startMs, effect.durationMs]),
    [
      ["fx.light.flash", "highlights", timing.framesMs, timing.glowMs],
      ["fx.sparks.burst", "effects", timing.framesMs, timing.glowMs],
    ],
  )
  assert.equal(schedule.settlesAtMs, timing.totalMs)
  // Reduced motion: no frames, no light — the sparks' still marks from the moment it is placed.
  const reduced = placementSchedule(placement, footprint, true)
  assert.deepEqual(reduced.effects.map((effect) => [effect.recipe, effect.startMs]), [["fx.sparks.burst", 0]])
  assert.equal(reduced.settlesAtMs, placementTiming(true).totalMs)
  // No glow (the card's rising icon): the frames alone, settled the moment they end.
  const icon = placementSchedule(placement, footprint, false, { ...FLAGS, placeGlowMs: 0 })
  assert.deepEqual(icon.effects, [])
  assert.equal(icon.settlesAtMs, FLAGS.placeFramesMs)
})

test("the live loop stops when the track settles, whether or not it knows the footprint", () => {
  const { run, state: before } = placed(ARMED)
  const { state: after } = placed()
  const footprintOf = (contentId: string) => run.context.registry.get(contentId).footprint
  for (const options of [{}, { footprintOf }]) {
    const animation = new BuildAnimation()
    animation.frame(quiet(before), 0, options)
    const first = animation.frame(quiet(after), 1_000, options)
    assert.equal(first.busyUntil, 1_000 + placementTiming(false).totalMs)
  }
})

// --- The live loop's clock -------------------------------------------------------------------------

test("the live loop times each placement from the frame that first drew it, and stops when it settles", () => {
  const { state: before } = placed(ARMED)
  const { state: after } = placed()
  const placement = lastPlacement(after)
  const animation = new BuildAnimation()
  assert.equal(animation.frame(quiet(before), 0).placing, undefined)
  const first = animation.frame(quiet(after), 1_000)
  assert.deepEqual(first.placing, [{ ordinal: placement.ordinal, elapsedMs: 0 }])
  const total = placementTiming(false).totalMs
  assert.equal(first.busyUntil, 1_000 + total)
  assert.deepEqual(animation.frame(quiet(after), 1_300).placing, [{ ordinal: placement.ordinal, elapsedMs: 300 }])
  const done = animation.frame(quiet(after), 1_000 + total)
  assert.equal(done.placing, undefined)
  assert.ok(settled(done), "full-rate frames outlived the placement")
})

test("a live loop given other timings hands them to the view, which draws the placement as the loop timed it", () => {
  const { state: before } = placed(ARMED)
  const { run, state: after } = placed()
  const placement = lastPlacement(after)
  const slow = { ...TUNING, placeFramesMs: TUNING.placeFramesMs * 4 }
  const animation = new BuildAnimation(slow)
  animation.frame(before, 0)
  animation.frame(after, 1_000)
  // The owner's frames would be over by now; these are not.
  const live = livePresentation(animation.frame(after, 1_000 + TUNING.placeFramesMs + 10))
  const { placementTuning, ...untimed } = live
  assert.deepEqual(placementTuning, { placeFramesMs: slow.placeFramesMs, placeGlowMs: slow.placeGlowMs, placeSparks: slow.placeSparks })
  const drawn = compose(run, after, live)
  const asOwner = compose(run, after, untimed)
  const cells = footprintCells(run, { ...after, camera: live.camera ?? after.camera }, BARRACKS, placement.anchor)
  assert.ok(
    cells.some((c) => cellAt(drawn, c.x, c.y).glyph !== cellAt(asOwner, c.x, c.y).glyph),
    "the view drew the owner's timings rather than the loop's",
  )
})

test("whatever is already planned when the screen first draws is not animated", () => {
  const { state } = placed()
  const live = new BuildAnimation().frame(state, 5_000)
  assert.equal(live.placing, undefined)
})

test("undo, Delete, or another placement mid-animation is correct at once: no ghost glyphs", () => {
  const { run, state: armed } = placed(ARMED)
  const { state: one } = placed()
  const first = lastPlacement(one)
  const animation = new BuildAnimation()
  animation.frame(armed, 0)
  animation.frame(one, 100)

  // Another placement while the first is still going up: two clocks, each its own time.
  const { state: two } = placed(`${PLACE_BARRACKS} Right*3 build:1 Space`)
  const second = lastPlacement(two)
  assert.notEqual(second.ordinal, first.ordinal)
  const both = animation.frame(two, 250)
  assert.deepEqual(both.placing, [
    { ordinal: first.ordinal, elapsedMs: 150 },
    { ordinal: second.ordinal, elapsedMs: 0 },
  ])

  // Undo the second mid-animation: its clock is gone and the frame is exactly the one-building build actions
  // at the same instant, glyph for glyph and style for style.
  const undone: BuildState = { ...two, planned: two.planned.slice(0, -1) }
  const live = animation.frame(undone, 300)
  assert.deepEqual(live.placing, [{ ordinal: first.ordinal, elapsedMs: 200 }])
  const drawn = compose(run, undone, { placing: live.placing as PlacementClock[] })
  // Through the same camera and cursor: arming the second moved the cursor, the view followed it, and placing left the
  // cursor on it.
  const expected = compose(run, { ...one, camera: undone.camera, cursor: undone.cursor }, { placing: [{ ordinal: first.ordinal, elapsedMs: 200 }] })
  const secondCells = footprintCells(run, two, second.contentId, second.anchor)
  for (const c of secondCells) assert.deepEqual(cellAt(drawn, c.x, c.y), cellAt(expected, c.x, c.y))

  // A stale clock for a placement no longer planned draws nothing of it.
  const stale = compose(run, undone, { placing: [{ ordinal: second.ordinal, elapsedMs: 10 }] })
  assert.equal(frameToText(stale), frameToText(compose(run, undone)))

  // Removing the first too (Delete): nothing animates, nothing is left.
  const empty: BuildState = { ...undone, planned: [] }
  assert.equal(animation.frame(empty, 320).placing, undefined)
  // Put back later, it starts over rather than resuming.
  animation.frame(one, 2_000)
  assert.deepEqual(animation.frame(one, 2_010).placing, [{ ordinal: first.ordinal, elapsedMs: 10 }])
})

// --- Removing a planned building sparks too ------------------------------------------

/** How many cells a frame draws in the sparks' own colours. */
function sparkCells(frame: ReadonlyCellFrame): number {
  return frame.cells.filter((cell) => cell.style.fgRole === "fx.critical" || cell.style.fgRole === "fx.debris").length
}

test("undo, and Undo building on it, both throw the placement's sparks where the building stood, timed from the first frame without it", () => {
  const { run, state: one } = placed()
  const placement = lastPlacement(one)
  const glow = placementTiming(false).glowMs
  for (const [how, keys] of [
    ["undo", `${PLACE_BARRACKS} u`],
    ["Undo building", DELETE_BARRACKS],
  ] as const) {
    const { state: gone } = placed(keys)
    assert.equal(gone.planned.length, 0, `${how} did not remove it`)
    const animation = new BuildAnimation()
    animation.frame(quiet(one), 0) // already planned when the screen first drew: not animating
    const first = animation.frame(quiet(gone), 1_000)
    assert.deepEqual(first.removing, [{ ...placement, elapsedMs: 0 }], `${how}: no sparks`)
    assert.equal(first.busyUntil, 1_000 + glow)
    assert.deepEqual(animation.frame(quiet(gone), 1_100).removing, [{ ...placement, elapsedMs: 100 }])
    const done = animation.frame(quiet(gone), 1_000 + glow)
    assert.equal(done.removing, undefined, `${how}: the sparks outlived the glow`)
    assert.ok(settled(done), `${how}: full-rate frames outlived the sparks`)
  }
  // Drawn: sparks around the empty footprint, and nothing at all once they settle — the still frame.
  const { state: gone } = placed(`${PLACE_BARRACKS} u`)
  const removing = (elapsedMs: number): RemovalClock[] => [{ ...placement, elapsedMs }]
  let sparks = 0
  for (let t = 0; t < glow; t += 10) sparks += sparkCells(compose(run, gone, { removing: removing(t) }))
  assert.ok(sparks > 0, "no spark was ever drawn for a removal")
  assert.equal(frameToText(compose(run, gone, { removing: removing(glow) })), frameToText(compose(run, gone)))
  // The same recipe and timing as a placement's sparks — "Particles" and "Glow time" — from the moment
  // it went, with a scatter of its own.
  const footprint = FIXTURE_REGISTRY.get(BARRACKS).footprint
  const schedule = removalSchedule(placement, footprint, false)
  assert.deepEqual(
    schedule.effects.map((effect) => [effect.recipe, effect.band, effect.startMs, effect.durationMs]),
    [["fx.sparks.burst", "effects", 0, glow]],
  )
  assert.equal(schedule.settlesAtMs, glow)
  const placing = placementSchedule(placement, footprint, false).effects.find((e) => e.recipe === "fx.sparks.burst")
  assert.equal(schedule.effects[0]?.params?.count, placing?.params?.count)
  assert.notEqual(schedule.effects[0]?.params?.key, placing?.params?.key)
})

test("removal sparks under reduced motion are a still mark", () => {
  const { run, state: one } = placed()
  const placement = lastPlacement(one)
  const { state: gone } = placed(`${PLACE_BARRACKS} u`)
  // Reduced motion: the burst's own still form, the same at every instant of the glow.
  const glow = placementTiming(true).glowMs
  const at = (elapsedMs: number): string =>
    frameToText(compose(run, gone, { removing: [{ ...placement, elapsedMs }], reducedMotion: true }))
  assert.equal(at(0), at(glow - 1))
  assert.notEqual(at(0), frameToText(compose(run, gone)), "no mark at all under reduced motion")
})

// --- Presentation only ---------------------------------------------------------------------------

test("the build actions are identical with the placement effects played or reduced, the removal's sparks included", () => {
  // Reduced motion on — the player's own setting, the fourth in Settings — then the same Barracks placed
  // and undone.
  const reduced = placed("n Enter Enter Esc o Down*3 Right Esc Esc build:1 Space")
  const plain = placed()
  assert.equal(reduced.state.settings.reducedMotion, true)
  assert.deepEqual(reduced.state.planned, plain.state.planned)
  assert.equal(reduced.state.cursor.x, plain.state.cursor.x)
  assert.equal(reduced.state.cursor.y, plain.state.cursor.y)
  const reducedUndone = placed("n Enter Enter Esc o Down*3 Right Esc Esc build:1 Space u")
  const plainUndone = placed(`${PLACE_BARRACKS} u`)
  assert.deepEqual(reducedUndone.state.planned, plainUndone.state.planned)
})

test("every colour depth draws the same glyphs and styles mid-animation; only the resolution differs", () => {
  const { run, state } = placed()
  const placement = lastPlacement(state)
  for (const t of [0, 200, 460, 600]) {
    const frames = COLOR_DEPTHS.map((colors) =>
      compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs: t }] }, colors),
    )
    for (const frame of frames.slice(1)) assert.deepEqual(frame, frames[0])
  }
})

test("keyboard and mouse placements animate identically", () => {
  const keyboard = placed("n Enter build:1 Enter")
  // The mouse clicks the tile the keyboard placed on: arming put the cursor there, so one click on it is the second
  // click that places. (Another would select the building just placed, where the cursor stays, and open its popup.)
  const cursor = placed(ARMED).state.cursor
  const mouse = placed(`n Enter build:1 click:${cursor.x},${cursor.y}`)
  assert.deepEqual(mouse.state.planned, keyboard.state.planned)
  const ordinal = lastPlacement(keyboard.state).ordinal
  for (const t of [0, 250, 500]) {
    const placing = [{ ordinal, elapsedMs: t }]
    // Where the cursor goes on to afterwards — and the next ghost with it — is how each got there, not what was
    // built: both drawn with the keyboard's.
    // The notice, which may sit beside the cursor, is left out: it says how each got there.
    const a = compose(keyboard.run, quiet(keyboard.state), { placing })
    const b = compose(mouse.run, quiet({ ...mouse.state, cursor: keyboard.state.cursor }), { placing })
    // The building and three tiles around it, wherever each view has them: the clicks may have
    // moved the camera.
    const anchor = lastPlacement(keyboard.state).anchor
    for (let dy = -3; dy <= 5; dy += 1) {
      for (let dx = -3; dx <= 6; dx += 1) {
        const tile = { x: anchor.x + dx, y: anchor.y + dy }
        const inView = (s: BuildState): boolean => {
          const r = visibleRange(s.camera, s.viewport)
          return tile.x >= r.firstX && tile.x <= r.lastX && tile.y >= r.firstY && tile.y <= r.lastY
        }
        if (!inView(keyboard.state) || !inView(mouse.state)) continue
        const ca = cellForTile(keyboard.run.layout, keyboard.state.camera, tile)
        const cb = cellForTile(mouse.run.layout, mouse.state.camera, tile)
        assert.deepEqual(cellAt(b, cb.x, cb.y), cellAt(a, ca.x, ca.y), `tile ${tile.x},${tile.y} at ${t} ms`)
      }
    }
  }
})

// --- The light, resolved per tier ----------------------------------------------------------------

test("a tint is a real blend at 256 colours and truecolor, and nothing in monochrome", () => {
  const half = { role: "fx.flash" as const, amount: 0.5 }
  const own = rgbFor("player.a", "truecolor", "dark")
  const flash = rgbFor("fx.flash", "truecolor", "dark")
  const blended = rgbFor("player.a", "truecolor", "dark", 0, half)
  for (let i = 0; i < 3; i += 1) assert.equal(blended[i], Math.round(((own[i] ?? 0) + (flash[i] ?? 0)) / 2))
  assert.deepEqual(sgrFor("player.a", "truecolor", "dark", 0, half), [38, 2, ...blended])
  assert.notDeepEqual(sgrFor("player.a", "color256", "dark", 0, half), sgrFor("player.a", "color256", "dark"))
  assert.deepEqual(sgrFor("player.a", "monochrome", "dark", 0, half), [])
  // A zero tint is no tint at all.
  assert.deepEqual(sgrFor("player.a", "truecolor", "dark", 0, { role: "fx.flash", amount: 0 }), sgrFor("player.a", "truecolor", "dark"))
  // The light theme's strongest ink is dark, so "light" there pulls toward it rather than toward white.
  const lightOwn = rgbFor("player.a", "truecolor", "light")
  const lightLit = rgbFor("player.a", "truecolor", "light", 0, { role: "fx.flash", amount: 1 })
  assert.ok(lightLit[0] < lightOwn[0])
})

test("the browser page's canvas paints the light the terminal shows", () => {
  const { run, state } = placed()
  const placement = lastPlacement(state)
  const frame = compose(run, state, { placing: [{ ordinal: placement.ordinal, elapsedMs: FLAGS.placeFramesMs }] })
  const corner = footprintCells(run, state, BARRACKS, placement.anchor)[0]
  assert.ok(corner !== undefined)
  const op = paintOps(frame, "truecolor", "dark").find((o) => o.x === corner.x && o.y === corner.y)
  assert.ok(op !== undefined)
  const [r, g, b] = rgbFor("player.a", "truecolor", "dark", 0, { role: "fx.flash", amount: 1 })
  assert.equal(op.foreground, `rgb(${r},${g},${b})`)
})

// --- Frame budget ----------------------------------------------------------------------------------

test("with three buildings going up at once, the Build Phase still draws well inside a frame", () => {
  // Three buildings going up at once, their light and sparks, at the largest view, through the truecolor encoder: the live loop's whole
  // per-frame cost. (The many sparks and the rainbow this once measured were settled away, 2026-09-30.) The
  // live loop asks for a frame every 16 ms; the budget asserted is that p95 stays under it, and the
  // measurement is what the report records.
  const run = runBuildPlaytest({ ...testBasePlaytest(), scenes: false, steps: parseKeyScript(`${PLACE_BARRACKS} Right*3 build:2 Space Right*3 build:3 Space`), columns: 104, rows: 32 })
  const state = run.frames[run.frames.length - 1]!.state
  assert.equal(state.planned.length, 3)
  // No raid is foreseen in a Skirmish; a trail still costs its share where one is drawn (an empty one here).
  const raid = foresee(run.context, state)
  const total = placementTiming(false).totalMs
  const samples: number[] = []
  for (let frame = 0; frame < 200; frame += 1) {
    const t = (frame * 5) % total
    const placing = state.planned.map((p, index) => ({ ordinal: p.ordinal, elapsedMs: (t + index * 120) % total }))
    // The trail a little further on each frame, through its steps and its copies' looks.
    const raidTrail = { elapsedMs: frame * 37 }
    const start = performance.now()
    frameToAnsi(composeBuildFrame({ context: run.context, state, layout: run.layout, placing, raid, raidTrail }, "truecolor"), "truecolor")
    samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  const p95 = samples[Math.floor(samples.length * 0.95)] ?? 0
  assert.ok(p95 < 16, `p95 ${p95.toFixed(2)} ms is over the live loop's 16 ms frame`)
  console.log(`# build frame with placement juice and the trail moving: p50 ${samples[100]?.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms`)
})
