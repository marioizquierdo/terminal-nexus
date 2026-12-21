// What a battle side is told before it plans a round (`briefOf`): one brief, two forms — `data`, for a script, and `text`,
// the same facts written out for a language model (docs/system-design/battles.md, "The brief and the build actions"). Everything
// in it is what a player on the Build Phase screen could see: their own army, credits, hand and map; the enemy's
// buildings and units where they stand, its Nexus's health and the powers it has kept (kept powers are public:
// commander-armies.md, catch-up); and what happened last round. The enemy's build actions for this round are never in it.
//
// Pure: the same battle gives the same brief. Presentation of the battle, so it may read the art and card tables.

import { abilityLines } from "../engine/abilities/index.ts"
import type { ActionKind, PowerCard } from "../armies/index.ts"
import { modeIn, modeSet } from "../armies/index.ts"
import { CARD_TEXT } from "../content/cards.ts"
import type { ContentDef, ContentRegistry } from "../content/index.ts"
import { baseContentId, fittingsOf } from "../content/index.ts"
import { supplyOf } from "../content/supply.ts"
import type { BattleArmy } from "./sides.ts"
import { armyOf, loadoutOf, powerOf } from "./sides.ts"
import { handOf, other, standingOf, titleOf, zonePoint } from "./round.ts"
import type { Score } from "./reading/index.ts"
import type { SideReading } from "./reading/index.ts"
import { dealtOf, lostCount, lostOf, namedCounts, readingLines, scoreLine, scoreOf } from "./reading/index.ts"
import type { BattleState, RoundReport, Side, SideReport } from "./types.ts"
import { APART_GAP, BUILDING_LAYOUTS, RALLY_PLACES, ZONES } from "./types.ts"
import { rallyWords } from "../between-rounds/rally.ts"
import { isBuilding, reachesAir } from "../content/types.ts"

/** A building the side can build: its card id, name, cost, what it needs standing, and what it does. */
export type BriefBuilding = Readonly<{
  id: string
  name: string
  cost: number
  tier: number
  needs: readonly string[]
  /** Whether what it needs stands as this round opens. */
  open: boolean
  spawns?: string
  /** What it trains a round, as one number: each unit's health times its damage a second, added up — the measure the
   *  power curve uses ("about three troopers"). 0 for a building that trains nothing. */
  strength: number
  /** Whether what it trains hits an area and aims at the thickest knot of enemies (`ContentDef.aim`): the bomber's and
   *  the mortar's buildings. What the scripted players' `-area` plays buy first. */
  area?: true
  /** Whether what it trains flies (the `air` layer): over rock and walls, and out of reach of any melee from the ground. */
  flies?: true
  /** What its units go for, when only one kind of thing (`ContentDef.targetLayers`): `"air"`, flyers alone (the Flak
   *  Nest's gunners), or `"buildings"`, buildings alone (the Wreck Yard's sappers). The answers a scripted player buys
   *  against what it sees (`reactive`). */
  hunts?: "air" | "buildings"
  supply?: number
  /** What it does on its own besides training, each ability's own sentence (`abilityLines`). */
  skills: readonly string[]
  about: string
}>

/** What one of its buildings standing as the round opens can do (`BuildingActionCard`): the building by its card id,
 *  name and anchor, the action by its id, kind, label and price, and — for an upgrade it carries, or the mode it is
 *  in — that it has it already. What build actions name in `actions`. */
export type BriefAction = Readonly<{
  x: number
  y: number
  building: string
  name: string
  action: string
  kind: ActionKind
  label: string
  cost: number
  has?: true
}>

/** A card of the hand: its number in the build actions, name, what it does, rarity. */
export type BriefCard = Readonly<{ number: number; id: string; name: string; does: string; rarity: string }>

