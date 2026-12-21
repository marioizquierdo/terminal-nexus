import type { Coord, EntityLayer, Footprint } from "../engine/geometry/types.ts"

/** A rational rate: steps across a column per second, a step up or down taking `ROW_DISTANCE` times as long
 *  (`stepCost`, src/engine/pulse/movement.ts). Never a float (pulse.md). */
export type MovementRate = Readonly<{ numerator: number; denominator: number }>

export type AttackKind = "melee" | "ranged" | "heal"

/** A unit's formation type (`ContentDef.line`, movement.md, troop formation): flankers go round the front for what
 *  stands behind it, then melee, then ranged (guns and healers). */
export type FormationLine = "flanker" | "melee" | "ranged"

/** What a unit is for, the last word in the formation's priority list (`ContentDef.class`, movement.md). */
export type UnitClass = "tank" | "fighter" | "support" | "siege"

/**
 * Area damage centred on a point, hitting friend and foe alike unless it `hits: "enemies"` — the same `{radius, damage}` shape
 * `ContentDef.detonation` already uses. Pulled out under its own name (during the unit-architecture spike)
 * once a second use needed it: an attack's `splash` and a death's `detonation` are the same mechanism
 * at two different trigger moments, not two mechanisms that happen to share a shape.
 */
/** Who an area hurts (`AreaDamage.hits`): the other side only, or the other side's buildings only. */
export type AreaHits = "enemies" | "buildings"

/** Whether an area that `hits` so hurts `victim`, struck from `source`'s side. */
export function areaHurts(hits: AreaHits | undefined, source: Readonly<{ player: string }>, victim: Readonly<{ player: string; definition: Readonly<{ layer: EntityLayer }> }>): boolean {
  if (hits === undefined) return true
  if (victim.player === source.player) return false
  return hits === "enemies" || victim.definition.layer === "obstacles"
}

export type AreaDamage = Readonly<{
  /** How far it reaches, measured as range is (`footprintWithin`, src/engine/geometry/coords.ts): from the impact point to the
   *  nearest occupied tile of each victim, a row counting two columns. 1 is what touches it along a side; 2 is two
   *  columns either side and one row up and down. */
  radius: number
  damage: number
  /** Who it hurts: `"enemies"`, only the other side's (the Citizen mortar's shell, the owner, 2026-10-21: "the
   *  explosion only deals damage to enemies while the fire becomes a terrain effect that affects everyone"). Absent:
   *  friend and foe alike, as a Ravel bomber's burst. `"buildings"`: only the other side's buildings, a charge shaped to
   *  break walls and nothing else (the Ravel sapper, milestone 12's first content pass). */
  hits?: AreaHits
}>

/** Ground set burning by a landing hit (`AttackDef.burn`): how far round the impact tile, measured as range is; the
 *  damage each unit and worker on it takes every `everyTicks` ticks; and for how many ticks it burns. */
export type Burn = Readonly<{
  radius: number
  damage: number
  everyTicks: number
  ticks: number
}>

