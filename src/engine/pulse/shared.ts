// Per-tick types and small helpers shared by more than one phase of the Pulse. Phase-specific types
// (Intent, Grant) live next to the phase that creates them; only what more than one file needs is
// here. pulse.md has the phase order these types and helpers serve.

import type { AttackDef, ContentDef } from "../../content/types.ts"
import type { CollisionMask, MaskSpec } from "../geometry/occupancy.ts"
import { ClaimOverlay, OccupancyIndex, VacatedOverlay, maskFrom } from "../geometry/occupancy.ts"
import { footprintDistance, footprintSteps, footprintWithin, step } from "../geometry/coords.ts"
import type { BlockReason } from "../events/types.ts"
import type { Coord, Direction, EntityLayer } from "../geometry/types.ts"
import type { DomainEvent } from "../events/types.ts"
import { Pcg32 } from "../rng/pcg32.ts"
import type { BurningGround, EntityState, GroundItem, PlayerId, RallyArea } from "../state/types.ts"
import { boostedAmount, guardedAmount } from "../abilities/index.ts"
import type { PulseContext } from "./context.ts"
import type { TickRoutes } from "./routes.ts"
import type { March } from "./march.ts"
import type { TickArmyGroups } from "./army-groups.ts"
import { isBuilding } from "../../content/types.ts"

type Mutable<T> = { -readonly [K in keyof T]: T[K] }

/** What guards a unit this tick: the bearer whose aura reaches it, and the share of a hit it lets through. */
export type Guard = Readonly<{ bearer: Actor; damageTakenPercent: number }>

/** What boosts a unit this tick: the bearer whose aura reaches it, and how much of its hit it deals. */
export type Boost = Readonly<{ bearer: Actor; damageDealtPercent: number }>

/**
 * An entity, mid-tick. Every field `EntityState` carries, writable, plus the resolved content
 * definition and the two pieces of bookkeeping that only make sense while a tick is in flight
 * (`pendingDead`, `killer` — settled back out of state by `resolution()`, `death.ts`, once a Pulse
 * decides who actually died).
 *
 * Deriving this from `EntityState` rather than re-listing its ten fields is deliberate: a stat a
 * future unit type needs (a shield pool, cargo, anything else `state/types.ts` gains) becomes
 * visible here — and everywhere `Actor` is used — the moment it lands there, with no second list to
 * remember to update. `tick.ts`'s entity-to-actor conversion leans on that (`{ ...entity, ... }`);
 * its actor-to-entity conversion, the boundary back into hashed, serialized, replayed state, is kept
 * fully explicit on purpose — see the comment there.
 */
export type Actor = Mutable<EntityState> & {
  definition: ContentDef
  pendingDead: boolean
  killer: string | null
}

export type TickContext = {
  tick: number
  pulse: PulseContext
  actors: Actor[]
  byOrdinal: Map<number, Actor>
  index: OccupancyIndex
  vacated: VacatedOverlay
  /** Ordinals that settled a move this tick — checked by attacks(). See the note there. */
  movedThisTick: Set<number>
  rng: Pcg32
  events: DomainEvent[]
  groundItems: GroundItem[]
  /**
   * The next ordinal `spawn.ts` will hand to a newly-created entity — seeded from `state.nextOrdinal`
   * at tick start, incremented on every spawn, written back at tick end. Ordinals are never reused
   * (state/types.ts), so a counter rather than `context.actors.length` is what keeps that true once
   * entities can be created and destroyed inside the same Pulse.
   */
  nextOrdinal: number
  /** `nextOrdinal` as the tick began: an entity with an ordinal at or above it was born this tick. What a spawn reads
   *  the field by is the field as the tick began, so which of two buildings spawns first changes nothing. */
  bornFrom: number
  /**
   * Reverse index from a target's ordinal to the actors currently aiming at it (architecture.md, on scaling).
   * Maintained by `setTarget` at every targetOrdinal write site (all in perception.ts) so death
   * resolution can find who was watching a dying entity without scanning every actor. Values are
   * Actor references rather than ordinals: an actor that already died earlier in the same
   * multi-round detonation chain is gone from `byOrdinal` but can still be a legitimate observer
   * here (its own targetOrdinal is never cleared by its own death), and this index has to keep
   * finding it exactly the way the old full scan of `context.actors` did.
   */
  targetObservers: Map<number, Set<Actor>>
  /**
   * Where each side's fighting units head when no enemy is within range — the state's own `rallyAreas`, read
   * and never changed by the battle engine (`intents.ts`, `perception.ts`). Empty for a battle with no rally area.
   */
  rallyAreas: Readonly<Partial<Record<PlayerId, RallyArea>>>
  /**
   * Who an ability guards this tick, by ordinal (an aura's `damageModifiers`, `abilities.ts`): decided as the attacks
   * begin and read by every hit after it in the tick, a blast's included. Empty until then, and for a battle with no
   * aura in it.
   */
  guards: Map<number, Guard>
  /** Who an ability boosts this tick, by ordinal: decided with the guards, read by every hit its units deal. Empty
   *  for a battle with no boosting aura. */
  boosts: Map<number, Boost>
  /** The tick's routes (`routes.ts`): built by perception once every actor has chosen, from who walks and who
   *  stands, and walked by intents. Absent until then. */
  routes?: TickRoutes
  /** The tick's march (`march.ts`): who marches for its side's goal and who yields to its army, worked out by
   *  perception once every target is set, and read by intents. Absent until then, and for a tick driven without
   *  perception. */
  march?: March
  /** The tick's army groups (`army-groups.ts`): built as perception begins, from the actors standing then, and read by
   *  the march (who walks at half speed) and by every unit of an army group that has arrived at its rally point (its
   *  slot). Absent until then. */
  armyGroups?: TickArmyGroups
  /**
   * The ground burning (`BurningGround`, `burning.ts`): the state's as the tick began, a patch added as each hit of an
   * attack that `burn`s lands (`attacks.ts`), and the patches whose time is up dropped once the tick's fire has burnt.
   * Written back to the state only when something still burns.
   */
  burning: BurningGround[]
}

