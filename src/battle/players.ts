// The battle's scripted players: build actions worked out from the same brief a language model reads (`BriefData`), so a
// script, a model and a person all play from the same facts. None of them is a good player — each is one plain idea of
// how to spend a round, there to give a Commander something to fight in every seed and to measure against:
//
// - **balanced**: keeps the rarest card, builds the producers that train the most strength a credit, a supply building
//   before the army fills, holds two rounds and attacks from the third;
// - **rush**: keeps a card that brings troops or makes more of them, builds the cheapest producer forward with every
//   credit, and attacks every round;
// - **turtle**: builds two Turrets forward and its strongest producers behind them, and holds until the last two rounds.
//
// A script says where its troops go by its rally point, as a player does (the owner, 2026-11-26: "instead of
// defensive, the script places the banner at the home nexus. Instead of offensive, they place the banner on the enemy
// nexus"): to hold is to rally at its own Nexus (`HOME_NEXUS`), to attack to rally at the enemy's (`ENEMY_NEXUS`).
//
// Each also plays with area damage (`rush-area`): one building whose units hit an area bought first each round
// (`withArea`); and upgrading its buildings (`balanced-upgrade`): what its build actions leave spent on its standing
// buildings' upgrades, the Barracks's production line first (`withUpgrades`).
//
// Each plays by a layout too (`rush-block`, `rush-apart`, `balanced-block` ...): the same build actions, with every building
// that trains units set touching the others or set apart (`BuildingLayout`, `types.ts`), round where the build actions put its
// first one. Played by its bare name, a script names no layout and each building goes where the script says.
//
// Pure: build actions are a function of the brief.

import type { BriefBuilding, BriefCard, BriefData } from "./brief.ts"
import type { BuildingOrder, BuildingLayout, Placement, BuildActions, RallyPlace, Zone } from "./types.ts"
import { BUILDING_LAYOUTS } from "./types.ts"
import { dealtOf } from "./reading/index.ts"

/** A player: build actions from a brief. */
export type Player = (brief: BriefData) => BuildActions

/** To hold: rally at its own Nexus. To attack: rally at the enemy's. */
const HOLD: RallyPlace = "HOME_NEXUS"
const ATTACK: RallyPlace = "ENEMY_NEXUS"

const RARITY = ["common", "uncommon", "rare", "legendary"]

/** The card of `hand` a key scores highest, the first on a tie: its number, or 0 for an empty hand. */
function bestCard(hand: readonly BriefCard[], score: (card: BriefCard) => number): number {
  let best: BriefCard | undefined
  for (const card of hand) if (best === undefined || score(card) > score(best)) best = card
  return best?.number ?? 0
}

/** The buildings it can build this round: open, and within `credits`. */
const affordable = (buildings: readonly BriefBuilding[], credits: number): BriefBuilding[] => buildings.filter((building) => building.open && building.cost <= credits)

/** Places to spread buildings over, round by round. */
const SPREAD: readonly Zone[] = ["forward", "north", "south", "nexus"]

/** Buildings bought from `credits` by `choose`, each placed in turn: until `choose` returns nothing affordable. */
function spend(credits: number, choose: (left: number, bought: readonly BriefBuilding[]) => BriefBuilding | undefined, zoneOf: (building: BriefBuilding, index: number) => Zone): Placement[] {
  const bought: BriefBuilding[] = []
  let left = credits
  for (let guard = 0; guard < 12; guard += 1) {
    const next = choose(left, bought)
    if (next === undefined || next.cost > left) break
    bought.push(next)
    left -= next.cost
  }
  return bought.map((building, index) => ({ building: building.id, at: zoneOf(building, index) }))
}

/** How many units its supply still has room for, counting what it already trains each round. */
const roomLeft = (brief: BriefData): number => (brief.supply.cap === null ? Number.POSITIVE_INFINITY : brief.supply.cap - brief.supply.used)

export const balanced: Player = (brief) => {
  const power = bestCard(brief.hand, (card) => RARITY.indexOf(card.rarity))
  const producers = (left: number): BriefBuilding[] => affordable(brief.buildings, left).filter((building) => building.spawns !== undefined)
  const supply = brief.buildings.find((building) => building.supply !== undefined && building.open)
  const build = spend(
    brief.credits,
    (left, bought) => {
      // Room first, when the army is close to full; then the producer that trains the most strength a credit, the
      // higher tier on a tie; one supply building a round at most.
      if (supply !== undefined && roomLeft(brief) < 8 && !bought.includes(supply) && supply.cost <= left) return supply
      const options = producers(left).sort((a, b) => b.strength / b.cost - a.strength / a.cost || b.tier - a.tier)
      return options[0]
    },
    (building, index) => (building.supply !== undefined ? "back" : (SPREAD[index % SPREAD.length] as Zone)),
  )
  return { power, build, rally: brief.round >= 3 ? ATTACK : HOLD, note: "balanced: strongest producers, room before the army fills, attack from round 3" }
}