export type AttackDef = Readonly<{
  kind: AttackKind
  /** How far it reaches, measured as range is (`footprintWithin`, src/engine/geometry/coords.ts): to the nearest occupied tile
   *  of the target, a row counting two columns, so a range of 6 reaches 6 columns either side and 3 rows up and
   *  down. A melee range is 1: melee reaches what touches it along a side (`inAttackRange`, src/engine/pulse/shared.ts). */
  range: number
  /** For `kind: "heal"`, this is the amount restored, not damage dealt. */
  damage: number
  cooldownTicks: number
  /**
   * Presentation metadata only. The flight window on a ranged attack event is
   * `ceil(distance / projectileTilesPerTick)` ticks, the distance counted as range is (a row two columns), and
   * **no rule reads it** (pulse.md).
   */
  projectileTilesPerTick?: number
  /**
   * Ticks this actor must hold a target in range, off cooldown, before its *first* shot at it may
   * fire — spent only while genuinely holding position to fire, never while marching. One-time: once
   * spent it never rearms, so a unit that already opened fire keeps firing at its normal cadence even
   * if it loses and reacquires a target. The siege-crawler rule shape (from the unit-architecture spike):
   * "moves, then anchors, with a delay, then shoots" needed a one-time hold that plain `cooldownTicks`
   * (which recurs every shot) cannot express on its own.
   */
  windupTicks?: number
  /**
   * If present, a landing hit deals `splash.damage` in `splash.radius` of the *target's* tile to
   * everyone there instead of `damage` to the target alone — the siege-crawler rule shape's AOE half. Friend and
   * foe alike by default; only the shooter's enemies with `hits: "enemies"` (the Citizen mortar's shell). The
   * shooter itself is never caught. `damage` is unused when `splash` is set.
   */
  splash?: AreaDamage
  /**
   * If present, a landing hit also sets the ground round the impact burning (`BurningGround`, src/engine/state/types.ts):
   * every unit and worker standing within `radius` of the impact tile, of either side, takes `damage` every
   * `everyTicks` ticks for `ticks` ticks, and routes weigh the ground as dear while it burns. The Citizen mortar's
   * shell (the owner, 2026-10-21: "set the ground on fire ... when the units walk through it, they all take damage").
   */
  burn?: Burn
  /**
   * Escalating damage the longer this attacker stays locked onto the *same* resolved target,
   * consecutive successful hits only — reset the instant perception reassigns a new target (including
   * losing one). The focus-turret rule shape: `effectiveDamage = round(damage * min(maxPercent, 100 +
   * focusStreak * perHitPercent) / 100)`. Punishes a target for standing and eating it, not for merely
   * existing. Integer percentages, not a fraction — every canonical value the battle engine hashes is an
   * integer (`state/canonical.ts`), content definitions included, so `0.5` here is not a legal value
   * even though it would be a legal *runtime* multiplier; the division happens only at attack time,
   * never in the stored definition.
   */
  focusRamp?: Readonly<{ perHitPercent: number; maxPercent: number }>
}>

export type Behavior = "advance" | "flee" | "static" | "support"

/** One of an ability's own values: a whole number, a word, or a list of them — what a canonical hash can hold. */
export type AbilityValue = number | string | readonly AbilityValue[]

/**
 * An ability a unit has, as its content names it (`ContentDef.abilities`): its `kind`, which names the code that runs
 * it (`src/engine/abilities/`), and that kind's own numbers. `{ "kind": "aura", "radius": 4, "damageTakenPercent": 75 }`.
 */
export type AbilityUse = Readonly<{ kind: string } & Record<string, AbilityValue>>

/**
 * Volatile munitions — the Ravel rule shape from commander-armies.md: many Ravel
 * things detonate when they die, theirs and what they kill, and chains are legal and bounded.
 *
 * It is a **fixture rule on the bench**, not authored Commander Army content: it exists
 * because a Ravel army without it fails the alignment test in lore.md,
 * where a themed reskin of a generic ability fails and a rule that *is* the characterisation passes.
 * The content-iteration milestone confirms or discards it when it selects the real microgame.
 */
export type Detonation = AreaDamage & {
  /**
   * If set, this entity detonates the instant an eligible enemy (per `targetLayers`) is within this
   * range, instead of only on death — the contact/suicide-bomber rule shape (from the unit-architecture
   * spike). Absent (default) preserves every existing detonation as death-only.
   */
  triggerRange?: number
}

/**
 * **A melee attack from the ground never reaches a flyer** (milestone 12's first content pass, pulse.md;
 * `src/engine/pulse/perception.ts` holds every target to it): a unit on
 * the ground whose attack is melee never takes a unit in the air as its target, whatever its `targetLayers` say. A
 * flyer's own melee reaches the air, and every ranged attack, a heal and a contact detonation reach it as they always
 * did. What a flyer is for: a wall of melee cannot answer it, and something that shoots must.
 */
export function reachesAir(definition: ContentDef): boolean {
  return definition.layer === "air" || definition.attack?.kind !== "melee"
}

/** Whether something is a building: buildings, and only buildings, sit on the `obstacles` layer. */
export const isBuilding = (of: Readonly<{ layer: EntityLayer }>): boolean => of.layer === "obstacles"

