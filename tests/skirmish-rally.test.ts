// The rally point in a battle (the owner, 2026-11-26, F324: the stance goes; the troops gather at the rally point and
// hold it): build actions' `rally` — a tile, `HOME_NEXUS` or `ENEMY_NEXUS` — is the side's target for the whole Battle Round,
// and with none the default in front of its base, the tile the Skirmish screen starts on. Each rule is checked by
// counting where the units stand on the battlefield as the round ends; the report's `rally` is the second count.

import { ARMY_GROUP_DISTANCE } from "../src/engine/pulse/army-groups.ts"
import { test } from "node:test"
import assert from "node:assert/strict"
import { buildLayout } from "../src/build/layout.ts"
import { rallyCandidate } from "../src/build/rally-point.ts"
import type { BuildContext, BuildState } from "../src/build/state.ts"
import { createBuildState, nexusTile, withoutScene } from "../src/build/state.ts"
import type { BattleState, BuildActions, RoundReport } from "../src/battle/index.ts"
import { armyOf, beginBattle, defaultRallyTile, loadoutOf, playRound, readBuildActions } from "../src/battle/index.ts"
import { buildActionsOf, newSkirmishLevel, playedOf, positionOf, saveOfRound } from "../src/cli/skirmish-play.ts"
import type { BattlefieldState, RallyArea } from "../src/engine/state/types.ts"
import type { ContentRegistry } from "../src/content/index.ts"
import { followsRally } from "../src/engine/pulse/rally-area.ts"
import { readSave, saveText, newSetup, saveOf } from "../src/skirmish/save.ts"
import { roundLines } from "../src/skirmish/lines.ts"

/** A tile far off the march line on the Crossing: the top-left, on open ground, where no unit walks by default. */
const FLANK = { x: 25, y: 3 }

type Watched = Readonly<{ report: RoundReport; start: BattlefieldState; final: BattlefieldState; fighters: (state: BattlefieldState) => BattlefieldState["entities"] }>

/** Round 1 on the Crossing, Vasse against Vasse: side A builds two Barracks forward and rallies at `rally` (none: the
 *  default), side B builds nothing and holds at its own Nexus. */
function roundWith(rally: BuildActions["rally"]): Watched {
  const state: BattleState = beginBattle({ map: "crossing", seed: 1, rounds: 3, pulseTicks: 360, commanders: { A: "vasse", B: "vasse" } })
  const A: BuildActions = { power: 0, build: [{ building: "barracks", at: "forward" }, { building: "barracks", at: "forward" }], ...(rally === undefined ? {} : { rally }) }
  const B: BuildActions = { power: 0, build: [], rally: "HOME_NEXUS" }
  let registry: ContentRegistry | null = null
  const fighters = (battle: BattlefieldState): BattlefieldState["entities"] =>
    battle.entities.filter((entity) => entity.player === "A" && followsRally((registry as ContentRegistry).get(entity.contentId)))
  let start: BattlefieldState | null = null
  let final: BattlefieldState | null = null
  const played = playRound(state, { A, B }, (battle, _events, _registry, sides) => {
    registry = sides.A
    start ??= battle
    final = battle
  })
  return { report: played.report, start: start as unknown as BattlefieldState, final: final as unknown as BattlefieldState, fighters }
}

/** Whether a unit stands in `area` or within a tile of it. */
const at = (area: RallyArea, tile: Readonly<{ x: number; y: number }>): boolean =>
  tile.x >= area.x - 1 && tile.x <= area.x + area.width && tile.y >= area.y - 1 && tile.y <= area.y + area.height

/** How many of side A's fighting units stand at its rally point's area as the round ends, of how many. */
function gathered(round: Watched): Readonly<{ there: number; of: number; area: RallyArea }> {
  const area = round.start.rallyAreas?.A as RallyArea
  const own = round.fighters(round.final)
  return { there: own.filter((entity) => at(area, entity.anchor)).length, of: own.length, area }
}

test("a rally point on a tile: the troops go to its 3 x 3 and hold it to the round's end", { timeout: 60_000 }, () => {
  const round = roundWith(FLANK)
  const { there, of, area } = gathered(round)
  assert.deepEqual(area, { x: 24, y: 2, width: 3, height: 3 })
  assert.ok(of > 0 && there * 2 >= of, `only ${there} of ${of} fighting units stand at the rally point as the round ends`)
  assert.deepEqual(round.final.rallyAreas?.A, area, "the rally point was let go mid-round")
  assert.deepEqual(round.report.sides.A.rally, FLANK)
})

