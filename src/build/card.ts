// A card, as data (the owner: "the cards have title, subtitle, description, stats"): what the info panel always shows —
// the building being placed, or else whatever is under the cursor. Built here, in one place,
// from the content's own words (`src/content/cards.ts`) and numbers (the content definition, the
// build menu); drawn by one function (`src/view/build-card.ts`), which is where a later round would make it
// look different while placing, exploring in the Build Phase, or exploring during a Pulse.
//
// No status line: whether a building is planned, standing or about to be placed "is obvious from the
// rest of the UI", so a card says only what the thing is.

import { footprintExtent, tilesOf } from "../engine/geometry/coords.ts"
import type { AttackDef } from "../content/types.ts"
import { TICKS_PER_SECOND } from "../engine/state/types.ts"
import type { SettingSource } from "./all-settings.ts"
import { setting } from "./all-settings.ts"
import type { BuildCommand, FieldEntity, IncomingEntity } from "./types.ts"
import type { Coord, TerrainId } from "../engine/geometry/types.ts"
import { CARD_TEXT, cardTextFor } from "../content/cards.ts"
import type { CardText } from "../content/cards.ts"
import type { BuildContext, BuildState } from "./state.ts"
import { anchorKey, buildRange, buildingActions, carriedStats, fittedContentOf, nearBase, nexusUnder, openGroundNear, buildingAtTile } from "./state.ts"
import type { BuildingSpawns } from "../armies/types.ts"
import { baseContentId, fittingsOf, refitted } from "../content/index.ts"
import { constructionRadiusOf } from "./territory.ts"
import { isBuilding } from "../content/types.ts"

/** What a card's icon is: a thing's own glyphs, or a bare tile's. The view resolves either to glyphs. */
export type CardIcon =
  | Readonly<{ kind: "entity"; contentId: string; player?: "A" | "B" }>
  | Readonly<{ kind: "terrain"; terrainId: TerrainId }>

/**
 * One of a card's numbers, as a label/value row: "HEALTH  60", "RANGE  6". A range is one number, the range across,
 * as strategy games say it: a row counts two columns in every distance (`src/engine/geometry/range.ts`), so a range of 6 also
 * reaches 3 rows up and down, and the map draws that shape wherever it shows a range.
 */
export type CardStat = Readonly<{ label: string; value: string }>

export type Card = Readonly<{
  icon: CardIcon
  /** The thing's name. */
  title: string
  /** One short line on what it is for, beside the icon under the title. */
  subtitle: string
  /** A few plain sentences more, wrapped under the icon. */
  description: string
  /** Its numbers: cost, health, size, attack and range — or a bare tile's position. */
  stats: readonly CardStat[]
  /** What the player can do with it, each under its own key: a building's actions (`buildingActions`), shown while
   *  the cursor is on a building of theirs. Absent: none. */
  actions?: readonly CardAction[]
}>

/** A row of a building's actions on its card: `[c] Production line   15` — its key, its label, and at its right end
 *  what it says now (a price, `on`, `undo`), dim when taking it now is refused. */
export type CardAction = Readonly<{ hotkey: string; label: string; value?: string; dim?: true; command: BuildCommand }>

/** Map-first's quick actions: what can be done where the cursor is, the first being what Enter does there. */
const START_ACTION: CardAction = { hotkey: "s", label: "Start Battle", command: { kind: "open-battle-round" } }
/** Watching two scripts (`BuildContext.spectating`): nothing to build and no power to pick, so Start is the one action. */
const WATCH_START_ACTION: CardAction = { hotkey: "s", label: "Start next round", command: { kind: "open-battle-round" } }
const BUILD_ACTION: CardAction = { hotkey: "b", label: "Build", command: { kind: "open-build" } }
const NEXUS_ACTION: CardAction = { hotkey: "n", label: "Nexus Pulse", command: { kind: "open-nexus-powers" } }
/** On ground: the cursor goes to the Nexus and its Pulse opens. */
const GO_NEXUS_ACTION: CardAction = { hotkey: "n", label: "Nexus", command: { kind: "open-nexus-powers" } }
/** On ground outside the base: the cursor goes back into it. */
const BASE_ACTION: CardAction = { hotkey: "g", label: "Back to base", command: { kind: "go-base" } }
/** Enter on a tile with nothing to build: the tile popup, where to go from here (Back to base, Enemy Nexus). */
const GO_ACTION: CardAction = { hotkey: "enter", label: "Go to...", command: { kind: "select" } }
const withActions = (card: Card, actions: readonly CardAction[]): Card => ({ ...card, actions })