export type ContentDef = Readonly<{
  id: string
  /** The short name used in report lines: `A:trooper#1`. */
  short: string
  layer: EntityLayer
  footprint: Footprint
  maxHp: number
  movementRate?: MovementRate
  /**
   * Initiative. **Lower acts first**, for movement claims and for attacks alike (pulse.md).
   * It is not a movement rate; that is `movementRate`.
   */
  speedTier: number
  attack?: AttackDef
  /** The layers this entity collides with (battlefield.md). Terrain impassability is separate. */
  collidesWith: readonly EntityLayer[]
  behavior: Behavior
  /** Dropped as a ground item on death. Nothing consumes it yet; there is no economy. */
  salvage: number
  /** If present, this entity detonates when it dies, damaging friend and foe alike (or only its enemies, with
   *  `hits: "enemies"`). */
  detonation?: Detonation
  /**
   * This entity is the player's Nexus, and losing it loses the Pulse. A flag rather than a
   * content id: the first battles hardcoded `building.citizen.nexus`, which stopped being true the moment a
   * second faction existed.
   */
  nexus?: boolean
  /**
   * This unit is its side's Commander (pulse.md): a persistent frontline unit that, when it falls, is
   * absent for the rest of that round's Pulse and the `roundsOut` whole rounds after it, and is then restored
   * beside its side's Nexus. Only the rules between rounds read it (`src/between-rounds/commander.ts`); the
   * engine sees a unit like any other, so a Commander's death is never the victory condition.
   */
  commander?: true
  /**
   * How many whole rounds this Commander sits out after the Battle Round she falls in: a whole number from 0, and
   * only on a Commander (`createRegistry` refuses it anywhere else). Absent means 0: she falls in round R and the
   * Nexus restores her as round R+1 opens; 1 keeps her out of round R+1 and back for R+2. A Commander's
   * disadvantage to give her, or not (the owner: "not Base"); only the rules between rounds read it.
   */
  roundsOut?: number
  /**
   * How near an enemy must come before this unit turns from its side's rally area to fight it (`vision`,
   * `src/engine/pulse/rally-area.ts`), when it is not the shared one: Averno's charge, a Commander who leaves the line for
   * what comes at it. Measured as range is; undefined for every other unit, which keeps the shared range.
   */
  vision?: number
  /**
   * What it does on its own besides fighting, each run by the code its `kind` names (`src/engine/abilities/`): an aura, a
   * bounty on what dies near it, a lucky hit. The battle engine calls each kind's hooks at the moments it declares
   * (docs/system-design/army-authoring.md, "Abilities"); a kind it does not know stops the registry from loading.
   * Absent: none.
   */
  abilities?: readonly AbilityUse[]
  /**
   * Hard restriction: this entity may only perceive hostiles on these layers as viable targets — for
   * a normal `attack` and for a contact `detonation.triggerRange` alike, since both are resolved from
   * whatever perception already decided — or, for a healer (`behavior: "support"`), only the wounded allies
   * on these layers: the Aid Station names the units' layers, so it never mends a building. Undefined means
   * every layer, which preserves every existing
   * definition's behaviour and every hash exactly. This is a *targeting* mask, never a *collision*
   * one — battlefield.md's point that collision and targeting are separate questions applies here
   * too: touching this never touches `collidesWith`, and vice versa. The ground-air asymmetry rule
   * shape (from the unit-architecture spike): a ground melee unit that should never be able to touch a
   * flyer sets this to exclude `"air"`; nothing else about it changes.
   */
  targetLayers?: readonly EntityLayer[]
  /**
   * Soft bias: among the hostiles this entity could target (after `targetLayers`), prefer one on
   * these layers if any is in sight; fall back to the ordinary nearest-enemy scan only when none is.
   * The siege-giant rule shape: "prefers buildings" without ever being *unable* to fight back when
   * none remain.
   */
  targetPreference?: readonly EntityLayer[]
  /**
   * How this unit chooses among the enemies it could target, when not the nearest: `"crowd"` takes the one with the
   * most units and workers of its own side within the unit's area (its `attack.burn` radius, else its `splash`
   * radius, else its `detonation`'s), nearest first on a tie, then as `selectTarget` breaks any tie. The bomber and the mortar aim so
   * (the owner, 2026-10-21: "things that could deal more area damage, affecting a lot of units if they are put
   * together"). Absent: the nearest, as every unit always has.
   */
  aim?: "crowd"
  /**
   * This unit's formation type (movement.md, troop formation): a `"flanker"` goes round the front for what stands
   * behind it and marches ahead of everyone, `"melee"` next, `"ranged"` behind them. Absent: from its attack
   * (`lineOf`): a melee attack is `"melee"`, any other attack (a gun, a heal) `"ranged"`, none no place. The owner,
   * 2026-10-27: "flankers, melee, and ranged."
   */
  line?: FormationLine
  /**
   * What this unit is for, among units of one type and range (`classOf`): `"tank"`, `"fighter"`, `"support"`, `"siege"`,
   * in that order of priority. Absent: a heal is `"support"`, an attack that hits an area (a splash or a burn)
   * `"siege"`, anything else `"fighter"`.
   */
  class?: UnitClass
  /**
   * While alive, every `intervalTicks` this entity attempts to create one more `contentId` for its
   * own player on a free adjacent tile, holding off whenever `maxAlive` of that content id already
   * live for that player. The spawner rule shape (from the unit-architecture spike) — a combat ability
   * a living unit performs, not an economy: no cost, no resource, nothing the worker-economy
   * milestone's production phase would recognise as its own. Whether that scope line holds is an open
   * question for Mario (Q26 in docs/milestones/open-questions.md), to be answered before a real roster
   * uses it.
   */
  spawn?: Readonly<{ contentId: string; intervalTicks: number; maxAlive: number }>
  /**
   * The instant this entity dies (before its own `detonation`, if any, goes off), create `count` more
   * `contentId` for its own player near where it fell. The golem rule shape: dying multiplies instead
   * of only damaging — the same "an ending creates more of the story" spirit as volatile munitions,
   * running through the spawn primitive instead of the blast one.
   */
  splitOnDeath?: Readonly<{ contentId: string; count: number }>
  /**
   * Automatic production (pulse.md): a building that spawns `output` on its own in waves — `perWave` at
   * once, the first wave `firstTicks` into a Pulse and one every `intervalTicks` after it, `waves` a Pulse.
   * No content carries one by default: a battle opts a building in (`withProduction` in `./index.ts`), so a
   * map that merely has a barracks on it resolves exactly as it did before buildings trained anything.
   */
  production?: ProductionRecipe
  /**
   * Construction territory (pulse.md): a building with this projects a build range — its player may build
   * within this many tiles of it, measured as range is (`footprintWithin`), to the nearest tile of its footprint, a
   * row counting two columns — while it is linked to its side's Nexus. Absent: it projects none. Only the Build Phase reads it
   * (`src/build/territory.ts`); the battle engine never does. Every building the player places
   * projects 8 today.
   */
  constructionRadius?: number
  /**
   * Supply (the owner, 2026-10-16: "Supply should be controlled by another building"): a building with this lets its
   * side field this many more units at once. A side's supply is the sum of what its standing buildings give; a side
   * whose buildings give none has no cap, so every map and sandbox from before supply resolves exactly as it did.
   * The battle engine reads it, in production only (`src/content/supply.ts`).
   */
  supplyProvided?: number
  /**
   * How much health a building regains between two rounds, as the survivors regroup, never past its `maxHp` (the owner, 2026-10-21:
   * "perhaps we add like a little bit of self-healing"). The Nexus's, so an early raid that hurt it is not a
   * wound it carries for the whole match. Absent: none.
   */
  mends?: number
  /**
   * How many places of its side's supply a unit takes: absent, 1 for a unit and nothing for a building. A stronger
   * unit may take more; a Commander takes none.
   */
  supplyCost?: number
}>

