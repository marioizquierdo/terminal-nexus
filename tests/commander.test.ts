// The Commander (pulse.md): a persistent `@` on the units layer who, when she falls, is absent for the
// rest of that round's Pulse and for as many whole rounds after it as her definition says (`roundsOut`: none for
// Vasse), and is then restored beside her side's Nexus. The battle engine's half is that it knows nothing of her, so
// her death decides nothing; the half between rounds is the absence and the restoration (`src/between-rounds/commander.ts`),
// proven on a named fixture (`tests/commander-fixture.ts`) that hashes the same on every run and both runtimes,
// played with Vasse as she is and with a test-only Vasse who sits one round out, or two. What a player reads of
// it is tests/commander-screen.test.ts.

import { test } from "node:test"
import assert from "node:assert/strict"
import { starterTerrain } from "./starter-fixture.ts"
import { FIXTURE_REGISTRY, createRegistry } from "../src/content/index.ts"
import type { ContentRegistry } from "../src/content/index.ts"
import { artFor } from "../src/content/art.ts"
import { footprintSteps } from "../src/engine/geometry/coords.ts"
import { fallen, openingState, regroup, restoreCommanders, roundsOutOf } from "../src/between-rounds/index.ts"
import type { Absence } from "../src/between-rounds/index.ts"
import { ARMIES } from "../src/armies/index.ts"
import { hashState } from "../src/engine/state/serialize.ts"
import type { BattlefieldState } from "../src/engine/state/types.ts"
import { entityGlyph } from "../src/view/theme.ts"
import { FIXTURE_BASE, VASSE, playWithCommanders, sittingOut } from "./commander-fixture.ts"
import type { FixtureRound } from "./commander-fixture.ts"

const terrain = starterTerrain()
const registry = FIXTURE_REGISTRY
const NEXUS = "building.citizen.nexus"

type Round = FixtureRound
const STARTER_STANDING = FIXTURE_BASE

const vasseIn = (state: BattlefieldState) => state.entities.filter((entity) => entity.contentId === VASSE)

// --- Vasse -------------------------------------------------------------------------------------------

test("Vasse is a Commander: a persistent @ on the units layer, who walks out with her starting package", () => {
  const vasse = registry.get(VASSE)
  assert.equal(vasse.commander, true)
  assert.equal(vasse.layer, "units")
  assert.deepEqual(artFor(VASSE), ["@"])
  // The one glyph that is not a letter: the same for either side, so neither case can hide her.
  assert.equal(entityGlyph(VASSE, "A", { x: 0, y: 0 }), "@")
  assert.equal(entityGlyph(VASSE, "B", { x: 0, y: 0 }), "@")
  // The Commanders are Vasse, Averno and Dob, each with a glyph that is not a letter: hers `@`, his `&`, Dob's `$`.
  assert.deepEqual(registry.ids().filter((id) => registry.get(id).commander === true).sort(), ["unit.citizen.averno", VASSE, "unit.ravel.dob"])
  assert.deepEqual(artFor("unit.citizen.averno"), ["&"])
  assert.deepEqual(artFor("unit.ravel.dob"), ["$"])

  // Her army names her, and a battle sets her down with her starting package (`src/battle/round-opening.ts`).
  assert.equal(ARMIES.commanders.find((commander) => commander.id === "vasse")?.unit, VASSE)

  // Persistent: round 2 opens with the same Vasse, her id, her ordinal and her health, home at the Nexus.
  const [round1, round2] = playWithCommanders(registry, false)
  assert.ok(round1 !== undefined && round2 !== undefined)
  const [first] = vasseIn(round1.pulse.states[0] as BattlefieldState)
  assert.ok(first !== undefined, "round 1 opened without her")
  const survived = vasseIn(round1.pulse.final)[0]
  assert.ok(survived !== undefined, "she fell in round 1 beside her line")
  const [again] = vasseIn(round2.pulse.states[0] as BattlefieldState)
  assert.ok(again !== undefined)
  assert.deepEqual([again.id, again.ordinal, again.hp], [first.id, first.ordinal, survived.hp])
  // Between the rounds she stays on the battlefield and regroups with her army, the same unit (no walk home any more).
  assert.ok(regroup(round1.pulse.final, registry).paths.some((path) => path.ordinal === first.ordinal))
})

