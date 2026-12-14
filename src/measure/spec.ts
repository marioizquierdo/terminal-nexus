// What a measurement plays, and what it writes down (docs/system-design/measurement.md). One spec, so a result
// measured before a rule changed and one measured after it compare like with like.

import { BATTLE_ROUND_TICKS, BATTLE_ROUNDS } from "../battle/types.ts"
import type { PairingMeasure, LevelMeasure, SaveMeasure } from "./suites.ts"

export type MeasureSpec = Readonly<{
  name: string
  /** The seeds every route save and every pairing is played on. */
  seeds: readonly number[]
  /** Which sandboxes of `sandboxes/`: every one, or only the route saves (`route-*`). */
  saves: "all" | "routes"
  pairings: Readonly<{
    map: string
    rounds: number
    pulseTicks: number
    /** Every ordered pair of these, mirrors included, so each Commander plays from both ends of the map. */
    commanders: readonly string[]
    /** Scripted players (`src/battle/players.ts`); both sides of a pairing play the same one, unless `layouts` sets
     *  them apart. */
    players: readonly string[]
    /** Building layouts the players play by (`BuildingLayout`, `src/battle/types.ts`): one, and both sides play it; several, and
     *  each player plays every ordered pair of two different ones, side A by the first, so each layout meets each
     *  other from both ends. Its pairings' players are named with it, `rush-block` against `rush-apart`. Absent: each
     *  player as it is, by its bare name. */
    layouts?: readonly string[]
    /** The Commanders that play side A, each against every one of `commanders`: all of them when absent. A share of
     *  the pairings, for one of several processes (`jobsOf`, `src/measure/merge.ts`). */
    west?: readonly string[]
  }>
}>

/** The players a spec's pairings set against each other for one of its scripted players, side A's name and side B's, in
 *  the order they are played: the player against itself; with one layout, the player by it on both sides; with
 *  several, every ordered pair of two different ones, in the order they are listed. */
export function playerPairs(pairings: MeasureSpec["pairings"], player: string): readonly Readonly<{ A: string; B: string }>[] {
  const layouts = pairings.layouts ?? []
  if (layouts.length === 0) return [{ A: player, B: player }]
  if (layouts.length === 1) return [{ A: `${player}-${layouts[0]}`, B: `${player}-${layouts[0]}` }]
  return layouts.flatMap((first) => layouts.flatMap((second) => (first === second ? [] : [{ A: `${player}-${first}`, B: `${player}-${second}` }])))
}

/** Where a pairing between `players` comes in a spec's order of play: by its scripted player, then its pair of
 *  layouts. `null` for players the spec does not set against each other. */
export function pairingIndex(pairings: MeasureSpec["pairings"], players: Readonly<{ A: string; B: string }>): number | null {
  let index = 0
  for (const player of pairings.players) {
    for (const pair of playerPairs(pairings, player)) {
      if (pair.A === players.A && pair.B === players.B) return index
      index += 1
    }
  }
  return null
}

/** The whole spec: what a step that changes routes is measured by. */
export const FULL_SPEC: MeasureSpec = {
  name: "full",
  seeds: [1, 2, 3, 4, 5, 6],
  saves: "all",
  pairings: { map: "crossing", rounds: BATTLE_ROUNDS, pulseTicks: BATTLE_ROUND_TICKS, commanders: ["vasse", "averno", "dob"], players: ["balanced", "rush", "turtle"] },
}

/** A quick look while working: two seeds, one player, the route saves. */
export const QUICK_SPEC: MeasureSpec = {
  ...FULL_SPEC,
  name: "quick",
  seeds: [1, 2],
  saves: "routes",
  pairings: { ...FULL_SPEC.pairings, players: ["balanced"] },
}

export const SPECS: Readonly<Record<string, MeasureSpec>> = { full: FULL_SPEC, quick: QUICK_SPEC }

/** A measurement as it is written down: the spec it followed, the build and the day it was measured on (the build
 *  ends "+uncommitted" when the work it measured was not yet committed), how long a tick took on the machine that
 *  measured it, and every battle. */
export type Measurement = Readonly<{
  spec: string
  build: string
  date: string
  /** What the routes were when it was measured, in a few words: "the greedy step", "distance fields". */
  routing: string
  /** The one question it was played to answer, written before it was played. Absent in results written before
   *  it was asked for. */
  question?: string
  /** How many processes played it side by side (`measure run --jobs`); absent for one. Under load a tick takes
   *  longer, so its time compares only with a run played the same way. */
  jobs?: number
  /** Milliseconds a tick took, on average over every battle: the machine's, so compared only between runs on one. */
  msPerTick: number | null
  saves: readonly SaveMeasure[]
  pairings: readonly PairingMeasure[]
  /** Story's levels, each played by build actions: only in a record written before Story stopped (2026-11-26). */
  levels?: readonly LevelMeasure[]
}>

/** A measurement from its file's text. One written before the sandboxes (the records kept in
 *  docs/history/measurements/) named its part, and each run's save, by the word the maps had then: it is read as this
 *  build writes it. */
export function readMeasurement(text: string): Measurement {
  const record = JSON.parse(text) as Record<string, unknown>
  const older = record["scenarios"]
  if (record["saves"] !== undefined || !Array.isArray(older)) return record as Measurement
  const saves = older.map((run: Record<string, unknown>) => ({ save: run["scenario"], seed: run["seed"], battle: run["battle"] }))
  return { ...record, saves } as unknown as Measurement
}
