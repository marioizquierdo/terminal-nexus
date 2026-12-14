// A battle: two Commander Armies, one a side, on one map, round after round — each round a Nexus Pulse and a Build Phase
// for each side, planned blind and revealed together, then a Battle Round between them (milestone 14, the headless
// battle; the owner, 2026-10-17: "put each commander nexus on one side of the map and play ... script vs script").
//
// Everything here is plain data, serializable as JSON, so a battle can be saved after any round, build actions can come from a
// script, a file or a language model, and the same setup and build actions resolve the same battle on every machine.

import type { RallySpot } from "../between-rounds/rally.ts"
export type { RallyPlace, RallySpot, RallyTile } from "../between-rounds/rally.ts"
export { RALLY_PLACES } from "../between-rounds/rally.ts"
import type { Absence } from "../between-rounds/commander.ts"
import type { BattlefieldState, PlayerId } from "../engine/state/types.ts"
import type { BattleMap } from "./maps.ts"
import type { RoundReading } from "./reading/index.ts"

/** A side of the battle, the state's own `PlayerId`: A starts in the west, B in the east. */
export type Side = PlayerId
export const SIDES: readonly Side[] = ["A", "B"]

/**
 * What a side brings to a battle when it is not its Commander's whole army (a roster chosen for it, docs/history/challenge-runs-design.md): the building cards on
 * its build menu and the Nexus powers in the pool its Nexus Pulse deals from, by id, and the Doctrines kept from the
 * first round. Everything else the army could field is left out, as if the army never had it.
 */
export type Roster = Readonly<{
  buildings: readonly string[]
  powers: readonly string[]
  doctrines: readonly string[]
}>

/** What a battle is: the map, the gameplay seed, how many rounds at most, how long each Battle Round may last, and the
 *  Commander each side plays; and, for a side that is not its Commander's whole army, its roster. */
export type BattleSetup = Readonly<{
  /** A map of `BATTLE_MAPS` by id, or one drawn in full (a Skirmish save may carry its own map). */
  map: string | BattleMap
  seed: number
  rounds: number
  /** Ticks a Battle Round lasts at most (12 a second). */
  pulseTicks: number
  commanders: Readonly<Record<Side, string>>
  rosters?: Readonly<Partial<Record<Side, Roster>>>
  /** What each side's round income is multiplied by (1 unless set): a script profile's credits share, and the
   *  `double-income` modifier. Rounded to whole credits. */
  income?: Readonly<Partial<Record<Side, number>>>
}>

/** **A battle's Battle Round: 30 seconds**, 360 ticks at 12 a second (the owner, 2026-10-26: "Shorter rounds: 30
 *  seconds"), with the front kept between rounds (`src/between-rounds/regroup.ts`). What a battle plays when it is not told
 *  otherwise, a Skirmish's and the measure spec's battles. */
export const BATTLE_ROUND_TICKS = 360

/** **Rounds a battle lasts at most when it is not told otherwise: 8**, a Skirmish's too — measured for 30-second rounds
 *  with the front kept, for the retired runs (docs/history/challenge-runs-design.md). */
export const BATTLE_ROUNDS = 8

/** Where a building should go, as build actions name it: a place relative to the side's own base, or a tile. A named place
 *  is the legal spot nearest it (`zonePoint`, `round.ts`). */
export const ZONES = ["nexus", "forward", "back", "north", "south"] as const
export type Zone = (typeof ZONES)[number]

/** A building build actions ask for: its card id, and where. */
export type Placement = Readonly<{ building: string; at?: Zone; x?: number; y?: number }>

/**
 * How tight a side builds the buildings that train units, and so how tight its army fights: units come out on the
 * roofs of the buildings that made them (pulse.md), so where those buildings stand is where each wave starts.
 *
 * - **block**: each one touching another along a side, the block grown round where the build actions ask for the first of
 *   them: the waves come off the roofs together and meet the enemy as one.
 * - **apart**: each one set at least `APART_GAP` from every other (columns, a row counting two), as near where the
 *   build actions ask for the first as that allows: the waves come out apart, and an area attack catches fewer at once.
 * - **zones**: no layout, each building where its own placement says (a named place or a tile): how all build actions
 *   placed before layouts, and what build actions that names none still does.
 *
 * A layout places only the buildings that train units; a Turret or a Supply Depot goes where its placement says.
 */
export const BUILDING_LAYOUTS = ["block", "apart", "zones"] as const
export type BuildingLayout = (typeof BUILDING_LAYOUTS)[number]

/** How far apart an `apart` layout sets its buildings that train units, from the nearest tile of one to the
 *  nearest of the other, a row counting two columns: about the layouts measure's square set apart. */
export const APART_GAP = 10

/**
 * A side's build actions for one round, the whole of what a player decides: which card of the Nexus Pulse's hand to keep (1 to
 * the hand's size; 0 or absent keeps none), what to build and where (in order, while credits last), how tight to set
 * the buildings that train units (`layout`; absent, each goes where its placement says), and the rally point.
 * `note` is the player's own words on why, kept in the record and shown to nobody else during the battle.
 */
