// A measurement in plain words (docs/system-design/measurement.md): what each sandbox did, how the pairings went —
// who beat whom, how evenly a mirror split between the two ends of the map, whether an early lucky hand or an early
// lead predicted the winner, how long units stood blocked and how tight armies met — and, in a record written before
// Story stopped, how each of its levels played by each set of build actions. Lines of text, so the command prints them and a report quotes them.

import type { Side } from "../battle/index.ts"
import type { BattleRecord } from "./battle.ts"
import type { Measurement } from "./spec.ts"
import type { PairingMeasure } from "./suites.ts"
import { luckOf } from "./suites.ts"

const both = (battle: BattleRecord, read: (side: BattleRecord["sides"]["A"]) => number): number => read(battle.sides.A) + read(battle.sides.B)

const mean = (values: readonly number[]): number => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length)

const fixed = (value: number, digits = 1): string => value.toFixed(digits)

const percent = (part: number, whole: number): string => (whole === 0 ? "-" : `${Math.round((100 * part) / whole)}%`)

/** Blocked ticks, the longest run and stalled units over a list of battles. */
function stalls(battles: readonly BattleRecord[]): string {
  const blocked = battles.reduce((sum, battle) => sum + both(battle, (side) => side.blockedTicks), 0)
  const longest = Math.max(0, ...battles.map((battle) => Math.max(battle.sides.A.longestBlocked, battle.sides.B.longestBlocked)))
  const stalled = battles.reduce((sum, battle) => sum + both(battle, (side) => side.stalled), 0)
  // Idle units and target switches, which records written before they were kept do not have.
  const kept = battles.every((battle) => battle.sides.A.switches !== undefined && battle.sides.B.switches !== undefined)
  const idle = battles.reduce((sum, battle) => sum + both(battle, (side) => side.idle ?? 0), 0)
  const switches = battles.reduce((sum, battle) => sum + both(battle, (side) => side.switches ?? 0), 0)
  return `blocked ${blocked} unit-ticks, longest ${longest}, stalled units ${stalled}${kept ? `, idle units ${idle}, target switches ${switches}` : ""}`
}

/** Of pairings where the two sides differ by `score`, how many the higher side won. */
function predicted(pairings: readonly PairingMeasure[], score: (pairing: PairingMeasure, side: Side) => number): Readonly<{ decided: number; right: number }> {
  let decided = 0
  let right = 0
  for (const pairing of pairings) {
    if (pairing.result.winner === null) continue
    const a = score(pairing, "A")
    const b = score(pairing, "B")
    if (a === b) continue
    decided += 1
    if ((a > b ? "A" : "B") === pairing.result.winner) right += 1
  }
  return { decided, right }
}

/**
 * How lucky a side's first two hands were. **By the cards it kept, as they did in every other pairing**: each card's
 * share of the pairings won by a side that kept it, in the pairings besides this one, added up over its first two rounds; a
 * card no other pairing kept counts as even, a half. Rarity cannot say it: the Nexus Pulse deals both sides the same
 * rarities each round, so they never differ by it. Only when no card is named (a result written before they were)
 * does it fall back to the rarity of what was kept.
 */
export function luckByCards(pairings: readonly PairingMeasure[]): (pairing: PairingMeasure, side: Side) => number {
  const named = pairings.some((pairing) => pairing.rounds.some((round) => round.sides.A.keptId !== undefined))
  if (!named) return (pairing, side) => pairing.rounds.slice(0, 2).reduce((sum, round) => sum + luckOf(round.sides[side].kept), 0)
  // Every card's pairings kept in and won, over all of them; each pairing's own taken out when it is judged.
  const tally = new Map<string, { kept: number; won: number }>()
  const own = (pairing: PairingMeasure): Map<string, { kept: number; won: number }> => {
    const mine = new Map<string, { kept: number; won: number }>()
    for (const side of ["A", "B"] as const) {
      const cards = new Set(pairing.rounds.map((round) => round.sides[side].keptId).filter((id): id is string => typeof id === "string"))
      for (const id of cards) {
        const entry = mine.get(id) ?? { kept: 0, won: 0 }
        entry.kept += 1
        if (pairing.result.winner === side) entry.won += 1
        mine.set(id, entry)
      }
    }
    return mine
  }
  const owns = new Map(pairings.map((pairing) => [pairing, own(pairing)] as const))
  for (const mine of owns.values()) {
    for (const [id, entry] of mine) {
      const total = tally.get(id) ?? { kept: 0, won: 0 }
      total.kept += entry.kept
      total.won += entry.won
      tally.set(id, total)
    }
  }
  return (pairing, side) => {
    const mine = owns.get(pairing) ?? new Map()
    return pairing.rounds.slice(0, 2).reduce((sum, round) => {
      const id = round.sides[side].keptId
      if (typeof id !== "string") return sum
      const total = tally.get(id) ?? { kept: 0, won: 0 }
      const kept = total.kept - (mine.get(id)?.kept ?? 0)
      const won = total.won - (mine.get(id)?.won ?? 0)
      return sum + (kept === 0 ? 0.5 : won / kept)
    }, 0)
  }
}

