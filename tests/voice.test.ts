// Vasse's voice in battle and her aura's range on screen (the owner, on her voice in battle in the Commander's
// fourth round: "yes that is fantastic! let's experiment with this to see if it gets into the battle or
// enhances the experience even more. A little strategic usage of our effect library should go a long way here
// too"; and "Vasse should provide boost to nearby units").
//
// What is said when is planned from the resolved round (`src/view/pulse-voice.ts`): the moments read off a known
// event stream, at most a few lines a round with a quiet gap between them, her fall and the round won cutting in,
// the line picked by a hash of the moment's identity. It shows beside her on the map — the owner settled it there:
// "it looks cool when they "speak" during battle" — and in the panel while she is out of view, and none of it
// can change what resolves. Played through the real session on Skirmishes she fights and falls in
// (`tests/commander-fixture.ts`), the screen's clock handed in as a
// number.

import { BUILD_MOMENTS } from "../src/view/commander-moments.ts"
import { test } from "node:test"
import assert from "node:assert/strict"
import { auraOf } from "../src/engine/abilities/index.ts"
import { BARK_MOMENTS, BARK_ROOM, barkProblem, quoted } from "../src/armies/barks.ts"
import type { Barks } from "../src/armies/barks.ts"
import { ARMIES } from "../src/armies/index.ts"
import { STARTER_START_CURSOR } from "../src/build/build-menu.ts"
import type { BuildContext } from "../src/build/state.ts"
import { cellForTile } from "../src/build/layout.ts"
import { FIXTURE_REGISTRY } from "../src/content/index.ts"
import type { DomainEvent } from "../src/engine/events/types.ts"
import { footprintWithin } from "../src/engine/geometry/coords.ts"
import type { Coord } from "../src/engine/geometry/types.ts"
import { DEFAULT_SETTINGS } from "../src/settings/types.ts"
import { ACTIVITY_FILTERS, filteredEntries } from "../src/log/activity.ts"
import { hashState } from "../src/engine/state/serialize.ts"
import type { EntityState, BattlefieldState, PlayerId } from "../src/engine/state/types.ts"
import type { BuildSession } from "../src/view/build-session.ts"
import { cellAt, frameToText } from "../src/view/frame.ts"
import type { ReadonlyCellFrame } from "../src/view/frame.ts"
import { AURA_WASH } from "../src/view/pulse-scene.ts"
import type { PulseFrame } from "../src/view/pulse-scene.ts"
import type { Moment, Speaker, SpokenLine } from "../src/view/pulse-voice.ts"
import { CUTS_IN, PRIORITY, VOICE, lineLength, pickLine, planVoice, speakerOf, voiceAt, voiceMoments } from "../src/view/pulse-voice.ts"
import { COLOR_DEPTHS } from "../src/view/roles.ts"
import type { ColorDepth } from "../src/view/roles.ts"
import { MINIMUM, buildSide, compose, panelLines } from "./build-helpers.ts"
import type { BuildSide } from "./build-helpers.ts"
import { commanderFallsLevel, commanderFightsLevel } from "./commander-fixture.ts"
import type { PlayableLevel } from "../src/cli/levels.ts"

const VASSE = "unit.citizen.vasse"
const TICK_MS = 1000 / 12

// --- A known event stream ------------------------------------------------------------------------------------

/** An entity as far as the voice reads one: who, whose, what, where. */
const entity = (ordinal: number, player: PlayerId, contentId: string, anchor: Coord, hp = 10): EntityState =>
  ({ ordinal, id: `${player}:${contentId.split(".").at(-1)}#${ordinal + 1}`, player, contentId, hp, anchor }) as EntityState

/** States for ticks 0 to `last`, each holding the cast that is still standing at it (`gone`: ordinal -> the tick it
 *  went). Only `tick` and `entities` are read by the voice. */
function statesOf(cast: readonly EntityState[], gone: ReadonlyMap<number, number>, last: number): BattlefieldState[] {
  return Array.from({ length: last + 1 }, (_, tick) => ({ tick, entities: cast.filter((each) => (gone.get(each.ordinal) ?? Number.POSITIVE_INFINITY) > tick) }) as unknown as BattlefieldState)
}

/** A round on the game's content: her Nexus, Vasse, a trooper beside her and one far off, a Barracks, a raider. */
const NEXUS = entity(0, "A", "building.citizen.nexus", { x: 5, y: 10 }, 400)
const HER = entity(1, "A", VASSE, { x: 10, y: 10 }, 80)
const BESIDE = entity(2, "A", "unit.citizen.trooper", { x: 11, y: 10 })
const FAR = entity(3, "A", "unit.citizen.trooper", { x: 30, y: 30 })
const BARRACKS = entity(4, "A", "building.citizen.barracks", { x: 14, y: 12 }, 100)
const RAIDER = entity(5, "B", "unit.ravel.raider", { x: 20, y: 10 })
const CAST = [NEXUS, HER, BESIDE, FAR, BARRACKS, RAIDER]