/** Who a hit is from, as a damage event names it: the actor that struck, or one that has fallen since and is named by
 *  its id (a patch of burning ground outlives the mortar that lit it). */
export type DamageSource = Readonly<{ id: string; ordinal: number }>

/**
 * Sets an actor's target and keeps `targetObservers` in sync — the one place perception's five
 * `targetOrdinal = ...` writes and death resolution's reverse-index read have to agree. Reassigning
 * the same value is a harmless no-op remove-then-add, not a special case: correctness never depends
 * on insertion order, because a target's observer set is sorted by ordinal wherever it is read
 * (architecture.md, on scaling) — the same order the old scan of `context.actors` always produced.
 */
export function setTarget(context: TickContext, actor: Actor, targetOrdinal: number | null): void {
  if (actor.targetOrdinal !== null) {
    context.targetObservers.get(actor.targetOrdinal)?.delete(actor)
  }
  actor.targetOrdinal = targetOrdinal
  if (targetOrdinal !== null) {
    let observers = context.targetObservers.get(targetOrdinal)
    if (observers === undefined) {
      observers = new Set()
      context.targetObservers.set(targetOrdinal, observers)
    }
    observers.add(actor)
  }
}

/**
 * **No side is favoured by where it stands** (pulse.md): the one way a tie between equally good choices is broken — a
 * target among equally near enemies, a tile among equally good ones — is a draw from the seeded stream. Never the
 * first in reading order, compass order or ordinal order: each of those favours whichever side the map put west,
 * north or first. A single choice takes no draw, so a run with no tie draws exactly what it drew before.
 */
export function drawAmong<T>(context: TickContext, tied: readonly T[]): T | undefined {
  if (tied.length <= 1) return tied[0]
  return context.rng.pick(tied)
}

/** Maps a mask's blocker to the reason a `move.blocked` event reports. */
export function blockReasonFor(blocker: "edge" | "terrain" | "settling" | number | null): BlockReason {
  if (typeof blocker === "number") return "entity"
  if (blocker === "terrain" || blocker === "settling") return blocker
  return "edge"
}

/** Attacks and movement claims both read this. Lower acts first (pulse.md). */
export function speedTier(actor: Actor): number {
  return actor.definition.speedTier
}

/**
 * The `Actor` an actor is currently targeting, or `null` if it has none — or if the ordinal it last
 * targeted is no longer live (already resolved out of `byOrdinal` this tick; every phase that reads
 * a target has to treat "gone" the same as "never had one"). Intents, arbitration's `rerank`, and
 * attacks all resolved this the same way independently before this was one function; wrapping it here
 * is the same reasoning as `distanceBetween` and `applyDamage` — a healer resolving an ally, or
 * anything else that reads `targetOrdinal`, gets the one answer this already agrees on rather than a
 * fourth copy that could quietly drift from the other three.
 */
