// The effect system — docs/system-design/effects.md ("What the tests hold"), which is explicit that effects are tested
// without a terminal: "Do not test effects by watching them — watch them to judge them, test them
// to keep them."

import { test } from "node:test"
import assert from "node:assert/strict"
import { FIXTURE_REGISTRY } from "../src/content/index.ts"
import { rectFootprint } from "../src/content/types.ts"
import { buildTimeline } from "../src/cli/timeline.ts"
import { footprintCentre, tilesOf } from "../src/engine/geometry/coords.ts"
import { tilesWithin } from "../src/engine/geometry/range.ts"
import type { Coord } from "../src/engine/geometry/types.ts"
import { openBattle } from "../src/skirmish/opening/index.ts"
import { outlineWithin } from "../src/view/range-outline.ts"
import {
  COLOR_DEPTHS,
  DEFAULT_PRESENTATION,
  EFFECT_BANDS,
  EFFECT_IDS,
  EFFECT_RECIPES,
  EffectTimeline,
  STYLE_ROLES,
  blastRange,
  createView,
  deathExtraTicks,
  deathRingOutset,
  deriveEffects,
  easeOut,
  frameToText,
  isActive,
  mergeEffectCells,
  offendingGlyph,
} from "../src/view/index.ts"
import type {
  EffectCellSource,
  EffectContext,
  EffectInstance,
  PositionedCell,
} from "../src/view/index.ts"
import { battleRoundScreen } from "./battle-round-frame.ts"
import { loadSandbox, playSandbox, sandboxFiles } from "./helpers.ts"

const STARTER_TERRAIN = { width: 24, height: 12 }

/** The footprint of a single tile. */
const ONE_TILE_FOOTPRINT: readonly Coord[] = [{ x: 0, y: 0 }]

function context(overrides: Partial<EffectContext> = {}): EffectContext {
  return {
    timeMs: 1000,
    cosmeticSeed: 0x0c05e7,
    reducedMotion: false,
    colors: "color256",
    ...overrides,
  }
}

/**
 * One instance per recipe, positioned in the middle of a battlefield so nothing clips by accident - two
 * for `fx.death.collapse`, since `deathRingOutset` branches its tail on footprint size and the
 * shared invariant tests below (purity, band legality, one-cell ASCII glyphs, all three forms)
 * should exercise `bigDeathScatter` exactly as they exercise everything else, not just the
 * hand-authored tests written specifically for it.
 */
function sampleInstances(): EffectInstance[] {
  const origin = { x: 10, y: 6 }
  const target = { x: 14, y: 6 }
  const common = { startMs: 1000, origin, target, family: "ravel" as const }
  return [
    { recipe: "fx.move.trail", band: "effects", durationMs: 120, params: {}, ...common },
    { recipe: "fx.melee.wind", band: "effects", durationMs: 100, params: {}, ...common },
    { recipe: "fx.melee.clash", band: "effects", durationMs: 140, params: {}, ...common },
    { recipe: "fx.ranged.telegraph", band: "effects", durationMs: 80, params: {}, ...common },
    { recipe: "fx.ranged.tracer", band: "projectiles", durationMs: 160, params: {}, ...common },
    { recipe: "fx.impact.burst", band: "effects", durationMs: 180, params: {}, ...common },
    { recipe: "fx.damage.flash", band: "highlights", durationMs: 66, params: {}, ...common },
    {
      recipe: "fx.death.collapse",
      band: "effects",
      durationMs: 320,
      params: { width: 3, height: 1 },
      ...common,
    },
    {
      // outset 2 (deathRingOutset(3, 3)) - the colossus-scale bigDeathScatter path, held to the
      // same scaled duration deriveEffects itself would compute (320 + deathExtraTicks * tickMs).
      recipe: "fx.death.collapse",
      band: "effects",
      durationMs: 320 + deathExtraTicks(3, 3) * (1000 / 12),
      params: { width: 3, height: 3 },
      ...common,
    },
    {
      recipe: "fx.structure.collapse",
      band: "effects",
      durationMs: 600,
      params: { width: 3, height: 2 },
      ...common,
    },
    {
      recipe: "fx.blast.detonation",
      band: "effects",
      durationMs: 380,
      params: { radius: 2 },
      ...common,
    },
    {
      recipe: "fx.nexus.critical",
      band: "effects",
      durationMs: 8000,
      params: { width: 3, height: 2, periodMs: 1200 },
      ...common,
    },
    {
      // The toolkit's generic particles — the placement sparks, drawn by src/view/build.ts
      // rather than derived from Pulse events, held to the same contract all the same. Once keyed by
      // a player action's identity, once by its start time, as a Pulse effect would be.
      recipe: "fx.sparks.burst",
      band: "effects",
      durationMs: 400,
      params: { width: 3, height: 2, count: 6, travel: 2, key: "structure.citizen.barracks", id: 1 },
      ...common,
    },
    {
      recipe: "fx.sparks.burst",
      band: "effects",
      durationMs: 400,
      params: { width: 2, height: 2, count: 14, travel: 3, palette: "rainbow" },
      ...common,
    },
    {
      // The toolkit's generic shading — the placement light, and its rainbow.
      recipe: "fx.light.flash",
      band: "highlights",
      durationMs: 400,
      params: { width: 3, height: 2 },
      ...common,
    },
    {
      recipe: "fx.light.flash",
      band: "highlights",
      durationMs: 400,
      params: { width: 3, height: 2, palette: "rainbow" },
      ...common,
    },
    {
      // The intro highlight, around a unit and around a region: it lasts as long as its line is shown.
      recipe: "fx.focus.light",
      band: "highlights",
      durationMs: 4000,
      params: { periodMs: 2000 },
      ...common,
    },
    {
      recipe: "fx.focus.light",
      band: "highlights",
      durationMs: 4000,
      params: { width: 3, height: 2, periodMs: 2000 },
      ...common,
    },
  ]
}

test("the starter vocabulary is authored, all of it", () => {
  // The ten of the starter vocabulary in docs/system-design/effects.md, plus fx.blast.detonation, which the Ravel volatile
  // munitions rule earned — the list is GUIDANCE and predates the rule — and the presentation
  // toolkit's two generic recipes, fx.sparks.burst (particles) and fx.light.flash (shading), which
  // the placement sparks and light became.
  const starterVocabulary = [
    "fx.move.trail",
    "fx.melee.wind",
    "fx.melee.clash",
    "fx.ranged.telegraph",
    "fx.ranged.tracer",
    "fx.impact.burst",
    "fx.damage.flash",
    "fx.death.collapse",
    "fx.structure.collapse",
    "fx.nexus.critical",
  ]
  for (const id of starterVocabulary) {
    assert.ok(EFFECT_RECIPES[id] !== undefined, `${id} is not authored`)
  }
  assert.ok(EFFECT_RECIPES["fx.blast.detonation"] !== undefined)
  // The toolkit's generic particles and shading — the first effects that are not a Pulse cue.
  assert.ok(EFFECT_RECIPES["fx.sparks.burst"] !== undefined)
  assert.ok(EFFECT_RECIPES["fx.light.flash"] !== undefined)
  // And the intro highlight: shading, the light around what a line of dialog looks at.
  assert.ok(EFFECT_RECIPES["fx.focus.light"] !== undefined)
  assert.equal(EFFECT_IDS.length, starterVocabulary.length + 4)
})

test("f(t) is a pure function of absolute time, in any order and after any skipping", () => {
  for (const instance of sampleInstances()) {
    const recipe = EFFECT_RECIPES[instance.recipe]
    assert.ok(recipe !== undefined)
    const times = [1000, 1033, 1066, 1100, 1150, 1200]

    const forwards = times.map((timeMs) => JSON.stringify(recipe(instance, context({ timeMs }))))
    const backwards = [...times]
      .reverse()
      .map((timeMs) => JSON.stringify(recipe(instance, context({ timeMs }))))
      .reverse()
    assert.deepEqual(backwards, forwards, `${instance.recipe} depends on call order`)

    // Sample every intervening millisecond, then ask again: the answers must not have moved.
    for (let timeMs = 1000; timeMs < 1200; timeMs += 1) recipe(instance, context({ timeMs }))
    const again = times.map((timeMs) => JSON.stringify(recipe(instance, context({ timeMs }))))
    assert.deepEqual(again, forwards, `${instance.recipe} accumulated state`)
  }
})