const spawned = (tick: number, who: EntityState, trainedBy?: string): DomainEvent => ({
  kind: "entity.spawned",
  tick,
  entity: who.id,
  ordinal: who.ordinal,
  player: who.player,
  contentId: who.contentId,
  at: who.anchor,
  hp: who.hp,
  ...(trainedBy === undefined ? {} : { trainedBy }),
})
const attack = (tick: number, from: EntityState, to: EntityState, ranged = false): DomainEvent => ({
  kind: "attack.launched",
  tick,
  attacker: from.id,
  attackerOrdinal: from.ordinal,
  target: to.id,
  targetOrdinal: to.ordinal,
  attackKind: ranged ? "ranged" : "melee",
  damage: 5,
  distance: 1,
  flightWindowTicks: ranged ? 3 : 0,
})
const hit = (tick: number, who: EntityState, hpBefore: number, hpAfter: number): DomainEvent => ({
  kind: "damage.applied",
  tick,
  entity: who.id,
  ordinal: who.ordinal,
  source: RAIDER.id,
  sourceOrdinal: RAIDER.ordinal,
  amount: hpBefore - hpAfter,
  hpBefore,
  hpAfter,
})
const died = (tick: number, who: EntityState): DomainEvent => ({
  kind: who.contentId.startsWith("building.") ? "building.destroyed" : "entity.died",
  tick,
  entity: who.id,
  ordinal: who.ordinal,
  player: who.player,
  contentId: who.contentId,
  at: who.anchor,
  killer: RAIDER.id,
})

/** Every moment, once, with what must not count beside each: a trained unit and an opening arrival are not the
 *  raid arriving, a unit falling far from her is not near her, a hit leaving her half her health is not badly
 *  hurt. She falls last, to a shot that lands three ticks after it is fired. */
function knownRound(): Readonly<{ timeline: Parameters<typeof voiceMoments>[0]; speaker: Speaker }> {
  const LATE = entity(6, "B", "unit.ravel.raider", { x: 25, y: 10 })
  const TRAINED = entity(7, "B", "unit.ravel.raider", { x: 26, y: 12 })
  const events: DomainEvent[] = [
    ...CAST.map((each) => spawned(0, each)),
    attack(6, RAIDER, BESIDE),
    attack(12, BESIDE, RAIDER),
    // A building of the raid's training is not the raid arriving; a group coming in seconds in is.
    spawned(20, TRAINED, "B:den#9"),
    spawned(24, LATE),
    died(30, FAR),
    died(36, BESIDE),
    died(48, BARRACKS),
    hit(54, HER, 80, 40),
    hit(60, HER, 40, 20),
    hit(66, NEXUS, 400, 395),
    attack(72, RAIDER, HER, true),
    hit(72, HER, 20, 0),
    died(72, HER),
  ]
  const gone = new Map([
    [FAR.ordinal, 30],
    [BESIDE.ordinal, 36],
    [BARRACKS.ordinal, 48],
    [HER.ordinal, 72],
  ])
  const timeline = { states: statesOf([...CAST, LATE, TRAINED], gone, 90), events, registry: FIXTURE_REGISTRY, ticksPerSecond: 12 }
  const speaker = speakerOf(timeline, () => ARMIES.commanders[0]?.barks ?? {})
  assert.ok(speaker !== null, "Vasse is not found to speak")
  return { timeline, speaker }
}

test("the moments she answers are read off the round's events, the first of each, when each shows on screen", () => {
  const { timeline, speaker } = knownRound()
  assert.equal(speaker.ordinal, HER.ordinal)
  assert.equal(speaker.name, "Vasse")
  // Near her is her aura's range, read from the content.
  assert.equal(speaker.near, auraOf(FIXTURE_REGISTRY.get(VASSE))?.radius)
  const moments = voiceMoments(timeline, speaker, { resultMs: 90 * TICK_MS, won: true })
  assert.deepEqual(
    moments.map((moment) => [moment.moment, Math.round(moment.atMs)]),
    [
      ["first-contact", 500],
      ["round-start", VOICE.startDelayMs],
      ["raid-arrives", 2000],
      ["unit-lost", 3000],
      ["building-lost", 4000],
      ["badly-hurt", 5000],
      ["nexus-hit", 5500],
      // Her fall shows when the shot that fells her lands, three ticks after it is fired.
      ["falls", Math.round(75 * TICK_MS)],
      ["round-won", Math.round(90 * TICK_MS + VOICE.wonDelayMs)],
    ],
  )
  // Every moment the armies can name is one the view can find.
  // (The two of a Build Phase, her appearance and her restoration, are found by `commander-moments.ts`.)
  assert.deepEqual([...PRIORITY, ...BUILD_MOMENTS].sort(), [...BARK_MOMENTS].sort())
  // A round lost, or one she is not in, has no round-won and nothing at all.
  assert.ok(!voiceMoments(timeline, speaker, { resultMs: 90 * TICK_MS, won: false }).some((moment) => moment.moment === "round-won"))
  const without = { ...timeline, states: timeline.states.map((state) => ({ ...state, entities: state.entities.filter((each) => each.ordinal !== HER.ordinal) })) }
  assert.equal(speakerOf(without, () => ARMIES.commanders[0]?.barks ?? {}), null)
  // A Commander with nothing to say is not a speaker.
  assert.equal(speakerOf(timeline, () => ({})), null)
})