/** A thing's words, or — for content nobody has written a card for yet — its short name and nothing
 *  more, so a new piece of content still shows a card rather than breaking one. */
export function cardText(context: Pick<BuildContext, "registry">, id: string): CardText {
  const written = cardTextFor(id)
  if (written !== undefined) return written
  const short = context.registry.get(id).short
  return { title: short.charAt(0).toUpperCase() + short.slice(1), subtitle: "", description: "" }
}

/** What the card shows right now: the building being placed, else the building or
 *  the bare tile under the cursor. `null` only when nothing is armed and no card would show; the caller
 *  asks `cardShowing` first. */
export function currentCard(context: BuildContext, state: BuildState): Card | null {
  // A building being placed, or planned, gives its build range only once it stands, next round; a standing one
  // gives it now, unless it is cut off from the Nexus.
  if (state.armed !== null) {
    const item = context.buildMenu[state.armed]
    if (item === undefined) return null
    return withActions(rangeSays(entityCard(context, item.contentId, state), nextRound), [
      { hotkey: "enter", label: "Place", command: { kind: "place" } },
      { hotkey: "esc", label: "Cancel", command: { kind: "cancel" } },
    ])
  }
  const building = buildingAtTile(context, state.planned, state.cursor)
  if (building !== null) {
    const own = buildingActions(context, state, building).map(({ hotkey, label, value, refusal }): CardAction => ({
      hotkey,
      label,
      ...(value === undefined ? {} : { value }),
      ...(refusal === undefined ? {} : { dim: true as const }),
      command: { kind: "building-action", key: hotkey },
    }))
    // Map-first: the top action is Enter's — the Nexus Pulse on the Nexus, the building's actions beside it elsewhere.
    const nexus = nexusUnder(context, state.planned, state.cursor)
    const actions: CardAction[] = state.committed
      ? []
      : state.popup === "rally-point"
        ? [startAction(context)]
        : nexus
        ? context.spectating === true ? [WATCH_START_ACTION] : [NEXUS_ACTION, START_ACTION]
        : [{ hotkey: "enter", label: "Actions", command: { kind: "select" } }, ...own]
    // Its numbers are what it will fight with: what it carries, this Build Phase's upgrades and mode included.
    const entity = entityCard(context, fittedContentOf(context, state, building), state)
    // A building holding its wave says so where its wave is written.
    const held = state.held.includes(anchorKey(building.anchor))
    const stats = held ? entity.stats.map((stat) => (stat.label === "WAVE" ? { ...stat, value: "held this round" } : stat)) : entity.stats
    const card = { ...entity, stats: [...stats, ...carriedStats(context, building), ...onItsRoof(context, building)], ...(actions.length === 0 ? {} : { actions }) }
    if (building.planned) return rangeSays(card, nextRound)
    return linkedHere(context, state, building) ? card : rangeSays(card, cutOff)
  }
  // Anything else — a unit, rock, ground outside the base — offers Enter's tile popup first (where to go from here).
  // A unit's card has its numbers to show, so it offers Enter's alone.
  const elsewhere = (card: Card, unit = false): Card =>
    state.committed ? card
    : state.popup === "rally-point" ? withActions(card, [startAction(context)])
    : context.spectating === true ? withActions(card, [WATCH_START_ACTION])
    : withActions(card, unit ? [GO_ACTION] : [GO_ACTION, BASE_ACTION, START_ACTION])
  const field = (context.field ?? []).find((entity) => covers(context, entity, state.cursor))
  if (field !== undefined) return elsewhere(fieldCard(context, field, state), true)
  const incoming = (context.incoming ?? []).find((entity) => covers(context, entity, state.cursor))
  if (incoming !== undefined) return elsewhere(incomingCard(context, incoming, state), true)
  const ground = groundCard(context, state.cursor)
  const open = openGroundNear(context, state.planned, state.cursor, 0).x === state.cursor.x && openGroundNear(context, state.planned, state.cursor, 0).y === state.cursor.y
  // Open ground inside the base: Build (Enter's), the Nexus, Start Battle.
  if (!open || !nearBase(context, state, state.cursor)) return elsewhere(ground)
  if (state.committed) return ground
  if (state.popup === "rally-point") return withActions(ground, [startAction(context)])
  return withActions(ground, context.spectating === true ? [WATCH_START_ACTION] : [BUILD_ACTION, GO_NEXUS_ACTION, START_ACTION])
}