export function resolveTarget(context: TickContext, actor: Actor): Actor | null {
  return actor.targetOrdinal === null ? null : (context.byOrdinal.get(actor.targetOrdinal) ?? null)
}

/**
 * The distance between two actors, to the nearest occupied tile of each footprint, a row counting two columns
 * (`footprintDistance`, battlefield.md). Perception scores targets by it and an attack event reports it; wrapping the
 * two anchors and two footprints here, rather than every call site reaching into both actors' `definition`, keeps
 * one way to ask the question.
 */
export function distanceBetween(a: Actor, b: Actor): number {
  return footprintDistance(a.anchor, a.definition.footprint, b.anchor, b.definition.footprint)
}

/**
 * Four-way steps between two actors' nearest tiles (`footprintSteps`): 1 when they touch along a side. What
 * touching and "beside" mean — melee's range, a follower gathered beside another — never a distance.
 */
export function stepsBetween(a: Actor, b: Actor): number {
  return footprintSteps(a.anchor, a.definition.footprint, b.anchor, b.definition.footprint)
}

/**
 * Whether `b` is within a range of `radius` of `a`, measured as range is (`footprintWithin`): its nearest tile no
 * further than `radius`, or touching along a side for any range of 1 or more. A ranged shot and a heal, the range a
 * unit heading for its rally area turns to fight within, a worker's nerve and a contact trigger are all asked this way.
 */
export function within(a: Actor, b: Actor, radius: number): boolean {
  return footprintWithin(a.anchor, a.definition.footprint, b.anchor, b.definition.footprint, radius)
}

/**
 * Whether `actor` can land `attack` on `target` from where it stands — the one test intents (hold, it is in
 * range) and attacks (fire) both ask, so the two can never disagree. **Melee is touching**: a melee attack reaches
 * what is within `range` steps along the battlefield's sides (`stepsBetween`), so a trooper swings at an enemy straight
 * above it as at one beside it. A ranged shot or a heal reaches as far as its range does, measured as range is
 * (`within`).
 */
export function inAttackRange(actor: Actor, target: Actor, attack: AttackDef): boolean {
  if (attack.kind === "melee") return stepsBetween(actor, target) <= attack.range
  return within(actor, target, attack.range)
}

/**
 * Applies damage to a target, clamped at zero, and marks it `pendingDead` the first time it reaches
 * zero — the one place `attacks()` (a tier's accumulated damage) and `detonate()` (blast damage,
 * `death.ts`) both turn "this much damage, from this source" into a `damage.applied` event and,
 * maybe, a death. Reads `target.hp` rather than a caller-supplied "before" value: nothing in either
 * caller mutates a target's hp between deciding how much damage it takes and calling this, so the
 * two are always the same value — attacks() used to snapshot hp at tier start for exactly this
 * reason before this was one function both callers shared.
 *
 * Returns whether *this* call is what killed the target, so a caller that reacts to its own kill —
 * attacks()'s post-kill movement hold — does not have to re-derive it from hp afterward.
 *
 * A source an aura boosts hits harder, then a target an aura guards takes the aura's share (`context.boosts`,
 * `context.guards`), and the event names the guarding bearer. Here, the one place damage becomes a hit, so a tier's
 * tally, a splash and a blast are all changed the same way. (An attacker's own abilities change its attack before
 * this, where the attack is made: `hitDealtBy`, `attacks.ts`.) The source need not stand: burning ground names the
 * shooter that lit it by its id once it has fallen (`burning.ts`).
 */
export function applyDamage(
  context: TickContext,
  target: Actor,
  source: DamageSource,
  amount: number,
  options: Readonly<{ boosted?: boolean }> = {},
): boolean {
  // A boosted source hits harder, then a guarded target takes its share of that. Burning ground is not a hit its
  // shooter makes where it stands now, so no aura round the shooter boosts it (`boosted: false`); a guard still does.
  const boost = amount > 0 && options.boosted !== false ? context.boosts.get(source.ordinal) : undefined
  const boosted = boost === undefined ? amount : boostedAmount(amount, boost.damageDealtPercent)
  const guard = boosted > 0 ? context.guards.get(target.ordinal) : undefined
  const dealt = guard === undefined ? boosted : guardedAmount(boosted, guard.damageTakenPercent)
  const hpBefore = target.hp
  const hpAfter = Math.max(0, hpBefore - dealt)
  target.hp = hpAfter
  context.events.push({
    kind: "damage.applied",
    tick: context.tick,
    entity: target.id,
    ordinal: target.ordinal,
    source: source.id,
    sourceOrdinal: source.ordinal,
    amount: hpBefore - hpAfter,
    hpBefore,
    hpAfter,
    ...(guard === undefined ? {} : { guardedBy: guard.bearer.id, guardedByOrdinal: guard.bearer.ordinal }),
  })
  if (hpAfter > 0 || target.pendingDead) return false
  target.pendingDead = true
  target.killer = source.id
  return true
}