// --- What she says, and when ---------------------------------------------------------------------------------

/** Lines of one short sentence for every moment, so each line's length is known: "A." takes `SHORT` ms. */
const SHORT_LINES: Barks = Object.fromEntries(BARK_MOMENTS.map((moment) => [moment, ["A."]]))
const SHORT = lineLength("A.").totalMs
const at = (moment: Moment["moment"], atMs: number): Moment => ({ moment, atMs })
const buildActions = (moments: readonly Moment[], round = 1): SpokenLine[] => planVoice(moments, SHORT_LINES, { round, cosmeticSeed: 7 })
const said = (lines: readonly SpokenLine[]): Array<[string, number, number]> => lines.map((line) => [line.moment, Math.round(line.startMs), Math.round(line.endMs)])

test("she does not chatter: a quiet gap between two lines, the one that matters more said, and a few lines a round at most", () => {
  // Two moments a second apart: the arrival matters more, so it is said and the first shot is not — it could
  // only come after the arrival's line and its gap, long after it happened.
  assert.deepEqual(said(buildActions([at("first-contact", 1000), at("raid-arrives", 2000)])), [["raid-arrives", 2000, 2000 + SHORT]])
  // A moment that comes while a line is still being said waits for the gap, if it can come soon enough after.
  const soon = SHORT + VOICE.gapMs - VOICE.patienceMs / 2
  assert.deepEqual(said(buildActions([at("raid-arrives", 0), at("first-contact", soon)])), [
    ["raid-arrives", 0, SHORT],
    ["first-contact", SHORT + VOICE.gapMs, SHORT + VOICE.gapMs + SHORT],
  ])
  // Far apart, every moment has room, but no more than `perRound` lines are said: the ones that matter most.
  const spread = (["round-start", "first-contact", "raid-arrives", "unit-lost", "building-lost", "badly-hurt", "nexus-hit"] as const).map((moment, index) =>
    at(moment, index * 10_000),
  )
  assert.deepEqual(
    buildActions(spread).map((line) => line.moment),
    ["building-lost", "badly-hurt", "nexus-hit"],
  )
  assert.equal(buildActions(spread).length, VOICE.perRound)
  // Any two lines that do not cut in are a gap apart, in a long round full of moments.
  const busy = buildActions(spread.map((moment, index) => at(moment.moment, index * 1500)))
  for (let index = 1; index < busy.length; index += 1) {
    assert.ok((busy[index] as SpokenLine).startMs >= (busy[index - 1] as SpokenLine).endMs + VOICE.gapMs, "two lines are closer than the gap")
  }
})

test("her fall and the round won cut in: whatever is showing ends where they begin, and nothing comes after her fall", () => {
  // The first shot's line is still being read when she falls: it ends where her last words begin. After her
  // fall she says nothing more, the round won included.
  const fell = buildActions([at("first-contact", 1000), at("falls", 2500), at("raid-arrives", 9000), at("round-won", 12_000)])
  assert.deepEqual(said(fell), [
    ["first-contact", 1000, 2500],
    ["falls", 2500, 2500 + SHORT],
  ])
  assert.deepEqual(
    fell.map((line) => line.cutIn),
    [false, true],
  )
  // Cut, not thinned out: it is whole to its last frame.
  assert.equal(voiceAt(fell, 2499, false)?.fading, false)
  // A line her fall would cut before it could be read is not begun at all: a flicker says nothing.
  assert.deepEqual(
    buildActions([at("first-contact", 1000), at("falls", 1000 + VOICE.minShownMs - 1)]).map((line) => line.moment),
    ["falls"],
  )
  // The round won comes whatever the gap and the count: right after another line, and as a fourth.
  const won = buildActions([at("raid-arrives", 1000), at("unit-lost", 9000), at("building-lost", 17_000), at("round-won", 17_000 + SHORT + 100)])
  assert.deepEqual(
    won.map((line) => line.moment),
    ["raid-arrives", "unit-lost", "building-lost", "round-won"],
  )
  assert.ok([...CUTS_IN].every((moment) => PRIORITY.indexOf(moment) < 2), "the moments that cut in are not the ones that matter most")
  // A moment with no lines is a moment she stays quiet at.
  assert.deepEqual(planVoice([at("round-start", 800)], { falls: ["A."] }, { round: 1, cosmeticSeed: 7 }), [])
})