/** While the cursor is the rally point the one quick action is Start — placing it where it stands and starting the round,
 *  as `s` does there: every other key waits, so the card offers nothing else to click. */
function startAction(context: BuildContext): CardAction {
  return context.spectating === true ? WATCH_START_ACTION : START_ACTION
}

/**
 * A standing building's row for the survivors home on its roof (a wave that never walked off, or a survivor that
 * regrouped there, `src/between-rounds/regroup.ts`): how many of yours stand there, which the map draws over the building. They
 * step down to make way for its wave (`src/engine/pulse/make-way.ts`). None for a planned building, or an empty roof.
 */
function onItsRoof(context: BuildContext, building: Readonly<{ contentId: string; anchor: Coord; planned: boolean }>): CardStat[] {
  if (building.planned) return []
  const roof = tilesOf(building.anchor, context.registry.get(building.contentId).footprint)
  const home = (context.field ?? []).filter(
    (entity) => entity.player === "A" && !isBuilding(context.registry.get(entity.contentId)) && roof.some((tile) => covers(context, entity, tile)),
  ).length
  return home === 0 ? [] : [{ label: "ON ROOF", value: `${home} of yours` }]
}

const covers = (context: Pick<BuildContext, "registry">, entity: Readonly<{ contentId: string; anchor: Coord }>, tile: Coord): boolean =>
  tilesOf(entity.anchor, context.registry.get(entity.contentId).footprint).some((t) => t.x === tile.x && t.y === tile.y)

/** How much a thing can take: its content's health. */
function maxHpOf(context: Pick<BuildContext, "registry">, contentId: string): number {
  return context.registry.get(contentId).maxHp
}

/** How hard a thing hits, and how far: its damage, then its range — one number, or "melee" for one that fights
 *  hand to hand (its range is 1: what is next to it). A healer's is how much one heal mends (the Aid Station's). */
function attackStats(attack: AttackDef): CardStat[] {
  return [
    { label: attack.kind === "heal" ? "HEAL" : "ATTACK", value: String(attack.damage) },
    { label: "RANGE", value: attack.kind === "melee" ? "melee" : String(attack.range) },
  ]
}

/** A thing's health and attack, the numbers a unit's card shows. */
function fightStats(context: Pick<BuildContext, "registry">, contentId: string, hp?: number, state?: SettingSource): CardStat[] {
  const definition = context.registry.get(contentId)
  const max = maxHpOf(context, contentId)
  const stats: CardStat[] = [{ label: "HEALTH", value: hp === undefined ? String(max) : `${Math.min(hp, max)}/${max}` }]
  if (definition.attack !== undefined) stats.push(...attackStats(definition.attack))
  return stats
}