/**
 * Whether `b` is within `radius` of an *area* — an anchor plus a footprint, which is exactly what `within`
 * already measures one side of — measured as range is (`footprintWithin`), to the nearest occupied tile of `b`'s
 * footprint. Generalises `within` rather than sitting beside it: passing `a.anchor` and
 * `a.definition.footprint` as the origin reproduces `within` exactly, and a bare impact point is just a
 * one-tile footprint, `[{x:0,y:0}]`, at the point in question. One primitive under both call shapes, not two.
 *
 * Caught by actually running a sandbox, not by inspection: the first cut of this measured every
 * blast from a bare point at the dying entity's *anchor*, which is correct for a 1x1 body and silently
 * shrinks the effective radius for anything bigger — a multi-tile detonator (`unit.ravel.leviathan`,
 * 5x2) caught fewer neighbours than `detonate()`'s original, footprint-aware `distanceBetween` call
 * did, changing existing fixtures' event counts and death tolls with no content change behind it.
 * `citizens-versus-ravels.save.json` and `grand-battle.save.json` are what caught it, hash-compared
 * against `main` before this fix landed.
 */
export function withinArea(originAnchor: Coord, originFootprint: readonly Coord[], b: Actor, radius: number): boolean {
  return footprintWithin(originAnchor, originFootprint, b.anchor, b.definition.footprint, radius)
}

/**
 * Everyone within `radius` of an area, friend and foe alike, in ordinal order — the read-only half of
 * an area effect. Split from `areaDamage` (below) so a caller that has to announce *what* it caught
 * before applying damage to it — `death.ts`'s `detonate()`, whose `entity.detonated` event has always
 * carried the caught list ahead of the `damage.applied` events it causes — can keep that order exactly
 * while still sharing the one geometry query with a caller that does not care about ordering.
 */
export function actorsWithin(
  context: TickContext,
  anchor: Coord,
  footprint: readonly Coord[],
  radius: number,
  exclude?: Actor,
): readonly Actor[] {
  return context.actors
    .filter((other) => other !== exclude && !other.pendingDead)
    .filter((other) => withinArea(anchor, footprint, other, radius))
    .sort((a, b) => a.ordinal - b.ordinal)
}

/**
 * Damage everyone within `radius` of an area, friend and foe alike — the one mechanism behind both
 * `detonation` (death.ts, centred on the dying entity's own anchor and footprint) and `attack.splash`
 * (attacks.ts, centred on the resolved target's anchor and footprint, the same "nearest occupied tile"
 * courtesy battlefield.md already extends to range checks): an area-damage rule shape triggered at two
 * different moments is still one rule shape, not two (a lesson of the unit-architecture spike). Returns who was
 * caught. `attack.splash` has no pre-existing event order to preserve, so it can use this all-in-one
 * form; `detonate()` cannot, and uses `actorsWithin` directly instead — see the comment there.
 */
export function areaDamage(
  context: TickContext,
  anchor: Coord,
  footprint: readonly Coord[],
  radius: number,
  damage: number,
  source: Actor,
  exclude?: Actor,
): readonly Actor[] {
  const caught = actorsWithin(context, anchor, footprint, radius, exclude)
  for (const other of caught) applyDamage(context, other, source, damage)
  return caught
}

/**
 * The heal-side mirror of `applyDamage`: clamped at `maxHp` rather than zero, and a heal never kills,
 * so there is no "pendingDead" branch to mirror. A separate event kind (`heal.applied`, not a negative
 * `damage.applied`) because events carry meaning, not just a number's sign (pulse.md) - a healer's
 * pulse and an incoming hit are not the same fact just because both move `hp`.
 */
export function applyHeal(context: TickContext, target: Actor, source: Actor, amount: number): void {
  const hpBefore = target.hp
  const hpAfter = Math.min(target.definition.maxHp, hpBefore + amount)
  target.hp = hpAfter
  context.events.push({
    kind: "heal.applied",
    tick: context.tick,
    entity: target.id,
    ordinal: target.ordinal,
    source: source.id,
    sourceOrdinal: source.ordinal,
    amount: hpAfter - hpBefore,
    hpBefore,
    hpAfter,
  })
}