test("HOME_NEXUS: the troops gather round their own Nexus and hold it", { timeout: 60_000 }, () => {
  const round = roundWith("HOME_NEXUS")
  const { there, of, area } = gathered(round)
  // The Nexus's footprint and a ring of one: on the Crossing, side A's Nexus at 6,13.
  assert.deepEqual(area, { x: 5, y: 12, width: 5, height: 4 })
  assert.ok(of > 0 && there === of, `only ${there} of ${of} fighting units stand at their Nexus`)
  assert.equal(round.report.sides.A.rally, "HOME_NEXUS")
})

test("ENEMY_NEXUS: the troops march on the enemy's Nexus and stand at it", { timeout: 60_000 }, () => {
  const round = roundWith("ENEMY_NEXUS")
  const { there, of, area } = gathered(round)
  assert.deepEqual(area, { x: 62, y: 12, width: 5, height: 4 }, "not the enemy Nexus and a ring of one")
  assert.ok(of > 0 && there * 2 >= of, `only ${there} of ${of} fighting units reached the enemy Nexus`)
  assert.equal(round.report.sides.A.rally, "ENEMY_NEXUS")
  // Side B, holding at home, has the same area: its own Nexus and a ring.
  assert.deepEqual(round.start.rallyAreas?.B, area)
})

test("no rally point: the default in front of the base, the tile the Skirmish screen starts on", { timeout: 60_000 }, () => {
  const round = roundWith(undefined)
  const { there, of, area } = gathered(round)
  assert.deepEqual(round.report.sides.A.rally, { x: 24, y: 14 })
  assert.deepEqual(area, { x: 23, y: 13, width: 3, height: 3 })
  assert.ok(of > 0 && there * 2 >= of, `only ${there} of ${of} fighting units stand in front of the base`)
  const { context } = screenRound(null)
  assert.deepEqual(context.rallyDefault?.tile, round.report.sides.A.rally, "the screen's default rally point is not the battle's")
})

test("a rally point off the battlefield is refused and said, the troops at the default; one on rock goes to its nearest open ground", { timeout: 60_000 }, () => {
  const offMap = roundWith({ x: 500, y: 3 })
  assert.deepEqual(offMap.report.sides.A.rally, { x: 24, y: 14 })
  assert.ok(offMap.report.sides.A.refused.some((line) => line.startsWith("rally point at 500,3: off the battlefield")), offMap.report.sides.A.refused.join("; "))
  // The Crossing's ridge: rock down the middle column. Re-pinned for F338 (the owner, 2026-11-26: "even if we did [allow
  // the rally point on a rock], the units should still walk towards the intended location"): it was the default in
  // front of the base, it is now the nearest open ground, and the troops march there.
  const rock = roundWith({ x: 35, y: 0 })
  assert.deepEqual(rock.report.sides.A.rally, { x: 34, y: 0 })
  assert.ok(rock.report.sides.A.refused.some((line) => line.startsWith("rally point at 35,0: rock") && line.endsWith("the nearest open ground, 34,0")), rock.report.sides.A.refused.join("; "))
  assert.match(roundLines(rock.report).join("\n"), /rally point 34,0/u)
  // Its area is clipped to four open tiles by the rock and the battlefield's edge, so the troops gather round it: every
  // one within five tiles of it, none left at home.
  const area = rock.start.rallyAreas?.A as RallyArea
  const own = rock.fighters(rock.final)
  const near = (tile: Readonly<{ x: number; y: number }>): boolean => tile.x >= area.x - 5 && tile.x < area.x + area.width + 5 && tile.y >= area.y - 5 && tile.y < area.y + area.height + 5
  assert.ok(own.length > 0 && own.every((entity) => near(entity.anchor)), `not every fighting unit marched to the open ground beside the rock: ${own.map((entity) => `${entity.anchor.x},${entity.anchor.y}`).join(" ")}`)
})