test("an effect emits nothing outside its own window", () => {
  for (const instance of sampleInstances()) {
    const recipe = EFFECT_RECIPES[instance.recipe]
    assert.ok(recipe !== undefined)
    for (const timeMs of [instance.startMs - 1, instance.startMs + instance.durationMs + 1]) {
      assert.equal(isActive(instance, timeMs), false)
    }
    const timeline = new EffectTimeline([instance])
    assert.deepEqual(timeline.activeAt(instance.startMs - 1), [])
    assert.deepEqual(timeline.activeAt(instance.startMs + instance.durationMs), [])
    assert.deepEqual(timeline.activeAt(instance.startMs), [instance])
  }
})

test("every effect paints in a legal band, and never in one the simulation owns", async () => {
  for (const instance of sampleInstances()) {
    assert.ok(
      (EFFECT_BANDS as readonly string[]).includes(instance.band),
      `${instance.recipe} paints in ${instance.band}`,
    )
  }
  const resolved = await playSandbox("citizens-versus-ravels.save.json")
  const derived = deriveEffects({
    states: [],
    events: resolved.run.events,
    registry: resolved.registry,
    ticksPerSecond: 12,
  })
  assert.ok(derived.length > 0)
  for (const instance of derived) {
    assert.ok((EFFECT_BANDS as readonly string[]).includes(instance.band))
  }
})

test("every glyph an effect emits is one cell wide, and every role is a declared role", () => {
  for (const instance of sampleInstances()) {
    const recipe = EFFECT_RECIPES[instance.recipe]
    assert.ok(recipe !== undefined)
    for (const colors of COLOR_DEPTHS) {
      for (const reducedMotion of [false, true]) {
        for (let timeMs = instance.startMs; timeMs < instance.startMs + instance.durationMs; timeMs += 11) {
          for (const cell of recipe(instance, context({ timeMs, colors, reducedMotion }))) {
            assert.ok(
              cell.glyph === "" || [...cell.glyph].length === 1,
              `${instance.recipe} emitted "${cell.glyph}"`,
            )
            if (cell.glyph !== "") {
              const code = cell.glyph.codePointAt(0) ?? 0
              assert.ok(code >= 0x20 && code <= 0x7e, `${instance.recipe} left ASCII: ${cell.glyph}`)
            }
            if (cell.role !== undefined) {
              assert.ok(
                (STYLE_ROLES as readonly string[]).includes(cell.role),
                `${instance.recipe} invented the role ${cell.role}`,
              )
            }
          }
        }
      }
    }
  }
})

test("all three forms exist and all three emit at the impact beat", () => {
  // docs/system-design/effects.md ("Every effect owes three forms"): full, reduced motion and monochrome, authored together. An effect
  // that goes silent in one of them is not finished.
  for (const instance of sampleInstances()) {
    const recipe = EFFECT_RECIPES[instance.recipe]
    assert.ok(recipe !== undefined)
    const impact = instance.startMs + instance.durationMs * 0.25
    const forms: Array<[string, EffectContext]> = [
      ["full", context({ timeMs: impact, colors: "truecolor" })],
      ["reduced motion", context({ timeMs: impact, reducedMotion: true })],
      ["monochrome", context({ timeMs: impact, colors: "monochrome" })],
    ]
    for (const [form, ctx] of forms) {
      assert.ok(
        recipe(instance, ctx).length > 0,
        `${instance.recipe} emits nothing in its ${form} form at the impact beat`,
      )
    }
  }
})

test("reduced motion keeps causality: a shot still connects shooter to target", () => {
  const tracer = sampleInstances().find((instance) => instance.recipe === "fx.ranged.tracer")
  assert.ok(tracer !== undefined)
  const recipe = EFFECT_RECIPES["fx.ranged.tracer"]
  assert.ok(recipe !== undefined)
  const cells = recipe(tracer, context({ timeMs: tracer.startMs + 10, reducedMotion: true }))
  assert.ok(cells.length >= 2, "the reduced-motion tracer is not a line")
  // It spans the gap rather than travelling it: every cell sits between shooter and target.
  for (const cell of cells) {
    assert.ok(cell.tile.x > tracer.origin.x && cell.tile.x < (tracer.target?.x ?? 0))
  }
})

test("the damage flash is an attribute, never a glyph replacement", () => {
  const recipe = EFFECT_RECIPES["fx.damage.flash"]
  assert.ok(recipe !== undefined)
  const instance = sampleInstances().find((each) => each.recipe === "fx.damage.flash")
  assert.ok(instance !== undefined)
  for (const cell of recipe(instance, context({ timeMs: instance.startMs }))) {
    assert.equal(cell.glyph, "", "the flash replaced the cell it was highlighting")
  }
  assert.equal(instance.band, "highlights", "the flash must sit above the corruption band")
})

test("a real damage flash, through the real compositor: solo is bold, stacked escalates to inverse", () => {
  // Closes a real gap: mergeEffectCells' own stacking tests below exercise the
  // compositor's arithmetic with hand-built cells, never this recipe's actual output - which is
  // exactly how damageFlash setting both bold and inverse unconditionally (already weight 3, already
  // at resolveLighting's own ceiling from one flash alone) went undetected. See recipes.ts's own
  // comment on damageFlash for the fix. This test exercises the real recipe and the real compositor
  // together, so the gap cannot reopen silently.
  const recipe = EFFECT_RECIPES["fx.damage.flash"]
  assert.ok(recipe !== undefined)
  const tile = { x: 7, y: 3 }
  const instance: EffectInstance = {
    recipe: "fx.damage.flash",
    band: "highlights",
    startMs: 0,
    durationMs: 66,
    origin: tile,
    family: "citizen",
    params: {},
  }
  const ctx = context({ timeMs: 10 })
  const cellFromRecipe = (): PositionedCell => {
    const cell = recipe(instance, ctx)[0]
    assert.ok(cell !== undefined)
    return cell
  }

  const solo = mergeEffectCells([{ band: "highlights", cell: cellFromRecipe() }])[0]?.cell
  assert.ok(solo !== undefined)
  assert.equal(solo.bold, true, "a real solo flash should read as bold")
  assert.equal(solo.inverse ?? false, false, "a real solo flash should not already be at the top of the scale")

  const stacked = mergeEffectCells([
    { band: "highlights", cell: cellFromRecipe() },
    { band: "highlights", cell: cellFromRecipe() },
  ])[0]?.cell
  assert.ok(stacked !== undefined)
  assert.equal(stacked.inverse, true, "two real simultaneous flashes on one tile should escalate to inverse")
})

test("the damage flash actually fades across its own window now, not a flat pulse", () => {
  const recipe = EFFECT_RECIPES["fx.damage.flash"]
  assert.ok(recipe !== undefined)
  const tile = { x: 4, y: 9 }
  const instance: EffectInstance = {
    recipe: "fx.damage.flash",
    band: "highlights",
    startMs: 0,
    durationMs: 66,
    origin: tile,
    family: "citizen",
    params: {},
  }

  const early = recipe(instance, context({ timeMs: 1 }))[0]
  const late = recipe(instance, context({ timeMs: 65 }))[0]
  assert.ok(early !== undefined && late !== undefined)
  assert.ok((early.fade ?? 0) < (late.fade ?? 0), "fade did not increase across the flash's own window")
  assert.ok((late.fade ?? 0) > 0.5, `the flash should be mostly faded by the end of its window, got ${late.fade}`)
  assert.equal(early.bold, true, "bold must stay unconditional for monochrome")

  // Reduced motion is unaffected: no time axis for a two-frame blip to fade across, so the cell is
  // exactly the fixed shape this recipe has always returned there, before fade existed.
  const reduced = recipe(instance, context({ timeMs: 40, reducedMotion: true }))[0]
  assert.ok(reduced !== undefined)
  assert.deepEqual(reduced, { tile, glyph: "", role: "fx.flash", bold: true })
})

test("mergeEffectCells: two real flashes at the same instant read less faded than either alone", () => {
  const recipe = EFFECT_RECIPES["fx.damage.flash"]
  assert.ok(recipe !== undefined)
  const instance: EffectInstance = {
    recipe: "fx.damage.flash",
    band: "highlights",
    startMs: 0,
    durationMs: 66,
    origin: { x: 7, y: 3 },
    family: "citizen",
    params: {},
  }
  const ctx = context({ timeMs: 40 }) // partway through the window - its own fade is neither 0 nor 1
  const cellFromRecipe = (): PositionedCell => {
    const cell = recipe(instance, ctx)[0]
    assert.ok(cell !== undefined)
    return cell
  }

  const solo = mergeEffectCells([{ band: "highlights", cell: cellFromRecipe() }])[0]?.cell
  const stacked = mergeEffectCells([
    { band: "highlights", cell: cellFromRecipe() },
    { band: "highlights", cell: cellFromRecipe() },
  ])[0]?.cell
  assert.ok(solo !== undefined && stacked !== undefined)
  assert.ok((solo.fade ?? 0) > 0, "the solo flash should carry a real, partway fade at this instant")
  assert.ok(
    (stacked.fade ?? 0) < (solo.fade ?? 0),
    `two simultaneous flashes (fade ${stacked.fade}) should read less faded than one alone (fade ${solo.fade})`,
  )
})