/** Everything a side may know before it plans a round. */
export type BriefData = Readonly<{
  round: number
  rounds: number
  side: Side
  /** Where its base is: west or east. */
  base: "west" | "east"
  commander: Readonly<{ id: string; name: string; status: string; card: string; skills: readonly string[]; stats: string }>
  credits: number
  supply: Readonly<{ used: number; cap: number | null }>
  nexus: Readonly<{ health: number; most: number }>
  hand: readonly BriefCard[]
  buildings: readonly BriefBuilding[]
  /** What its buildings standing as the round opens can do this round: each one's upgrades, modes and orders. */
  actions: readonly BriefAction[]
  kept: readonly string[]
  /** What stands for it as the round opens, and its units on the battlefield after the last round, by name. */
  yours: Readonly<{ buildings: readonly string[]; units: Readonly<Record<string, number>> }>
  zones: Readonly<Record<string, Readonly<{ x: number; y: number }>>>
  enemy: Readonly<{
    commander: string
    nexus: Readonly<{ health: number; most: number }>
    kept: readonly string[]
    buildings: readonly string[]
    units: Readonly<Record<string, number>>
    /** What each building its army can build trains, and what those units do (its army is public, as its kept
     *  powers are): where to look for an attack that hits an area. */
    trains: readonly string[]
    /** Its flyers on the battlefield, and its buildings standing that send flyers: what an answer to air answers. */
    air: Readonly<{ units: number; buildings: number }>
    /** Its buildings standing that shoot, its Nexus left out: a wall, what an answer to a wall answers. */
    guns: number
  }>
  /** The battlefield as the round opens, as its printer drew it (`DrawMap`); empty when nothing drew it (a script's brief). */
  map: readonly string[]
  /** The score so far: each side's damage dealt and Nexus share, and who leads by the rule a battle that runs out of
   *  rounds is judged by (`scoreOf`, `./reading/score.ts`). */
  score: Score
  last: SeenReport | null
  /** Every round's report so far, the last one included, for a script that reads more than the last round. */
  reports: readonly SeenReport[]
  history: readonly string[]
}>

/** A side's brief: its data and its text. */
export type Brief = Readonly<{ data: BriefData; text: string }>

/** One plain line of a unit's numbers: health, attack and range, speed, and what of it hits an area — the damage a
 *  tight army pays for (`BuildingLayout`). */
function statsOf(definition: ContentDef): string {
  const attack = definition.attack
  const seconds = (ticks: number): string => `${(ticks / 12).toFixed(1)}s`
  const struck = attack?.splash === undefined ? `${attack?.damage ?? 0}` : `${attack.splash.damage} to everyone within ${attack.splash.radius} of where it lands`
  const hit = attack === undefined ? "no attack" : `${attack.kind === "heal" ? "heals" : "hits"} ${struck} every ${seconds(attack.cooldownTicks)}, ${attack.kind === "melee" ? "melee" : `range ${attack.range}`}`
  const burn = attack?.burn === undefined ? "" : `, sets the ground within ${attack.burn.radius} burning (${attack.burn.damage} every ${seconds(attack.burn.everyTicks)} for ${seconds(attack.burn.ticks)} to whoever stands on it)`
  const aim = definition.aim === "crowd" ? ", aims at the thickest knot of enemies" : ""
  const burst =
    definition.detonation === undefined
      ? ""
      : `, bursts for ${definition.detonation.damage} within ${definition.detonation.radius} ${definition.detonation.triggerRange === undefined ? "when it dies" : "on contact"}${definition.detonation.hits === "buildings" ? ", to buildings only" : ""}`
  const speed = definition.movementRate === undefined ? "" : `, ${(definition.movementRate.numerator / definition.movementRate.denominator).toFixed(1)} tiles/s`
  return `health ${definition.maxHp}, ${hit}${burn}${aim}${burst}${reachOf(definition)}${speed}`
}

/** What a unit can and cannot go for, in a few words: it flies, it goes for one kind of thing alone, or its melee
 *  cannot reach a flyer (`reachesAir`). Empty for a unit that goes for anything. */
function reachOf(definition: ContentDef): string {
  const parts: string[] = []
  if (definition.layer === "air") parts.push("flies over rock and walls")
  const hunts = huntsOf(definition)
  if (hunts === "air") parts.push("goes for flyers only")
  else if (hunts === "buildings") parts.push("goes for buildings only")
  else if (definition.attack !== undefined && !reachesAir(definition)) parts.push("cannot reach a flyer")
  return parts.map((part) => `, ${part}`).join("")
}

/** What a unit goes for when only one kind of thing: flyers alone or buildings alone (`BriefBuilding.hunts`). */
function huntsOf(definition: ContentDef): BriefBuilding["hunts"] {
  const layers = definition.targetLayers
  if (layers === undefined || layers.length !== 1) return undefined
  return layers[0] === "air" ? "air" : layers[0] === "obstacles" ? "buildings" : undefined
}