test("a build file names its rally point, and says what is wrong with one it cannot read", () => {
  assert.deepEqual(readBuildActions({ build: [], rally: { x: 4, y: 5 } }).actions.rally, { x: 4, y: 5 })
  assert.equal(readBuildActions({ build: [], rally: "HOME_NEXUS" }).actions.rally, "HOME_NEXUS")
  assert.equal(readBuildActions({ build: [], rally: "ENEMY_NEXUS" }).actions.rally, "ENEMY_NEXUS")
  assert.deepEqual(readBuildActions({ build: [] }).problems, [])
  for (const rally of [{ x: 4 }, { x: -1, y: 2 }, { x: 1.5, y: 2 }, "25,3", "home", [25, 3]]) {
    const read = readBuildActions({ build: [], rally })
    assert.equal(read.actions.rally, undefined, JSON.stringify(rally))
    assert.ok(read.problems.some((problem) => problem.startsWith(`"rally" should be`)), JSON.stringify(rally))
  }
})

test("a save from before the rally point is refused by name, not opened half-read", () => {
  const setup = newSetup({ map: "crossing", seed: 3 })
  const battle = playRound(beginBattle({ map: "crossing", seed: 3, rounds: 8, pulseTicks: 360, commanders: { A: "vasse", B: "dob" } }), { A: { build: [] }, B: { build: [] } }).state
  const old = JSON.parse(saveText(saveOf(setup, battle))) as { state: { history: { sides: Record<string, Record<string, unknown>> }[] } }
  delete old.state.history[0]?.sides["A"]?.["rally"]
  const read = readSave(JSON.stringify(old))
  assert.equal(read.save, null)
  assert.match(read.problems.join("\n"), /^state\.history\[0\]: .*before the rally point/u)
})

// --- The Skirmish screen ---------------------------------------------------------------------------------------------

/** The first round's Build Phase of a Skirmish, with `rallyPoint` placed. */
function screenRound(rallyPoint: BuildState["rallyPoint"]): Readonly<{ play: ReturnType<typeof newSkirmishLevel>["play"]; context: BuildContext; state: BuildState }> {
  const level = newSkirmishLevel(1, { newSeed: () => 4242 })
  const context = withoutScene(level.firstRound())
  const viewport = buildLayout({ columns: 80, rows: 24 }, context.terrain).viewport
  const state = createBuildState(context, nexusTile(context) ?? { x: 0, y: 0 }, viewport)
  return { play: level.play, context, state: { ...state, rallyPoint } }
}

test("the Skirmish screen hands its rally point to the round, and it stays placed for the next", { timeout: 60_000 }, () => {
  const { play, context, state } = screenRound(FLANK)
  const buildActions = buildActionsOf(context, state)
  assert.deepEqual(buildActions.rally, FLANK)
  const resolved = play.startPulse(context, state)
  assert.ok(resolved !== null)
  const played = playedOf(resolved)
  assert.ok(played !== undefined)
  assert.deepEqual(played.report.sides.A.rally, FLANK)
  const next = play.nextRound(context, state, resolved)
  assert.ok(next !== null)
  assert.deepEqual(next.placedRallyPoint, FLANK, "the rally point did not carry to the next round")
})

test("the rally point unmoved is the battle's own default: the screen's build actions name none", () => {
  const defaulted = screenRound(null)
  assert.deepEqual(defaulted.context.rallyDefault?.tile, { x: 24, y: 14 })
  assert.equal(buildActionsOf(defaulted.context, defaulted.state).rally, undefined)
  // Rally point start at 100: no default on screen, the enemy Nexus named.
  const far = { ...defaulted.context }
  delete (far as { rallyDefault?: unknown }).rallyDefault
  assert.equal(buildActionsOf(far, defaulted.state).rally, "ENEMY_NEXUS")
})

test("Rally point start: each share is that far along the way, on open ground; 100 is the enemy Nexus; side B's mirrors A's", () => {
  const { context } = screenRound(null)
  const { battle } = positionOf(context)
  const content = { A: loadoutOf(armyOf(battle, "A"), battle.sides.A).registry, B: loadoutOf(armyOf(battle, "B"), battle.sides.B).registry }
  const xs = [10, 20, 30].map((share) => defaultRallyTile(battle, content, "A", share)?.x)
  assert.deepEqual(xs, [13, 18, 24], "the shares are not in order along the way")
  assert.equal(defaultRallyTile(battle, content, "A", 100), null)
  const b = defaultRallyTile(battle, content, "B")
  assert.ok(b !== null && b.x > 36, `side B's default ${JSON.stringify(b)} is not in front of its own base`)
})