/** How far a side led after round 2: its Nexus's share of health left, less the enemy's, then damage dealt. */
const earlyLead = (pairing: PairingMeasure, side: Side): number => {
  const round = pairing.rounds[Math.min(1, pairing.rounds.length - 1)]
  if (round === undefined) return 0
  const enemy: Side = side === "A" ? "B" : "A"
  const share = (who: Side): number => round.sides[who].nexus / Math.max(1, round.sides[who].nexusMost)
  const dealt = (who: Side): number => pairing.rounds.slice(0, 2).reduce((sum, played) => sum + played.battle.sides[who].dealt, 0)
  return (share(side) - share(enemy)) * 1_000_000 + dealt(side) - dealt(enemy)
}

export function summaryLines(measurement: Measurement): string[] {
  const lines: string[] = []
  lines.push(`measurement "${measurement.spec}" on ${measurement.date}, build ${measurement.build}, routes: ${measurement.routing}`)
  if (measurement.question !== undefined) lines.push(`the question: ${measurement.question}`)
  if (measurement.msPerTick !== null) {
    const jobs = (measurement.jobs ?? 1) > 1 ? `, with ${measurement.jobs} processes side by side` : ""
    lines.push(`a tick took ${fixed(measurement.msPerTick, 3)} ms on average on this machine${jobs}`)
  }

  if (measurement.saves.length > 0) {
    lines.push("", "Sandboxes (how often side A won, the ticks a run took, A's first strike, how long units stood blocked):")
    const bySave = new Map<string, BattleRecord[]>()
    for (const run of measurement.saves) {
      const list = bySave.get(run.save)
      if (list === undefined) bySave.set(run.save, [run.battle])
      else list.push(run.battle)
    }
    for (const [save, battles] of bySave) {
      const won = battles.filter((battle) => battle.winner === "A").length
      const lost = battles.filter((battle) => battle.winner === "B").length
      lines.push(
        `  ${save.padEnd(32)} A won ${won}/${battles.length}, lost ${lost}; ${fixed(mean(battles.map((battle) => battle.ticks)), 0)} ticks; first contact ${fixed(mean(battles.map((battle) => battle.sides.A.firstContact ?? battle.ticks)), 0)}; ${stalls(battles)}`,
      )
    }
  }

  if (measurement.pairings.length > 0) {
    const pairings = measurement.pairings
    lines.push("", `Pairings: ${pairings.length} on ${pairings[0]?.map ?? "?"}, each pairing from both ends`)
    const byNexus = pairings.filter((pairing) => pairing.result.by === "nexus").length
    lines.push(`  ${byNexus} ended by a Nexus falling; ${fixed(mean(pairings.map((pairing) => pairing.rounds.length)))} rounds on average`)
    const overBy = (round: number): number => pairings.filter((pairing) => pairing.rounds.length <= round).length
    lines.push(`  over by the end of round 1: ${overBy(1)}, round 2: ${overBy(2)}, round 3: ${overBy(3)}`)
    const commanders = [...new Set(pairings.flatMap((pairing) => [pairing.commanders.A, pairing.commanders.B]))].sort()
    for (const a of commanders) {
      for (const b of commanders) {
        if (a >= b) continue
        const games = pairings.filter((pairing) => (pairing.commanders.A === a && pairing.commanders.B === b) || (pairing.commanders.A === b && pairing.commanders.B === a))
        const wins = (name: string): number => games.filter((pairing) => pairing.result.winner !== null && pairing.commanders[pairing.result.winner] === name).length
        lines.push(`  ${a} v ${b}: ${a} ${wins(a)}, ${b} ${wins(b)}, draw ${games.length - wins(a) - wins(b)}`)
      }
    }
    const met = pairings.filter((pairing) => pairing.players.A !== pairing.players.B)
    if (met.length > 0) {
      // Players set against each other: the layouts, rush-block against rush-apart. Who won, and how tight each
      // side met the enemy in its battles, by the name it played under.
      lines.push(`  players set against each other (${met.length} pairings, from both ends):`)
      const names = [...new Set(met.flatMap((pairing) => [pairing.players.A, pairing.players.B]))]
      for (let i = 0; i < names.length; i += 1) {
        for (let j = i + 1; j < names.length; j += 1) {
          const [x, y] = [names[i] as string, names[j] as string]
          const games = met.filter((pairing) => (pairing.players.A === x && pairing.players.B === y) || (pairing.players.A === y && pairing.players.B === x))
          if (games.length === 0) continue
          const wins = (name: string): number => games.filter((pairing) => pairing.result.winner !== null && pairing.players[pairing.result.winner] === name).length
          const byNexus = games.filter((pairing) => pairing.result.by === "nexus").length
          lines.push(`    ${x} v ${y}: ${x} ${wins(x)}, ${y} ${wins(y)}, draw ${games.length - wins(x) - wins(y)}; ${byNexus} by a Nexus falling`)
        }
      }
      for (const name of names) {
        const sides = met.flatMap((pairing) => (["A", "B"] as const).filter((side) => pairing.players[side] === name).flatMap((side) => pairing.rounds.map((round) => round.battle.sides[side])))
        const spreads = sides.map((side) => side.spreadAtContact).filter((spread): spread is number => spread !== null)
        lines.push(`    ${name} met the enemy ${fixed(mean(spreads))} columns from its middle, lost ${fixed(mean(sides.map((side) => side.lost)))} units a battle`)
      }
    }
    const mirrors = pairings.filter((pairing) => pairing.commanders.A === pairing.commanders.B && pairing.players.A === pairing.players.B)
    const west = mirrors.filter((pairing) => pairing.result.winner === "A").length
    const east = mirrors.filter((pairing) => pairing.result.winner === "B").length
    lines.push(`  mirrors: ${mirrors.length}, side A (west) won ${west}, side B (east) ${east}, draws ${mirrors.length - west - east}`)
    const luck = predicted(pairings, luckByCards(pairings))
    const lead = predicted(pairings, earlyLead)
    lines.push(`  the luckier first two hands won ${luck.right} of ${luck.decided} pairings they differed in (${percent(luck.right, luck.decided)})`)
    lines.push(`  the side ahead after round 2 won ${lead.right} of ${lead.decided} (${percent(lead.right, lead.decided)})`)
    const battles = pairings.flatMap((pairing) => pairing.rounds.map((round) => round.battle))
    lines.push(`  ${battles.length} battles: ${stalls(battles)}`)
    const spreads = battles.flatMap((battle) => [battle.sides.A.spreadAtContact, battle.sides.B.spreadAtContact]).filter((spread): spread is number => spread !== null)
    lines.push(`  armies met the enemy ${fixed(mean(spreads))} columns from their middle on average`)
  }

  if ((measurement.levels ?? []).length > 0) {
    lines.push("", "Missions (verdict, round it ended, the Commander's falls by round, units lost):")
    for (const level of measurement.levels ?? []) {
      const falls = level.rounds.filter((round) => round.battle.sides.A.commanderFellAt !== null).map((round) => round.round)
      const lost = level.rounds.reduce((sum, round) => sum + round.battle.sides.A.lost, 0)
      lines.push(
        `  ${level.level.padEnd(16)} ${level.buildActions.padEnd(16)} ${level.ended.verdict} in round ${level.ended.round}; falls ${falls.length === 0 ? "none" : falls.join(", ")}; lost ${lost}; ${stalls(level.rounds.map((round) => round.battle))}`,
      )
    }
  }
  return lines
}
