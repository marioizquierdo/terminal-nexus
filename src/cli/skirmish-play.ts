// A Skirmish played on the Build Phase's screen — the application shell's part of it, and the only place a save, the
// battle, the Build Phase and the view meet.
//
// **A Skirmish is a save played on**: its setup (`SaveSetup`, `src/skirmish/save.ts`) and the battle as it stands at a
// Build Phase (`BattleState`) travel in the round's context (`BuildContext.mode`), so the screen's battle is always one
// `saveOf` away from a file, and a file one `battleOf` away from the screen. The player plans slot p1 (side A) on the
// Build Phase screen, and slot p2 is planned by its controller, a scripted battle player from its own brief. The screen
// is handed a level's functions (`LevelPlay`): nothing below the mode knows it serves a Skirmish.
//
// - **a round's Build Phase** is side A's: the battle map, its Commander's whole army with every power kept applied, the
//   battle's credits, the hand its Nexus Pulse deals, its buildings standing, and everything else as the field;
// - **starting a round's Pulse** turns the build actions into side A's battle build actions (`buildActionsOf`), asks p2's controller for side
//   B's, and plays the round with the battle's own `playRound`, every state and event kept for the Battle Round;
// - **the next round** is the battle's next, from where the survivors regrouped; or, once the battle is over, the same
//   battle again from round 1, or (the result's other choice) a new battle on a new seed;
// - **a save** of the round is its setup, its battle and the build actions so far as p1's build actions (`saveOfRound`); a save opened
//   at its Build Phase restores those build actions (`resume`), so loading returns to exactly where the player stopped.
//
// **Parity with the `skirmish` command** (`./skirmish.ts`): every round, the player's and a script's, is played by
// `playNext` (`src/skirmish/play.ts`), the function the command plays, with the same profiles, credits shares and
// modifiers; a battle is opened by the steps the command opens one with (`./skirmish-open.ts`); and a save written here
// is one the command plays on, and back. A rule of play belongs in `src/skirmish/`, never here, or the two drift apart.
//
// Pure: the same save and build actions give the same battle. A new seed is chosen by the screens (`clockSeed`) and handed in
// (`SkirmishOptions.newSeed`); nothing here reads a clock or a file.

import type { BuildContext, BuildState } from "../build/state.ts"
import { createBuildState, nexusTile, withoutScene } from "../build/state.ts"
import { STARTER_START_CURSOR, nexusDraftOf } from "../build/build-menu.ts"
import { buildLayout } from "../build/layout.ts"
import type { DialogLine, FieldEntity, IncomingEntity, StandingStructure } from "../build/types.ts"
import { status } from "../build/status.ts"
import { defaultValue, setting } from "../build/all-settings.ts"
import { bannerOrder } from "../build/banner.ts"
import type { ContentRegistry } from "../content/index.ts"
import type { DomainEvent } from "../engine/events/types.ts"
import { tilesOf } from "../engine/geometry/coords.ts"
import type { BattleState, Player, RoundReport, Side, BuildActions } from "../battle/index.ts"
import { nameOf } from "../battle/reading/lines.ts"
import { SIDES, armyOf, briefOf, battleTerrain, defaultRallyTile, handOf, loadoutOf, mapOf, beginBattle, nexusOf, placementsOf, restoredOf, roundOpening, standingOf } from "../battle/index.ts"
import type { RegroupResult } from "../between-rounds/index.ts"
import { centreTile, standDown } from "../between-rounds/index.ts"
import { spawnEvents } from "../engine/pulse/index.ts"
import type { Profiles, SaveFile, SaveSetup, Slot } from "../skirmish/save.ts"
import { controllerKind, battleOf, battleSetupOf, newSetup, saveOf, SLOTS } from "../skirmish/save.ts"
import { isPlayer, playNext } from "../skirmish/play.ts"
import { spectating } from "../skirmish/setup.ts"
import { skirmishRoute } from "./route.ts"
import { BATTLE_OVER_REFUSAL, commanderNameOf, endedLine, mapNameOf, openingLines, outcomeFor, reasonWords, spectatorReason } from "../skirmish/words.ts"
import type { BattlefieldState } from "../engine/state/types.ts"
import { resultOf } from "../view/ending.ts"
import type { MissionEnding, MissionRound, ResolvedPulse } from "../view/pulse-live.ts"
import { outcomeOf } from "../view/pulse-live.ts"
import type { LevelPlay, PlayableLevel } from "./levels.ts"
import type { BuildMenuItem, CommanderAbsence } from "../build/types.ts"
import { constructItem } from "../build/build-menu.ts"
import type { Loadout, PowerCard } from "../armies/index.ts"
import { applyEffect } from "../armies/index.ts"
import { commanderName } from "../content/cards.ts"
import type { Restoration } from "../between-rounds/index.ts"
import { timelineOf } from "./timeline.ts"

/** What the next Build Phase's first line says of the player's Commander — restored beside the Nexus by the Nexus
 *  Pulse that opens the round, or out this round and, when the battle lasts that long, the round she is back for — or
 *  `null` when there is nothing to say. */