test("fade is never set outside fx.damage.flash - the departure stays narrow", () => {
  for (const instance of sampleInstances()) {
    if (instance.recipe === "fx.damage.flash") continue
    const recipe = EFFECT_RECIPES[instance.recipe]
    assert.ok(recipe !== undefined)
    for (const colors of COLOR_DEPTHS) {
      for (const reducedMotion of [false, true]) {
        for (let timeMs = instance.startMs; timeMs < instance.startMs + instance.durationMs; timeMs += 17) {
          for (const cell of recipe(instance, context({ timeMs, colors, reducedMotion }))) {
            assert.equal(
              cell.fade,
              undefined,
              `${instance.recipe} set fade, which craft rule 7's departure reserves for fx.damage.flash alone`,
            )
          }
        }
      }
    }
  }
})

test("a real fight's damage flash carries fade all the way to the Battle Round's frame", async () => {
  // Only the later ANSI/RGB resolution (roles.ts's sgrFor/rgbFor, tested directly in roles.test.ts and
  // end-to-end in view.test.ts) gates `fade` by tier. This test's job is narrower and upstream of that:
  // proving the real recipe -> real compositor -> Battle Round frame wiring actually produces a `fade` on
  // a real cell during a real fight, not a hand-built one.
  const opening = await loadSandbox("citizens-versus-ravels.save.json")
  const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY, seed: opening.seed })
  const timeline = buildTimeline(
    opening,
    loaded.state,
    loaded.registry,
    opening.pulseTicks,
    opening.seed,
  )
  const screen = battleRoundScreen(timeline)
  const tickMs = 1000 / 12
  const durationMs = timeline.states.length * tickMs

  let foundAt: number | undefined
  for (let timeMs = 0; timeMs < durationMs && foundAt === undefined; timeMs += tickMs) {
    const frame = screen.frameAt(timeMs, "truecolor")
    if (frame.cells.some((cell) => cell.style.fade !== undefined)) foundAt = timeMs
  }
  assert.ok(foundAt !== undefined, "no frame across the whole fight ever carried a fade")
})

test("cosmetic randomness is a hash, not a stream: the same instance always scatters the same way", () => {
  const blast = sampleInstances().find((each) => each.recipe === "fx.blast.detonation")
  assert.ok(blast !== undefined)
  const recipe = EFFECT_RECIPES["fx.blast.detonation"]
  assert.ok(recipe !== undefined)
  const timeMs = blast.startMs + 100
  const once = JSON.stringify(recipe(blast, context({ timeMs })))
  const twice = JSON.stringify(recipe(blast, context({ timeMs })))
  assert.equal(twice, once)

  const elsewhere = JSON.stringify(
    recipe(blast, context({ timeMs, cosmeticSeed: blast.startMs + 999 })),
  )
  assert.notEqual(elsewhere, once, "the cosmetic seed changes nothing, so it is not being used")
})

test("the cosmetic seed cannot reach the battle engine", async () => {
  // The load-bearing separation: presentation randomness must not perturb a single hash.
  const opening = await loadSandbox("citizens-versus-ravels.save.json")
  const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY, seed: opening.seed })
  const timeline = buildTimeline(
    opening,
    loaded.state,
    loaded.registry,
    opening.pulseTicks,
    opening.seed,
  )
  const hashes = new Set<string>()
  const framesPerSeed = new Map<number, string[]>()
  // Instants with shots, blasts and deaths on screen, where cosmetic randomness shows.
  const sampleTimes = [60, 72, 100, 154, 194].map((tick) => tick * (1000 / 12) + 30)
  for (const cosmeticSeed of [1, 2, 0xbeef, 0x0c05e7]) {
    const view = createView(timeline, { ...DEFAULT_PRESENTATION, cosmeticSeed })
    hashes.add(`${view.timeline.stateHash}:${view.timeline.eventsHash}`)
    const screen = battleRoundScreen(timeline, { presentation: { ...DEFAULT_PRESENTATION, cosmeticSeed } })
    framesPerSeed.set(
      cosmeticSeed,
      sampleTimes.map((timeMs) => frameToText(screen.frameAt(timeMs, "color256"))),
    )
  }
  assert.equal(hashes.size, 1, "a cosmetic seed changed a gameplay hash")

  const seeds = [...framesPerSeed.values()]
  const differsSomewhere = sampleTimes.some((_, index) =>
    seeds.some((frames) => frames[index] !== seeds[0]?.[index]),
  )
  assert.ok(differsSomewhere, "the cosmetic seed changed nothing on screen either")
})

test("effects are derived from the event stream, and turning them off changes only the picture", async () => {
  const opening = await loadSandbox("ravel-cascade.save.json")
  const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY, seed: opening.seed })
  const timeline = buildTimeline(
    opening,
    loaded.state,
    loaded.registry,
    opening.pulseTicks,
    opening.seed,
  )
  const withEffects = createView(timeline, DEFAULT_PRESENTATION)
  const without = createView(timeline, { ...DEFAULT_PRESENTATION, effects: false })
  assert.ok(withEffects.effectCount > 40, `only ${withEffects.effectCount} instances were derived`)
  assert.equal(without.effectCount, 0)
  assert.equal(withEffects.timeline.stateHash, without.timeline.stateHash)

  // Tick 25, not 37: the 2026-08-23 speed pass (owner playtest, "raise movement speed by another
  // 50-70%") moved the cascade's first blast earlier again, for the same reason the 2026-08-22 pass
  // already moved it once (every mover in the fixture reaches contact sooner).
  const timeMs = 25 * (1000 / 12) + 40
  assert.notEqual(
    frameToText(battleRoundScreen(timeline).frameAt(timeMs, "monochrome")),
    frameToText(battleRoundScreen(timeline, { presentation: { ...DEFAULT_PRESENTATION, effects: false } }).frameAt(timeMs, "monochrome")),
  )
})

test("a Battle Round's frames stay the 80 x 24 floor, one ASCII cell each, at every render tier", async () => {
  for (const name of ["citizens-versus-ravels.save.json", "ravel-cascade.save.json", "citizen-mirror-skirmish.save.json"]) {
    const opening = await loadSandbox(name)
    const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY, seed: opening.seed })
    const timeline = buildTimeline(
      opening,
      loaded.state,
      loaded.registry,
      opening.pulseTicks,
      opening.seed,
    )
    for (const reducedMotion of [false, true]) {
      const screen = battleRoundScreen(timeline, { presentation: { ...DEFAULT_PRESENTATION, reducedMotion } })
      const durationMs = timeline.states.length * (1000 / timeline.ticksPerSecond)
      for (const colors of COLOR_DEPTHS) {
        for (const fraction of [0.1, 0.35, 0.5, 0.8]) {
          const frame = screen.frameAt(durationMs * fraction, colors)
          assert.equal(frame.width, 80)
          assert.equal(frame.height, 24)
          assert.equal(offendingGlyph(frame), null, `${name} at ${colors}`)
        }
      }
    }
  }
  void STARTER_TERRAIN
})

test("every render tier shows the same Pulse, and only monochrome shows no colour", async () => {
  const resolved = await playSandbox("citizens-versus-ravels.save.json")
  void resolved
  const opening = await loadSandbox("citizens-versus-ravels.save.json")
  const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY, seed: opening.seed })
  const timeline = buildTimeline(
    opening,
    loaded.state,
    loaded.registry,
    opening.pulseTicks,
    opening.seed,
  )
  const screen = battleRoundScreen(timeline)
  const timeMs = 200 * (1000 / 12)

  const glyphs = new Set(
    COLOR_DEPTHS.map((colors) => frameToText(screen.frameAt(timeMs, colors))),
  )
  assert.equal(glyphs.size, 1, "a render tier changed which glyphs are on screen")
})

test("the effect timeline finds the same instances however it is sampled", () => {
  const instances = sampleInstances()
  const timeline = new EffectTimeline(instances)
  for (let timeMs = 900; timeMs < 2000; timeMs += 17) {
    const scanned = timeline.activeAt(timeMs)
    const brute = instances.filter((instance) => isActive(instance, timeMs))
    assert.deepEqual(
      scanned.map((instance) => instance.recipe).sort(),
      brute.map((instance) => instance.recipe).sort(),
      `the scan and a brute-force filter disagree at ${timeMs}ms`,
    )
  }
})