/**
 * The smallest recipe the Pulse runs: free, unsupplied, and alone — there is no resource in a Pulse yet, so
 * nothing can make two attempts compete, and the seeded contention process pulse.md describes has nothing to
 * decide. Cost and supply arrive with the worker economy.
 *
 * It spawns in **waves** (the owner's word for the units a building sets down at once, and only that): every
 * unit of a wave on the same tick, so they stand together beside the building (`src/engine/pulse/production.ts`).
 * Every number is a positive whole number (`withProduction` refuses any other). A later Nexus power that
 * gives a building a second or third wave raises `waves` and nothing else.
 */
export type ProductionRecipe = Readonly<{
  /** The content id it spawns: a unit, never a building. */
  output: string
  /** How many units one wave sets down. */
  perWave: number
  /** How many waves it spawns in one Pulse. */
  waves: number
  /** Ticks into the Pulse its first wave comes. */
  firstTicks: number
  /** Ticks from one wave to the next. */
  intervalTicks: number
}>

/**
 * The default per-entity fields every fresh instance of this content starts with — shared by the
 * opening of a sandbox (its own initial placements, `skirmish/opening/open.ts`) and the battle engine's own
 * spawn point (a unit created mid-Pulse, `pulse/spawn.ts`), so a fresh entity's defaults are declared
 * once rather than kept in sync by hand in two files that create entities for two different reasons.
 * Lives here rather than in `state/types.ts` because it reads `ContentDef` fields; `state` stays
 * unaware of content.
 */