test("which line she says is a hash of the moment's identity: the same every time, and another line the next round", () => {
  const lines = ["One.", "Two.", "Three."]
  for (const moment of BARK_MOMENTS) {
    const picks = [1, 2, 3, 4].map((round) => pickLine(lines, moment, round, 7))
    // The same moment of the same round always says the same line, however often it is asked.
    assert.deepEqual(picks, [1, 2, 3, 4].map((round) => pickLine(lines, moment, round, 7)))
    // Two rounds running never say the same line at the same moment.
    for (let index = 1; index < picks.length; index += 1) assert.notEqual(picks[index], picks[index - 1], moment)
  }
  // The cosmetic seed moves where each moment starts in its list — the view's own seed, never the battle engine's.
  const seeded = (seed: number): string[] => BARK_MOMENTS.map((moment) => pickLine(lines, moment, 1, seed))
  assert.notDeepEqual(seeded(7), seeded(8))
})

// --- On screen, through the real session ------------------------------------------------------------------

/** A round she fights in (`commanderFightsLevel`, the starter map's battle with Dob Hunter's army beside her line), the
 *  Nexus power picked and nothing built, its Pulse started and its clock at zero — Vasse with her own lines, or,
 *  `silent`, with none at all: the test's own way to quiet her, since the player has no switch for it. */
function fighting(extra: Partial<BuildContext> = {}, silent = false, level: PlayableLevel = commanderFightsLevel()): BuildSide {
  const side = buildSide({
    context: level.firstRound(undefined, extra),
    cursor: STARTER_START_CURSOR,
    startPulse: level.play.startPulse,
    nextRound: level.play.nextRound,
    ...(silent ? { barksOf: (): Barks => ({}) } : {}),
  })
  side.build.dispatch({ kind: "pick-nexus", index: 0 })
  side.build.run([{ kind: "open-battle-round" }, { kind: "start-pulse" }])
  assert.ok(side.build.pulse !== null, "the round's Pulse did not start")
  side.build.advance(0)
  return side
}

/** What she says this round, as planned. */
const spokenIn = (build: BuildSession): readonly SpokenLine[] => build.pulse?.spoken ?? []

/** The map's rows, the panel cut away; the panel's, the map cut away. */
const mapOf = (frame: ReadonlyCellFrame, side: BuildSide): string =>
  frameToText(frame)
    .split("\n")
    .map((line) => line.slice(side.layout.dividerColumn + 1, side.layout.mapBox.right))
    .join("\n")
const panelOf = (frame: ReadonlyCellFrame, side: BuildSide): string => panelLines(side, frame).map((line) => line.trim()).join("\n")

/** The first line of the round, whole on screen: typed in, and not yet thinning out. */
function firstLineShowing(side: BuildSide): SpokenLine {
  const line = spokenIn(side.build)[0]
  assert.ok(line !== undefined, "she says nothing in the round she fights")
  side.build.advance(line.startMs + lineLength(line.text).typeMs + 50)
  return line
}

test("a round she fights: she speaks a few times, in order, each line hers, and the enemy breaking last when it breaks", () => {
  // The round she falls in: since army groups her troopers' ranks keep Dob Hunter's runners off her in the round she
  // only fights (`commanderFightsLevel`), where she says her first line and nothing more; found wounded in their way,
  // she is hurt and falls, and says so.
  const side = fighting({}, false, commanderFallsLevel())
  const spoken = spokenIn(side.build)
  assert.ok(spoken.length >= 2 && spoken.length <= VOICE.perRound + CUTS_IN.size, `she says ${spoken.length} lines`)
  const barks = ARMIES.commanders.find((commander) => commander.unit === VASSE)?.barks ?? {}
  for (const [index, line] of spoken.entries()) {
    assert.ok(barks[line.moment]?.includes(line.text), `"${line.text}" is not one of her lines for ${line.moment}`)
    if (index > 0) assert.ok(line.startMs >= (spoken[index - 1] as SpokenLine).endMs, "two lines at once")
  }
  if (side.build.pulse?.resolved.timeline.states.at(-1)?.outcome?.winner === "A") assert.equal(spoken.at(-1)?.moment, "round-won")
})