// --- The named fixture: she falls, and the Nexus restores her as the next round opens ----------------

test("she falls in round 1 and is gone for the rest of it; her death ends nothing", () => {
  const [round1] = playWithCommanders()
  assert.ok(round1 !== undefined)
  const { pulse } = round1
  assert.equal(vasseIn(pulse.states[0] as BattlefieldState).length, 1, "round 1 opened without her")
  const died = pulse.events.find((event) => event.kind === "entity.died" && event.contentId === VASSE)
  assert.ok(died !== undefined, "she did not fall")
  assert.ok(pulse.states.slice(died.tick).every((state) => vasseIn(state).length === 0), "she came back during the Pulse she fell in")
  // The fight went on without her, to the runners' end; the Nexus, not she, is what a side loses by.
  assert.ok((pulse.final.outcome?.tick ?? 0) > died.tick)
  assert.deepEqual([pulse.final.outcome?.winner, pulse.final.outcome?.reason], ["A", "annihilation"])
  // Vasse sits no round out: due back as the very next round opens.
  assert.equal(registry.get(VASSE).roundsOut, 0)
  assert.deepEqual(fallen(pulse.events, registry, 1), [{ player: "A", contentId: VASSE, fellInRound: 1, returnsInRound: 2 }])
  // A Commander who sits rounds out is due back that many rounds later.
  assert.deepEqual(fallen(pulse.events, sittingOut(1), 1), [{ player: "A", contentId: VASSE, fellInRound: 1, returnsInRound: 3 }])
  assert.deepEqual(fallen(pulse.events, sittingOut(2), 1), [{ player: "A", contentId: VASSE, fellInRound: 1, returnsInRound: 4 }])
})

/** Round `round` opened with her restored: a new body at full health, on a tile touching the Nexus. */
function assertRestored(rounds: readonly Round[], round: number): void {
  const opened = rounds[round - 1]
  const first = vasseIn(rounds[0]?.pulse.states[0] as BattlefieldState)[0]
  assert.ok(opened !== undefined && first !== undefined)
  assert.equal(opened.restored.length, 1)
  const [back] = vasseIn(opened.pulse.states[0] as BattlefieldState)
  assert.ok(back !== undefined, `round ${round} opened without her`)
  assert.notEqual(back.ordinal, first.ordinal, "a restored Commander is a new body, not the fallen one")
  assert.equal(back.player, "A")
  assert.equal(back.hp, registry.get(VASSE).maxHp)
  const nexus = (opened.pulse.states[0] as BattlefieldState).entities.find((entity) => entity.contentId === NEXUS)
  assert.ok(nexus !== undefined)
  assert.equal(footprintSteps(back.anchor, registry.get(VASSE).footprint, nexus.anchor, registry.get(NEXUS).footprint), 1, "she was not set down touching the Nexus")
}

test("the Nexus restores her as round 2 opens: no round is played without her", () => {
  const rounds = playWithCommanders()
  const [round1, round2, round3] = rounds
  assert.ok(round1 !== undefined && round2 !== undefined && round3 !== undefined)
  assert.deepEqual(round1.absent, [{ player: "A", contentId: VASSE, fellInRound: 1, returnsInRound: 2 }])
  assertRestored(rounds, 2)
  assert.ok(round2.absent.every((absence) => absence.fellInRound === 2), "she was still out after round 2 opened")
  // And the battle went on, every round won by her side: nothing about her decides it.
  assert.ok(rounds.every((round) => round.pulse.final.outcome?.winner === "A"))
})