export function freshEntityFields(definition: ContentDef): Readonly<{
  moveCredit: number
  cooldown: number
  targetOrdinal: null
  windup: number
  spawnCooldown: number
  focusStreak: number
  commitGap?: undefined
  commitStall?: undefined
  productionCooldown?: number
  produced?: number
  owed?: number
}> {
  return {
    moveCredit: 0,
    cooldown: 0,
    targetOrdinal: null,
    windup: definition.attack?.windupTicks ?? 0,
    spawnCooldown: definition.spawn?.intervalTicks ?? 0,
    focusStreak: 0,
    // Holding no target yet: the keys are present as undefined so a spread over a carried entity clears them, and the
    // canonical form skips them.
    commitGap: undefined,
    commitStall: undefined,
    ...productionFields(definition),
  }
}

/**
 * A producer's counters as a Pulse starts: its first wave `firstTicks` away, no wave come yet, and no unit
 * owed. Empty for anything without a recipe, so the fields never appear on it and a state that holds no
 * producer hashes exactly as it did before production existed (`state/canonical.ts` skips an absent key).
 */
export function productionFields(definition: ContentDef): Readonly<{ productionCooldown?: number; produced?: number; owed?: number }> {
  if (definition.production === undefined) return {}
  return { productionCooldown: definition.production.firstTicks, produced: 0, owed: 0 }
}

/** A unit's formation type: its own `line`, else from its attack — a melee attack is `"melee"`, any other attack
 *  `"ranged"`; `null` for what has no attack (a worker, a building), which keeps to no place. */
export function lineOf(definition: ContentDef): FormationLine | null {
  if (definition.line !== undefined) return definition.line
  const attack = definition.attack
  if (attack === undefined) return null
  return attack.kind === "melee" ? "melee" : "ranged"
}

/** A unit's class: its own `class`, else a heal is support, an attack that hits an area (a splash or a burn) is siege,
 *  anything else a fighter. */
export function classOf(definition: ContentDef): UnitClass {
  if (definition.class !== undefined) return definition.class
  const attack = definition.attack
  if (attack?.kind === "heal") return "support"
  if (attack?.splash !== undefined || attack?.burn !== undefined) return "siege"
  return "fighter"
}

const TYPE_ORDER: Readonly<Record<FormationLine, number>> = { flanker: 0, melee: 1, ranged: 2 }
const CLASS_ORDER: Readonly<Record<UnitClass, number>> = { tank: 0, fighter: 1, support: 2, siege: 3 }

/**
 * A unit's place in the formation's priority list (movement.md, troop formation), as one whole number, front first:
 * its type (flanker, melee, ranged), then its attack's range, shorter first (a melee range counts as its range, 1),
 * then its class (tank, fighter, support, siege). A smaller number is a higher priority; equal numbers are equal
 * priority. `null` for what keeps no place: no attack (unless the content names a type), a flyer, a building.
 */
export function formationRank(definition: ContentDef): number | null {
  const line = lineOf(definition)
  if (line === null || definition.layer === "air" || definition.layer === "obstacles") return null
  // A range is a whole number of columns, well under 1000; a class is one of four. A flanker the content names that has
  // no attack (the bomber bursts instead) has a place by its type, at range 0.
  return TYPE_ORDER[line] * 100000 + (definition.attack?.range ?? 0) * 10 + CLASS_ORDER[classOf(definition)]
}

export function rectFootprint(width: number, height: number): Footprint {
  const tiles: Coord[] = []
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      tiles.push({ x, y })
    }
  }
  return tiles
}