export const rush: Player = (brief) => {
  const power = bestCard(brief.hand, (card) => (/join|wave|send/i.test(card.does) ? 10 : 0) + RARITY.indexOf(card.rarity))
  const cheapest = (left: number): BriefBuilding | undefined =>
    affordable(brief.buildings, left)
      .filter((building) => building.spawns !== undefined)
      .sort((a, b) => a.cost - b.cost)[0]
  const build = spend(brief.credits, (left) => cheapest(left), () => "forward")
  return { power, build, rally: ATTACK, note: "rush: cheapest producers, all forward, attack every round" }
}

export const turtle: Player = (brief) => {
  const power = bestCard(brief.hand, (card) => RARITY.indexOf(card.rarity))
  const turret = brief.buildings.find((building) => building.spawns === undefined && building.supply === undefined && building.open)
  const build = spend(
    brief.credits,
    (left, bought) => {
      if (turret !== undefined && bought.filter((building) => building === turret).length < 2 && turret.cost <= left) return turret
      return affordable(brief.buildings, left)
        .filter((building) => building.spawns !== undefined)
        .sort((a, b) => b.strength - a.strength)[0]
    },
    (building) => (building === turret ? "forward" : "back"),
  )
  return { power, build, rally: brief.round >= brief.rounds - 1 ? ATTACK : HOLD, note: "turtle: turrets forward, producers behind, attack in the last two rounds" }
}

/**
 * **reactive**: a player that reacts to what the battle said (`src/battle/reading/`) before it plans, where the others follow a fixed
 * idea. It builds as `balanced` does, and then:
 *
 * - **attack or hold from the battle's trades**: it rallies where it has traded better over the battle — on the enemy's
 *   Nexus (attacking) or its own (holding) — by what it dealt for each point it took in the rounds it rallied there,
 *   trying each once; it attacks when both sides held (a round that trades nothing says nothing), attacks a Nexus
 *   brought under half, holds a lead on Nexus health in the last round, and attacks when behind on it. A side whose
 *   rally point was anywhere but the enemy's Nexus held;
 * - **a Turret when the enemy reached its Nexus** (it is hurt, or an enemy came within 8 tiles), placed by the Nexus, first;
 * - **the answer to what it sees** (`answerOf`): a building whose units go for flyers alone against flyers, or for
 *   buildings alone against a wall of guns, bought next;
 * - **apart against area damage**: its buildings that train units set apart once the enemy has a building standing
 *   whose units aim at the thickest knot; otherwise each where `balanced` puts it (a block was tried, and on the
 *   Pocket's small build range it left credits unspent).
 *
 * Still one plain idea, read a round at a time: it plans nothing more than one round ahead, and is no good player.
 */