test("beside her: the line on the map, a few rows from her and whole, and the panel keeps only the feed", () => {
  const side = fighting()
  const line = firstLineShowing(side)
  const words = quoted(line.text)
  // Whole while it is read: placed where least stands while it shows, it can still have a unit walk across it, and a
  // letter a unit stands on is left out (the corruption law). Since the army came to march in its lines, a trooper
  // walks level with her as the first line is typed in; so the line is looked for whole at any moment it is held up
  // to be read, a tenth of a second at a time.
  let frame = compose(side)
  for (let at = line.startMs + lineLength(line.text).typeMs + 50; at < line.endMs - 500 && !mapOf(frame, side).includes(words); at += 100) {
    side.build.advance(at)
    frame = compose(side)
  }
  const map = mapOf(frame, side)
  const panel = panelOf(frame, side)
  // On the map, a few rows from hers (she may have stepped since it began), whole — clear of what stands there.
  assert.ok(map.includes(words), `the line is never whole on the map while it is read:\n${map}`)
  assert.ok(!panel.includes("@ VASSE"), "the line is in the panel too")
  assert.match(panel, /RECENT/)
  const rows = map.split("\n")
  const lineRow = rows.findIndex((row) => row.includes(words))
  const herRow = rows.findIndex((row) => row.includes("@"))
  assert.ok(herRow >= 0 && lineRow !== herRow && Math.abs(lineRow - herRow) <= 5, `the line is ${lineRow - herRow} rows from her`)
})

test("beside her, out of view: the words go to the panel under the feed, so a line is never lost to the camera", () => {
  const side = fighting()
  const line = firstLineShowing(side)
  // The view slides to the far corner of the map, away from her and the base.
  side.build.dispatch({ kind: "look-at", x: 95, y: 39 })
  const frame = compose(side)
  const panel = panelOf(frame, side)
  // Under the feed: her glyph and name, as the dialog titles her, then the words, quoted, wrapped.
  assert.match(panel, /RECENT/)
  assert.ok(panel.includes("@ VASSE"), `no name in the panel:\n${panel}`)
  assert.ok(panel.replace(/\n/g, " ").includes(quoted(line.text)), "her line is lost while she is out of view")
  assert.ok(!mapOf(frame, side).includes(quoted(line.text)))
})

/** The cell her line opens on, beside her on the map: the first opening quote in the map's cells. */
function openingQuote(side: BuildSide, frame: ReadonlyCellFrame): ReturnType<typeof cellAt> {
  const { layout } = side
  for (let y = layout.origin.row; y < layout.origin.row + layout.viewport.height; y += 1) {
    for (let x = layout.origin.column; x < layout.origin.column + layout.viewport.width; x += 1) {
      if (cellAt(frame, x, y).glyph === '"') return cellAt(frame, x, y)
    }
  }
  assert.fail("her line is not on the map")
}

/**
 * Whether `map` shows `words` on one row, but for a letter or two where a unit stands on the line: a unit walking
 * across it is drawn over it, as an effect never replaces an entity's glyph.
 */
function showsBehindUnits(map: string, words: string): boolean {
  return map.split("\n").some((row) => {
    for (let start = 0; start + words.length <= row.length; start += 1) {
      let covered = 0
      for (let index = 0; index < words.length && covered <= 2; index += 1) if (row[start + index] !== words[index]) covered += 1
      if (covered <= 2 && row[start] === words[0] && row[start + words.length - 1] === words.at(-1)) return true
    }
    return false
  })
}

test("she types her line in beside her, holds it, and it thins out before it goes; reduced motion shows it whole and steady", () => {
  const side = fighting()
  const line = spokenIn(side.build)[0]
  assert.ok(line !== undefined)
  const words = quoted(line.text)
  const shown = (): string => mapOf(compose(side), side)
  side.build.advance(line.startMs + 1)
  assert.ok(!shown().includes(words) && shown().includes('"'), "the line did not type in")
  side.build.advance(line.startMs + lineLength(line.text).typeMs + 1)
  assert.ok(showsBehindUnits(shown(), words), "the line is not whole once typed")
  assert.equal(openingQuote(side, compose(side)).style.bold, true, "the line is not bold while it is read")
  // Thinning out: drawn dim in its last moments, then gone.
  side.build.advance(line.endMs - 100)
  assert.equal(openingQuote(side, compose(side)).style.dim, true, "the line does not thin out")
  side.build.advance(line.endMs + 1)
  assert.ok(!shown().includes(words), "the line outstays its time")

  // Reduced motion: the whole line from its first frame to its last, never dim; the light on her is the steady one.
  const still = fighting({ settings: { ...DEFAULT_SETTINGS, reducedMotion: true } })
  const first = spokenIn(still.build)[0]
  assert.ok(first !== undefined)
  still.build.advance(first.startMs + 1)
  assert.ok(showsBehindUnits(mapOf(compose(still), still), quoted(first.text)), "reduced motion types the line in")
  still.build.advance(first.endMs - 1)
  assert.notEqual(openingQuote(still, compose(still)).style.dim, true, "reduced motion fades the line")
})

/** The Pulse frame the session hands the composer right now. */
const pulseFrameOf = (side: BuildSide): PulseFrame => {
  const frame = side.build.pulseFrame()
  assert.ok(frame !== undefined)
  return frame
}