/** Something on the map after a round — a survivor of either side, or the raid's building: its
 *  words, whose it is, and its health as it stands now. */
export function fieldCard(context: Pick<BuildContext, "registry">, entity: FieldEntity, state?: SettingSource): Card {
  return {
    icon: { kind: "entity", contentId: entity.contentId, player: entity.player },
    ...cardText(context, entity.contentId),
    stats: [{ label: "SIDE", value: entity.player === "A" ? "yours" : "the raid" }, ...fightStats(context, entity.contentId, entity.hp, state)],
  }
}

/** A unit the next round will bring ("see what is coming"): what it is, when it arrives, and —
 *  where its group has one — what it means to do, in place of its description. */
export function incomingCard(context: Pick<BuildContext, "registry">, entity: IncomingEntity, state?: SettingSource): Card {
  const text = cardText(context, entity.contentId)
  const seconds = Math.round(entity.tick / TICKS_PER_SECOND)
  return {
    icon: { kind: "entity", contentId: entity.contentId, player: entity.player },
    title: text.title,
    subtitle: entity.player === "A" ? "Yours, next round" : "Incoming",
    description: entity.intent ?? text.description,
    stats: [{ label: "ARRIVES", value: seconds === 0 ? "as the round starts" : `${seconds}s in` }, ...fightStats(context, entity.contentId, undefined, state)],
  }
}

/** A kind's name as a count of it reads: "1 runner", "6 runners", "2 marksmen", "4 troopers". */
export function counted(context: Pick<BuildContext, "registry">, contentId: string, count: number): string {
  const name = cardText(context, contentId).title.toLowerCase()
  if (count === 1) return `1 ${name}`
  if (name.endsWith("man")) return `${count} ${name.slice(0, -3)}men`
  return `${count} ${name}${/(s|x|ch|sh)$/u.test(name) ? "es" : "s"}`
}

/**
 * What a building spawns in each battle, as its row of the menu carries it from its army — what a Barracks's
 * card says, beside its other numbers — or `null` for one that spawns nothing. One wave a round says how many of
 * what, and when it comes ("WAVE 4 troopers at 5s"); several say how many each and when each comes ("WAVES 4 at
 * 5s, 15s, 25s"). When the first comes is the tuned `firstWave`, the same for every building.
 */
export function wavesStat(context: Pick<BuildContext, "registry" | "buildMenu">, contentId: string, state: SettingSource): CardStat | null {
  const spawns = fittedSpawns(context, contentId)
  if (spawns === undefined) return null
  const first = setting(state, "firstWave")
  if (spawns.waves === 1) return { label: "WAVE", value: `${counted(context, spawns.unit, spawns.perWave)} at ${first}s` }
  const times = Array.from({ length: spawns.waves }, (_, wave) => `${first + wave * spawns.secondsBetween}s`)
  return { label: "WAVES", value: `${spawns.perWave} at ${times.join(", ")}` }
}

/**
 * What a building spawns in a battle, carrying what its content id says it carries (`fittedId`): its card's waves,
 * with each upgrade and mode it carries applied to the recipe they become in a battle — a Barracks with its production
 * line sends five troopers a wave, not four. `undefined` for one that spawns nothing.
 */
export function fittedSpawns(context: Pick<BuildContext, "registry" | "buildMenu">, contentId: string): BuildingSpawns | undefined {
  const base = baseContentId(contentId)
  const spawns = context.buildMenu.find((item) => item.contentId === base)?.spawns
  const fittings = fittingsOf(contentId)
  if (spawns === undefined || fittings.length === 0) return spawns
  const recipe = { output: spawns.unit, perWave: spawns.perWave, waves: spawns.waves, firstTicks: 1, intervalTicks: spawns.secondsBetween * TICKS_PER_SECOND }
  const made = refitted(context.registry, { ...context.registry.get(base), production: recipe }, fittings)?.production ?? recipe
  return { unit: made.output, perWave: made.perWave, waves: made.waves, secondsBetween: made.intervalTicks / TICKS_PER_SECOND }
}