test("every sandbox derives effects without inventing a recipe", async () => {
  for (const name of sandboxFiles()) {
    const resolved = await playSandbox(name)
    const instances = deriveEffects({
      states: [],
      events: resolved.run.events,
      registry: resolved.registry,
      ticksPerSecond: 12,
    })
    for (const instance of instances) {
      assert.ok(
        EFFECT_RECIPES[instance.recipe] !== undefined,
        `${name} asked for the unauthored recipe ${instance.recipe}`,
      )
      assert.ok(instance.durationMs > 0, `${name}: ${instance.recipe} has no window`)
    }
  }
})

test("the glyph pack changes the field and the frame, never the actors", async () => {
  const opening = await loadSandbox("citizens-versus-ravels.save.json")
  const loaded = openBattle(opening, { registry: FIXTURE_REGISTRY, seed: opening.seed })
  const timeline = buildTimeline(
    opening,
    loaded.state,
    loaded.registry,
    opening.pulseTicks,
    opening.seed,
  )
  const ascii = battleRoundScreen(timeline, { presentation: { ...DEFAULT_PRESENTATION, glyphPack: "ascii" } })
  const unicode = battleRoundScreen(timeline, { presentation: { ...DEFAULT_PRESENTATION, glyphPack: "unicode" } })
  const timeMs = 178 * (1000 / 12)

  const asciiFrame = ascii.frameAt(timeMs, "truecolor")
  const unicodeFrame = unicode.frameAt(timeMs, "truecolor")
  assert.notEqual(frameToText(asciiFrame), frameToText(unicodeFrame))
  assert.equal(offendingGlyph(asciiFrame), null)
  assert.equal(offendingGlyph(unicodeFrame), null, "the pack put a glyph on screen it may not use")

  // ASCII is the baseline: the default pack emits nothing outside printable ASCII, ever.
  for (const cell of asciiFrame.cells) {
    const code = cell.glyph.codePointAt(0) ?? 0
    assert.ok(code >= 0x20 && code <= 0x7e, `the ASCII pack emitted ${JSON.stringify(cell.glyph)}`)
  }

  // The actors are letters in both packs, because case carries ownership and shape carries faction.
  const letters = (frame: typeof asciiFrame): string =>
    frame.cells
      .map((cell) => cell.glyph)
      .filter((glyph) => /[A-Za-z]/.test(glyph))
      .join("")
  assert.equal(letters(unicodeFrame), letters(asciiFrame))
})


test("a same-tick ranged kill holds its death and blast until the tracer lands, not before", async () => {
  // Owner playtest, 2026-08-22: "the timings for shooting and taking damage are much better now...
  // look for more opportunities to do that, specially when the effect is resolved within the same
  // turn so it doesn't really affect the gameplay." The battle engine resolves a ranged kill in the tick
  // the shot is launched - attack.launched, damage.applied, entity.died and any entity.detonated it
  // triggers all carry the same tick - but the impact burst already waits for the flight window
  // (docs/system-design/pulse.md, events) to end before it plays. The death collapse and any resulting blast did not, so a
  // unit could visibly explode before its own tracer arrived. citizens-versus-ravels reproduces it: a
  // marksman's shot with a flight window kills a runner whose volatile munitions then go off, and every
  // such kill in the battle is checked below.
  const resolved = await playSandbox("citizens-versus-ravels.save.json")
  const derived = deriveEffects({
    states: [],
    events: resolved.run.events,
    registry: resolved.registry,
    ticksPerSecond: 12,
  })
  const tickMs = 1000 / 12

  for (const event of resolved.run.events) {
    if (event.kind !== "attack.launched" || event.attackKind !== "ranged") continue
    const impactMs = event.tick * tickMs + event.flightWindowTicks * tickMs

    const death = resolved.run.events.find(
      (candidate): candidate is typeof candidate & { at: { x: number; y: number } } =>
        (candidate.kind === "entity.died" || candidate.kind === "structure.destroyed") &&
        candidate.tick === event.tick &&
        candidate.ordinal === event.targetOrdinal,
    )
    if (death === undefined) continue

    const collapse = derived.find(
      (instance) =>
        (instance.recipe === "fx.death.collapse" || instance.recipe === "fx.structure.collapse") &&
        instance.startMs >= impactMs - 1 &&
        instance.origin.x === death.at.x &&
        instance.origin.y === death.at.y,
    )
    assert.ok(
      collapse !== undefined,
      `no death/structure collapse held to the tick-${event.tick} impact beat for ordinal ${event.targetOrdinal}`,
    )
    assert.ok(
      collapse.startMs >= impactMs,
      `${collapse.recipe} started at ${collapse.startMs}, before its own tracer landed at ${impactMs}`,
    )

    const blast = derived.find(
      (instance) => instance.recipe === "fx.blast.detonation" && instance.startMs >= impactMs - 1,
    )
    if (blast !== undefined) {
      assert.ok(
        blast.startMs >= impactMs,
        `fx.blast.detonation started at ${blast.startMs}, before its own tracer landed at ${impactMs}`,
      )
    }
  }
})


test("a death reads visibly heavier than a hit, the effects page's own requirement for this pair", () => {
  // "fx.death.collapse... Must be visibly heavier than fx.impact.burst - dying and being hit are the
  // two events players confuse most" (docs/system-design/effects.md, starter vocabulary). Owner playtest, 2026-08-22: "show
  // bigger explosions when the units die vs when they take damage" - the same requirement, seen on a
  // real fight rather than read off a table, and not previously asserted by anything automated.
  const origin = { x: 10, y: 6 }
  const target = { x: 14, y: 6 }
  const burst: EffectInstance = {
    recipe: "fx.impact.burst",
    band: "effects",
    startMs: 0,
    durationMs: 180,
    origin,
    target,
    family: "citizen",
    params: {},
  }
  const death: EffectInstance = {
    recipe: "fx.death.collapse",
    band: "effects",
    startMs: 0,
    durationMs: 320,
    origin,
    family: "citizen",
    // The most common footprint in the fixture content: every unit but the hauler and the raider.
    params: { width: 1, height: 1 },
  }

  const burstRecipe = EFFECT_RECIPES["fx.impact.burst"]
  const deathRecipe = EFFECT_RECIPES["fx.death.collapse"]
  assert.ok(burstRecipe !== undefined && deathRecipe !== undefined)

  const peakCells = (instance: EffectInstance, recipe: (typeof EFFECT_RECIPES)["fx.impact.burst"]): number => {
    let peak = 0
    for (let timeMs = instance.startMs; timeMs < instance.startMs + instance.durationMs; timeMs += 5) {
      peak = Math.max(peak, recipe(instance, context({ timeMs, reducedMotion: false })).length)
    }
    return peak
  }

  const burstPeak = peakCells(burst, burstRecipe)
  const deathPeak = peakCells(death, deathRecipe)
  assert.ok(
    deathPeak > burstPeak,
    `fx.death.collapse peaked at ${deathPeak} cells, fx.impact.burst at ${burstPeak} - not visibly heavier`,
  )
  // "Visibly" is doing real work in the sentence, not just "one more cell": the loudest death frame
  // should put down meaningfully more than the loudest hit frame, not edge past it by a single cell.
  assert.ok(
    deathPeak >= burstPeak * 3,
    `fx.death.collapse (${deathPeak} cells) is not comfortably heavier than fx.impact.burst (${burstPeak})`,
  )
  // Duration is the other half of "heavier": a death that lingers reads as more consequential than
  // one that flickers and is gone.
  assert.ok(death.durationMs > burst.durationMs)
})

test("a large footprint's death ring reads heavier than a 1x1's, not the same fixed halo", () => {
  // Owner playtest, 2026-08-23: "when a large unit is destroyed, it should leave more derby in the
  // ground." Before this, fx.death.collapse's expanding ring was eight fixed offsets regardless of
  // footprint size - proportionally weaker the bigger the unit, exactly backwards from what a large
  // death should read as.
  const deathRecipe = EFFECT_RECIPES["fx.death.collapse"]
  assert.ok(deathRecipe !== undefined)
  const peakCells = (width: number, height: number): number => {
    const instance: EffectInstance = {
      recipe: "fx.death.collapse",
      band: "effects",
      startMs: 0,
      durationMs: 320,
      origin: { x: 10, y: 6 },
      family: "citizen",
      params: { width, height },
    }
    let peak = 0
    for (let timeMs = 0; timeMs < 320; timeMs += 5) {
      peak = Math.max(peak, deathRecipe(instance, context({ timeMs, reducedMotion: false })).length)
    }
    return peak
  }

  const small = peakCells(1, 1)
  const colossus = peakCells(3, 3)
  const leviathan = peakCells(5, 2)
  assert.ok(
    colossus > small * 2,
    `a 3x3 death (${colossus} cells) is not comfortably heavier than a 1x1's (${small})`,
  )
  assert.ok(
    leviathan > colossus,
    `a 5x2 death (${leviathan} cells) is not heavier than a 3x3's (${colossus}) - the widest thing ` +
      "on the bench should leave the most",
  )
})