test("a light on her marks the moment she speaks: the effect library's own, on her tile, and none when she has nothing to say", () => {
  const side = fighting()
  const line = spokenIn(side.build)[0]
  assert.ok(line !== undefined)
  side.build.advance(line.startMs + 50)
  const frame = pulseFrameOf(side)
  const lights = frame.sample.effects.filter((effect) => effect.instance.recipe === "fx.light.flash")
  assert.equal(lights.length, 1, "no light on her as she speaks")
  assert.deepEqual(lights[0]?.instance.origin, frame.voice?.at)
  // Shading: glyphless, so her @ keeps its glyph — and gone a moment later.
  assert.ok(lights[0]?.cells.every((cell) => cell.glyph === ""))
  side.build.advance(line.startMs + VOICE.lightMs + 1)
  assert.ok(!pulseFrameOf(side).sample.effects.some((effect) => effect.instance.recipe === "fx.light.flash"))
  // The light belongs to her words, not to her standing there: a Commander with no lines is never lit.
  const silent = fighting({}, true)
  assert.deepEqual(spokenIn(silent.build), [])
  silent.build.advance(line.startMs + 50)
  assert.ok(!pulseFrameOf(silent).sample.effects.some((effect) => effect.instance.recipe === "fx.light.flash"), "a light with nothing said")
  assert.equal(pulseFrameOf(silent).voice, undefined)
})

test("her voice changes nothing that resolves: the same round, the same states, events and regroup whether she speaks or not", () => {
  const sides = [fighting(), fighting({}, true)]
  const fingerprint = (side: BuildSide) => {
    const resolved = side.build.pulse?.resolved
    assert.ok(resolved !== undefined)
    return [resolved.timeline.stateHash, resolved.timeline.eventsHash, hashState(resolved.regroup.state)]
  }
  const [heard, silent] = sides.map(fingerprint)
  assert.deepEqual(silent, heard)
  assert.ok(spokenIn((sides[0] as BuildSide).build).length > 0, "she says nothing, so nothing is compared")
  // And played until its fight stops, the round goes straight on to the same next round either way.
  for (const side of sides) side.build.advance((side.build.pulse?.prelude.lengthMs ?? 0) + (side.build.pulse?.times.stopMs ?? 0) + 100)
  const next = sides.map((side) => {
    assert.equal(side.build.pulse, null, "the next Build Phase did not open as the fight stopped")
    return JSON.stringify(side.build.round.field ?? [])
  })
  assert.equal(new Set(next).size, 1, "what she said changed what the next round opens on")
})

test("the Activity Logs record what she said and when, once a line, and where it showed: beside her, or in the panel while she was out of view", () => {
  const lines = (side: BuildSide) => side.activity.entries().filter((entry) => entry.event === "voice.line").map((entry) => entry.props)
  const side = fighting()
  // What she says in the round, read before it goes straight on to the next Build Phase as its fight stops: a line
  // still to come then is never shown, so never recorded. (Its lines' times are the fight's own clock.)
  const pulse = side.build.pulse
  assert.ok(pulse !== null)
  const spoken = spokenIn(side.build).filter((line) => line.startMs < pulse.times.stopMs)
  const round = side.build.round.round?.number
  // Its first line said, it is watched again from its start ([r] Replay), then played until the fight stops and the
  // next Build Phase opens: every line is said again on screen, and recorded once.
  for (let ms = 0; ms <= 2000; ms += 250) side.build.advance(ms)
  assert.ok(lines(side).length > 0, "no line in the round's first seconds")
  side.build.dispatch({ kind: "pulse", control: "restart" })
  for (let ms = 2250; side.build.pulse !== null && ms <= 600_000; ms += 250) side.build.advance(ms)
  assert.equal(side.build.pulse, null, "the next Build Phase did not open as the fight stopped")
  assert.deepEqual(
    lines(side),
    spoken.map((line) => ({ speaker: "Vasse", round, second: Math.round(line.startMs / 100) / 10, moment: line.moment, line: line.text, shown: "beside" })),
  )
  // With the view far from her as a line begins, it was shown in the panel, and is recorded so.
  const away = fighting()
  away.build.dispatch({ kind: "look-at", x: 95, y: 39 })
  for (let ms = 0; away.build.pulse !== null && ms <= 600_000; ms += 250) away.build.advance(ms)
  assert.equal(lines(away)[0]?.["shown"], "panel")
  // The game's other filters still carry her lines: what the player did and what the game said.
  const interactions = ACTIVITY_FILTERS.find((filter) => filter.name === "Interactions")
  assert.ok(interactions !== undefined)
  assert.equal(filteredEntries(side.activity.entries(), interactions).filter((entry) => entry.event === "voice.line").length, spoken.length)
})

// --- At the floor --------------------------------------------------------------------------------------------