/** `hunts` as an optional field: present only when it says something. */
const huntsField = (hunts: BriefBuilding["hunts"]): Readonly<{ hunts?: "air" | "buildings" }> => (hunts === undefined ? {} : { hunts })

/** A unit's strength: its health times its damage a second, rounded down (the power curve's measure). A unit that
 *  never goes for the enemy's units (a flak gunner, which shoots only flyers) brings none of it to a fight between
 *  armies, so it counts none. */
export function strengthOf(definition: ContentDef): number {
  const attack = definition.attack
  if (attack === undefined || attack.kind === "heal") return 0
  if (definition.targetLayers !== undefined && !definition.targetLayers.includes("units")) return 0
  return Math.floor((definition.maxHp * attack.damage * 12) / attack.cooldownTicks)
}

/** What a power does, in its card's own line. */
const cardOf = (card: PowerCard, number: number): BriefCard => ({ number, id: card.id, name: card.name, does: card.description, rarity: card.rarity })

/** What the battlefield looks like as a round opens, drawn by whoever prints the brief (the `skirmish` command draws an ASCII
 *  screenshot, `src/cli/battle-map.ts`): the battle never reaches the view itself. Given each side's content. */
export type DrawMap = (state: BattleState, registry: (side: Side) => ContentRegistry) => readonly string[]

/** A side's round report as one line: what it built, kept, fielded, lost, dealt. */
/** What of a side's Build Phase is its own: the credits it had, spent and earned, the hand it was dealt, what the rules
 *  refused it and the note its player wrote. The other side's brief never carries them. */
const PRIVATE = ["credits", "spent", "earned", "hand", "refused", "note"] as const
type PrivateKey = (typeof PRIVATE)[number]

/** A round's report as one side may read it: its own side whole, the other side's without what is private. */
export type SeenReport = Omit<RoundReport, "sides"> & Readonly<{ sides: Readonly<Record<Side, Omit<SideReport, PrivateKey> & Partial<Pick<SideReport, PrivateKey>>>> }>

/** `report` as `side` may read it (`SeenReport`). */
export function seenBy(report: RoundReport, side: Side): SeenReport {
  const enemy: Side = side === "A" ? "B" : "A"
  const theirs: Record<string, unknown> = { ...report.sides[enemy] }
  for (const key of PRIVATE) delete theirs[key]
  return { ...report, sides: { ...report.sides, [enemy]: theirs } as SeenReport["sides"] }
}

function reportLine(label: string, report: SeenReport["sides"][Side], read: SideReading): string {
  const counts = (record: Readonly<Record<string, number>>): string => namedCounts(record) || "none"
  const { dealt } = read.damage
  const { nexus } = read.buildings
  return [
    `${label} (${report.commander}): kept ${report.kept ?? "nothing"}; built ${report.built.length === 0 ? "nothing" : report.built.join(", ")}${report.layout === undefined ? "" : ` (layout ${report.layout})`}${report.actions === undefined ? "" : `; took ${report.actions.join(", ")}`}${(report.refused ?? []).length === 0 ? "" : `; refused ${(report.refused ?? []).join("; ")}`}; rally point ${rallyWords(report.rally)}.`,
    `  fielded ${counts(read.army.start.counts)}; trained ${counts(read.army.trained.counts)}; lost ${counts(lostOf(read))}.`,
    `  dealt ${dealt.units} to units, ${dealt.buildings} to buildings, ${dealt.nexus} to the Nexus; Nexus ${nexus.before} -> ${nexus.after} of ${nexus.most}${read.army.commanderFell ? "; the Commander fell" : ""}${(report.earned ?? 0) > 0 ? `; earned ${report.earned} credits` : ""}${Object.keys(read.army.abilities).length === 0 ? "" : `; abilities ${counts(read.army.abilities)}`}.`,
  ].join("\n")
}

/** The brief side `side` reads before it plans the battle's next round. `strategies`, when given, is what battles have
 *  taught so far (`docs/game-design/play-strategies.md`), for a player that reads words: the text carries it. */