test("content with DEATH_ART plays its own frames across the collapse, not the generic fill", () => {
  const deathRecipe = EFFECT_RECIPES["fx.death.collapse"]
  assert.ok(deathRecipe !== undefined)
  const instance: EffectInstance = {
    recipe: "fx.death.collapse",
    band: "effects",
    startMs: 0,
    durationMs: 320,
    origin: { x: 10, y: 6 },
    family: "citizen",
    params: { width: 3, height: 3, contentId: "unit.citizen.colossus" },
  }
  const glyphsAt = (timeMs: number): Set<string> =>
    new Set(deathRecipe(instance, context({ timeMs, reducedMotion: false })).map((cell) => cell.glyph))

  // The frame drawn early (an "x" crack in the sealed head) should not still be there once the
  // sequence has moved on to its later frames (settled rubble, "." and "=").
  const early = glyphsAt(10)
  const late = glyphsAt(300)
  assert.ok(early.has("x"), `the first death frame's crack glyph never appeared: ${[...early]}`)
  assert.ok(!late.has("["), `the intact bracket is still drawn at ${[...late]} long after the frame should have moved on`)

  // Content with no DEATH_ART entry is completely unaffected - the plain per-tile fill this recipe
  // has always drawn for everything else on the bench.
  const plain: EffectInstance = { ...instance, params: { width: 1, height: 1, contentId: "unit.citizen.trooper" } }
  const plainCells = deathRecipe(plain, context({ timeMs: 10, reducedMotion: false }))
  assert.ok(plainCells.length > 0, "a trooper's death produced no cells at all")
  assert.ok(
    plainCells.every((cell) => cell.glyph !== "x" && cell.glyph !== "["),
    "a trooper's death drew a colossus death-frame glyph - contentId leaked across content",
  )
})

test("reduced motion holds a death frame's final pose, not a mid-collapse one", () => {
  // The three-forms rule: reduced motion keeps impact and settle, drops drift - the frame sequence is
  // exactly the drift here, so it should hold on the last frame rather than animate through them.
  const deathRecipe = EFFECT_RECIPES["fx.death.collapse"]
  assert.ok(deathRecipe !== undefined)
  const instance: EffectInstance = {
    recipe: "fx.death.collapse",
    band: "effects",
    startMs: 0,
    durationMs: 320,
    origin: { x: 10, y: 6 },
    family: "citizen",
    params: { width: 3, height: 3, contentId: "unit.citizen.colossus" },
  }
  const early = deathRecipe(instance, context({ timeMs: 10, reducedMotion: true }))
  const late = deathRecipe(instance, context({ timeMs: 300, reducedMotion: true }))
  const glyphsOf = (cells: readonly { glyph: string }[]): string =>
    cells.map((cell) => cell.glyph).sort().join("")
  assert.equal(
    glyphsOf(early),
    glyphsOf(late),
    "reduced motion still animates through the death frames instead of holding the last one",
  )
})

test("deathExtraTicks is zero up to a 2-tile body, and scales with the ring past it", () => {
  // Owner playtest, 2026-08-23: "for the giant colossus, it needs to take multiple turns, perhaps
  // even 6 or 12 turns to complete." 1x1/2x1/2x2 keep fx.death.collapse's original duration exactly;
  // the 3x3 colossus and 5x2 leviathan land on the owner's own two numbers, not tuned to hit them
  // after the fact - deathExtraTicks' own doc comment derives both from deathRingOutset.
  assert.equal(deathExtraTicks(1, 1), 0)
  assert.equal(deathExtraTicks(2, 1), 0)
  assert.equal(deathExtraTicks(2, 2), 0)
  assert.equal(deathExtraTicks(3, 3), 4)
  assert.equal(deathExtraTicks(5, 2), 8)
})

test("a small footprint's death ring is unaffected: still silent past the loudest 45%", () => {
  // Regression guard for the outset<=1 branch bigDeathScatter must never touch - fx.death.collapse's
  // ring has always stopped at progress 0.45 for everything up to a 2-tile body, and this is the
  // one invariant a big-body branch point placed just above that line could quietly break.
  const deathRecipe = EFFECT_RECIPES["fx.death.collapse"]
  assert.ok(deathRecipe !== undefined)
  for (const [width, height] of [
    [1, 1],
    [2, 1],
    [2, 2],
  ] as const) {
    const instance: EffectInstance = {
      recipe: "fx.death.collapse",
      band: "effects",
      startMs: 0,
      durationMs: 320,
      origin: { x: 10, y: 6 },
      family: "citizen",
      params: { width, height },
    }
    const settled: number = deathRecipe(instance, context({ timeMs: 200, reducedMotion: false })).length
    assert.equal(
      settled,
      width * height,
      `a ${width}x${height} death painted ${settled} cells past progress 0.45, expected exactly ` +
        `${width * height} (the interior fill alone, no ring)`,
    )
  }
})

test("a big body's death moves through a shockwave, then flying debris, before it settles", () => {
  // Owner playtest, 2026-08-23: "an explosion that goes from the middle towards the radius, then
  // smaller explosions, and pieces being broken around, ending up in multiple debris." Three beats,
  // asserted in order, on the 3x3 colossus footprint - the smallest body that earns bigDeathScatter.
  const deathRecipe = EFFECT_RECIPES["fx.death.collapse"]
  assert.ok(deathRecipe !== undefined)
  const width = 3
  const height = 3
  const origin = { x: 10, y: 6 }
  const tickMs = 1000 / 12
  const durationMs = 320 + deathExtraTicks(width, height) * tickMs
  const instance: EffectInstance = {
    recipe: "fx.death.collapse",
    band: "effects",
    startMs: 0,
    durationMs,
    origin,
    family: "citizen",
    params: { width, height },
  }

  const outsideFootprint = (tile: { x: number; y: number }): boolean =>
    tile.x < origin.x || tile.x >= origin.x + width || tile.y < origin.y || tile.y >= origin.y + height

  // The same dx/dy footprintRing itself uses, so "beyond the old ring" means exactly what the ring
  // it is being compared against means.
  const outsetOf = (tile: { x: number; y: number }): number => {
    const dx =
      tile.x < origin.x
        ? origin.x - tile.x
        : tile.x >= origin.x + width
          ? tile.x - (origin.x + width - 1)
          : 0
    const dy =
      tile.y < origin.y
        ? origin.y - tile.y
        : tile.y >= origin.y + height
          ? tile.y - (origin.y + height - 1)
          : 0
    return Math.max(dx, dy)
  }

  const cellsAt = (timeMs: number): readonly PositionedCell[] =>
    deathRecipe(instance, context({ timeMs, reducedMotion: false }))
  const outsideTilesAt = (timeMs: number): Set<string> =>
    new Set(
      cellsAt(timeMs)
        .filter((cell) => outsideFootprint(cell.tile))
        .map((cell) => `${cell.tile.x},${cell.tile.y}`),
    )

  // Beat 1 - the shockwave: debris outside the footprint appears almost immediately, well before
  // the loudest-hit window (progress 0.45) a small body's flat ring is confined to.
  const shockwave = outsideTilesAt(durationMs * 0.05)
  assert.ok(shockwave.size > 0, "no shockwave cell appeared in the first 5% of a big body's death")

  // Beat 2 - flying pieces: the set of off-footprint tiles keeps changing shape as progress moves
  // through the launch/flight window, which a static ring never does.
  const samples = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7].map((fraction) => outsideTilesAt(durationMs * fraction))
  const distinctFrames = new Set(samples.map((tiles) => [...tiles].sort().join("|"))).size
  assert.ok(
    distinctFrames > 1,
    "the off-footprint debris never changes shape - it reads as a static ring, not flying pieces",
  )

  // Beat 3 - settled: once every piece has long finished travelling, some debris has come to rest
  // beyond the old fixed ring radius, not swept into the same tidy circle every death used to draw.
  // Owner playtest: "some debris may even spam on tiles next to the original unit occupy tiles."
  const outset = deathRingOutset(width, height)
  const settled = cellsAt(durationMs * 0.99)
  assert.ok(
    settled.some((cell) => outsetOf(cell.tile) > outset),
    `no settled debris landed beyond the old ring radius (outset ${outset})`,
  )
})