test("at 80 x 24: the room the armies' lines are checked against is the screen's, and every line she has fits it", () => {
  const side = fighting()
  assert.deepEqual([side.layout.frame.width, side.layout.frame.height], [MINIMUM.columns, MINIMUM.rows])
  // The panel's prose width, one column in from the divider; the map's width, a column a tile.
  assert.equal(side.layout.panelLimit - 1, BARK_ROOM.panelColumns)
  assert.equal(side.layout.viewport.width, BARK_ROOM.mapColumns)
  // Her lines: a few for every moment, each fitting both places, none saying a word the game no longer uses.
  const barks = ARMIES.commanders.find((commander) => commander.unit === VASSE)?.barks ?? {}
  assert.deepEqual(Object.keys(barks).sort(), [...BARK_MOMENTS].sort())
  for (const [moment, lines] of Object.entries(barks)) {
    assert.ok((lines?.length ?? 0) >= 3, `${moment} has fewer than three lines`)
    for (const line of lines ?? []) {
      assert.equal(barkProblem(line), null, line)
      assert.doesNotMatch(line, /\b(pulse|wave)s?\b/i, line)
      const words = line.split(" ").length
      assert.ok(words >= 3 && words <= 8, `"${line}" is ${words} words: a bark is three to eight`)
    }
  }
})

// A whole round's frames twice over: its cost grows with the round, so Bun's per-test limit is lifted.
test("at 80 x 24, her line in the panel stops above the controls, and beside her it stays on the map", { timeout: 120_000 }, () => {
  for (const away of [true, false]) {
    const side = fighting()
    // Looking far from her, her lines go to the panel until the view comes back for the round's last seconds.
    if (away) side.build.dispatch({ kind: "look-at", x: 95, y: 39 })
    // Until its fight stops, when the round goes straight on to the next Build Phase.
    const end = side.build.pulse?.times.homeMs ?? 0
    for (let ms = 0; ms <= end + 3000; ms += 150) {
      side.build.advance(ms)
      if (side.build.pulse === null) break
      const frame = compose(side)
      const text = frameToText(frame).split("\n")
      // The controls are where they always are, whole.
      const controls = text.slice(side.layout.panelLastRow - 1, side.layout.panelLastRow + 1).map((row) => row.slice(side.layout.panelColumn, side.layout.dividerColumn).trim())
      assert.match(controls[0] ?? "", /^\[(space|enter)\] (Pause|Resume|Next round)$/, `at ${ms} ms the controls read "${controls[0]}"`)
      assert.match(controls[1] ?? "", /^\[r\] Replay$/)
      // The frame's own lines are untouched: the map's border and the panel's divider. Where the view reaches the
      // battlefield's east edge, the map's own edge is drawn on that column (a solid, inverse-video cell: a blank as text).
      for (let row = side.layout.mapBox.top; row <= side.layout.mapBox.bottom; row += 1) {
        assert.match((text[row] ?? "").padEnd(side.layout.frame.width)[side.layout.mapBox.right] ?? "", /[|+ ]/, `at ${ms} ms something covers the map's east side`)
        assert.match((text[row] ?? "").padEnd(side.layout.frame.width)[side.layout.dividerColumn] ?? "", /[|+ ]/, `at ${ms} ms something covers the divider`)
      }
    }
  }
})

// --- Her aura's range ----------------------------------------------------------------------------------------