export function briefOf(state: BattleState, side: Side, strategies?: string, drawMap?: DrawMap): Brief {
  const enemy = other(side)
  const army: BattleArmy = armyOf(state, side)
  const enemyArmy: BattleArmy = armyOf(state, enemy)
  const loadout = loadoutOf(army, state.sides[side])
  const enemyLoadout = loadoutOf(enemyArmy, state.sides[enemy])
  const registryOf = (who: Side): ContentRegistry => (who === side ? loadout.registry : enemyLoadout.registry)
  const commanderDef = loadout.registry.get(army.commander.unit)
  const card = CARD_TEXT[army.commander.unit]
  const pronouns = card?.pronouns ?? { subject: "they", possessive: "their" }
  const absence = state.sides[side].absent.find((entry) => entry.player === side)
  const status =
    absence === undefined
      ? "on the battlefield"
      : absence.returnsInRound <= state.round
        ? "restored beside the Nexus as this round opens"
        : `out this round: ${pronouns.subject} fell in round ${absence.fellInRound} and is back for round ${absence.returnsInRound}`
  const standing = standingOf(state, side)
  const standingIds = new Set(standing.map((building) => baseContentId(building.contentId)))
  const buildings: BriefBuilding[] = loadout.buildMenu.map((item) => {
    const building = army.buildings.find((candidate) => candidate.contentId === item.contentId)
    const definition = loadout.registry.get(item.contentId)
    const needs = item.needs ?? []
    return {
      id: building?.id ?? item.contentId,
      name: item.label,
      cost: item.cost,
      tier: building?.tier ?? 1,
      needs: needs.map(titleOf),
      open: needs.every((contentId) => standingIds.has(contentId)),
      ...(item.spawns === undefined ? {} : { spawns: `${item.spawns.perWave * item.spawns.waves} ${titleOf(item.spawns.unit)} a round (${statsOf(loadout.registry.get(item.spawns.unit))})` }),
      strength: item.spawns === undefined ? 0 : item.spawns.perWave * item.spawns.waves * strengthOf(loadout.registry.get(item.spawns.unit)),
      ...(item.spawns !== undefined && loadout.registry.get(item.spawns.unit).aim === "crowd" ? { area: true as const } : {}),
      ...(item.spawns !== undefined && loadout.registry.get(item.spawns.unit).layer === "air" ? { flies: true as const } : {}),
      ...huntsField(item.spawns === undefined ? undefined : huntsOf(loadout.registry.get(item.spawns.unit))),
      ...(definition.supplyProvided === undefined ? {} : { supply: definition.supplyProvided }),
      skills: abilityLines(definition, { subject: "it", possessive: "its" }),
      about: CARD_TEXT[item.contentId]?.description ?? "",
    }
  })
  const actions: BriefAction[] = standing.flatMap((entity) => {
    const base = baseContentId(entity.contentId)
    const own = loadout.buildMenu.find((item) => item.contentId === base)?.actions ?? []
    const fittings = fittingsOf(entity.contentId)
    const card = army.buildings.find((candidate) => candidate.contentId === base)?.id ?? base
    return own.map((action) => {
      const has = action.kind === "upgrade" ? fittings.includes(action.id) : action.kind === "mode" && modeIn(own, fittings, modeSet(action)) === action.id
      return {
        x: entity.anchor.x,
        y: entity.anchor.y,
        building: card,
        name: titleOf(base),
        action: action.id,
        kind: action.kind,
        label: action.label,
        cost: action.cost ?? 0,
        ...(has ? { has: true as const } : {}),
      }
    })
  })
  const hand = handOf(state, side).map((power, index) => cardOf(power, index + 1))
  const ours = state.carried === null ? [] : state.carried.entities.filter((entity) => entity.player === side)
  const supply = supplyOf([...ours.map((entity) => loadout.registry.get(entity.contentId)), ...(state.carried === null ? standing.map((building) => loadout.registry.get(building.contentId)) : [])])
  const nexusEntity = (who: Side) => (state.carried === null ? undefined : state.carried.entities.find((entity) => entity.player === who && registryOf(who).get(entity.contentId).nexus === true))
  const nexusHealth = (who: Side): Readonly<{ health: number; most: number }> => {
    const most = registryOf(who).get(armyOf(state, who).nexus).maxHp
    return { health: state.carried === null ? most : (nexusEntity(who)?.hp ?? 0), most }
  }
  const unitsOf = (who: Side): Record<string, number> => {
    const units: Record<string, number> = {}
    if (state.carried === null) {
      // Round 1: nothing is on the battlefield yet, but each side's Commander and its starting troops march out as it opens.
      const commander = armyOf(state, who).commander
      for (const { unit, count } of [{ unit: commander.unit, count: 1 }, ...commander.start]) units[titleOf(unit)] = (units[titleOf(unit)] ?? 0) + count
      return units
    }
    for (const entity of state.carried.entities) {
      if (entity.player !== who || isBuilding(registryOf(who).get(entity.contentId))) continue
      units[titleOf(entity.contentId)] = (units[titleOf(entity.contentId)] ?? 0) + 1
    }
    return units
  }
  const theirUnits = unitsOf(enemy)
  // Its flyers on the battlefield, and its standing buildings whose card sends flyers (`BriefData.enemy.air`).
  const airOf = (who: Side): Readonly<{ units: number; buildings: number }> => {
    const registry = registryOf(who)
    const sendsFlyers = new Set(
      (who === side ? loadout : enemyLoadout).buildMenu.flatMap((item) => (item.spawns !== undefined && registry.get(item.spawns.unit).layer === "air" ? [item.contentId] : [])),
    )
    const units = state.carried === null ? 0 : state.carried.entities.filter((entity) => entity.player === who && registry.get(entity.contentId).layer === "air").length
    const buildings = standingOf(state, who).filter((building) => sendsFlyers.has(baseContentId(building.contentId))).length
    return { units, buildings }
  }
  const zones = Object.fromEntries(ZONES.map((zone) => [zone, zonePoint(state, side, zone, loadout.registry)]))
  const last = state.history.at(-1) ?? null
  const data: BriefData = {
    round: state.round,
    rounds: state.setup.rounds,
    side,
    base: side === "A" ? "west" : "east",
    commander: {
      id: army.commander.id,
      name: army.commander.name,
      status,
      card: card?.description ?? "",
      skills: abilityLines(commanderDef, pronouns),
      stats: statsOf(commanderDef),
    },
    credits: state.sides[side].credits,
    supply,
    nexus: nexusHealth(side),
    hand,
    buildings,
    actions,
    kept: state.sides[side].kept.flatMap((id) => powerOf(army, id)?.name ?? []),
    yours: { buildings: standing.map((building) => `${titleOf(building.contentId)} at ${building.anchor.x},${building.anchor.y}`), units: unitsOf(side) },
    zones,
    enemy: {
      commander: enemyArmy.commander.name,
      nexus: nexusHealth(enemy),
      kept: state.sides[enemy].kept.flatMap((id) => powerOf(enemyArmy, id)?.name ?? []),
      buildings: standingOf(state, enemy).map((building) => `${titleOf(building.contentId)} at ${building.anchor.x},${building.anchor.y}`),
      units: theirUnits,
      trains: enemyLoadout.buildMenu.flatMap((item) =>
        item.spawns === undefined ? [] : [`${item.label}: ${item.spawns.perWave * item.spawns.waves} ${titleOf(item.spawns.unit)} a round (${statsOf(enemyLoadout.registry.get(item.spawns.unit))})`],
      ),
      air: airOf(enemy),
      guns: standingOf(state, enemy).filter((building) => {
        const definition = registryOf(enemy).get(building.contentId)
        return definition.nexus !== true && definition.attack !== undefined && definition.attack.kind !== "heal"
      }).length,
    },
    map: drawMap === undefined ? [] : drawMap(state, registryOf),
    score: scoreOf(state.history),
    last: last === null ? null : seenBy(last, side),
    reports: state.history.map((report) => seenBy(report, side)),
    history: state.history.map((report) => {
      const ours = report.reading.sides[side]
      const theirs = report.reading.sides[enemy]
      return `round ${report.round}: you dealt ${dealtOf(ours)} and lost ${lostCount(ours)} things; they dealt ${dealtOf(theirs)} and lost ${lostCount(theirs)}; your Nexus ${ours.buildings.nexus.after}, theirs ${theirs.buildings.nexus.after}.`
    }),
  }
  return { data, text: briefText(data, strategies) }
}

