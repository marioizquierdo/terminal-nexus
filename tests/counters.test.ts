// Units that counter each other (milestone 12's first content pass): each counter sandbox played to its result, the
// two rules that make the counters work (a melee attack from the ground never reaches a flyer; a sapper's charge breaks
// buildings only), and the brief and the reactive script that read and buy the answers. Each outcome is counted a
// second way from the events: who fell, and what hit whom.

import { test } from "node:test"
import assert from "node:assert/strict"
import type { DomainEvent } from "../src/engine/events/types.ts"
import { reachesAir } from "../src/content/types.ts"
import { FIXTURE_REGISTRY } from "../src/content/index.ts"
import { ARMY_CONTENT } from "../src/content/army-content.ts"
import type { BattleSetup } from "../src/battle/index.ts"
import { answerOf, beginBattle, briefOf, SCRIPTED } from "../src/battle/index.ts"
import { playSandbox } from "./helpers.ts"

const contentOf = (events: readonly DomainEvent[], id: string): string | undefined => {
  for (const event of events) if (event.kind === "entity.spawned" && event.entity === id) return event.contentId
  return undefined
}
const died = (events: readonly DomainEvent[], player: "A" | "B") => events.filter((event) => event.kind === "entity.died" && event.player === player)
const destroyed = (events: readonly DomainEvent[]) => events.filter((event) => event.kind === "building.destroyed")
const winner = (events: readonly DomainEvent[]): string | undefined => {
  const ended = events.find((event) => event.kind === "pulse.ended")
  return ended?.kind === "pulse.ended" ? (ended.winner ?? undefined) : undefined
}

test("a melee attack from the ground never reaches a flyer; a flyer's, a ranged one and a blast still do", () => {
  const def = (id: string) => ARMY_CONTENT.find((entry) => entry.definition.id === id)?.definition ?? FIXTURE_REGISTRY.get(id)
  assert.equal(reachesAir(def("unit.citizen.trooper")), false, "a trooper's melee")
  assert.equal(reachesAir(def("unit.ravel.runner")), false, "a runner's melee")
  assert.equal(reachesAir(def("unit.citizen.marksman")), true, "a marksman's shot")
  assert.equal(reachesAir(def("unit.ravel.buzzard")), true, "a flyer's own melee")
  assert.equal(reachesAir(def("unit.ravel.bomber")), true, "a contact burst")
})

test("air over a melee wall (counter-air-over-wall): the troopers never take a corsair as their target, and lose", { timeout: 60_000 }, async () => {
  const { run } = await playSandbox("counter-air-over-wall.save.json")
  assert.equal(winner(run.events), "A")
  assert.equal(died(run.events, "A").length, 0, "a corsair fell")
  assert.equal(died(run.events, "B").length, 6)
  // Counted a second way: no trooper chose a corsair, and no corsair took a hit.
  const troopers = run.initialState.entities.filter((entity) => entity.player === "B").map((entity) => entity.id)
  assert.ok(!run.events.some((event) => event.kind === "target.selected" && troopers.includes(event.entity) && event.target.startsWith("A:")), "a trooper took a flyer as its target")
  assert.ok(!run.events.some((event) => event.kind === "damage.applied" && event.entity.startsWith("A:")), "a corsair was hit")
})

test("flak over air (counter-flak-over-air): three gunners bring down three corsairs, the same credits, and lose at most one", { timeout: 60_000 }, async () => {
  const { run } = await playSandbox("counter-flak-over-air.save.json")
  assert.equal(winner(run.events), "B")
  assert.equal(died(run.events, "A").length, 3)
  assert.ok(died(run.events, "B").length <= 1, `${died(run.events, "B").length} gunners fell`)
})

test("a swarm over flak (counter-swarm-over-flak): a flak gunner never aims at the ground, so runners win without a loss", { timeout: 60_000 }, async () => {
  const { run } = await playSandbox("counter-swarm-over-flak.save.json")
  assert.equal(winner(run.events), "A")
  assert.equal(died(run.events, "A").length, 0)
  assert.ok(!run.events.some((event) => event.kind === "attack.launched" && event.attacker.startsWith("B:")), "a gunner fired at the ground")
})

