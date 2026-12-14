// How a battle is measured (docs/system-design/measurement.md, src/measure/): a battle's record says who won, what
// each side lost, how long units stood blocked and how tight an army met the enemy; a pairing and a story level are
// recorded round by round; and the same inputs measure the same every run.

import { test } from "node:test"
import assert from "node:assert/strict"
import { measurePairing, measureSave, spreadOf, STALL_TICKS, summaryLines } from "../src/measure/index.ts"
import type { Measurement } from "../src/measure/index.ts"
import { loadSandbox } from "./helpers.ts"

test("a spread is how far, on average, points stand from their middle, a row counting two columns", () => {
  assert.equal(spreadOf([]), 0)
  assert.equal(spreadOf([{ x: 3, y: 3 }]), 0)
  // Two points four columns apart stand two columns from their middle.
  assert.equal(spreadOf([{ x: 0, y: 0 }, { x: 4, y: 0 }]), 2)
  // Two points two rows apart stand one row, two columns, from theirs.
  assert.equal(spreadOf([{ x: 0, y: 0 }, { x: 0, y: 2 }]), 2)
})

test("a hauler before a gap too narrow for it stands for good: measured as stalled, and never strikes", async () => {
  const opening = await loadSandbox("hauler-two-tile-gap.save.json")
  const run = measureSave(opening, opening.seed)
  assert.equal(run.battle.winner, null)
  assert.equal(run.battle.reason, "tick-limit")
  assert.equal(run.battle.sides.A.firstContact, null)
  assert.equal(run.battle.sides.A.stalled, 1)
  assert.ok(run.battle.sides.A.longestBlocked >= STALL_TICKS)
})

test("a squad that reaches its target is measured by when it first struck and how tight it stood", async () => {
  const opening = await loadSandbox("route-crowd.save.json")
  const run = measureSave(opening, 1)
  assert.equal(run.battle.winner, "A")
  assert.equal(run.battle.reason, "nexus-destroyed")
  assert.equal(run.battle.sides.B.structuresLost, 1)
  assert.ok(run.battle.sides.A.firstContact !== null && run.battle.sides.A.firstContact > 0)
  assert.equal(run.battle.sides.A.unitsAtContact, 8)
  assert.ok((run.battle.sides.A.spreadAtContact ?? 0) > 0)
  assert.ok(run.battle.sides.A.dealt >= 400, "the Nexus's health is what it dealt, at least")
  assert.deepEqual(measureSave(opening, 1), run, "the same sandbox and seed measured twice differ")
})

test("a pairing is measured round by round: the hands dealt, the card kept, each battle and the Nexus left", () => {
  const setup = { map: "pocket", seed: 3, rounds: 2, pulseTicks: 240, commanders: { A: "vasse", B: "dob" } }
  const pairing = measurePairing(setup, { A: "balanced", B: "balanced" })
  assert.ok(pairing.rounds.length >= 1 && pairing.rounds.length <= 2)
  for (const round of pairing.rounds) {
    assert.ok(round.battle.ticks > 0 && round.battle.ticks <= 240)
    for (const side of ["A", "B"] as const) {
      assert.ok(round.sides[side].nexus <= round.sides[side].nexusMost)
      assert.ok(round.sides[side].kept === null || round.sides[side].hand.includes(round.sides[side].kept))
    }
  }
  assert.deepEqual(measurePairing(setup, { A: "balanced", B: "balanced" }), pairing)
})

test("a measurement says in plain words what it found", async () => {
  const opening = await loadSandbox("route-dead-end.save.json")
  const measurement: Measurement = {
    spec: "test",
    build: "abc1234",
    date: "2026-10-20",
    routing: "the greedy step",
    msPerTick: 0.25,
    saves: [measureSave(opening, 1), measureSave(opening, 2)],
    pairings: [],
    levels: [],
  }
  const text = summaryLines(measurement).join("\n")
  assert.match(text, /routes: the greedy step/u)
  assert.match(text, /route-dead-end\s+A won 2\/2/u)
  assert.match(text, /stalled units 0/u)
})

test("an early hand's luck is how the cards it kept did in the other pairings, each pairing's own left out", async () => {
  const { luckByCards } = await import("../src/measure/index.ts")
  type Pairing = Parameters<ReturnType<typeof luckByCards>>[0]
  const side = (keptId: string | null) => ({ hand: [], kept: keptId === null ? null : ("common" as const), keptId, nexus: 0, nexusMost: 400 })
  const battle = { ticks: 0, winner: null, reason: "time", sides: {} } as unknown as Pairing["rounds"][number]["battle"]
  const pairing = (a: string | null, b: string | null, winner: "A" | "B"): Pairing =>
    ({
      commanders: { A: "vasse", B: "vasse" },
      players: { A: "s", B: "s" },
      map: "crossing",
      seed: 1,
      result: { winner, by: "nexus", round: 2 },
      rounds: [{ round: 1, battle, sides: { A: side(a), B: side(b) } }],
    }) as unknown as Pairing
  // A strong card wins both other pairings it was kept in; a weak one loses both.
  const others = [pairing("strong", "weak", "A"), pairing("weak", "strong", "B")]
  const judged = pairing("strong", "weak", "B")
  const luck = luckByCards([...others, judged])
  assert.equal(luck(judged, "A"), 1, "the strong card's record, without this pairing's loss")
  assert.equal(luck(judged, "B"), 0)
  // A card no other pairing kept counts as even.
  const alone = pairing("new", null, "A")
  assert.equal(luckByCards([alone])(alone, "A"), 0.5)
  assert.equal(luckByCards([alone])(alone, "B"), 0)
})