/** The brief written out, for a reader that reads words; `strategies`, the play strategies so far, just before the
 *  build actions it is asked for. */
export function briefText(data: BriefData, strategies?: string): string {
  const lines: string[] = []
  lines.push(`# Skirmish, round ${data.round} of ${data.rounds}: you are ${data.side === "A" ? "p1" : "p2"} (side ${data.side}), base in the ${data.base}`)
  lines.push("")
  lines.push(`You lead ${data.commander.name} (${data.commander.stats}). ${data.commander.card}`)
  for (const skill of data.commander.skills) lines.push(`- ${skill}`)
  lines.push(`Your Commander is ${data.commander.status}.`)
  lines.push("")
  lines.push(`Your buildings: ${data.yours.buildings.join(", ")}. Your units ${data.round === 1 ? "(the starting troops, who march out as the round opens)" : "on the battlefield"}: ${Object.entries(data.yours.units).map(([name, count]) => `${count} ${name}`).join(", ") || "none"}.`)
  lines.push(`Credits to spend: ${data.credits}. Supply: ${data.supply.used} of ${data.supply.cap ?? "unlimited"} places used (a building stops training while the army is full).`)
  lines.push(`Your Nexus: ${data.nexus.health} of ${data.nexus.most}. Theirs (${data.enemy.commander}): ${data.enemy.nexus.health} of ${data.enemy.nexus.most}. A side whose Nexus falls loses.`)
  lines.push(`Score: ${scoreLine(data.score, data.side)}`)
  lines.push("Public and private: everything the Battle Round showed (the score, the last round, the map) the enemy sees too; your credits, your hand and the build actions you are about to give are yours alone.")
  lines.push("")
  lines.push("## The Nexus Pulse's hand: keep one (by its number), or none")
  for (const card of data.hand) lines.push(`${card.number}. ${card.name} (${card.rarity}): ${card.does}`)
  if (data.kept.length > 0) lines.push(`Kept so far: ${data.kept.join(", ")}.`)
  lines.push("")
  lines.push("## What you can build (by id)")
  for (const building of data.buildings) {
    const locked = building.open ? "" : ` LOCKED: needs ${building.needs.join(" and ")} standing as the round opens.`
    const does = [building.spawns === undefined ? "" : `trains ${building.spawns}`, building.supply === undefined ? "" : `room for ${building.supply} more units`].filter((part) => part !== "").join("; ")
    const worth = building.strength === 0 ? "" : ` Strength trained a round ${building.strength} (${Math.round(building.strength / building.cost)} a credit).`
    lines.push(`- ${building.id}: ${building.name}, ${building.cost} credits, tier ${building.tier}${does === "" ? "" : `, ${does}`}.${locked}${worth} ${building.about}${building.skills.map((skill) => ` ${skill}`).join("")}`)
  }
  lines.push("")
  if (data.actions.length > 0) {
    lines.push("## What your buildings can do (by x, y and action id)")
    lines.push("An upgrade is bought with credits and kept by that one building for the rest of the battle; a mode is a state it stays in until switched; an order is for this round only.")
    const at = new Map<string, BriefAction[]>()
    for (const action of data.actions) at.set(`${action.x},${action.y}`, [...(at.get(`${action.x},${action.y}`) ?? []), action])
    for (const [where, own] of at) {
      const said = own.map((action) => `${action.action} (${action.kind}, ${action.label}${action.cost > 0 ? `, ${action.cost} credits` : ""}${action.has === true ? (action.kind === "mode" ? ", in force" : ", has it") : ""})`)
      lines.push(`- ${own[0]?.name} at ${where}: ${said.join("; ")}`)
    }
    lines.push("")
  }
  if (data.map.length > 0) {
    lines.push(`## The map, as the screen draws it (p1's things lower case, p2's upper case; you are ${data.side === "A" ? "p1" : "p2"})`)
    lines.push("```")
    lines.push(...data.map)
    lines.push("```")
  }
  lines.push(`Places you can name for a building (it goes to the legal spot nearest): ${Object.entries(data.zones).map(([zone, tile]) => `${zone} (${tile.x},${tile.y})`).join(", ")}. "forward" is ahead of your furthest building, so a base pushed forward builds further forward. You may give x and y instead.`)
  lines.push(`You build within 6 of your Nexus and of buildings linked to it (a row counting two columns); buildings may touch.`)
  lines.push("")
  lines.push("## How tight your army fights")
  lines.push("Units come out on the roofs of the buildings that trained them, so where you put those buildings decides how tight your army fights.")
  lines.push("- Built touching, in a block, their waves come off the roofs together and meet the enemy as one: a tight army wins a clash of lines, but an attack that hits an area (a shell that bursts or sets the ground burning, a unit that bursts, one that aims at the thickest knot) catches many of them at once.")
  lines.push("- Built apart, the waves come out apart and reach the fight one after another, to be beaten one at a time by an army that arrives together; but an area attack catches few at once.")
  lines.push("What the enemy's buildings train, and whether any of it hits an area, is under The enemy, below.")
  lines.push("")
  lines.push("## The enemy")
  lines.push(`${data.enemy.commander}. Buildings: ${data.enemy.buildings.join(", ") || "none"}. Units ${data.round === 1 ? "(the starting troops)" : "on the battlefield after the last round"}: ${Object.entries(data.enemy.units).map(([name, count]) => `${count} ${name}`).join(", ") || "none"}. Powers kept: ${data.enemy.kept.join(", ") || "none"}.`)
  if (data.enemy.trains.length > 0) lines.push(`What their buildings can train: ${data.enemy.trains.join("; ")}.`)
  if (data.last !== null) {
    lines.push("")
    lines.push(`## Last round (round ${data.last.round}, ended ${data.last.ended === "nexus" ? "when a Nexus fell" : "on time"})`)
    const enemy = data.side === "A" ? "B" : "A"
    lines.push(reportLine("You", data.last.sides[data.side], data.last.reading.sides[data.side]))
    lines.push(reportLine("They", data.last.sides[enemy], data.last.reading.sides[enemy]))
    lines.push(...readingLines(data.last.reading, data.side))
  }
  if (data.history.length > 1) {
    lines.push("")
    lines.push("## Every round so far")
    lines.push(...data.history)
  }
  if (strategies !== undefined && strategies.trim() !== "") {
    lines.push("")
    lines.push(strategies.trim())
  }
  lines.push("")
  lines.push("## Your build actions")
  lines.push("Both sides make their build actions from this same moment, blind, and the round plays them together: there are no turns. Answer with one JSON object and nothing else:")
  lines.push("```json")
  lines.push(`{ "power": 1, "build": [ { "building": "${data.buildings[0]?.id ?? "barracks"}", "at": "forward" } ], "layout": "block", "rally": "ENEMY_NEXUS", "note": "one sentence on why" }`)
  lines.push("```")
  lines.push(`- "power": the number of the card you keep, or 0 for none.`)
  lines.push(`- "build": buildings in the order you want them, while credits last; "at" is one of ${ZONES.map((zone) => `"${zone}"`).join(", ")}, or give "x" and "y". What you cannot afford or place is refused and said in the next brief.`)
  lines.push(
    `- "layout" (you may leave it out): "block" sets every building you build this round that trains units touching another, round where you ask for the first of them; "apart" sets each at least ${APART_GAP} from the others (a row counting two columns), as near there as that allows; "zones", or none, puts each where its own "at" or "x" and "y" says. Buildings that train nothing always go where they say. One of ${BUILDING_LAYOUTS.map((name) => `"${name}"`).join(", ")}.`,
  )
  lines.push(`- "actions" (you may leave it out): what your buildings do this round, each { "x", "y", "action" } naming a building of yours by its anchor and one of its actions by id, as listed above; taken after your buildings are placed, from the credits they leave.`)
  lines.push(
    `- "rally" (you may leave it out): where your troops head this round, and hold: ${RALLY_PLACES.map((place) => `"${place}"`).join(" or ")} (your own Nexus, or theirs), or a tile { "x", "y" }. A rally point on a building covers it and a ring of one round it; on open ground, the 3 by 3 round the tile; on a Nexus, its footprint and a ring of one. Left out, or off the battlefield, they rally in front of your base; on rock with nothing built there, at the nearest open ground; anywhere else they march toward it, walking round or fighting through what is in the way. Units that survive stay where the round left them, step back and form up on the rally point (falling back to it if they fought past it), their front rank facing the nearest enemy army, and fight again next round from there. A building may go where units stand, yours or theirs: they walk out from under it as the round begins.`,
  )
  return lines.join("\n")
}