test("a saved round keeps its rally point, and loading it reads it back", () => {
  const { context, state } = screenRound(FLANK)
  const save = saveOfRound(context, state)
  assert.deepEqual(save.buildActions?.p1?.rally, FLANK)
  const read = readSave(saveText(save))
  assert.deepEqual(read.problems, [])
  assert.deepEqual(read.save?.buildActions?.p1?.rally, FLANK)
})

// --- F338: the troops always march to the rally point --------------------------------------------------------------

// The owner, 2026-11-26: "if the UX shows that I can place the banner, then the units should march towards the new
// location". The Build Phase sees the battlefield as the last round left it; the enemy builds in secret and reveals with
// the player. A rally point on the enemy's Nexus whose ring the enemy builds shut that same round was refused by the
// round ("no ground to stand on there"), and the troops went to the default in front of their own base: they stayed
// home (found on the Crossing, seed 1, turtle against Dob, round 7: 24 spots the screen took, every one refused).

/** On Dob's Nexus on the Crossing (63,13, three wide and two tall): the Build Phase takes it on round 1. */
const ON_THEIR_NEXUS = { x: 64, y: 13 }

test("a rally point the enemy builds shut that round is still marched to: half the troops end at it", { timeout: 60_000 }, () => {
  const { context, state: opened } = screenRound(null)
  assert.equal(rallyCandidate(context, opened, ON_THEIR_NEXUS).refusal, null, "the screen refuses the spot")
  // The enemy, given the credits, builds Stashes (3 x 1) round its Nexus the same round: its ring has no open tile.
  const begun: BattleState = beginBattle({ map: "crossing", seed: 1, rounds: 3, pulseTicks: 360, commanders: { A: "vasse", B: "dob" } })
  const battle: BattleState = { ...begun, sides: { ...begun.sides, B: { ...begun.sides.B, credits: 400 } } }
  const ring = [[62, 12], [65, 12], [62, 15], [65, 15], [60, 13], [60, 14], [66, 13], [66, 14]] as const
  const A: BuildActions = { power: 0, build: [{ building: "barracks", at: "forward" }, { building: "barracks", at: "forward" }], rally: ON_THEIR_NEXUS }
  const B: BuildActions = { power: 0, build: ring.map(([x, y]) => ({ building: "stash", x, y })), rally: "HOME_NEXUS" }
  let registry: ContentRegistry | null = null
  let start: BattlefieldState | null = null
  let final: BattlefieldState | null = null
  const { report } = playRound(battle, { A, B }, (each, _events, _registry, sides) => {
    registry = sides.A
    start ??= each
    final = each
  })
  assert.equal(report.sides.B.built.length, ring.length, `the enemy did not build its ring shut: ${report.sides.B.refused.join("; ")}`)
  assert.deepEqual(report.sides.A.rally, ON_THEIR_NEXUS, `the round refused the spot: ${report.sides.A.refused.join("; ")}`)
  const area = (start as unknown as BattlefieldState).rallyAreas?.A as RallyArea
  assert.deepEqual(area, { x: 62, y: 12, width: 5, height: 4 }, "not the Nexus and a ring of one")
  const fighters = (final as unknown as BattlefieldState).entities.filter((entity) => entity.player === "A" && followsRally((registry as ContentRegistry).get(entity.contentId)))
  // At it: within an army group's range of the area (5 tiles, a row counting two), the default in front of their base
  // being forty columns west. Since army groups the troops march closed up and breach the Stashes on the ring's west
  // side together, so most end a tile or two short of the ring itself, fighting at it.
  const near = (tile: Readonly<{ x: number; y: number }>): boolean =>
    Math.max(area.x - tile.x, 0, tile.x - (area.x + area.width - 1)) + 2 * Math.max(area.y - tile.y, 0, tile.y - (area.y + area.height - 1)) <= ARMY_GROUP_DISTANCE
  const there = fighters.filter((entity) => near(entity.anchor)).length
  assert.ok(fighters.length > 0 && there * 2 >= fighters.length, `only ${there} of ${fighters.length} fighting units reached the rally point`)
})
