// A Skirmish's record in plain lines, for whoever reads it as text: a round's report, how the battle stands, and the
// tally of many battles. The `skirmish` command prints them and writes them beside each round it keeps
// (`src/cli/skirmish.ts`); the screen says the same things in its own words (`./words.ts`). Pure.

import type { BattleState, RoundReport } from "../battle/index.ts"
import { SIDES } from "../battle/index.ts"
import { lostOf, namedCounts, roundReadingLines } from "../battle/reading/index.ts"
import { rallyWords } from "../between-rounds/rally.ts"
import type { SaveSetup, Slot } from "./save.ts"
import { SLOT_OF } from "./save.ts"
import { mapNameOf } from "./words.ts"
import { STALL_ROUNDS, stalledSince } from "./stall.ts"

/** A slot for a person: `p1 (west, vasse, player)`. */
export const slotLabel = (setup: SaveSetup, slot: Slot): string => `${slot} (${slot === "p1" ? "west" : "east"}, ${setup.slots[slot].commander ?? "no Commander"}, ${setup.slots[slot].controller})`

/** The battle in a line: who against whom, where, on which seed, under which modifiers. */
export const battleLine = (setup: SaveSetup): string =>
  `${setup.slots.p1.commander} (p1) against ${setup.slots.p2.commander} (p2) on ${mapNameOf(setup.map)}, seed ${setup.seed}${setup.modifiers.length === 0 ? "" : `, ${setup.modifiers.join(", ")}`}`

/** The slot that won, or `null` for a draw or a battle not over. */
export const winnerOf = (state: BattleState): Slot | null => (state.result === null || state.result.winner === null ? null : SLOT_OF[state.result.winner])

/** How the battle stands, in a line. */
export function standing(setup: SaveSetup, state: BattleState): string {
  const stalled = stalledSince(state)
  if (stalled !== null) return `stalled at round ${state.round}: neither Nexus has changed since round ${stalled} (${STALL_ROUNDS} rounds); --rounds ${state.round + 10} plays on`
  if (state.result === null) return `round ${state.round} of ${setup.rounds}, at its Build Phase`
  const winner = winnerOf(state)
  return winner === null ? `over: a draw after round ${state.result.round}` : `over: ${slotLabel(setup, winner)} won by ${state.result.by} in round ${state.result.round}`
}

/** One round's report in a few lines a slot: what each side had, kept, built, fielded, lost and dealt. */
export function roundLines(report: RoundReport): string[] {
  const lines = [`round ${report.round}: ended ${report.ended === "nexus" ? "when a Nexus fell" : "on time"} at tick ${report.ticks}`]
  const counts = (record: Readonly<Record<string, number>>): string => namedCounts(record) || "none"
  for (const side of SIDES) {
    const own = report.sides[side]
    const read = report.reading.sides[side]
    lines.push(
      `  ${SLOT_OF[side]} ${own.commander}: ${own.credits} credits, spent ${own.spent}${own.earned > 0 ? `, earned ${own.earned}` : ""}; kept ${own.kept ?? "nothing"}; built ${own.built.length}${own.layout === undefined ? "" : ` (${own.layout})`}${own.actions === undefined ? "" : `; ${own.actions.join(", ")}`}${own.refused.length > 0 ? `; refused: ${own.refused.join("; ")}` : ""}; rally point ${rallyWords(own.rally)}`,
      `     fielded ${counts(read.army.start.counts)}; trained ${counts(read.army.trained.counts)}; lost ${counts(lostOf(read))}`,
      `     dealt ${read.damage.dealt.units}/${read.damage.dealt.buildings}/${read.damage.dealt.nexus} (units/buildings/Nexus); Nexus ${read.buildings.nexus.after}/${read.buildings.nexus.most}${read.army.commanderFell ? "; Commander fell" : ""}${Object.keys(read.army.abilities).length > 0 ? `; ${counts(read.army.abilities)}` : ""}`,
    )
  }
  if (report.clashes.length > 0) lines.push(`  clashed, built by neither: ${report.clashes.map((clash) => `${SLOT_OF[clash.side]} ${clash.contentId} at ${clash.anchor.x},${clash.anchor.y}`).join("; ")}`)
  lines.push(...roundReadingLines(report.reading))
  return lines
}

/** Every round played so far, then how the battle stands. */
export const historyLines = (setup: SaveSetup, state: BattleState): string[] => [...state.history.flatMap(roundLines), standing(setup, state)]

/** How many battles each slot won, how many were drawn or left unfinished, and how they ended. */
export type Tally = { p1: number; p2: number; draw: number; unfinished: number; stalled: number; byNexus: number; rounds: number; battles: number }

export const emptyTally = (): Tally => ({ p1: 0, p2: 0, draw: 0, unfinished: 0, stalled: 0, byNexus: 0, rounds: 0, battles: 0 })

/** The tally with one more battle counted, as it stands after `state`. */
export function counted(tally: Tally, state: BattleState): Tally {
  const key = state.result === null ? (stalledSince(state) === null ? "unfinished" : "stalled") : (winnerOf(state) ?? "draw")
  return { ...tally, [key]: tally[key] + 1, byNexus: tally.byNexus + (state.result?.by === "nexus" ? 1 : 0), rounds: tally.rounds + state.round - 1, battles: tally.battles + 1 }
}

/** A tally in a line: `p1 won 4, p2 won 2, 0 drawn; 3 by a Nexus falling; 6.5 rounds on average`. */
export const tallyLine = (tally: Tally, p1 = "p1", p2 = "p2"): string =>
  `${p1} won ${tally.p1}, ${p2} won ${tally.p2}, ${tally.draw} drawn${tally.unfinished === 0 ? "" : `, ${tally.unfinished} unfinished`}${tally.stalled === 0 ? "" : `, ${tally.stalled} stalled`}; ${tally.byNexus} by a Nexus falling; ${(tally.rounds / Math.max(1, tally.battles)).toFixed(1)} rounds on average`