test("a Commander who sits one round out: round 2 is played without her from its Build Phase to its end, and the Nexus restores her for round 3", () => {
  const rounds = playWithCommanders(sittingOut(1))
  const [, round2, round3] = rounds
  assert.ok(round2 !== undefined && round3 !== undefined)

  // Round 2: out, in every state of it, and nothing restored at its start.
  assert.deepEqual(round2.restored, [])
  assert.ok(round2.pulse.states.every((state) => vasseIn(state).length === 0), "she was on the battlefield in round 2")
  assert.deepEqual(round2.absent, [{ player: "A", contentId: VASSE, fellInRound: 1, returnsInRound: 3 }])

  // Round 3: back as it opens.
  assertRestored(rounds, 3)
  assert.deepEqual(round3.absent, [])
})

test("a Commander who sits two rounds out is out for the rest of the three rounds", () => {
  const rounds = playWithCommanders(sittingOut(2))
  const [, round2, round3] = rounds
  assert.ok(round2 !== undefined && round3 !== undefined)
  for (const round of [round2, round3]) {
    assert.deepEqual(round.restored, [])
    assert.ok(round.pulse.states.every((state) => vasseIn(state).length === 0), "she was on the battlefield while she sat out")
    assert.deepEqual(round.absent, [{ player: "A", contentId: VASSE, fellInRound: 1, returnsInRound: 4 }])
  }
  // A fourth round would open with her: due in round 4, the Nexus sets her down as it opens.
  const fourth = restoreCommanders(regroup(round2.pulse.final, registry).state, round2.absent, 4, registry)
  assert.equal(fourth.restored.length, 1)
  assert.deepEqual(fourth.absent, [])
})

test("the named fixture is the same every run, and on both runtimes, whatever she sits out", () => {
  const fingerprint = (rounds: readonly Round[]) => rounds.map((round) => [hashState(round.pulse.final), round.pulse.events.length, JSON.stringify(round.absent)])
  for (const [out, pinned] of [
    [0, PINNED_ROUNDS],
    [1, PINNED_SITTING_OUT],
  ] as const) {
    const play = () => playWithCommanders(out === 0 ? registry : sittingOut(out))
    const first = fingerprint(play())
    for (let run = 0; run < 5; run += 1) assert.deepEqual(fingerprint(play()), first)
    // Pinned: Node and Bun run this same line, so a runtime that resolves a round differently fails here.
    assert.deepEqual(
      first.map(([hash]) => hash),
      pinned,
      `sitting ${out} out`,
    )
  }
})

// The three rounds as the rules play them: By the Book guarding her, the five runners making sure she falls in round 1,
// her line beating them after, and every rule a Battle Round walks by. Round 1 is the same whatever she sits out; from
// round 2 on, Vasse, back beside the Nexus, fights in it. These were the Story level "The Commander falls" until Story
// stopped (the owner, 2026-11-26), and were pinned again then, on the fixture's own forces. Round 3 pinned again when
// army groups came: her line, formed up on its rally point, meets the runners in ranks. Rounds 2 and 3 again when the
// regroup came to step a fighting group back and form each group where it stands (F343, F344), and army groups to answer
// a fight in their alert range (F346).
// Pinned again because content ids came to say building instead of structure: the same battle, hashed under the new ids.
const PINNED_ROUNDS = [
  "f4279379efc2742f8540777de935f21c911f9b48037217f661428c786f63ab25",
  "a26ae6caf2bd58accb2fc1c3e550fab6078b5e017770dc21591014fce6b3ac24",
  "ff40158679ecba650bcfee36a450e187d2de703dd03e38deb173e57e0d2e69f0",
]

// The same three rounds with a test-only Vasse who sits one round out: the rule as it stood before Vasse came back at
// once. Rounds 2 and 3 pinned again for the regroup by army group and the alert range, as above.
const PINNED_SITTING_OUT = [
  "f4279379efc2742f8540777de935f21c911f9b48037217f661428c786f63ab25",
  "ea1377c63759e005bb56d09152b23bdbab3923797b4ea1e78dfe2c701a765efa",
  "a2b1578bff939e52929636da18f7e19f09efba9eaa6f56524dad8178f13d531e",
]