export const reactive: Player = (brief) => {
  const enemy = brief.side === "A" ? "B" : "A"
  const last = brief.last
  const read = last?.reading.sides[brief.side]
  const enemyShare = brief.enemy.nexus.most === 0 ? 1 : brief.enemy.nexus.health / brief.enemy.nexus.most
  const lastRound = brief.round >= brief.rounds
  const attacked = (rally: BuildActions["rally"]): boolean => rally === ATTACK
  // How attacking and holding have traded over the battle: what it dealt for each point it took, in the rounds it
  // played them and something was traded (a round both sides held trades next to nothing, and says nothing).
  const trade = (attacking: boolean): number | null => {
    let dealt = 0
    let taken = 0
    for (const report of brief.reports) {
      if (attacked(report.sides[brief.side].rally) !== attacking) continue
      const d = dealtOf(report.reading.sides[brief.side])
      const t = dealtOf(report.reading.sides[enemy])
      if (d + t < 50) continue
      dealt += d
      taken += t
    }
    return dealt + taken === 0 ? null : dealt / Math.max(1, taken)
  }
  const decided = ((): Readonly<{ rally: RallyPlace; because: string }> => {
    if (enemyShare <= 0.5) return { rally: ATTACK, because: "their Nexus is under half" }
    if (lastRound && brief.score.leader === brief.side && brief.score.by === "health") return { rally: HOLD, because: "the last round, ahead on Nexus health" }
    if (brief.score.leader === enemy && brief.score.by === "health") return { rally: ATTACK, because: "behind on Nexus health" }
    if (last === null) return { rally: HOLD, because: "round 1: gathering" }
    if (!attacked(last.sides[brief.side].rally) && !attacked(last.sides[enemy].rally)) return { rally: ATTACK, because: "both held: someone has to move" }
    const attack = trade(true)
    const hold = trade(false)
    if (attack === null) return { rally: ATTACK, because: "attacking has not been tried" }
    if (hold === null) return attack >= 1 ? { rally: ATTACK, because: "its attacks have won the trade" } : { rally: HOLD, because: "its attacks lost the trade, and holding has not been tried" }
    const pct = (ratio: number): string => `${Math.round(ratio * 100)}%`
    return attack >= hold
      ? { rally: ATTACK, because: `attacking has traded better (${pct(attack)} of what it took, holding ${pct(hold)})` }
      : { rally: HOLD, because: `holding has traded better (${pct(hold)} of what it took, attacking ${pct(attack)})` }
  })()
  const why: string[] = [decided.because]

  const threatened = brief.nexus.health < brief.nexus.most || (read !== undefined && read.advance.closest !== null && read.advance.closest <= 8)
  const turret = brief.buildings.find((building) => building.spawns === undefined && building.supply === undefined && building.open)
  const first = threatened && turret !== undefined && turret.cost <= brief.credits ? turret : undefined
  if (first !== undefined) why.push("a Turret by the Nexus, since the enemy reached it")
  const answer = answerOf(brief, brief.credits - (first?.cost ?? 0))
  if (answer !== undefined) why.push(answer.because)
  const buildActions = balanced({ ...brief, credits: brief.credits - (first?.cost ?? 0) - (answer?.building.cost ?? 0) })
  const firsts = [...(first === undefined ? [] : [{ building: first.id, at: "nexus" as const }]), ...(answer === undefined ? [] : [{ building: answer.building.id, at: "forward" as const }])]

  const knots = brief.enemy.trains.filter((line) => /thickest knot/u.test(line)).map((line) => line.slice(0, line.indexOf(":")))
  const facesArea = knots.some((name) => brief.enemy.buildings.some((standing) => standing.startsWith(`${name} at`)))
  if (facesArea) why.push("apart, against their area damage")
  return {
    ...buildActions,
    build: [...firsts, ...buildActions.build],
    ...(facesArea ? { layout: "apart" as const } : {}),
    rally: decided.rally,
    note: `reactive: ${why.join("; ")}`,
  }
}

/**
 * A player that plays `player`'s build actions with area damage: each round it buys one building whose units hit an area and aim
 * at the thickest knot (`BriefBuilding.area`: the Ravels' Fuse Shed, the Citizens' Battery) first, when one is open and
 * affordable, placed where the script puts its producers, and spends what is left as `player` would. The scripts value
 * a building by health times damage, which scores a unit that only bursts at nothing, so without this none of them
 * ever buys one (the owner, 2026-10-21: "let's start testing area of damage versus clamping").
 */
export function withArea(player: Player): Player {
  return buyingFirst(player, (building) => building.area === true, "for area damage")
}

/**
 * A player that plays `player`'s build actions with flyers (`balanced-air`): each round it buys one building whose units
 * fly (`BriefBuilding.flies`: the Ravels' Roost) first, or what that building needs standing, as `withArea` does. The
 * scripts value a building by health times damage a credit, and a corsair scores low on it, so without this none of
 * them ever sends air, and an answer to air is never asked a question (milestone 12's first content pass).
 */
export function withAir(player: Player): Player {
  return buyingFirst(player, (building) => building.flies === true, "for flyers")
}

/** `player`, buying first each round the building `wanted` picks when it is open and affordable, or else what it needs
 *  standing so it opens next round, placed where `player` puts its producers; `why`, what the note says it is for. */
function buyingFirst(player: Player, wanted: (building: BriefBuilding) => boolean, why: string): Player {
  return (brief) => {
    const area = brief.buildings.find(wanted)
    if (area === undefined) return player(brief)
    // Open: buy it. Locked: buy what it needs standing (the Barracks for a Battery, the Den for a Fuse Shed), so it opens
    // next round, unless that already stands.
    const first = area.open ? area : brief.buildings.find((building) => area.needs.includes(building.name) && building.open)
    if (first === undefined || first.cost > brief.credits) return player(brief)
    const rest = player({ ...brief, credits: brief.credits - first.cost })
    const at = rest.build.find((placement) => brief.buildings.find((building) => building.id === placement.building)?.spawns !== undefined)?.at ?? "forward"
    const words = first === area ? `one ${area.name} first, ${why}` : `a ${first.name} first, so a ${area.name} can follow`
    return { ...rest, build: [{ building: first.id, at }, ...rest.build], note: rest.note === undefined ? words : `${rest.note}; ${words}` }
  }
}

/**
 * **The answer to what it sees** (`reactive`, milestone 12's first content pass): the building whose units go for flyers
 * alone while the enemy has flyers or a building standing that sends them, else the one whose units go for buildings
 * alone while the enemy has two buildings or more standing that shoot (a wall); open and within `credits`, with the
 * reason. Nothing when there is nothing to answer, or no answer it can buy this round.
 */