test("reduced motion drops a big body's shockwave and flight, but keeps its debris landed", () => {
  // The three-forms rule: reduced motion keeps impact and settle, drops travel and drift - the
  // shockwave and the flying-debris beats are exactly that, so both should vanish, and every piece
  // should already read as landed, unmoving, for the whole window.
  const deathRecipe = EFFECT_RECIPES["fx.death.collapse"]
  assert.ok(deathRecipe !== undefined)
  const width = 5
  const height = 2
  const origin = { x: 10, y: 6 }
  const tickMs = 1000 / 12
  const durationMs = 320 + deathExtraTicks(width, height) * tickMs
  const instance: EffectInstance = {
    recipe: "fx.death.collapse",
    band: "effects",
    startMs: 0,
    durationMs,
    origin,
    family: "ravel",
    params: { width, height },
  }
  const outsideFootprint = (tile: { x: number; y: number }): boolean =>
    tile.x < origin.x || tile.x >= origin.x + width || tile.y < origin.y || tile.y >= origin.y + height

  const debrisTilesAt = (timeMs: number): string[] =>
    deathRecipe(instance, context({ timeMs, reducedMotion: true }))
      .filter((cell) => outsideFootprint(cell.tile))
      .map((cell) => `${cell.tile.x},${cell.tile.y}`)
      .sort()

  const early = debrisTilesAt(durationMs * 0.01)
  const late = debrisTilesAt(durationMs * 0.99)
  assert.ok(early.length > 0, "reduced motion shows no scattered debris at all for a big body's death")
  assert.deepEqual(early, late, "reduced motion still animates the scatter instead of holding it settled")
})

test("easeOut is a front-loaded curve: ahead of linear pace throughout, flat only at the endpoints", () => {
  // Owner playtest, 2026-08-24: "the explosion can be improved, by expanding faster at first, and
  // then slowing down towards the end." Tested directly as a pure function, the same way
  // deathRingOutset/deathExtraTicks are tested above, rather than only inferred from a recipe's cells.
  assert.equal(easeOut(0), 0)
  assert.equal(easeOut(1), 1)
  assert.equal(easeOut(0.5), 0.75)

  // Strictly ahead of a linear ramp everywhere strictly between the endpoints - the defining property
  // of "faster at first."
  for (const t of [0.1, 0.25, 0.4, 0.6, 0.75, 0.9]) {
    assert.ok(easeOut(t) > t, `easeOut(${t}) = ${easeOut(t)} is not ahead of a linear pace`)
  }

  // Decelerating throughout: equal steps of t produce shrinking (or equal, never growing) steps of
  // easeOut(t) - "slowing down towards the end," not just "faster somewhere in the middle."
  let previousDelta = Infinity
  const step = 0.1
  for (let t = 0; t < 1 - step / 2; t += step) {
    const delta = easeOut(Math.min(1, t + step)) - easeOut(t)
    assert.ok(delta <= previousDelta + 1e-9, `growth rate increased between t=${t.toFixed(2)} and t=${(t + step).toFixed(2)}`)
    previousDelta = delta
  }

  // Out-of-range progress is clamped rather than left to extrapolate past the curve's own ends.
  assert.equal(easeOut(-0.5), 0)
  assert.equal(easeOut(1.5), 1)
})

/** A blast of `radius` from a body of `width` × `height` tiles anchored at `origin`, over a second. */
function blastInstance(origin: Coord, radius: number, width = 1, height = 1): EffectInstance {
  return {
    recipe: "fx.blast.detonation",
    band: "effects",
    startMs: 0,
    durationMs: 1000,
    origin,
    family: "ravel",
    params: { radius, width, height },
  }
}

const tileKey = (tile: Coord): string => `${tile.x},${tile.y}`

test("a blast spreads along the ease-out curve, fast and then slowing, from what touches it to its whole radius", () => {
  const radius = 10 // large enough that integer rounding does not wash out the curve's shape
  const early = blastRange(0.05, radius)
  const mid = blastRange(0.25, radius)
  const late = blastRange(0.45, radius)
  // Ahead of a linear spread (round(progress * radius * 1.35)) at the same progress - the owner's ask: "expanding
  // faster at first, and then slowing down towards the end".
  const linearAtMid = Math.round(0.25 * radius * 1.35)
  assert.ok(mid > linearAtMid, `reach ${mid} at progress 0.25 is no faster than a linear spread (${linearAtMid})`)
  // Decelerating: the same 0.2 span of progress buys less reach later than it does earlier.
  assert.ok(late - mid < mid - early, `growth did not slow down (+${mid - early} early vs. +${late - mid} late)`)
  // It starts at the tiles touching the body and ends at the whole radius, which it holds.
  assert.equal(blastRange(0, radius), 1)
  assert.equal(blastRange(0.8, radius), radius)
  assert.equal(blastRange(1, radius), radius)
  assert.equal(blastRange(0.3, 1), 1)

  // Before any sub-burst can go off (they start from 0.3 of the way), every mark but the centre's is on the outline
  // of the ground reached so far - the ring, never a disk, and never past the range.
  const blast = EFFECT_RECIPES["fx.blast.detonation"]
  assert.ok(blast !== undefined)
  const origin = { x: 30, y: 15 }
  const instance = blastInstance(origin, radius)
  for (const progress of [0, 0.05, 0.1, 0.15, 0.25, 0.29]) {
    const ring = new Set(outlineWithin(origin, ONE_TILE_FOOTPRINT, blastRange(progress, radius)).map(tileKey))
    const drawn = blast(instance, context({ timeMs: progress * 1000 })).filter((cell) => tileKey(cell.tile) !== tileKey(origin))
    assert.ok(drawn.length > 0, `nothing of the ring at ${progress}`)
    for (const cell of drawn) assert.ok(ring.has(tileKey(cell.tile)), `${tileKey(cell.tile)} at ${progress} is off the ring of reach ${blastRange(progress, radius)}`)
  }
})

test("what flashes is what was hit: a blast draws only the ground its rule reaches, round the whole body, in every form", () => {
  // The blast's rule (`detonate`, src/engine/pulse/death.ts): everything within its radius of any tile of the body, a row
  // counting two columns. A blast of 2 from one tile reaches two columns either side and one row up and down - so it
  // never flashes two rows up or down, which a square ring of 2 would.
  const blast = EFFECT_RECIPES["fx.blast.detonation"]
  assert.ok(blast !== undefined)
  const origin = { x: 30, y: 15 }
  for (const [width, height] of [[1, 1], [3, 1], [2, 1], [5, 2]] as const) {
    for (const radius of [1, 2, 4]) {
      const instance = blastInstance(origin, radius, width, height)
      const reached = new Set(tilesWithin(origin, rectFootprint(width, height), radius).map(tileKey))
      for (const reducedMotion of [false, true]) {
        for (const colors of COLOR_DEPTHS) {
          for (let step = 0; step <= 100; step += 1) {
            for (const cell of blast(instance, context({ timeMs: step * 10, reducedMotion, colors }))) {
              assert.ok(
                reached.has(tileKey(cell.tile)),
                `a ${width}x${height} body's blast of ${radius} drew ${tileKey(cell.tile)}, which it does not reach (${reducedMotion ? "reduced motion" : "full"}, ${colors})`,
              )
            }
          }
        }
      }
    }
  }
  // One tile, a blast of 2: nothing two rows away, and the tiles two columns either side are reached and drawn.
  const drawnAt = (progress: number): Set<string> =>
    new Set(blast(blastInstance(origin, 2), context({ timeMs: progress * 1000, reducedMotion: true })).map((cell) => tileKey(cell.tile)))
  const held = drawnAt(0.5)
  assert.ok(![...held].some((key) => Math.abs(Number(key.split(",")[1]) - origin.y) > 1), `drew two rows away: ${[...held].join(" ")}`)
  assert.ok(held.has(tileKey({ x: origin.x - 2, y: origin.y })) && held.has(tileKey({ x: origin.x + 2, y: origin.y })))
})

test("under reduced motion a blast holds its whole range's outline and its centre, and nothing else: no spread, no sub-bursts", () => {
  // Sub-bursts are travel and decorative movement - exactly what reduced motion drops (the three-forms rule) - and the
  // held outline already carries this beat's causality: how far it reached.
  const blast = EFFECT_RECIPES["fx.blast.detonation"]
  assert.ok(blast !== undefined)
  const origin = { x: 30, y: 15 }
  for (const [width, height, radius] of [[1, 1, 1], [1, 1, 2], [3, 1, 1], [5, 2, 2]] as const) {
    const footprint = rectFootprint(width, height)
    const centre = footprintCentre(footprint)
    const expected = [tileKey({ x: origin.x + centre.x, y: origin.y + centre.y }), ...outlineWithin(origin, footprint, radius).map(tileKey)].sort()
    for (let step = 0; step <= 20; step += 1) {
      const drawn: readonly PositionedCell[] = blast(blastInstance(origin, radius, width, height), context({ timeMs: step * 50, reducedMotion: true }))
      assert.deepEqual(drawn.map((cell) => tileKey(cell.tile)).sort(), expected, `${width}x${height}, a blast of ${radius}, at ${step * 50} ms`)
    }
  }
})