// --- The rule's edges --------------------------------------------------------------------------------

test("how many rounds a Commander sits out is a whole number from 0, and only a Commander has one", () => {
  const vasse = registry.get(VASSE)
  const trooper = registry.get("unit.citizen.trooper")
  assert.doesNotThrow(() => createRegistry([{ ...vasse, roundsOut: 2 }]))
  // Saying nothing is sitting none out.
  const { roundsOut: _none, ...unsaid } = vasse
  assert.equal(roundsOutOf(createRegistry([unsaid]), VASSE), 0)
  assert.equal(roundsOutOf(sittingOut(2), VASSE), 2)
  assert.throws(() => createRegistry([{ ...vasse, roundsOut: -1 }]), /whole number from 0/)
  assert.throws(() => createRegistry([{ ...vasse, roundsOut: 1.5 }]), /whole number from 0/)
  assert.throws(() => createRegistry([{ ...trooper, roundsOut: 1 }]), /only a Commander sits rounds out/)
})

test("a Commander due back with no Nexus standing stays absent until there is one", () => {
  const due: Absence = { player: "A", contentId: VASSE, fellInRound: 1, returnsInRound: 3 }
  const withNexus = openingState({ terrain, registry, buildings: STARTER_STANDING, setup: { seed: 1, pulseTicks: 10, forces: [] } })
  const noNexus: BattlefieldState = { ...withNexus, entities: withNexus.entities.filter((entity) => entity.contentId !== NEXUS) }

  const early = restoreCommanders(withNexus, [due], 2, registry)
  assert.deepEqual([early.restored, early.absent], [[], [due]], "she came back a round early")
  assert.equal(early.state, withNexus)

  const nowhere = restoreCommanders(noNexus, [due], 3, registry)
  assert.deepEqual([nowhere.restored, nowhere.absent], [[], [due]])
  assert.equal(vasseIn(nowhere.state).length, 0)

  const later = restoreCommanders(withNexus, [due], 4, registry)
  assert.equal(later.restored.length, 1)
  assert.deepEqual(later.absent, [])
  const [restored] = vasseIn(later.state)
  assert.ok(restored !== undefined)
  assert.equal(restored.ordinal, withNexus.nextOrdinal)
  assert.equal(later.state.nextOrdinal, withNexus.nextOrdinal + 1)
})

test("Vasse's health is her own, settled at 80, and a carried Commander never has more than her content allows", () => {
  // The Experiment "Vasse's health" was felt and settled at 80: her health is her army's data now.
  assert.equal(registry.get(VASSE).maxHp, 80)
  // A content whose most is lowered between rounds (a mod, a later power): a Vasse carried at 70 opens at the new 20.
  const tuned = createRegistry(registry.ids().map((id) => (id === VASSE ? { ...registry.get(id), maxHp: 20 } : registry.get(id))))
  const opening = openingState({
    terrain,
    registry,
    buildings: STARTER_STANDING,
    setup: { seed: 1, pulseTicks: 10, forces: [{ player: "A", muster: { x: 22, y: 10 }, units: [VASSE] }] },
  })
  const carried: BattlefieldState = { ...opening, entities: opening.entities.map((entity) => (entity.contentId === VASSE ? { ...entity, hp: 70 } : entity)) }
  const next = openingState({ terrain, registry: tuned, buildings: [], setup: { seed: 1, pulseTicks: 10, forces: [] }, carried })
  assert.equal(vasseIn(next)[0]?.hp, 20)
  // Nothing else is touched: every other carried entity keeps its health.
  for (const entity of next.entities.filter((candidate) => candidate.contentId !== VASSE)) {
    assert.equal(entity.hp, carried.entities.find((before) => before.ordinal === entity.ordinal)?.hp)
  }
})