test("her aura's range: a diamond of the content's radius around her, washed on the ground under everything, while the fight is on", () => {
  // Silent, so no line of hers is drawn over the ground her aura reaches.
  const side = fighting({}, true)
  // Past the rally arrows, which run as the round begins and are drawn on the ground too.
  side.build.advance(5000)
  const pulse = pulseFrameOf(side)
  const aura = pulse.aura
  assert.ok(aura !== undefined, "no aura while the fight is on")
  assert.equal(aura.radius, auraOf(FIXTURE_REGISTRY.get(VASSE))?.radius)
  const her = pulse.sample.state.entities.find((each) => each.contentId === VASSE)
  assert.ok(her !== undefined)
  assert.deepEqual(aura.at, pulse.positions.get(her.ordinal), "the reach does not move with her as she is drawn")
  const frame = compose(side, {}, "truecolor")
  const washed = (cell: Coord): boolean => {
    const style = cellAt(frame, cell.x, cell.y).style
    return style.seeThrough?.role === "player.a" && style.seeThrough.alpha === AURA_WASH
  }
  const camera = side.build.state.camera
  const cellOf = (tile: Coord): Coord => cellForTile(side.layout, camera, tile)
  const key = (tile: Coord): string => `${tile.x},${tile.y}`
  // What stands, a body held where it fell, and what an effect is drawing a glyph on: each is drawn over the ground,
  // wash and all. (The held bodies joined the list when army groups came: one fell in her reach at this moment.)
  const covered = new Set([
    ...pulse.sample.state.entities.flatMap((each) => {
      const anchor = pulse.positions.get(each.ordinal) ?? each.anchor
      return FIXTURE_REGISTRY.get(each.contentId).footprint.map((offset) => key({ x: anchor.x + offset.x, y: anchor.y + offset.y }))
    }),
    ...pulse.sample.heldCorpses.flatMap((each) => FIXTURE_REGISTRY.get(each.contentId).footprint.map((offset) => key({ x: each.anchor.x + offset.x, y: each.anchor.y + offset.y }))),
    ...pulse.sample.effects.flatMap((effect) => effect.cells.filter((cell) => cell.glyph !== "").map((cell) => key(cell.tile))),
    key(side.build.state.cursor),
  ])
  let lit = 0
  const { at: centre, radius } = aura
  for (let dy = -radius - 1; dy <= radius + 1; dy += 1) {
    for (let dx = -radius - 1; dx <= radius + 1; dx += 1) {
      const tile: Coord = { x: centre.x + dx, y: centre.y + dy }
      // In range as range is measured: a row counts two columns, so the diamond is twice as wide as it is tall.
      const inside = footprintWithin(centre, [{ x: 0, y: 0 }], tile, [{ x: 0, y: 0 }], radius)
      if (covered.has(key(tile))) {
        // A unit in her reach keeps every colour of its own: it stands in the glow, untinted.
        if (pulse.sample.state.entities.some((each) => key(pulse.positions.get(each.ordinal) ?? each.anchor) === key(tile))) {
          assert.equal(washed(cellOf(tile)), false, `the unit at ${key(tile)} is washed`)
        }
        continue
      }
      assert.equal(washed(cellOf(tile)), inside, `${key(tile)} is ${inside ? "in range and not" : "out of range and"} washed`)
      if (inside) lit += 1
    }
  }
  assert.ok(lit > 5, "the range is barely drawn")
  // A glyphless write: every tier shows the same glyphs with the aura as without it.
  const { aura: _aura, ...withoutAura } = pulse
  for (const colors of COLOR_DEPTHS) {
    assert.equal(frameToText(compose(side, {}, colors)), frameToText(compose(side, { pulse: withoutAura }, colors)))
  }
  // Gone at cease fire: it guards a fight, and the walk home is not one. The round goes straight on as its fight stops,
  // so the cease fire is seen when the round is watched again.
  const stop = (side.build.pulse?.prelude.lengthMs ?? 0) + (side.build.pulse?.times.stopMs ?? 0)
  side.build.advance(stop + 10)
  side.build.dispatch({ kind: "replay-battle" })
  assert.ok(side.build.pulse !== null, "the last battle was not played again")
  side.build.advance(stop + 20)
  side.build.advance(2 * stop + 30)
  assert.equal(pulseFrameOf(side).aura, undefined)
})

test("her aura goes when she falls, and so does every line but her last words", () => {
  // A Skirmish she falls in: found wounded beside Dob Hunter's army, she falls in the round the screen opens on.
  const play = commanderFallsLevel().play
  const side = buildSide({ context: commanderFallsLevel().firstRound(), cursor: STARTER_START_CURSOR, startPulse: play.startPulse, nextRound: play.nextRound })
  side.build.dispatch({ kind: "pick-nexus", index: 0 })
  side.build.run([{ kind: "open-battle-round" }, { kind: "start-pulse" }])
  // The view on where she stands, so what she says is said beside her.
  side.build.dispatch({ kind: "look-at", x: 64, y: 21 })
  side.build.advance(0)
  const spoken = spokenIn(side.build)
  const last = spoken.at(-1)
  assert.ok(last !== undefined && last.moment === "falls", `her last line is not her last words: ${spoken.map((line) => line.moment).join(", ")}`)
  side.build.advance(last.startMs + lineLength(last.text).typeMs + 50)
  const pulse = pulseFrameOf(side)
  assert.equal(pulse.aura, undefined, "her aura outlives her")
  // Her last words are said where she fell, and no light marks them: she is gone from the tile.
  assert.equal(pulse.voice?.text, last.text)
  assert.ok(!pulse.sample.effects.some((effect) => effect.instance.recipe === "fx.light.flash"))
  // Whole on the map at some moment it is held up to be read: she fell in the thick of it, and a letter a unit stands on
  // is left out (the corruption law), so it is looked for a tenth of a second at a time.
  for (const colors of ["monochrome", "truecolor"] as const satisfies readonly ColorDepth[]) {
    let whole = false
    for (let at = last.startMs + lineLength(last.text).typeMs + 50; at < last.endMs - 400 && !whole; at += 100) {
      side.build.advance(at)
      whole = mapOf(compose(side, {}, colors), side).includes(quoted(last.text))
    }
    assert.ok(whole, `her last words are never whole on the map (${colors})`)
  }
})