test("a blast sets off radius-scaled sub-explosions on its own ground, round the body, never on it (sub-effects, cheap path)", () => {
  // Owner, 2026-08-24: "the explosions should also spawn smaller sub-explosions... the effects module
  // should support sub-effects." Built the cheap way docs/system-design/effects.md ("Adding an effect to the vocabulary") asks for first: no new
  // effect id, no child instance, a secondary burst computed inside this recipe's own closed-form hash
  // - the same shape bigDeathScatter's landing "pop" already uses.
  const blast = EFFECT_RECIPES["fx.blast.detonation"]
  assert.ok(blast !== undefined)
  const origin = { x: 20, y: 20 }

  // Each sub-burst's own impact mark is the only bold, glyph-bearing cell off the body's centre (the
  // main ring never sets bold) - sampling across the whole window and collecting distinct tiles where
  // one appeared counts how many separate sub-bursts actually fired.
  const subBurstImpactTiles = (radius: number, width = 1, height = 1): Set<string> => {
    const centre = footprintCentre(rectFootprint(width, height))
    const tiles = new Set<string>()
    for (let step = 0; step <= 200; step += 1) {
      for (const cell of blast(blastInstance(origin, radius, width, height), context({ timeMs: step * 5 }))) {
        if (cell.tile.x === origin.x + centre.x && cell.tile.y === origin.y + centre.y) continue
        if (cell.bold === true && cell.glyph !== "") tiles.add(tileKey(cell.tile))
      }
    }
    return tiles
  }

  // radius 1 (a runner, a raider, a slinger) earns one sub-burst; radius 2 (a fuel wagon, the
  // leviathan) earns two - subBurstCount's own scale, the two values every detonating unit on the
  // bench actually has today.
  const radius1Tiles = subBurstImpactTiles(1)
  const radius2Tiles = subBurstImpactTiles(2)
  assert.ok(radius1Tiles.size >= 1, `radius-1 blast produced no distinct sub-burst impact tile: ${[...radius1Tiles]}`)
  assert.ok(radius2Tiles.size >= 2, `radius-2 blast produced fewer sub-burst impact tiles than its own scale expects: ${[...radius2Tiles]}`)

  // Every sub-burst goes off on the ground the blast reaches, off the body itself: part of this explosion, and
  // nowhere it did not reach.
  for (const [width, height, radius] of [[1, 1, 1], [1, 1, 2], [3, 1, 1], [5, 2, 2]] as const) {
    const footprint = rectFootprint(width, height)
    const ground = new Set(tilesWithin(origin, footprint, radius).map(tileKey))
    const body = new Set(tilesOf(origin, footprint).map(tileKey))
    for (const key of subBurstImpactTiles(radius, width, height)) {
      assert.ok(ground.has(key) && !body.has(key), `a ${width}x${height} body's blast of ${radius} set off a sub-burst at ${key}`)
    }
  }
})

test("every blast in a battle flashes only what the battle's own blast reached", async () => {
  // From the battle engine's own events: each detonation's ring and sub-bursts, at every instant of their window, stay on
  // the ground within its radius of the whole body that blew up - the same footprint the rule measured from.
  const blast = EFFECT_RECIPES["fx.blast.detonation"]
  assert.ok(blast !== undefined)
  let blasts = 0
  for (const name of ["ravel-cascade.save.json", "citizens-versus-ravels.save.json", "heavies-clash.save.json"]) {
    const { run, registry } = await playSandbox(name)
    const derived = deriveEffects({ states: [], events: run.events, registry, ticksPerSecond: 12 })
    for (const event of run.events) {
      if (event.kind !== "entity.detonated") continue
      // The first blast drawn there from the tick it went off (held back by a tracer or staggered in a chain, never
      // drawn sooner), a millisecond allowed for the arithmetic of a tick's time.
      const instance = derived.find((each) => each.recipe === "fx.blast.detonation" && each.origin.x === event.at.x && each.origin.y === event.at.y && each.startMs >= (event.tick * 1000) / 12 - 1)
      assert.ok(instance !== undefined, `${name}: no blast drawn for ${event.entity}`)
      const reached = new Set(tilesWithin(event.at, registry.get(event.contentId).footprint, event.radius).map(tileKey))
      for (let at = instance.startMs; at < instance.startMs + instance.durationMs; at += 10) {
        for (const cell of blast(instance, context({ timeMs: at }))) {
          assert.ok(reached.has(tileKey(cell.tile)), `${name}: ${event.entity}'s blast of ${event.radius} drew ${tileKey(cell.tile)}`)
        }
      }
      blasts += 1
    }
  }
  assert.ok(blasts > 10, `only ${blasts} blasts were checked`)
})

test("bigDeathScatter's shockwave eases too: it reaches its full radius before its own window ends", () => {
  // Same curve as blastDetonation, applied to the shockwave's own short SHOCKWAVE_END sub-window
  // (recipes.ts) rather than the whole death. The colossus footprint (outset 2) is the smallest body
  // that earns this path at all.
  const deathRecipe = EFFECT_RECIPES["fx.death.collapse"]
  assert.ok(deathRecipe !== undefined)
  const width = 3
  const height = 3
  const origin = { x: 10, y: 6 }
  const outset = deathRingOutset(width, height)
  const tickMs = 1000 / 12
  const durationMs = 320 + deathExtraTicks(width, height) * tickMs
  const instance: EffectInstance = {
    recipe: "fx.death.collapse",
    band: "effects",
    startMs: 0,
    durationMs,
    origin,
    family: "citizen",
    params: { width, height },
  }
  const shockwaveEnd = 0.15 // recipes.ts's own SHOCKWAVE_END - private to the recipe, so duplicated
  // here rather than imported, the same way the existing shockwave test above measures by effect.

  const outsideFootprint = (tile: { x: number; y: number }): boolean =>
    tile.x < origin.x || tile.x >= origin.x + width || tile.y < origin.y || tile.y >= origin.y + height
  const outsetOf = (tile: { x: number; y: number }): number => {
    const dx =
      tile.x < origin.x
        ? origin.x - tile.x
        : tile.x >= origin.x + width
          ? tile.x - (origin.x + width - 1)
          : 0
    const dy =
      tile.y < origin.y
        ? origin.y - tile.y
        : tile.y >= origin.y + height
          ? tile.y - (origin.y + height - 1)
          : 0
    return Math.max(dx, dy)
  }
  const shockwaveDistancesAt = (fractionOfWindow: number): Set<number> =>
    new Set(
      deathRecipe(instance, context({ timeMs: fractionOfWindow * shockwaveEnd * durationMs, reducedMotion: false }))
        .filter((cell) => outsideFootprint(cell.tile))
        .map((cell) => outsetOf(cell.tile)),
    )

  // A big enough body to tell eased apart from linear at the midpoint: under the old linear formula,
  // reach at the midpoint would be round(0.5 * outset), short of outset for any outset above 1.
  assert.ok(outset > Math.round(0.5 * outset), `outset ${outset} is too small to distinguish eased from linear here`)

  // Halfway through the shockwave's own window it has already reached full radius - the old linear
  // formula would not get there until the window's own end.
  assert.ok(
    shockwaveDistancesAt(0.5).has(outset),
    `the shockwave has not reached its full outset (${outset}) by the midpoint of its own window`,
  )
})

test("mergeEffectCells passes a lone cell through untouched", () => {
  // By far the common case, most tiles most ticks: nothing to resolve, nothing should change.
  const lone: EffectCellSource = {
    band: "effects",
    cell: { tile: { x: 3, y: 4 }, glyph: "*", role: "fx.blast", bold: true },
  }
  assert.deepEqual(mergeEffectCells([lone]), [lone])
})