test("a Turret wall over a swarm, and sappers over the same wall: the same credits, a different answer", { timeout: 60_000 }, async () => {
  const swarm = (await playSandbox("counter-wall-over-swarm.save.json")).run
  assert.equal(winner(swarm.events), "B")
  assert.equal(destroyed(swarm.events).length, 0, "the swarm broke a Turret")
  const sappers = (await playSandbox("counter-sapper-over-wall.save.json")).run
  const broken = destroyed(sappers.events)
  assert.ok(broken.length >= 4, `the sappers broke only ${broken.length}`)
  // Counted a second way: every building that fell fell to a sapper's burst.
  for (const event of broken) assert.ok(event.kind === "building.destroyed" && event.killer !== null && contentOf(sappers.events, event.killer) === "unit.ravel.sapper", `${event.entity} fell to something else`)
})

test("an army over sappers (counter-army-over-sapper): a sapper's charge breaks buildings only, so troops stop it unharmed", { timeout: 60_000 }, async () => {
  const { run } = await playSandbox("counter-army-over-sapper.save.json")
  assert.equal(winner(run.events), "B")
  assert.equal(died(run.events, "A").length, 4)
  assert.equal(died(run.events, "B").length, 0, "a defender fell")
  assert.equal(destroyed(run.events).length, 0, "the Practice Barracks fell")
  // Counted a second way: whatever a sapper's burst caught, no unit took damage from a sapper.
  const sappers = new Set(run.initialState.entities.filter((entity) => entity.contentId === "unit.ravel.sapper").map((entity) => entity.id))
  assert.ok(!run.events.some((event) => event.kind === "damage.applied" && sappers.has(event.source) && !event.entity.includes("barracks")), "a sapper hurt a unit")
})

const setup = (extra: Partial<BattleSetup> = {}): BattleSetup => ({ map: "pocket", seed: 2, rounds: 3, pulseTicks: 240, commanders: { A: "vasse", B: "dob" }, ...extra })

test("the brief says what flies and what goes for one kind of thing alone, and counts no strength for flak", () => {
  const citizen = briefOf(beginBattle(setup()), "A").data
  const flak = citizen.buildings.find((building) => building.id === "flak-nest")
  assert.ok(flak !== undefined)
  assert.equal(flak.hunts, "air")
  assert.equal(flak.strength, 0, "a gunner brings nothing to a fight between armies on the ground")
  assert.match(flak.spawns ?? "", /goes for flyers only/u)
  assert.match(citizen.buildings.find((building) => building.id === "barracks")?.spawns ?? "", /cannot reach a flyer/u)
  const ravel = briefOf(beginBattle(setup()), "B").data
  const roost = ravel.buildings.find((building) => building.id === "roost")
  const yard = ravel.buildings.find((building) => building.id === "wreck-yard")
  assert.equal(roost?.flies, true)
  assert.match(roost?.spawns ?? "", /flies over rock and walls/u)
  assert.equal(yard?.hunts, "buildings")
  assert.match(yard?.spawns ?? "", /to buildings only/u)
  assert.deepEqual(citizen.enemy.air, { units: 0, buildings: 0 })
  assert.equal(citizen.enemy.guns, 0)
})

test("the reactive script buys the answer to what it sees: flak against flyers, sappers against a wall of guns", () => {
  const citizen = briefOf(beginBattle(setup()), "A").data
  assert.equal(answerOf(citizen, citizen.credits), undefined, "nothing to answer")
  const flyers = { ...citizen, enemy: { ...citizen.enemy, air: { units: 3, buildings: 0 } } }
  assert.equal(answerOf(flyers, flyers.credits)?.building.id, "flak-nest")
  const plan = SCRIPTED.reactive!(flyers)
  assert.ok(plan.build.some((placement) => placement.building === "flak-nest"), "no Flak Nest bought")
  assert.match(plan.note ?? "", /Flak Nest against their flyers/u)
  assert.equal(answerOf(flyers, 39), undefined, "not within its credits")
  // A Wreck Yard needs a Den standing: open, it is bought against two guns or more, never one.
  const ravel = briefOf(beginBattle(setup()), "B").data
  const open = { ...ravel, buildings: ravel.buildings.map((building) => (building.id === "wreck-yard" ? { ...building, open: true } : building)) }
  assert.equal(answerOf({ ...open, enemy: { ...open.enemy, guns: 1 } }, open.credits), undefined)
  assert.equal(answerOf({ ...open, enemy: { ...open.enemy, guns: 2 } }, open.credits)?.building.id, "wreck-yard")
  assert.equal(answerOf({ ...ravel, enemy: { ...ravel.enemy, guns: 2 } }, ravel.credits), undefined, "a locked Wreck Yard is not bought")
})