export function commanderNews(restored: readonly Restoration[], absent: readonly CommanderAbsence[], round: number, of: number): string | null {
  const back = restored.find((restoration) => restoration.player === "A")
  if (back !== undefined) return `The Nexus Pulse restores ${commanderName(back.contentId)} beside the Nexus.`
  const out = absent.find((absence) => absence.player === "A")
  if (out === undefined) return null
  const name = commanderName(out.contentId)
  return out.returnsInRound > round && out.returnsInRound <= of ? `${name} is out this round, back for round ${out.returnsInRound}.` : `${name} is out this round.`
}

/**
 * What keeping a Nexus power does to the round's context, for the rest of the battle (commander-armies.md, what a Nexus
 * power does): `kept` gains it, and its effect is applied to the round's content, build menu and call-ups
 * (`applyEffect`, `src/armies/effects.ts`, where each kind of effect says what it changes) — so what it changes is on
 * screen the moment it is picked. Credits change nothing here: the reducer adds them to what is left to spend when the
 * pick is made.
 */
export function keepPower(context: BuildContext, card: PowerCard): BuildContext {
  const loadout: Loadout<BuildMenuItem> = {
    registry: context.registry,
    buildMenu: context.buildMenu,
    callups: context.callups ?? [],
    cards: context.buildingCards ?? [],
    row: (building, index) => constructItem(building, index, context.buildingCards ?? []),
  }
  const changed = applyEffect(loadout, card.effect)
  return { ...context, kept: [...(context.kept ?? []), card], registry: changed.registry, buildMenu: changed.buildMenu, callups: changed.callups }
}

/** What a Skirmish's round carries in its context (`BuildContext.mode`): the setup, the battle at this Build Phase, the
 *  file it was loaded from or last saved to (what Save game offers to write over), and p1's build actions still to restore. */
export type SkirmishPosition = Readonly<{ kind: "skirmish"; setup: SaveSetup; battle: BattleState; file?: string; buildActions?: BuildActions }>

/** A round's Skirmish. Throws for a context that is not a Skirmish's. */
export function positionOf(context: Pick<BuildContext, "mode">): SkirmishPosition {
  const mode = context.mode as Partial<SkirmishPosition> | undefined
  if (mode?.kind !== "skirmish" || mode.setup === undefined || mode.battle === undefined) throw new Error("this round is not a Skirmish's")
  return mode as SkirmishPosition
}

/** Whether a round is a Skirmish's. */
export const isSkirmish = (context: Pick<BuildContext, "mode">): boolean => (context.mode as { kind?: unknown } | undefined)?.kind === "skirmish"

/** Each side's content as its kept powers leave it: what the Build Phase draws and places by. */
function contentOf(battle: BattleState): Record<Side, ContentRegistry> {
  return {
    A: loadoutOf(armyOf(battle, "A"), battle.sides.A).registry,
    B: loadoutOf(armyOf(battle, "B"), battle.sides.B).registry,
  }
}

/**
 * **What arrives as the round starts**, set down by the battle's own `roundOpening` without build actions: in a battle's first
 * round each side's Commander and her starting package beside its Nexus, and the units a power kept this round calls up
 * for the player. The Build Phase draws them see-through where they arrive. Nothing when none comes, or when there is
 * no room.
 */
function arrivalsOf(battle: BattleState, callups: BuildContext["callups"]): IncomingEntity[] {
  const called = (callups ?? []).reduce((total, { count }) => total + Math.max(0, count), 0)
  if (battle.carried !== null && called === 0) return []
  const content = contentOf(battle)
  try {
    const opened = roundOpening(battle, { sides: content, callups: { A: callups ?? [], B: [] } })
    const before = new Set((opened.restored?.state.entities ?? []).map((entity) => entity.id))
    return opened.state.entities
      .filter((entity) => !before.has(entity.id) && content[entity.player].get(entity.contentId).layer !== "obstacles")
      .map((entity) => ({ contentId: entity.contentId, anchor: entity.anchor, player: entity.player, tick: 0, intent: null }))
  } catch {
    return []
  }
}

/** A Commander as a watched battle's force bars and lines call her: her id, capitalized (Vasse, Averno, Dob). */
const shortName = (commander: string | undefined): string => (commander === undefined ? "?" : `${commander.slice(0, 1).toUpperCase()}${commander.slice(1)}`)

/** The enemy's Nexus as a dialog line looks at it. */
function enemyNexusFocus(battle: BattleState): DialogLine["focus"] {
  const nexus = armyOf(battle, "B").nexus
  const anchor = mapOf(battle).nexus.B
  const footprint = contentOf(battle).B.get(nexus).footprint
  return { tile: centreTile(anchor, footprint), own: tilesOf(anchor, footprint) }
}

/** A line in the game's own voice, looking at `focus` when given. */
const said = (text: string, focus: DialogLine["focus"] = null): DialogLine => ({ speaker: null, side: null, unit: null, text, focus })