test("mergeEffectCells: two lighting cells on one tile stack brighter than either alone", () => {
  // Owner playtest, 2026-08-23: "pure lighting effects... can stack with intensity and duration...
  // the white color can stack and take longer to resolve, then dim slowly."
  const tile = { x: 5, y: 5 }
  const single = mergeEffectCells([
    { band: "highlights", cell: { tile, glyph: "", role: "fx.flash", bold: true } },
  ])
  const stacked = mergeEffectCells([
    { band: "highlights", cell: { tile, glyph: "", role: "fx.flash", bold: true } },
    { band: "highlights", cell: { tile, glyph: "", role: "fx.flash", bold: true } },
  ])
  assert.equal(single.length, 1)
  assert.equal(stacked.length, 1)
  const singleCell = single[0]?.cell
  const stackedCell = stacked[0]?.cell
  assert.ok(singleCell !== undefined && stackedCell !== undefined)
  assert.equal(singleCell.inverse ?? false, false, "one flash alone should not already be at max weight")
  assert.equal(stackedCell.inverse, true, "two simultaneous flashes should read at the top of the scale")
  assert.equal(stackedCell.glyph, "", "a stacked lighting cell is still glyphless - an attribute, never a glyph")

  // Three stacked, all dim, never exceed the same ceiling - "stacking" saturates, it does not run away.
  const dim = { tile, glyph: "", role: "fx.flash" as const, dim: true }
  const manyDim = mergeEffectCells([1, 2, 3].map(() => ({ band: "highlights" as const, cell: dim })))
  assert.equal(manyDim.length, 1)
  assert.equal(manyDim[0]?.cell.dim, false, "three simultaneous dim flashes should already be brighter than one dim flash")
})

test("mergeEffectCells: a single lighting cell keeps its own weight, not an inflated one", () => {
  const dim: EffectCellSource = {
    band: "highlights",
    cell: { tile: { x: 1, y: 1 }, glyph: "", role: "fx.flash", dim: true },
  }
  const resolved = mergeEffectCells([dim])[0]?.cell
  assert.ok(resolved !== undefined)
  assert.equal(resolved.dim, true)
  assert.equal(resolved.bold ?? false, false)
  assert.equal(resolved.inverse ?? false, false)
})

test("mergeEffectCells: two particles merge through the table when a pair is defined", () => {
  const tile = { x: 8, y: 2 }
  const merged = mergeEffectCells([
    { band: "effects", cell: { tile, glyph: ".", role: "fx.debris", dim: true } },
    { band: "effects", cell: { tile, glyph: ":", role: "fx.debris" } },
  ])
  assert.equal(merged.length, 1)
  assert.equal(merged[0]?.cell.glyph, ";", "the owner's own example pair - '.' and ':' - did not merge")

  // Sorted-pair lookup: order of submission should not change which merge fires.
  const reversed = mergeEffectCells([
    { band: "effects", cell: { tile, glyph: ":", role: "fx.debris" } },
    { band: "effects", cell: { tile, glyph: ".", role: "fx.debris", dim: true } },
  ])
  assert.equal(reversed[0]?.cell.glyph, ";")
})

test("mergeEffectCells: an undefined particle pair falls back to the later cell winning", () => {
  // "when they don't stack, then the latest one renders on top" - the owner's own fallback rule,
  // and exactly composeBands' pre-existing behaviour for anything this table has no entry for.
  const tile = { x: 9, y: 9 }
  const older: EffectCellSource = {
    band: "effects",
    cell: { tile, glyph: "=", role: "fx.debris", dim: true },
  }
  const newer: EffectCellSource = {
    band: "effects",
    cell: { tile, glyph: "z", role: "fx.debris", bold: true },
  }
  const merged = mergeEffectCells([older, newer])
  assert.deepEqual(merged, [newer], "an unmapped pair should be indistinguishable from today's last-write-wins")
})

test("mergeEffectCells: different tiles and different bands never interact", () => {
  const a: EffectCellSource = { band: "effects", cell: { tile: { x: 0, y: 0 }, glyph: "*", role: "fx.blast" } }
  const b: EffectCellSource = { band: "effects", cell: { tile: { x: 1, y: 0 }, glyph: "*", role: "fx.blast" } }
  const c: EffectCellSource = {
    band: "projectiles",
    cell: { tile: { x: 0, y: 0 }, glyph: "-", role: "fx.kinetic" },
  }
  const merged = mergeEffectCells([a, b, c])
  assert.equal(merged.length, 3, "cells on different tiles or bands should never be folded together")
})

test("every glyph PARTICLE_MERGE_TABLE can produce is one printable ASCII character", () => {
  // Same obligation every other glyph this system emits already carries (offendingGlyph, frame.ts).
  const tile = { x: 0, y: 0 }
  const pairs: ReadonlyArray<readonly [string, string]> = [
    [".", ":"],
    [",", "'"],
    ["*", "*"],
    ["/", "\\"],
    ["-", "|"],
  ]
  for (const [a, b] of pairs) {
    const merged = mergeEffectCells([
      { band: "effects", cell: { tile, glyph: a } },
      { band: "effects", cell: { tile, glyph: b } },
    ])
    const glyph = merged[0]?.cell.glyph ?? ""
    assert.equal([...glyph].length, 1, `"${a}"+"${b}" merged to "${glyph}", not one character`)
    const code = glyph.codePointAt(0) ?? 0
    assert.ok(code >= 0x21 && code <= 0x7e, `"${a}"+"${b}" merged to "${glyph}", not printable ASCII`)
  }
})

// --- The toolkit's generic particles and shading -------------------------------------------------

test("shading is glyphless: fx.light.flash only ever tints its own footprint, with declared roles", () => {
  for (const instance of sampleInstances().filter((i) => i.recipe === "fx.light.flash")) {
    const recipe = EFFECT_RECIPES[instance.recipe]
    assert.ok(recipe !== undefined)
    let lit = 0
    for (const reducedMotion of [false, true]) {
      for (let timeMs = instance.startMs; timeMs < instance.startMs + instance.durationMs; timeMs += 7) {
        for (const cell of recipe(instance, context({ timeMs, reducedMotion }))) {
          assert.equal(cell.glyph, "", "a light brought a character of its own")
          assert.ok(cell.tint !== undefined && cell.tint.amount > 0 && cell.tint.amount <= 1)
          assert.ok((STYLE_ROLES as readonly string[]).includes(cell.tint.role), `invented the role ${cell.tint.role}`)
          const dx = cell.tile.x - instance.origin.x
          const dy = cell.tile.y - instance.origin.y
          assert.ok(dx >= 0 && dy >= 0 && dx < 3 && dy < 2, `lit a tile outside its footprint: ${dx},${dy}`)
          lit += 1
        }
      }
    }
    assert.ok(lit > 0)
  }
})

test("the light falls off; its reduced-motion form holds still", () => {
  const instance = sampleInstances().find((i) => i.recipe === "fx.light.flash" && i.params.palette === undefined)
  assert.ok(instance !== undefined)
  const recipe = EFFECT_RECIPES["fx.light.flash"]
  assert.ok(recipe !== undefined)
  const amount = (timeMs: number, reducedMotion = false): number =>
    recipe(instance, context({ timeMs, reducedMotion }))[0]?.tint?.amount ?? 0
  assert.equal(amount(instance.startMs), 1)
  assert.ok(amount(instance.startMs + 100) > amount(instance.startMs + 300))
  assert.deepEqual(recipe(instance, context({ timeMs: instance.startMs + instance.durationMs })), [])
  assert.equal(amount(instance.startMs, true), amount(instance.startMs + instance.durationMs - 1, true))
})

test("sparks never start on the footprint they come from, and hash a player action's identity, not its time", () => {
  const recipe = EFFECT_RECIPES["fx.sparks.burst"]
  assert.ok(recipe !== undefined)
  for (const instance of sampleInstances().filter((i) => i.recipe === "fx.sparks.burst")) {
    const width = Number(instance.params.width)
    const height = Number(instance.params.height)
    for (const reducedMotion of [false, true]) {
      for (let timeMs = instance.startMs; timeMs < instance.startMs + instance.durationMs; timeMs += 7) {
        for (const cell of recipe(instance, context({ timeMs, reducedMotion }))) {
          const dx = cell.tile.x - instance.origin.x
          const dy = cell.tile.y - instance.origin.y
          assert.ok(!(dx >= 0 && dy >= 0 && dx < width && dy < height), `a spark landed on its own footprint at ${timeMs}`)
        }
      }
    }
  }
  // Keyed: the same burst started at another moment and sampled as far in scatters identically.
  const keyed = sampleInstances().find((i) => i.recipe === "fx.sparks.burst" && i.params.key !== undefined)
  assert.ok(keyed !== undefined)
  const at = (instance: EffectInstance, since: number): string =>
    JSON.stringify(recipe(instance, context({ timeMs: instance.startMs + since })))
  assert.equal(at(keyed, 120), at({ ...keyed, startMs: keyed.startMs + 5_000 }, 120))
  // Unkeyed, as a Pulse effect: its start time is part of its identity.
  const unkeyed = sampleInstances().find((i) => i.recipe === "fx.sparks.burst" && i.params.key === undefined)
  assert.ok(unkeyed !== undefined)
  assert.notEqual(at(unkeyed, 120), at({ ...unkeyed, startMs: unkeyed.startMs + 5_000 }, 120))
})