export function answerOf(brief: BriefData, credits: number): Readonly<{ building: BriefBuilding; because: string }> | undefined {
  const open = (hunts: BriefBuilding["hunts"]): BriefBuilding | undefined =>
    brief.buildings.find((building) => building.hunts === hunts && building.open && building.cost <= credits)
  const air = brief.enemy.air.units + brief.enemy.air.buildings
  const flak = air > 0 ? open("air") : undefined
  if (flak !== undefined) return { building: flak, because: `a ${flak.name} against their flyers` }
  const breaker = brief.enemy.guns >= 2 ? open("buildings") : undefined
  if (breaker !== undefined) return { building: breaker, because: `a ${breaker.name} against their ${brief.enemy.guns} guns` }
  return undefined
}

/**
 * A player that plays `player`'s build actions and then upgrades its buildings with what the build actions leave (`balanced-upgrade`):
 * after its buildings are paid for, each upgrade its standing buildings offer and do not carry yet, cheapest first and
 * then in the order its buildings stand, while the credits last — the Barracks's production line, a Turret's heavy
 * rounds. A building's upgrade is its alone (commander-armies.md, a building's actions), so a script that never buys one
 * leaves a part of the power curve unplayed; this is the one that plays it.
 */
export function withUpgrades(player: Player): Player {
  return (brief) => {
    const buildActions = player(brief)
    const costOf = (id: string): number => brief.buildings.find((building) => building.id === id)?.cost ?? 0
    let left = brief.credits - buildActions.build.reduce((sum, placement) => sum + costOf(placement.building), 0)
    const offered = brief.actions.filter((action) => action.kind === "upgrade" && action.has !== true).sort((a, b) => a.cost - b.cost)
    const bought: BuildingOrder[] = []
    for (const action of offered) {
      if (action.cost > left) continue
      left -= action.cost
      bought.push({ x: action.x, y: action.y, action: action.action })
    }
    if (bought.length === 0) return buildActions
    const words = `then ${bought.length} upgrade${bought.length === 1 ? "" : "s"} with what was left`
    return { ...buildActions, actions: [...(buildActions.actions ?? []), ...bought], note: buildActions.note === undefined ? words : `${buildActions.note}; ${words}` }
  }
}

/** Every scripted player, by name: each script, each with area damage (`rush-area`), two with flyers (`balanced-air`),
 *  and each upgrading its buildings with what is left (`balanced-upgrade`). */
export const SCRIPTED: Readonly<Record<string, Player>> = {
  balanced,
  rush,
  turtle,
  reactive,
  "balanced-area": withArea(balanced),
  "rush-area": withArea(rush),
  "turtle-area": withArea(turtle),
  "balanced-air": withAir(balanced),
  "rush-air": withAir(rush),
  "balanced-upgrade": withUpgrades(balanced),
  "rush-upgrade": withUpgrades(rush),
  "turtle-upgrade": withUpgrades(turtle),
}

/** A player that plays `player`'s build actions by `layout`. */
export function inLayout(player: Player, layout: BuildingLayout): Player {
  const words = layout === "zones" ? "each building where the script says" : layout === "block" ? "built as a block" : "built apart"
  return (brief) => {
    const buildActions = player(brief)
    return { ...buildActions, layout, note: buildActions.note === undefined ? words : `${buildActions.note}; ${words}` }
  }
}

/** A scripted player's name read: the script and the layout it plays by, `rush-block` the rush in a block; a bare
 *  name none. `undefined` for a script or a layout there is not. */
export function scriptedName(name: string): Readonly<{ script: string; layout?: BuildingLayout }> | undefined {
  if (SCRIPTED[name] !== undefined) return { script: name }
  const dash = name.lastIndexOf("-")
  const script = dash < 0 ? name : name.slice(0, dash)
  const layout = dash < 0 ? undefined : name.slice(dash + 1)
  if (SCRIPTED[script] === undefined) return undefined
  if (layout === undefined) return { script }
  return (BUILDING_LAYOUTS as readonly string[]).includes(layout) ? { script, layout: layout as BuildingLayout } : undefined
}

/** A scripted player by its name, `rush` or `rush-block`: `undefined` for none. */
export function scriptedPlayer(name: string): Player | undefined {
  const named = scriptedName(name)
  if (named === undefined) return undefined
  const player = SCRIPTED[named.script] as Player
  return named.layout === undefined ? player : inLayout(player, named.layout)
}

/** Every name a scripted player answers to, in words for an error. */
export const scriptedNames = (): string => `${Object.keys(SCRIPTED).join(", ")}, each also with -${BUILDING_LAYOUTS.join(", -")} (rush-block)`