/** What a round's context keeps from the one before it: the player's settings, Experiments, logs and exports — what
 *  the screen opened with — and nothing of the round itself. */
function carriedOver(context: Partial<BuildContext>): Partial<BuildContext> {
  const { settings, experiments, buildId, exportDestination, activity, activityExportDestination, scrollMargin, saveDestination } = context
  return {
    ...(saveDestination === undefined ? {} : { saveDestination }),
    ...(settings === undefined ? {} : { settings }),
    ...(experiments === undefined ? {} : { experiments }),
    ...(buildId === undefined ? {} : { buildId }),
    ...(exportDestination === undefined ? {} : { exportDestination }),
    ...(activity === undefined ? {} : { activity }),
    ...(activityExportDestination === undefined ? {} : { activityExportDestination }),
    ...(scrollMargin === undefined ? {} : { scrollMargin }),
  }
}

/** Whether a file is one of the example saves that ship with the game (`saves/`, or `sandboxes/`): never offered
 *  back by Save game, which would write over a file in the repository. */
export const isShippedSave = (file: string): boolean => /(^|\/)(saves|sandboxes)\/[^/]+(\/[^/]+)?\.save\.json$/u.test(file) && !file.includes(".terminal-nexus/") && !file.includes(".playtest/")

/** The name Save game offers for a round: the file it was loaded from or last saved to (but never a shipped example),
 *  or a new one by its setup. */
export function saveNameOf(position: SkirmishPosition): string {
  if (position.file !== undefined && !isShippedSave(position.file)) return position.file
  const { setup } = position
  return `${setup.slots.p1.commander}-${setup.slots.p2.commander}-${setup.seed}-round-${position.battle.round}`
}

/**
 * **A Skirmish's round, ready for the Build Phase**: side A's view of the battle in play. Its build menu and content are
 * its Commander's whole army with every power it kept applied (`loadoutOf`, as the battle reads it); its credits the
 * battle's; its hand the one the battle deals it (`handOf`), so the card picked is the card the round keeps; its buildings
 * standing, and everything else on the battlefield as the field, every Commander due back already beside her Nexus — each
 * survivor with the walk that brought it there when `regroup` is the one the last round ended in. The round opens on
 * `scene` and says `opening` in the notice.
 */
function roundContext(position: SkirmishPosition, previous: Partial<BuildContext>, scene: readonly DialogLine[], opening: string, regroup?: RegroupResult | null): BuildContext {
  const { battle } = position
  const army = armyOf(battle, "A")
  const loadout = loadoutOf(army, battle.sides.A)
  const content = contentOf(battle)
  const map = mapOf(battle)
  const restored = restoredOf(battle, content)
  const standing: StandingStructure[] = []
  const field: FieldEntity[] = []
  if (restored === null) {
    standing.push(...standingOf(battle, "A").map(({ contentId, anchor }) => ({ contentId, anchor })))
    const nexus = armyOf(battle, "B").nexus
    field.push({ contentId: nexus, anchor: map.nexus.B, player: "B", hp: content.B.get(nexus).maxHp })
  } else {
    const walks = new Map((regroup?.paths ?? []).map((path) => [path.ordinal, path] as const))
    for (const entity of restored.state.entities) {
      if (entity.player === "A" && content.A.get(entity.contentId).layer === "obstacles") {
        standing.push({ contentId: entity.contentId, anchor: entity.anchor })
        continue
      }
      const walk = walks.get(entity.ordinal)
      field.push({
        contentId: entity.contentId,
        anchor: entity.anchor,
        ordinal: entity.ordinal,
        player: entity.player,
        hp: entity.hp,
        ...(walk === undefined || walk.steps.length === 0 ? {} : { walk: { from: walk.from, steps: walk.steps } }),
      })
    }
  }
  // Spectating: nobody builds at the screen, so it offers nothing to build or pick (`BuildContext.spectating`).
  const watching = spectating(position.setup)
  // Where the rally point starts: in front of the base, the Rally point start Experiment's share of the way — the
  // battle's own default (`defaultRallyTile`) at the Experiment's default.
  const share = (previous.experiments as Readonly<Record<string, unknown>> | undefined)?.["rallyStart"]
  const front = defaultRallyTile(battle, content, "A", typeof share === "number" ? share : defaultValue("rallyStart"))
  const context: BuildContext = {
    ...carriedOver(previous),
    terrain: battleTerrain(map),
    registry: loadout.registry,
    buildMenu: watching ? [] : loadout.buildMenu,
    standing,
    field,
    allotment: watching ? 0 : battle.sides.A.credits,
    nexusDraft: watching ? [] : nexusDraftOf({ powers: handOf(battle, "A") }),
    ...(watching ? { spectating: true } : {}),
    ...(battle.result === null ? {} : { battleOver: BATTLE_OVER_REFUSAL }),
    kept: battle.sides.A.kept.flatMap((id) => army.powers.find((card) => card.id === id) ?? []),
    buildingCards: army.buildings,
    callups: [],
    commander: { contentId: army.commander.unit, name: army.commander.name, portrait: army.commander.portrait },
    round: { number: battle.round, of: battle.setup.rounds },
    carried: restored?.state ?? null,
    absent: restored?.absent ?? [],
    restored: (restored?.restored ?? []).map((restoration) => ({ player: restoration.player, contentId: restoration.contentId })),
    incoming: arrivalsOf(battle, []),
    roundText: {},
    mode: position,
    ...(front === null ? {} : { bannerDefault: { tile: front, name: "ground in front of your base", stance: "defensive" as const } }),
    saveName: saveNameOf(position),
    openingStatus: status(opening, "hint"),
  }
  return scene.length === 0 ? context : { ...context, scene }
}

