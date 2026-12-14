// Measuring battles the same way before and after a rule changes (docs/system-design/measurement.md): the spec of
// what is played (`spec.ts`), the battles themselves (`suites.ts`), a battle's record (`battle.ts`), and the plain
// words a measurement says (`summary.ts`); and a spec split into processes and merged back (`merge.ts`). `runSpec`
// plays a whole spec; the command around it (`bin/measure.ts`) reads the maps, keeps time and writes the result down.
// Story's levels were a third part until Story stopped (the owner, 2026-11-26); a record written before still reads.

import type { BattleOpening } from "../skirmish/opening/types.ts"
import type { MeasureSpec } from "./spec.ts"
import { playerPairs } from "./spec.ts"
import type { PairingMeasure, SaveMeasure } from "./suites.ts"
import { measurePairing, measureSave } from "./suites.ts"

export * from "./battle.ts"
export * from "./layouts.ts"
export * from "./merge.ts"
export * from "./spec.ts"
export * from "./suites.ts"
export { luckByCards, summaryLines } from "./summary.ts"

export type SpecInputs = Readonly<{
  /** The maps to play, already read. */
  saves: readonly BattleOpening[]
  /** Which parts to play: any of "saves", "pairings". */
  parts: ReadonlySet<string>
  /** Told of each battle as it is played, for a line on the console. */
  progress?: (line: string) => void
}>

export type SpecResult = Readonly<{
  saves: readonly SaveMeasure[]
  pairings: readonly PairingMeasure[]
  /** Every tick played, for the time a tick took. */
  ticks: number
}>

/** Plays everything `spec` names, in a fixed order. */
export function runSpec(spec: MeasureSpec, inputs: SpecInputs): SpecResult {
  const say = inputs.progress ?? (() => {})
  const saves: SaveMeasure[] = []
  const pairings: PairingMeasure[] = []
  let ticks = 0
  if (inputs.parts.has("saves")) {
    const maps = inputs.saves.filter((opening) => spec.saves === "all" || opening.id.startsWith("route-"))
    for (const opening of maps) {
      // A route save is played on every seed; every other sandbox on its own seed, the one its tests use.
      const seeds = opening.id.startsWith("route-") ? spec.seeds : [opening.seed]
      for (const seed of seeds) {
        const run = measureSave(opening, seed)
        ticks += run.battle.ticks
        saves.push(run)
        say(`sandbox ${opening.id} seed ${seed}: ${run.battle.winner ?? "draw"} at ${run.battle.ticks}`)
      }
    }
  }
  if (inputs.parts.has("pairings")) {
    const { pairings: setup } = spec
    for (const name of setup.players) {
      for (const pair of playerPairs(setup, name)) {
        const label = pair.A === pair.B ? pair.A : `${pair.A} v ${pair.B}`
        for (const a of setup.west ?? setup.commanders) {
          for (const b of setup.commanders) {
            for (const seed of spec.seeds) {
              const pairing = measurePairing({ map: setup.map, seed, rounds: setup.rounds, pulseTicks: setup.pulseTicks, commanders: { A: a, B: b } }, pair)
              ticks += pairing.rounds.reduce((sum, round) => sum + round.battle.ticks, 0)
              pairings.push(pairing)
              const won = pairing.result.winner
              const winner = won === null ? "draw" : pair.A === pair.B ? pairing.commanders[won] : `${pairing.commanders[won]} (${pairing.players[won]})`
              say(`pairing ${label} ${a} v ${b} seed ${seed}: ${winner} (${pairing.result.by}, round ${pairing.result.round})`)
            }
          }
        }
      }
    }
  }
  return { saves, pairings, ticks }
}