export type BuildActions = Readonly<{
  power?: number
  build: readonly Placement[]
  layout?: BuildingLayout
  /** The side's buildings standing as the round opens, by anchor, that hold their waves this round (Hold production,
   *  the Build Phase's building action): they send none. Absent: none held, as every script plays. */
  hold?: readonly Readonly<{ x: number; y: number }>[]
  /**
   * What it does with its buildings this round, in order, each a building of its own by anchor — standing as the round
   * opens, or placed by these build actions at that tile — and one of its card's actions by id (`BuildingActionCard`): an
   * upgrade bought (`production-line`), a mode switched to (`units-first`), an order given (`hold`). Taken after its
   * buildings are placed, from the credits they leave, by the Build Phase's rules; what cannot be is refused and said.
   * Absent: none, as every script but the `-upgrade` ones plays.
   */
  actions?: readonly BuildingOrder[]
  /**
   * **The rally point**: where the side's troops head this round, and hold — a tile, or a place named for the side,
   * its own Nexus (`HOME_NEXUS`) or the enemy's (`ENEMY_NEXUS`) (`RallySpot`, `src/between-rounds/rally.ts`). The area is the
   * structure standing on the tile and a ring of one, or the 3 × 3 round it; a Nexus's footprint and a ring of one.
   * Absent: the default, in front of the side's base (`defaultRallyTile`, `rally.ts`); refused (off the battlefield,
   * rock with nothing built, no ground, no way there) the default too, and the refusal said in the side's report.
   */
  rally?: RallySpot
  note?: string
}>

/** One of build actions' building actions: the building by its anchor, and the action by its id. */
export type BuildingOrder = Readonly<{ x: number; y: number; action: string }>

/** A side between rounds: its Commander, what it has to spend, the powers it kept (by id, in the order kept), and its
 *  Commander's absence when she is out. */
export type SideState = Readonly<{
  commander: string
  /** Its roster, when it is not its Commander's whole army. */
  roster?: Roster
  credits: number
  kept: readonly string[]
  absent: readonly Absence[]
}>

/** What one side planned and spent in a round: the Build Phase, private to it (`seenBy`, `brief.ts`). What the Battle Round
 *  did to it is public, and read in one place: the round's `reading`. */
export type SideReport = Readonly<{
  commander: string
  /** Credits as the Build Phase opened, the ones spent, and the ones the battle earned (a bounty's). */
  credits: number
  spent: number
  earned: number
  /** The card it kept, by name, or `null`. */
  kept: string | null
  /** The hand it was dealt, by name. */
  hand: readonly string[]
  built: readonly string[]
  /** The building actions it took, each with its building and where (`production-line on barracks at 9,5`). Absent:
   *  none. */
  actions?: readonly string[]
  /** What it asked for and could not have, each with the reason. */
  refused: readonly string[]
  /** Where its troops rallied: the spot its build actions named, or the default's tile when it named none or one refused. */
  rally: RallySpot
  /** The layout its build actions named, when it named one. */
  layout?: BuildingLayout
  note?: string
}>

/** One round of the battle, both sides. */
export type RoundReport = Readonly<{
  round: number
  sides: Readonly<Record<Side, SideReport>>
  /** The buildings both build actions put on the same ground this round, built by neither (`clashesSettled`, `round.ts`):
   *  each side's building, by content id and anchor. Empty when none clashed. */
  clashes: readonly Clash[]
  /** The tick the battle ended on, and why: a Nexus fell, or time ran out. */
  ticks: number
  ended: "nexus" | "time"
  /** The battle reading: what the Battle Round showed both sides, and every number of it — each army, trained and lost
   *  with their value, the buildings and the Nexus's health, the advance, the damage dealt and taken, the engagements
   *  (`src/battle/reading/`). */
  reading: RoundReading
}>

/** A building build actions placed on ground the other build actions placed one on at the same moment: neither was built. */
export type Clash = Readonly<{ side: Side; contentId: string; anchor: Readonly<{ x: number; y: number }> }>

/** How a battle ended: who won, and how. */
export type BattleResult = Readonly<{
  winner: Side | null
  /** "nexus": one side's Nexus fell; "health": the rounds ran out and the healthier Nexus won; "damage": the Nexuses
   *  were as healthy, and the side that dealt more over the battle won; "draw": neither. */
  by: "nexus" | "health" | "damage" | "draw"
  round: number
}>

/** A battle between rounds: what it is, the round to play next, what the last round left on the battlefield (after the regroup), each
 *  side, every round so far, and how it ended once it has. */
export type BattleState = Readonly<{
  setup: BattleSetup
  round: number
  carried: BattlefieldState | null
  sides: Readonly<Record<Side, SideState>>
  history: readonly RoundReport[]
  result: BattleResult | null
}>