/** The label of the number a building that projects a build range shows. */
const BUILD_RANGE = "BUILD RANGE"

/** How far a building lets its player build from it — the "Build range" Experiment's value while it is felt —
 *  as any range is said, one number: a standing building gives it now. `null` for one that projects none (the
 *  raid's, today). */
function buildRangeStat(context: Pick<BuildContext, "registry">, contentId: string, state?: SettingSource): CardStat | null {
  const radius = constructionRadiusOf(context.registry.get(contentId), state === undefined ? undefined : setting(state, "buildRange"))
  return radius === null ? null : { label: BUILD_RANGE, value: String(radius) }
}

/** `card` with its build range said another way: from next round, or cut off. A card with none is as it was. */
function rangeSays(card: Card, say: (stat: CardStat) => CardStat): Card {
  return { ...card, stats: card.stats.map((stat) => (stat.label === BUILD_RANGE ? say(stat) : stat)) }
}

/** The build range of a building not standing yet: it gives it from the round after it is planned, when it
 *  stands (`src/build/territory.ts`), and the range is the one it will give then. */
const nextRound = (stat: CardStat): CardStat => ({ ...stat, value: `${stat.value} (next round)` })

/** The build range of a standing building cut off from the Nexus: it gives none. */
const cutOff = (stat: CardStat): CardStat => ({ label: stat.label, value: "cut off" })

/** Whether the standing building under the cursor is linked to the Nexus, so its build range counts — or,
 *  cut off from it, gives none (`src/build/territory.ts`). */
function linkedHere(context: BuildContext, state: BuildState, building: Readonly<{ contentId: string; anchor: Coord }>): boolean {
  const member = buildRange(context, state).members.find(
    (candidate) => candidate.contentId === building.contentId && candidate.anchor.x === building.anchor.x && candidate.anchor.y === building.anchor.y,
  )
  return member === undefined || member.linked
}

/** A building's card — the same whether it is being placed, planned or standing: its words,
 *  then its cost where the menu sells it, its health and size, its attack and range where it has one, the
 *  wave it spawns where it makes units, and its build range where it projects one ("6 (next round)" for one
 *  not standing yet, "cut off" for a standing one cut off from the Nexus). */
export function entityCard(
  context: Pick<BuildContext, "registry" | "buildMenu">,
  contentId: string,
  state?: SettingSource,
): Card {
  const definition = context.registry.get(contentId)
  const item = context.buildMenu.find((candidate) => candidate.contentId === baseContentId(contentId))
  const size = footprintExtent(definition.footprint)
  const stats: CardStat[] = []
  if (item !== undefined) stats.push({ label: "COST", value: String(item.cost) })
  stats.push({ label: "HEALTH", value: String(definition.maxHp) }, { label: "SIZE", value: `${size.width}x${size.height}` })
  if (definition.attack !== undefined) stats.push(...attackStats(definition.attack))
  const waves = state === undefined ? null : wavesStat(context, contentId, state)
  if (waves !== null) stats.push(waves)
  const range = buildRangeStat(context, contentId, state)
  if (range !== null) stats.push(range)
  return { icon: { kind: "entity", contentId: baseContentId(contentId) }, ...cardText(context, contentId), stats }
}

/** A bare tile's card: what the ground is, and where. */
export function groundCard(context: Pick<BuildContext, "terrain">, tile: Coord): Card {
  const terrainId = context.terrain.tiles[tile.y * context.terrain.width + tile.x] ?? "terrain.plain"
  const text = CARD_TEXT[terrainId] ?? { title: "Ground", subtitle: "", description: "" }
  return { icon: { kind: "terrain", terrainId }, ...text, stats: [{ label: "TILE", value: `${tile.x},${tile.y}` }] }
}