/** The player's buildings the battle destroyed, counted by name ("2 Barracks, a Turret"), or `null` for none. */
function lostBuildings(events: readonly DomainEvent[]): string | null {
  const counts = new Map<string, number>()
  for (const event of events) {
    if (event.kind !== "structure.destroyed" || event.player !== "A") continue
    const name = nameOf(event.contentId)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  if (counts.size === 0) return null
  return [...counts].map(([name, count]) => (count === 1 ? `a ${name}` : `${count} ${name}`)).join(", ")
}

/** Buildings both sides put on the same ground: built by neither, paid back. */
const clashLine = (count: number): string =>
  `${count === 1 ? "A building was" : `${count} buildings were`} not built: the enemy chose the same ground at the same moment. Paid back.`

/** A new battle's first round: what it is, then how the other side plays, looking at its Nexus. */
function firstRound(setup: SaveSetup, previous: Partial<BuildContext>, before: readonly DialogLine[] = [], extras: Pick<SkirmishPosition, "file" | "buildActions"> = {}, profiles?: Profiles): BuildContext {
  const battle = beginBattle(battleSetupOf(setup, profiles))
  const lines = openingLines(setup, profiles)
  const scene = [...before, ...lines.map((line, index) => (index === lines.length - 1 ? said(line, enemyNexusFocus(battle)) : said(line)))]
  const opponent = commanderNameOf(setup.slots.p2.commander)
  const restored = extras.buildActions === undefined ? "" : " The build actions so far are restored."
  const opening = spectating(setup)
    ? `Watching, seed ${setup.seed}: both sides are scripts. [s] starts the round.`
    : `Against ${opponent} on ${mapNameOf(setup.map)}, seed ${setup.seed}.${restored} The Nexus Pulse deals: [n].`
  return roundContext({ kind: "skirmish", setup, battle, ...extras }, previous, scene, opening)
}

/** How a battle's end reads on the Battle Round's result: what happened, and the two ways on. */
function endingOf(setup: SaveSetup, battle: BattleState): MissionEnding {
  const result = battle.result as NonNullable<BattleState["result"]>
  const ways = { goOn: "Same battle again", alternative: "New seed", setup: "Setup screen" }
  // Watching two scripts, nobody won or lost: the winner is named.
  if (spectating(setup)) {
    const winner = result.winner === null ? null : commanderNameOf(setup.slots[result.winner === "A" ? "p1" : "p2"].commander)
    return { headline: winner === null ? "BATTLE DRAWN" : `${winner.toUpperCase()} WINS`, reason: spectatorReason(setup, result), tone: "neutral", ...ways }
  }
  const reason = reasonWords(result, commanderNameOf(setup.slots.p2.commander))
  switch (outcomeFor(result)) {
    case "won":
      return { headline: "BATTLE WON", reason, tone: "success", ...ways }
    case "lost":
      return { headline: "BATTLE LOST", reason, tone: "danger", ...ways }
    case "drawn":
      return { headline: "BATTLE DRAWN", reason, tone: "neutral", ...ways }
  }
}

/** What a played round leaves for the next: the battle after it, the round's report, and the survivors' regroup (`null`
 *  once the battle is over). */
export type Played = Readonly<{ battle: BattleState; report: RoundReport; regroup: RegroupResult | null }>

/** Every round played, by the Pulse it resolved: the screen hands that Pulse back to open the next round, so what the
 *  round left is found by it. Held weakly: a Pulse nobody holds is let go. */
const PLAYED = new WeakMap<ResolvedPulse, Played>()

/** What a round a Skirmish played left, by the Pulse it resolved; `undefined` for a Pulse a Skirmish did not resolve. */
export const playedOf = (resolved: ResolvedPulse): Played | undefined => PLAYED.get(resolved)

/** The card id of the building a structure is, for a battle build actions. */
function cardIdOf(battle: BattleState, contentId: string): string {
  return armyOf(battle, "A").buildings.find((card) => card.structure === contentId)?.id ?? contentId
}

/** "x,y", a tile as the Build Phase keys it. */
const tileOf = (key: string): Readonly<{ x: number; y: number }> => {
  const [x = 0, y = 0] = key.split(",").map(Number)
  return { x, y }
}

/**
 * **Side A's build actions from a Build Phase**: the power picked (its number in the hand, which is the battle's hand), every
 * building placed at its exact anchor in the order placed, the buildings held this round, the building actions taken,
 * and the rally point: where the player placed it, else the round's default in front of the base. Left out when it is
 * the tile the battle would rally on by itself (`defaultRallyTile`), so build actions the player did not touch name none; the
 * enemy's Nexus when the round has no default (Rally point start at 100).
 */
export function buildActionsOf(context: BuildContext, state: BuildState): BuildActions {
  const { battle } = positionOf(context)
  const hold = state.held.map(tileOf)
  const actions = state.fitted.map((taken) => ({ ...tileOf(taken.anchor), action: taken.action }))
  const tile = state.banner?.tile ?? context.bannerDefault?.tile ?? null
  // A spot the troops cannot get to is no order: the round plays its default.
  const placed = tile !== null && bannerOrder(context, { planned: state.planned, banner: { tile, stance: "defensive" } }) !== null
  const own = defaultRallyTile(battle, contentOf(battle), "A")
  const rally: BuildActions["rally"] = tile === null ? "ENEMY_NEXUS" : placed ? { x: tile.x, y: tile.y } : undefined
  const isOwn = rally !== undefined && typeof rally !== "string" && own !== null && rally.x === own.x && rally.y === own.y
  return {
    ...(state.nexusPick === null ? {} : { power: state.nexusPick + 1 }),
    build: state.planned.map((placement) => ({ building: cardIdOf(battle, placement.contentId), x: placement.anchor.x, y: placement.anchor.y })),
    ...(hold.length === 0 ? {} : { hold }),
    ...(actions.length === 0 ? {} : { actions }),
    ...(rally === undefined || isOwn ? {} : { rally }),
  }
}

/** Whether build actions hold anything: a power, a building, a hold, an action or a rally point. */
const hasBuildActions = (buildActions: BuildActions): boolean =>
  buildActions.power !== undefined || buildActions.build.length > 0 || (buildActions.hold?.length ?? 0) > 0 || (buildActions.actions?.length ?? 0) > 0 || buildActions.rally !== undefined

/**
 * **A round as a save**: its setup, the battle as this Build Phase opened, and the build actions so far as p1's build actions — what Save
 * game writes. `name` is the save's own name for a person, when given. Loading it (`skirmishLevel`) returns to exactly
 * this screen: the round, its hand and its credits, the power picked and every building placed.
 */
export function saveOfRound(context: BuildContext, state: BuildState, name?: string): SaveFile {
  const { setup, battle } = positionOf(context)
  const buildActions = buildActionsOf(context, state)
  return saveOf(setup, battle, { ...(name === undefined ? {} : { name }), ...(hasBuildActions(buildActions) ? { buildActions: { p1: buildActions } } : {}) })
}

/**
 * **Build actions laid on a Build Phase**, as the player would have made it: the power it names picked and kept (`keep`, as the
 * screen keeps it the moment it is picked), each building placed where the battle places it (`placementsOf`), the
 * buildings held and the actions taken. Build actions restored and a scripted round both come this way.
 */
export function layOnRound(context: BuildContext, state: BuildState, buildActions: BuildActions, keep: NonNullable<LevelPlay["keep"]>): Readonly<{ context: BuildContext; state: BuildState }> {
  const { battle } = positionOf(context)
  const pick = buildActions.power !== undefined && buildActions.power >= 1 ? buildActions.power - 1 : null
  const option = pick === null ? undefined : context.nexusDraft[pick]
  const planning = option === undefined ? context : keep(context, option.card)
  const placed = placementsOf(battle, "A", buildActions)
  const nextOrdinal = placed.reduce((last, placement) => Math.max(last, placement.ordinal), 0) + 1
  return {
    context: planning,
    state: {
      ...state,
      planned: placed,
      nextOrdinal: Math.max(nextOrdinal, state.nextOrdinal),
      nexusPick: option === undefined ? null : pick,
      bonusAllotment: option?.bonusAllotment ?? 0,
      held: (buildActions.hold ?? []).map((tile) => `${tile.x},${tile.y}`),
      fitted: (buildActions.actions ?? []).map((taken) => ({ anchor: `${taken.x},${taken.y}`, action: taken.action })),
      ...(buildActions.rally === undefined ? {} : { banner: { tile: rallyTileOf(battle, buildActions.rally), stance: "defensive" as const } }),
    },
  }
}

/** Build actions' rally point as a tile side A's Build Phase places its banner on: the tile, or the middle of the Nexus it
 *  names (its area there is the round's: the Nexus and a ring of one). */
function rallyTileOf(battle: BattleState, rally: NonNullable<BuildActions["rally"]>): Readonly<{ x: number; y: number }> {
  if (typeof rally !== "string") return { x: rally.x, y: rally.y }
  const nexus = nexusOf(battle, contentOf(battle), rally === "HOME_NEXUS" ? "A" : "B")
  return centreTile(nexus.anchor, nexus.footprint)
}

/** What a Skirmish needs from the screens: a new battle's seed, chosen by them (from the clock), or a test's own; and
 *  the script profiles its scripted slots name (`players/scripts/`, or the shipped ones on the browser page). */
export type SkirmishOptions = Readonly<{ newSeed?: () => number; profiles?: Profiles }>

/** A seed after `seed` when no screen chose one: a fixed walk, so a test or a driver plays the same battles. */
const nextSeedOf = (seed: number): number => (seed * 7919 + 104729) % 1_000_000

/**
 * **What the Build Phase screen is handed to play a Skirmish** (`LevelPlay`). What a round needs is in its context, and
 * what a played round left is found by the Pulse it resolved (`playedOf`).
 */
export function skirmishPlay(options: SkirmishOptions = {}): LevelPlay {
  const play: LevelPlay = {
    keep(context, card) {
      const kept = keepPower(context, card)
      // Units it calls up arrive beside the Nexus as the round starts: drawn where they will.
      return kept.callups === context.callups ? kept : { ...kept, incoming: arrivalsOf(positionOf(kept).battle, kept.callups) }
    },

    // No raid comes: the enemy plans in secret and reveals with the player, as in a battle.
    foresee: () => [],

    startPulse(context, state) {
      const position = positionOf(context)
      const { battle, setup } = position
      if (battle.result !== null) return null
      // The round as the command line plays it (`playNext`): p1's build actions from this Build Phase when a person plays it, every
      // scripted slot its profile's build actions, the modifiers and the credits shares as the setup has them.
      const buildActions = isPlayer(setup, "p1") ? { p1: buildActionsOf(context, state) } : {}
      const states: BattlefieldState[] = []
      const events: DomainEvent[] = []
      let content: Readonly<{ registry: ContentRegistry; sides: Readonly<Record<Side, ContentRegistry>> }> | null = null
      const played = playNext(setup, battle, buildActions, options.profiles, (battleState, tickEvents, registry, sides) => {
        states.push(battleState)
        events.push(...tickEvents)
        content ??= { registry, sides }
      })
      const { registry, sides } = content as unknown as NonNullable<typeof content>
      const start = states[0] as BattlefieldState
      const final = states[states.length - 1] as BattlefieldState
      const timeline = timelineOf(
        { id: `skirmish-${setup.seed}-round-${battle.round}`, name: `Skirmish, seed ${setup.seed}` },
        states,
        [...spawnEvents(start, registry), ...events],
        battle.setup.pulseTicks,
        battle.setup.seed,
        registry,
      )
      const next = played.state
      const fell = SIDES.flatMap((side) => next.sides[side].absent.filter((absence) => absence.fellInRound === battle.round))
      const mission: MissionRound = {
        // The battle goes on, or it is over: a drawn battle reads as a won one here, its own words saying it was drawn.
        verdict: next.result === null ? { kind: "continue" } : { kind: outcomeFor(next.result) === "lost" ? "lost" : "won", trigger: `battle ${outcomeFor(next.result)}` },
        round: battle.round,
        of: battle.setup.rounds,
        ...(fell.length === 0 ? {} : { fell }),
        ...(next.result === null ? {} : { ending: endingOf(setup, next) }),
      }
      // Nobody walks home: the survivors stand where the shooting stopped, and regroup in the next Build Phase. Once the
      // battle is over nothing regroups; its end, settled where everyone stands, is what the result shows.
      const resolved: ResolvedPulse = { timeline, regroup: played.regroup ?? standDown(final, registry, sides), nexus: nexusTile(context), mission, enemy: "enemy",
        // The buildings both build actions put on the same ground: the screen throws them down before the fight (`prelude.ts`).
        ...(played.report.clashes.length === 0 ? {} : { clashes: played.report.clashes }),
        ...(spectating(setup) ? { watched: { A: shortName(setup.slots.p1.commander), B: shortName(setup.slots.p2.commander) } } : {}) }
      PLAYED.set(resolved, { battle: next, report: played.report, regroup: played.regroup })
      return resolved
    },

    nextRound(context, state, resolved, alternative = false) {
      const played = playedOf(resolved)
      if (played === undefined) return null
      const position = positionOf(context)
      const { setup } = position
      const { battle, report } = played
      // The battle goes on: its next round, from where the survivors regrouped, their walk played as it opens.
      if (battle.result === null) {
        const last = `Round ${report.round}: ${resultOf(outcomeOf(resolved.timeline)).headline.toLowerCase()}.`
        const opened = roundContext({ kind: "skirmish", setup, battle, ...(position.file === undefined ? {} : { file: position.file }) }, context, [], "", played.regroup)
        const back = restoredOf(battle, contentOf(battle))
        const news = back === null ? null : commanderNews(back.restored, back.absent, battle.round, battle.setup.rounds)
        const refusedAll = isPlayer(setup, "p1") ? report.sides.A.refused : []
        // The rally point's refusal is not a building's: it says where the troops went instead.
        const isRally = (line: string): boolean => line.startsWith("rally point at ")
        // A clash is not a mistake: both sides chose the same ground, neither built there, both paid back. Said once,
        // counted (the owner, 2026-11-26: buildings that seemed cancelled; tests/skirmish-play.test.ts holds it).
        const isClash = (line: string): boolean => line.includes("the enemy built there at the same moment")
        const refused = refusedAll.filter((line) => !isRally(line) && !isClash(line))
        const rallyRefused = refusedAll.filter(isRally)
        const clashed = isPlayer(setup, "p1") ? report.clashes.filter((clash) => clash.side === "A") : []
        // What the battle destroyed of the player's: nothing else ever takes a building away between two Build Phases.
        const lost = isPlayer(setup, "p1") ? lostBuildings(resolved.timeline.events) : null
        const scene = [
          ...(news === null ? [] : [said(news, nexusFocus(opened))]),
          ...(lost === null ? [] : [said(`Lost in the battle: ${lost}.`)]),
          ...(clashed.length === 0 ? [] : [said(clashLine(clashed.length), clashed[0] === undefined ? null : { tile: clashed[0].anchor, own: [] })]),
          ...(refused.length === 0 ? [] : [said(`Not built last round: ${refused.join("; ")}.`)]),
          ...rallyRefused.map((line) => said(`The ${line.replace(/, so the troops went to the default$/u, "")}: the troops rallied in front of the base instead.`)),
        ]
        const next = spectating(setup) ? "[s] starts the next round." : "The Nexus Pulse deals a new hand: [n]."
        // The banner stays where it was planted, round after round, until it is moved.
        return { ...withoutScene(opened), ...(scene.length === 0 ? {} : { scene }), openingStatus: status(`${last} ${next}`, "hint"), placedBanner: state.banner }
      }
      // The battle is over: the same battle again from round 1, or a new one on a new seed (the result's other choice).
      // Either is a new battle: no longer the file it was loaded from, so Save game offers a new name.
      const seed = alternative ? (options.newSeed?.() ?? nextSeedOf(setup.seed)) : setup.seed
      const again: SaveSetup = { ...setup, seed }
      const ended = said(`${endedLine(setup, battle.result)} ${alternative ? `A new battle, seed ${seed}.` : "The same battle again."}`)
      return firstRound(again, carriedOver(context), [ended], {}, options.profiles)
    },
  }
  return play
}

/** The player's Nexus as a dialog line looks at it. */
function nexusFocus(context: BuildContext): DialogLine["focus"] {
  const tile = nexusTile(context)
  const nexus = context.standing.find((structure) => context.registry.get(structure.contentId).nexus === true)
  if (tile === null || nexus === undefined) return null
  return { tile, own: tilesOf(nexus.anchor, context.registry.get(nexus.contentId).footprint) }
}

/** The route that opens a new Skirmish of this setup: its seed and every part that is not the default
 *  (`skirmish?seed=7&map=pocket&p2=script:agro`), so a battle set up on the setup screen can be opened again from it. */
export function setupRoute(setup: SaveSetup): string {
  const plain = newSetup({ seed: setup.seed })
  const slots: Partial<Record<Slot, string>> = {}
  const commanders: Partial<Record<Slot, string>> = {}
  for (const slot of SLOTS) {
    const now = setup.slots[slot]
    if (now.commander !== plain.slots[slot].commander && now.commander !== undefined) commanders[slot] = now.commander
    // A player is a player whatever their name: the route names who plays a slot only when it is not the default.
    const same = now.controller === plain.slots[slot].controller || (controllerKind(now.controller) === "player" && controllerKind(plain.slots[slot].controller) === "player")
    if (!same) slots[slot] = controllerKind(now.controller) === "player" ? "build:" : now.controller
  }
  return skirmishRoute({
    seed: setup.seed,
    ...(setup.map !== plain.map && typeof setup.map === "string" ? { map: setup.map } : {}),
    ...(Object.keys(slots).length === 0 ? {} : { slots }),
    ...(Object.keys(commanders).length === 0 ? {} : { commanders }),
    ...(setup.modifiers.length > 0 ? { modifiers: setup.modifiers } : {}),
  })
}

/** Where a save opened on screen came from, to name it and offer it back. */
export type SkirmishSource = Readonly<{ file?: string; route?: string }>

/**
 * **A save as a level the game opens**: round `state.round`'s Build Phase (round 1 for a new battle), the save's build actions
 * restored when the save has one (`play.resume`), played by `skirmishPlay`. The setup must be one the screen can
 * play (`screenProblem`, `src/skirmish/slots.ts`): p1 a player, p2 a script.
 */
export function skirmishLevel(save: SaveFile, source: SkirmishSource = {}, options: SkirmishOptions = {}): PlayableLevel {
  const { setup } = save
  const base = skirmishPlay(options)
  // The save's build actions are p1's at the screen: a p1 now played by a script has none to lay.
  const buildActions = isPlayer(setup, "p1") ? save.buildActions?.p1 : undefined
  const keep = base.keep as NonNullable<LevelPlay["keep"]>
  const play: LevelPlay = {
    ...base,
    // They are laid on the round they were saved at, once: Restart and every later round start from none.
    resume: (context, state) => {
      const mode = positionOf(context)
      if (mode.buildActions === undefined) return { context, state }
      const { buildActions: _laid, ...rest } = mode
      return layOnRound({ ...context, mode: rest }, state, mode.buildActions, keep)
    },
  }
  const battle = battleOf(save, options.profiles)
  return {
    id: `skirmish-${setup.seed}`,
    story: "skirmish",
    title: save.name ?? `Skirmish on ${mapNameOf(setup.map)}, seed ${setup.seed}`,
    rounds: setup.rounds,
    route: source.route ?? (source.file === undefined ? setupRoute(setup) : skirmishRoute({ load: source.file })),
    play,
    firstRound: (scrollMargin, extra = {}) => {
      const previous = { ...extra, ...(scrollMargin === undefined ? {} : { scrollMargin }) }
      const extras = { ...(source.file === undefined ? {} : { file: source.file }), ...(buildActions === undefined ? {} : { buildActions }) }
      // Nothing played yet: the battle opens as a new one does, on what it is and how the other side plays.
      if (save.state === undefined) return firstRound(setup, previous, [], extras, options.profiles)
      const position: SkirmishPosition = { kind: "skirmish", setup, battle, ...extras }
      const where = battle.result === null ? `round ${battle.round} of ${setup.rounds}` : "the battle over"
      // The whole of what was loaded in a line of the game's own voice; the notice, short enough for 80 columns.
      const file = source.file ?? save.name ?? "a save"
      const restored = buildActions === undefined ? "" : " The build actions so far are restored."
      const watching = spectating(setup)
      const scene = [said(`Loaded ${file}: ${where}, ${commanderNameOf(setup.slots.p1.commander)} against ${commanderNameOf(setup.slots.p2.commander)} on ${mapNameOf(setup.map)}, seed ${setup.seed}.${restored}${watching ? " Both sides are scripts: watch, and start each round." : ""}`)]
      const short = file.slice(file.lastIndexOf("/") + 1)
      const next = battle.result !== null ? ", read only." : watching ? ": watching. [s] starts the round." : buildActions === undefined ? ". The Nexus Pulse deals: [n]." : ", the build actions so far restored."
      return roundContext(position, previous, scene, `Loaded ${short}: ${battle.result === null ? where : "battle over"}${next}`)
    },
  }
}

/** A new Skirmish on the defaults (Vasse as the player against Dob Hunter's `balanced` script on the Crossing) and
 *  this seed, as a level. What the title menu's Skirmish opens until the setup screen chooses its own. */
export const newSkirmishLevel = (seed: number, options: SkirmishOptions = {}): PlayableLevel =>
  skirmishLevel({ format: "terminal-nexus.save/1", setup: newSetup({ seed }) }, {}, options)

/** A Skirmish headless, as the driver played it: the battle at its end, and every round's report. */
export type DrivenSkirmish = Readonly<{ battle: BattleState; rounds: readonly RoundReport[] }>

/**
 * **A round planned by a scripted battle player through the Build Phase's own functions**: `player` build actions side A from its
 * brief, as a battle side would, and the build actions are laid on the Build Phase as the player would lay it (`layOnRound`) —
 * ready to start.
 */
export function scriptedRound(context: BuildContext, player: Player, play: LevelPlay): Readonly<{ context: BuildContext; state: BuildState }> {
  const { battle } = positionOf(context)
  const viewport = buildLayout({ columns: 80, rows: 24 }, context.terrain).viewport
  const opened = createBuildState(withoutScene(context), nexusTile(context) ?? STARTER_START_CURSOR, viewport)
  return layOnRound(context, opened, player(briefOf(battle, "A").data), play.keep as NonNullable<LevelPlay["keep"]>)
}

/**
 * **The driver plays a Skirmish to its end**, through the very functions the screen is handed: each round planned by
 * `player` as a Build Phase (`scriptedRound`), its Pulse started from it and the next round opened from that, until the
 * battle is over. The same save and player give the same battle, every time.
 */
export function driveSkirmish(level: PlayableLevel, player: Player): DrivenSkirmish {
  let context = level.firstRound()
  const rounds: RoundReport[] = []
  for (;;) {
    const planned = scriptedRound(context, player, level.play)
    const resolved = level.play.startPulse(planned.context, planned.state)
    const played = resolved === null ? undefined : playedOf(resolved)
    if (resolved === null || played === undefined) throw new Error("a Skirmish's round could not start")
    rounds.push(played.report)
    if (played.battle.result !== null) return { battle: played.battle, rounds }
    const next = level.play.nextRound(planned.context, planned.state, resolved)
    if (next === null) throw new Error("a Skirmish's round led nowhere")
    context = next
  }
}