/**
 * **A unit that did not walk** (pulse.md): moves `actor` up to `tiles` tiles in `direction`, a tile at a time, each only
 * if its whole body fits there by its own collision rule — rock, buildings, other units and a tile still settling stop
 * it — and stops at the first that does not. A building never moves. Its credit and its route are untouched: next tick
 * it reads its route from where it landed, as a unit that appears there would. Says where it went
 * (`entity.displaced`) when it went anywhere, and returns where it stands.
 */
export function displace(context: TickContext, actor: Actor, direction: Direction, tiles: number, by: Actor): Coord {
  if (actor.pendingDead || !isMobile(actor) || actor.definition.movementRate === undefined) return actor.anchor
  const from = actor.anchor
  const mask = maskForActor(context, actor)
  let at = from
  for (let moved = 0; moved < tiles; moved += 1) {
    const next = step(at, direction)
    if (!mask.footprintFits(next, actor.definition.footprint)) break
    at = next
  }
  if (at.x === from.x && at.y === from.y) return from
  context.index.move(actor.definition.layer, actor.ordinal, actor.definition.footprint, from, at)
  actor.anchor = at
  context.events.push({ kind: "entity.displaced", tick: context.tick, entity: actor.id, ordinal: actor.ordinal, from, to: at, by: by.id, byOrdinal: by.ordinal })
  return at
}

export function isMobile(actor: Actor): boolean {
  return !isBuilding(actor.definition)
}

/**
 * The ground layer a unit of `definition` shares with its own side and not the enemy's: a worker crosses its own
 * troops and a trooper its own workers, but each is stopped by the enemy's (pulse.md, routes). `null` for a layer that
 * shares none — air, a building.
 */
export function sideLayerOf(definition: Readonly<{ layer: string; collidesWith: readonly string[] }>): "units" | "workers" | null {
  const other = definition.layer === "workers" ? "units" : definition.layer === "units" ? "workers" : null
  return other === null || definition.collidesWith.includes(other) ? null : other
}

export function maskForActor(
  context: TickContext,
  actor: Actor,
  overlay?: ClaimOverlay,
): CollisionMask {
  return maskFrom(context.index, {
    // Air ignores what is on the ground, including impassable terrain: the mask is composed from
    // chosen layers, never inferred from a layer's position in the render order.
    terrain: actor.definition.layer === "air" ? "ignore" : "impassable",
    ignore: [actor.ordinal],
    vacated: context.vacated,
    ...(overlay === undefined ? {} : { overlay }),
    ...ownSideLayers(context, actor.definition, actor.player, onRoof(context, actor)),
  })
}

/**
 * What blocks a unit of `definition` on `player`'s side, as a mask's layers: what it collides with, but on the layers
 * it shares with its own side only the enemy's — its side layer (`sideLayerOf`), and its own buildings while it is on
 * their roofs (`onRoof`). The one rule for a unit's mask, its route's ground and where a building sets it down.
 */
export function ownSideLayers(
  context: Pick<TickContext, "byOrdinal">,
  definition: ContentDef,
  player: PlayerId,
  roof: boolean,
): Pick<MaskSpec, "layers" | "sideLayers"> {
  const side = sideLayerOf(definition)
  const shared: EntityLayer[] = [...(side === null ? [] : [side]), ...(roof ? (["obstacles"] as const) : [])]
  const layers = roof ? definition.collidesWith.filter((layer) => layer !== "obstacles") : definition.collidesWith
  if (shared.length === 0) return { layers }
  return { layers, sideLayers: { layers: shared, blocks: (ordinal: number) => context.byOrdinal.get(ordinal)?.player !== player } }
}

/**
 * **On the roofs** (pulse.md, units walk out over the roofs): whether some tile of `actor`'s body stands over one of
 * its own side's buildings — as a unit a building has just made does. Read from where it stands, so a unit is on the
 * roofs until all of it stands on ground: while it is, its own buildings are ground it may walk; once it is out they
 * are walls to it, its own included, and it never climbs back. A building, or a unit in the air, never is.
 */
export function onRoof(context: Pick<TickContext, "index" | "byOrdinal">, actor: Actor): boolean {
  const { layer } = actor.definition
  if (layer === "obstacles" || layer === "air") return false
  for (const offset of actor.definition.footprint) {
    const occupant = context.index.occupantAt("obstacles", { x: actor.anchor.x + offset.x, y: actor.anchor.y + offset.y })
    if (occupant !== null && context.byOrdinal.get(occupant)?.player === actor.player) return true
  }
  return false
}
