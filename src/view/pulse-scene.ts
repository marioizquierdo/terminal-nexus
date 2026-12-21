// The Battle Round on the Build Phase's own screen — the fight drawn through the same
// cursor-driven camera, in the same frame, under the same popups, so a map larger than the screen is
// scrolled as it is while building.
//
// Everything here is drawing: it takes a `PulseFrame` — what the presenter (`pulse-live.ts`) has already
// worked out for one presentation instant — and paints cells. It reads no clock and asks nothing of the
// engine, and the frame it draws is a pure function of the resolved Pulse and the time.

import type { FallFrame } from "./commander-moments.ts"
import { barkPanelRows, quoted } from "../armies/barks.ts"
import type { Camera, Viewport } from "../build/camera.ts"
import { visibleRange } from "../build/camera.ts"
import type { BuildLayout } from "../build/layout.ts"
import { SETUP_KEY } from "../build/keyboard.ts"
import { alternativeRow, setupRow, cellForTile, nextRoundRow, pulseControlRows, tileAtCell } from "../build/layout.ts"
import { wrapWords } from "./draw.ts"
import type { ContentRegistry } from "../content/index.ts"
import { CARD_TEXT, commanderName } from "../content/cards.ts"
import { hasRoom, supplyOf } from "../content/supply.ts"
import type { DomainEvent } from "../engine/events/types.ts"
import { inBounds, tileIndex } from "../engine/geometry/coords.ts"
import { tilesWithin } from "../engine/geometry/range.ts"
import type { Coord, Footprint, MapTerrain } from "../engine/geometry/types.ts"
import type { PlayerId } from "../engine/state/types.ts"
import { PLAYERS } from "../engine/state/types.ts"
import type { StatusMessage } from "../build/status.ts"
import { status } from "../build/status.ts"
import type { EndingPhase, EndingTimes, PulseResult } from "./ending.ts"
import { BEAM_BOLD, beamFrame, beamLight, formatTimer, timerLit, timerSeconds } from "./ending.ts"
import { drawnBold } from "./map-layers.ts"
import { inView } from "./build-map.ts"
import { drawFire } from "./burning.ts"
import { paintEffectCells } from "./effects/composite.ts"
import type { EffectCellSource } from "./effects/composite.ts"
import type { BandCell, CellStyle } from "./frame.ts"
import { BANDS } from "./frame.ts"
import type { DrawExtra } from "./draw.ts"
import { put, text } from "./draw.ts"
import type { StyleRole } from "./roles.ts"
import type { PulseSample } from "./snapshot.ts"
import type { GlyphPack } from "./theme.ts"
import { chromeGlyph, entityGlyph, playerRole } from "./theme.ts"
import { trailGlyph } from "./build-map.ts"
import type { RallyMark } from "./rally-arrows.ts"
import type { PreludeFrame } from "./prelude.ts"
import { isBuilding } from "../content/types.ts"

/** What the Pulse's scene needs for one presentation instant. Built by `PulsePresenter.frame`. */
export type PulseFrame = Readonly<{
  sample: PulseSample
  registry: ContentRegistry
  /** Each side's health at tick zero, buildings excluded — what a force bar is measured against. */
  openingHealth: ReadonlyMap<PlayerId, number>
  ticksPerSecond: number
  paused: boolean
  speed: number
  phase: EndingPhase
  /** Where the Pulse is in presentation time, and the ending's moments: the timer, the light and the
   *  walk are all read from these, so the scene holds no clock of its own. */
  timeMs: number
  times: EndingTimes
  reducedMotion: boolean
  /** How red the map's border is at this instant, 0 (not at all) to a faint ceiling: the player's Nexus
   *  being hurt, and nothing else. */
  redAlert: number
  /** Where every entity is drawn: the fight's own interpolated positions. */
  positions: ReadonlyMap<number, Coord>
  result: PulseResult
  /** What each side has in the field right now: its mobile units and their health, buildings excluded. */
  forces: Readonly<Record<PlayerId, Readonly<{ units: number; hp: number }>>>
  /** What the other side is called: "raid" unless the Pulse names it (`ResolvedPulse.enemy`). */
  enemy?: string
  /** Both sides' names when the battle is watched, nobody at the screen playing either (`ResolvedPulse.watched`). */
  watched?: Readonly<Record<PlayerId, string>>
  /** How many mobile units the player has left, standing where the fight left them to regroup. */
  home: number
  /** Her aura's range while the fight is on (`pulse-live.ts`). Absent: no aura on the battlefield. */
  aura?: AuraFrame
  /** What she is saying at this instant, and where: beside her, or in the panel while she is out of view.
   *  Absent: nothing. */
  voice?: VoiceFrame
  /** Where and when the player's Commander fell in this Pulse, for her vignette and her dim glyph beside the Nexus
   *  (`commander-moments.ts`). Absent: she did not fall. */
  fall?: FallFrame
  /** The rally arrows and flags showing at this instant (`rally-arrows.ts`). Absent: none. */
  rally?: readonly RallyMark[]
  /** The prelude at this instant (`prelude.ts`): the enemy's new things not yet revealed, those rising, the clashed
   *  buildings still standing. Absent: the fight is on. */
  prelude?: PreludeFrame
  /** Draw no map cursor this frame: the round has just begun, its prelude and rally arrows playing. */
  cursorHidden?: boolean
  /** The round has settled and plays fast (`fast-forward.ts`): `speed` is that speed, the panel and the notice say
   *  so. Absent: the round plays at the player's speed. */
  fastForward?: boolean
}>

/** A Commander's aura as the scene draws it: the tile she is drawn on, how far it reaches in tiles — measured
 *  as range is, a row counting two columns, so a diamond twice as wide as it is tall in tiles — and whose side it
 *  guards. */
export type AuraFrame = Readonly<{ at: Coord; radius: number; player: PlayerId }>

/** A line she is saying, as the scene draws it (`pulse-voice.ts` writes them, `pulse-live.ts` times them). */
export type VoiceFrame = Readonly<{
  /** The words, unquoted. */
  text: string
  /** How many characters of the quoted line are typed in: all of them, once typed. */
  typed: number
  /** In its last moments: drawn dim, thinning out before it goes. */
  fading: boolean
  /** Her name as the screen gives it, her unit (for her glyph) and her side (for her colour). */
  name: string
  contentId: string
  player: PlayerId
  /** On the map beside her, or in the panel under the feed — where her line goes while she is out of view. */
  where: "map" | "panel"
  /** The tile she is drawn on, or where she fell for her last words. */
  at: Coord
  /** On the map, the tile the line is centred on, held still while it is read (`labelPlace`). */
  place: Coord
}>

/** The words for a side: the player's own units are "you", the other side "raid". */
const SIDE: Readonly<Record<PlayerId, string>> = { A: "you", B: "raid" }

type SceneView = Readonly<{ camera: Camera; viewport: Viewport; layout: BuildLayout; terrain: MapTerrain }>

/**
 * Every entity, drawn where the frame says it is, through the camera and clipped to the view. Both sides,
 * buildings bold, the same glyphs and colours as the Pulse view has always drawn them. Returns the tiles
 * they cover (as `tileIndex` numbers), which the effects must not paint a glyph onto (the corruption law).
 */
export function drawPulseEntities(cells: BandCell[], view: SceneView, pulse: PulseFrame): ReadonlySet<number> {
  const range = visibleRange(view.camera, view.viewport)
  const occupied = new Set<number>()
  const prelude = pulse.prelude
  const draw = (entity: Readonly<{ ordinal: number; contentId: string; player: PlayerId; anchor: Coord }>): void => {
    // The prelude: what is still to be revealed is not there yet; what rises is drawn as its going-up frame.
    if (prelude?.hidden.has(entity.ordinal) === true) return
    const rising = prelude?.rising.get(entity.ordinal)
    const definition = pulse.registry.get(entity.contentId)
    const at = pulse.positions.get(entity.ordinal) ?? entity.anchor
    const band = isBuilding(definition) ? BANDS.buildings : definition.layer === "air" ? BANDS.air : BANDS.units
    for (const offset of definition.footprint) {
      const tile = { x: at.x + offset.x, y: at.y + offset.y }
      if (!inBounds(view.terrain, tile)) continue
      if (!inView(range, tile)) continue
      const look = rising?.(offset) ?? null
      if (look !== null && look.glyph === null) continue
      occupied.add(tileIndex(view.terrain, tile))
      const cell = cellForTile(view.layout, view.camera, tile)
      const glyph = look?.glyph ?? entityGlyph(entity.contentId, entity.player, offset)
      put(cells, band, cell.x, cell.y, glyph, playerRole(entity.player), { bold: look === null ? drawnBold(definition) : look.bold })
    }
  }
  // A clashed building still stands until its turn in the prelude, then is thrown down (`prelude.ts`).
  prelude?.clashing.forEach((step) => draw({ ...step, ordinal: Number.NaN }))
  pulse.sample.state.entities.forEach(draw)
  pulse.sample.heldCorpses.forEach(draw)
  return occupied
}

/**
 * ***Burning ground*** (`src/view/burning.ts`): every tile the state's patches burn at this instant, through the
 * camera — a flickering flame on a scorched fill on open ground, the fill alone under a unit, a building or a corpse,
 * which keep their glyphs. Drawn after the entities, whose tiles it needs, and before the effects, which draw over it.
 */
export function drawPulseFire(cells: BandCell[], view: SceneView, pulse: PulseFrame, occupied: ReadonlySet<number>, pack: GlyphPack): void {
  const range = visibleRange(view.camera, view.viewport)
  drawFire(cells, pulse.sample.fire, pack, {
    terrain: view.terrain,
    cellOf: (tile) => cellForTile(view.layout, view.camera, tile),
    visible: (tile) => inView(range, tile),
    standing: (tile) => occupied.has(tileIndex(view.terrain, tile)),
  })
}

/**
 * What every effect is painting, through the camera — over her aura's range, and under what she is saying beside
 * her. The corruption law, enforced here as the Pulse view enforces it and the Build Phase's placement effects
 * do: a glyphless cell only restyles what is beneath it, and one that would replace a unit's or a building's
 * glyph is dropped on that tile — the screen may look wrong, but the player can always see what is attacking
 * them. Two effects on one tile merge the way they always have.
 */
export function drawPulseEffects(
  cells: BandCell[],
  view: SceneView,
  pulse: PulseFrame,
  occupied: ReadonlySet<number>,
  pack: GlyphPack = "ascii",
): void {
  drawAura(cells, view, pulse)
  drawRallyMarks(cells, view, pulse, occupied, pack)
  const range = visibleRange(view.camera, view.viewport)
  const sources: EffectCellSource[] = []
  for (const painted of pulse.sample.effects) {
    for (const cell of painted.cells) {
      const { tile } = cell
      if (!inBounds(view.terrain, tile)) continue
      if (!inView(range, tile)) continue
      sources.push({ band: painted.instance.band, cell })
    }
  }
  paintEffectCells(
    cells,
    sources,
    (tile) => cellForTile(view.layout, view.camera, tile),
    (tile) => occupied.has(tileIndex(view.terrain, tile)),
  )
  drawVoiceOnMap(cells, view, pulse, occupied)
}

/**
 * ***The rally arrows*** (`rally-arrows.ts`): a side's arrows running from its Nexus to where its troops head, and its
 * flag there, bold in its side's colour, so they read in monochrome by glyph and weight. On the ground-items band, under
 * everything that stands and every effect. An arrow goes on open plain ground only, never over a glyph that stands (a
 * unit, a building, a corpse still falling) nor over rock or a deposit, which are information too: there it is
 * simply not drawn, passing under. The flag is the same: its glyph on open ground, and on a tile something stands on
 * nothing at all — no restyle of a building or a unit during the battle (the owner, 2026-11-25).
 */
export function drawRallyMarks(cells: BandCell[], view: SceneView, pulse: PulseFrame, occupied: ReadonlySet<number>, pack: GlyphPack = "ascii"): void {
  const marks = pulse.rally
  if (marks === undefined) return
  const range = visibleRange(view.camera, view.viewport)
  for (const mark of marks) {
    const { tile } = mark
    if (!inBounds(view.terrain, tile) || !inView(range, tile)) continue
    if (occupied.has(tileIndex(view.terrain, tile))) continue
    const cell = cellForTile(view.layout, view.camera, tile)
    const role = playerRole(mark.player)
    if (mark.kind === "flag") {
      put(cells, BANDS.groundItems, cell.x, cell.y, chromeGlyph(pack, "banner"), role, { bold: true })
      continue
    }
    if (view.terrain.tiles[tileIndex(view.terrain, tile)] !== "terrain.plain") continue
    put(cells, BANDS.groundItems, cell.x, cell.y, trailGlyph(pack, mark.dx, mark.dy), role, { bold: true })
  }
}

/**
 * How strongly her side's colour washes the ground her aura reaches, where colours blend (256 and up): a
 * see-through style a little quieter than the incoming raid's, so it reads as a glow under the fight rather than
 * a shape on top of it. In monochrome a wash this light shows nothing, and her card's words carry what the aura
 * does.
 */
export const AURA_WASH = 0.16

/** Her aura is measured from her one tile, to the one tile a unit in it stands on. */
const ONE_TILE: Footprint = [{ x: 0, y: 0 }]

/**
 * ***Her aura's range*** (By the Book: her side's units near her take less damage): every tile within its radius
 * of her, by the battle engine's own test (`tilesWithin`, `footprintWithin`: a row counts two columns, so a diamond twice
 * as wide as it is tall in tiles, as wide as it is tall on screen) — washed in her side's colour on the ground,
 * moving with her while the fight is on. A glyphless write on the ground's own band, under everything that stands:
 * a unit or a building in her range keeps its glyph and every colour of its own, standing in the glow rather than
 * tinted by it (at 256 colours a washed glyph would change hue), and an effect draws over it. Read from the
 * content's aura (an `aura` ability, `src/engine/abilities/aura.ts`), so a Commander with a wider one is drawn wider.
 */
export function drawAura(cells: BandCell[], view: SceneView, pulse: PulseFrame): void {
  const aura = pulse.aura
  if (aura === undefined) return
  const range = visibleRange(view.camera, view.viewport)
  const style: CellStyle = { seeThrough: { role: playerRole(aura.player), alpha: AURA_WASH } }
  for (const tile of tilesWithin(aura.at, ONE_TILE, aura.radius)) {
    if (!inBounds(view.terrain, tile) || !inView(range, tile)) continue
    const cell = cellForTile(view.layout, view.camera, tile)
    cells.push({ band: BANDS.territory, x: cell.x, y: cell.y, style })
  }
}

/**
 * ***Her line beside her*** (the owner, settling it: "it looks cool when they "speak" during battle"): what she
 * is saying, between double quotes, at the place beside her `@` chosen as the line began (`labelPlace`: near
 * her, clear of what stands there while it is read) — held still while it is read, kept inside the map's view,
 * typed in and thinning out. A blank cell either side sets it off from the ground. Bold in her side's colour, so
 * it reads in monochrome by weight and by its quotes. **It never covers a unit or a building**: a letter that
 * would is left out (the corruption law), and the words are said in the panel instead whenever she, or the
 * place, is out of view.
 */
export function drawVoiceOnMap(cells: BandCell[], view: SceneView, pulse: PulseFrame, occupied: ReadonlySet<number>): void {
  const voice = pulse.voice
  if (voice === undefined || voice.where !== "map") return
  const { layout, camera, viewport, terrain } = view
  const words = quoted(voice.text)
  // The opening blank, what is typed of the line, and the closing blank once it is whole.
  const label = ` ${words.slice(0, voice.typed)}${voice.typed >= words.length ? " " : ""}`
  const width = ` ${words} `.length
  const place = cellForTile(layout, camera, voice.place)
  const mapLeft = layout.origin.column
  const mapRight = mapLeft + viewport.width - 1
  const left = Math.max(mapLeft, Math.min(place.x - Math.floor(width / 2), mapRight - width + 1))
  const y = place.y
  const top = layout.origin.row
  if (y < top || y >= top + viewport.height) return
  const role = playerRole(voice.player)
  const extra: DrawExtra = voice.fading ? { dim: true } : { bold: true }
  const glyphs = [...label]
  for (let index = 0; index < glyphs.length; index += 1) {
    const x = left + index
    if (x > mapRight) break
    // A letter is a tile's cell: the one it would cover.
    const tile = tileAtCell(layout, camera, x, y)
    if (tile === null || !inBounds(terrain, tile) || occupied.has(tileIndex(terrain, tile))) continue
    put(cells, BANDS.effects, x, y, glyphs[index] as string, role, extra)
  }
}

/** The border's cells, clockwise from the top left corner — the same list every frame of a layout. */
const borders = new WeakMap<BuildLayout["mapBox"], readonly Coord[]>()

function borderOf(box: BuildLayout["mapBox"]): readonly Coord[] {
  let border = borders.get(box)
  if (border === undefined) {
    const cells: Coord[] = []
    for (let x = box.left; x <= box.right; x += 1) cells.push({ x, y: box.top })
    for (let y = box.top + 1; y < box.bottom; y += 1) cells.push({ x: box.right, y })
    for (let x = box.right; x >= box.left; x -= 1) cells.push({ x, y: box.bottom })
    for (let y = box.bottom - 1; y > box.top; y -= 1) cells.push({ x: box.left, y })
    border = cells
    borders.set(box, border)
  }
  return border
}

/**
 * The light on the map's border (Mario asked for it): in the last seconds a soft white light sweeps round
 * the frame like a lighthouse calling, and, a moment at a time, the border goes a faint red when the
 * player's Nexus is hurt (and then only red — the news of a hurt Nexus comes first). Both are a colour
 * pulled a little toward another — a style-only write, so the map's own edge and the frame's junctions
 * keep their glyphs and nothing on the battlefield is ever covered. Where colour cannot show (monochrome) the
 * beam is the border going bold as it passes; the red has nothing to say there, because every red flash
 * is said again in words.
 */
export function drawFrameLight(cells: BandCell[], layout: BuildLayout, pulse: PulseFrame): void {
  const border = borderOf(layout.mapBox)
  if (pulse.redAlert > 0) {
    const style: CellStyle = { tint: { role: "notice.gate", amount: pulse.redAlert } }
    for (const { x, y } of border) cells.push({ band: BANDS.chrome, x, y, style })
    return
  }
  // Not through the prelude: the first seconds are the fight's, and it has not started.
  const beam = pulse.prelude === undefined ? beamFrame(pulse.times, pulse.timeMs, border.length, pulse.reducedMotion) : null
  if (beam === null) return
  border.forEach(({ x, y }, index) => {
    const light = beamLight(beam, index)
    if (light <= 0) return
    cells.push({
      band: BANDS.chrome,
      x,
      y,
      style: { tint: { role: "fx.flash", amount: light }, ...(light >= BEAM_BOLD ? { bold: true, dim: false } : {}) },
    })
  })
}

// ---------------------------------------------------------------------------------------------
// The panel, the top bar and the notice (the Pulse's keys are on the Controls page)
// ---------------------------------------------------------------------------------------------

/** The top bar's second word: where the player is. */
export function pulseSubtitle(pulse: PulseFrame): string {
  switch (pulse.phase) {
    case "halted":
      return "cease fire"
    case "home":
      return `battle round - ${pulse.result.headline.toLowerCase()}`
    default:
      return "battle round"
  }
}

const secondsOf = (pulse: PulseFrame, tick: number): string => (tick / pulse.ticksPerSecond).toFixed(1)

/** What is left of the player's own side, standing where the fight left it to regroup: "3 of yours hold the field.", or
 *  "None of yours is left." */
const cameHome = (count: number): string => (count === 0 ? "None of yours is left." : `${count} of yours hold the field.`)

/** The label a settled round plays under, in the panel beside its speed (`fast-forward.ts`). */
export const FAST_FORWARD = "Fast forward"

/** The notice while it plays fast: why, and the way back to normal speed. Fits 80 columns. */
export const FAST_FORWARD_LINE = `${FAST_FORWARD} - the battle has settled. Any key: normal speed.`

/** The one line under the map: what the Pulse is doing now, or how it ended, in plain words. */
export function pulseStatus(pulse: PulseFrame): StatusMessage {
  const held = pulse.paused && pulse.phase !== "home" ? "Paused. " : ""
  // Fast forward: what is happening, and the way back (the notice's "the result and the way back").
  if (pulse.fastForward === true && !pulse.paused) return status(FAST_FORWARD_LINE)
  switch (pulse.phase) {
    case "final":
      return status(`${held}The battle is about to end.`)
    case "halted":
      return status(`${held}Cease fire. The battle is over.`)
    case "home":
      return status(pulse.result.line ?? `${pulse.result.headline} - ${pulse.result.reason} ${pulse.watched === undefined ? cameHome(pulse.home) : `${pulse.home} of ${pulse.watched.A}'s hold the field.`}`, pulse.result.tone)
    default:
      return pulse.watched === undefined
        ? status(`${held}Battle Round - ${pulse.forces.A.units} of yours against ${pulse.forces.B.units} of the ${pulse.enemy ?? SIDE.B}.`)
        : status(`${held}Battle Round - ${pulse.watched.A} ${pulse.forces.A.units} against ${pulse.watched.B} ${pulse.forces.B.units}.`)
  }
}

/** A force's line: who, how many, a bar of what is left of its opening health, and that health. */
function forceLine(pulse: PulseFrame, player: PlayerId): string {
  const { units, hp } = pulse.forces[player]
  const bar = forceBar(hp, pulse.openingHealth.get(player) ?? 0)
  const side = pulse.watched !== undefined ? pulse.watched[player].slice(0, 5) : player === "B" ? (pulse.enemy ?? SIDE.B) : SIDE[player]
  return `${side.toUpperCase().padEnd(5)} ${String(units).padStart(2)} [${bar}] ${String(hp).padStart(4)}`
}

/** How many units `player`'s buildings owe of the waves that have come (`EntityState.owed`, `src/engine/pulse/production.ts`):
 *  those its army has a place for, waiting for room on the roof, and those waiting for a place in the army. */
export function waitingToComeOut(
  entities: readonly Readonly<{ player: PlayerId; contentId: string; owed?: number }>[],
  registry: ContentRegistry,
  player: PlayerId,
): Readonly<{ roof: number; army: number }> {
  const own = entities.filter((entity) => entity.player === player)
  const supply = supplyOf(own.map((entity) => registry.get(entity.contentId)))
  let roof = 0
  let army = 0
  for (const entity of own) {
    const owed = entity.owed ?? 0
    const output = registry.get(entity.contentId).production?.output
    if (owed === 0 || output === undefined || !registry.has(output)) continue
    if (hasRoom(supply, registry.get(output))) roof += owed
    else army += owed
  }
  return { roof, army }
}

/** The row under the forces while the player's units wait (`waitingToComeOut`): those waiting for room on a roof
 *  first, as the one the player can do something about by looking; else those the army has no place for. */
function waitingLine(pulse: PulseFrame): string | null {
  if (pulse.phase !== "fighting" && pulse.phase !== "final") return null
  const { roof, army } = waitingToComeOut(pulse.sample.state.entities, pulse.registry, "A")
  if (roof > 0) return `  ${roof} waiting to come out`
  if (army > 0) return `  ${army} wait: army is full`
  return null
}

/** `A:trooper#5` is a trooper of side A. */
function whoIs(id: string): Readonly<{ player: PlayerId | null; name: string }> {
  const [side = "?", rest = ""] = id.split(":")
  const [name = "?"] = rest.split("#")
  return { player: side === "A" || side === "B" ? side : null, name }
}

/** What the feed calls each kind of thing, by the short name its ids carry (`A:beam#3` is a turret), for each
 *  registry. */
const FEED_NAMES = new WeakMap<ContentRegistry, ReadonlyMap<string, string>>()

/**
 * What the feed calls each kind of thing in `registry`, by the short name its ids carry: what its card calls it,
 * so the feed, the menu and the cards give a thing one name — lowercased, as the feed writes a kind of thing
 * ("turret > runner", "swarmer trained", "aid station falls"), and a Commander by her own name ("Vasse falls"). A
 * Nexus is "nexus", as the raid panel says "your Nexus", so a line about it stays short enough for the panel
 * at the floor. Content no card describes keeps the short name its id carries.
 */
export function feedNames(registry: ContentRegistry): ReadonlyMap<string, string> {
  const known = FEED_NAMES.get(registry)
  if (known !== undefined) return known
  const names = new Map<string, string>()
  for (const contentId of registry.ids()) {
    const definition = registry.get(contentId)
    const title = CARD_TEXT[contentId]?.title
    const name =
      definition.commander === true
        ? commanderName(contentId)
        : definition.nexus === true
          ? "nexus"
          : title === undefined
            ? definition.short
            : title.toLowerCase()
    if (!names.has(definition.short)) names.set(definition.short, name)
  }
  FEED_NAMES.set(registry, names)
  return names
}

/** A thing's name in the feed, from its id (`feedNames`). */
function feedName(pulse: PulseFrame, id: string): string {
  const { name } = whoIs(id)
  return feedNames(pulse.registry).get(name) ?? name
}

/**
 * One line of the feed in plain words — "3.5s trooper > raider", "3.8s raider dies", "10.0s trooper
 * trained", "18.3s Vasse falls" — drawn in the colour of
 * the side it is about, or `null` for an event the feed does not carry. Short enough for the panel at the
 * floor without cutting a word: the units' own names say whose they are (a trooper is yours, a raider is
 * the raid's) and the colour says it again where colour reaches.
 */
function feedLine(pulse: PulseFrame, event: DomainEvent): Readonly<{ text: string; role: StyleRole }> | null {
  const at = `${secondsOf(pulse, event.tick)}s`
  const sideRole = (player: PlayerId | null): StyleRole => (player === null ? "chrome.value" : playerRole(player))
  switch (event.kind) {
    // A fight, not a heal: a heal (an Aid Station's) is not news the feed has room for — the cross that rises
    // beside the unit it mends says it on the map.
    case "attack.launched":
      if (event.attackKind === "heal") return null
      return { text: `${at} ${feedName(pulse, event.attacker)} > ${feedName(pulse, event.target)}`, role: sideRole(whoIs(event.attacker).player) }
    // A Commander falls rather than dies, by name: her absence is news the result spells out.
    case "entity.died":
      return pulse.registry.get(event.contentId).commander === true
        ? { text: `${at} ${commanderName(event.contentId)} falls`, role: sideRole(event.player) }
        : { text: `${at} ${feedName(pulse, event.entity)} dies`, role: sideRole(event.player) }
    // Only what a building trained: an arrival or a spawner's brood is not news the feed has room for.
    case "entity.spawned":
      return event.trainedBy === undefined ? null : { text: `${at} ${feedName(pulse, event.entity)} trained`, role: sideRole(event.player) }
    case "building.destroyed":
      return { text: `${at} ${feedName(pulse, event.entity)} falls`, role: sideRole(whoIs(event.entity).player) }
    case "pulse.ended":
      return { text: `${at} the battle ends`, role: "chrome.title" }
    default:
      return null
  }
}

const FEED_ROWS = 5

/** The last few feed lines, newest last — read back from the end of the feed until there are enough. */
function recentLines(pulse: PulseFrame): Array<NonNullable<ReturnType<typeof feedLine>>> {
  const lines: Array<NonNullable<ReturnType<typeof feedLine>>> = []
  const { recent } = pulse.sample
  for (let index = recent.length - 1; index >= 0 && lines.length < FEED_ROWS; index -= 1) {
    const entry = feedLine(pulse, recent[index] as DomainEvent)
    if (entry !== null) lines.unshift(entry)
  }
  return lines
}

/**
 * The panel while a Pulse is on screen: what it is (and, at the end, how it ended), each side's force,
 * the last few things that happened, and the two clickable controls. Where the menu was — the Build
 * Phase's menu has nothing to offer once the build actions are committed. Laid out down a running row, so the
 * phases that say more (the result, and who is left to regroup) push what follows them down together.
 */
/** The panel's first row the controls take: the playback rows, and once the result stands its ways on — the next
 *  round, a new seed, the setup screen. Nothing the panel says may reach it. */
function controlsTop(layout: BuildLayout, pulse: PulseFrame): number {
  const rows = pulseControlRows(layout).map((control) => control.row)
  if (pulse.phase === "home" && pulse.result.goOn !== undefined) {
    rows.push(nextRoundRow(layout))
    if (pulse.result.alternative !== undefined) rows.push(alternativeRow(layout))
    if (pulse.result.setup !== undefined) rows.push(setupRow(layout))
  }
  return Math.min(...rows)
}

export function drawPulsePanel(cells: BandCell[], layout: BuildLayout, pulse: PulseFrame, roundNumber: number): void {
  const band = BANDS.chrome
  const column = layout.panelColumn
  const limit = layout.panelLimit
  let at = 0
  const line = (value: string, role: StyleRole, extra: DrawExtra = {}): void => {
    text(cells, band, column, layout.panelRow + at, value, role, { ...extra, limit })
    at += 1
  }
  const gap = (): void => {
    at += 1
  }

  // The headline — what this moment of the Pulse is called — and the line under it: what the timer counts
  // and how fast it runs while it goes, what the phase means as it ends, why it ended once it has. While
  // it runs the headline is the Pulse's title, with the time left until the shooting stops at its right
  // end — the one thing on the screen that flashes, in the last seconds.
  switch (pulse.phase) {
    case "halted":
      line("CEASE FIRE", "chrome.title", { bold: true })
      line("The shooting has stopped.", "chrome.label")
      break
    case "home":
      line(
        pulse.result.headline,
        pulse.result.tone === "danger" ? "notice.gate" : pulse.result.tone === "success" ? "chrome.hotkey" : "chrome.title",
        { bold: true },
      )
      for (const reason of wrapWords(pulse.result.reason, limit - 1)) line(reason, "chrome.value")
      for (const words of wrapWords(pulse.result.mission ?? "", limit - 1)) line(words, "chrome.label")
      break
    default: {
      const lit = pulse.prelude === undefined && timerLit(pulse.times, pulse.timeMs, pulse.reducedMotion)
      const timer = formatTimer(timerSeconds(pulse.times, pulse.timeMs))
      // One column in from the divider, as the panel's prose is.
      const right = limit - 1
      text(cells, band, column + right - timer.length, layout.panelRow + at, timer, lit ? "chrome.title" : "chrome.value", {
        bold: lit,
        inverse: lit,
      })
      line(`BATTLE ROUND ${roundNumber}`, "chrome.title", { bold: true, limit: right - timer.length - 1 })
      // Fast forward says so where the speed is, in the hotkey's look so it is seen; paused, it waits with the round.
      if (pulse.fastForward === true && !pulse.paused) {
        const lead = `time left  ${pulse.speed}x `
        text(cells, band, column, layout.panelRow + at, lead, "chrome.label", { limit })
        text(cells, band, column + lead.length, layout.panelRow + at, FAST_FORWARD, "chrome.hotkey", { bold: true, limit: Math.max(0, limit - lead.length) })
        at += 1
      } else line(`time left  ${pulse.speed}x${pulse.paused ? " paused" : ""}`, "chrome.label")
    }
  }
  gap()

  // Both forces, each in its own side's colour. While the fight is on and the player's buildings owe units of a wave
  // they have had no room to set down — a roof still crowded, or no place left in the army — how many wait, on the
  // blank row under them (so nothing below moves), and the queue at a building's door is said in words (the owner,
  // 2026-10-21: "solve how to "queue" a unit that spawned but has no space yet").
  for (const player of PLAYERS) line(forceLine(pulse, player), playerRole(player))
  const waiting = waitingLine(pulse)
  if (waiting !== null) line(waiting, playerRole("A"))
  else gap()

  if (pulse.phase === "home") {
    line("REGROUP", "chrome.label")
    line(cameHome(pulse.home), "chrome.value")
    if (pulse.home > 0) for (const words of wrapWords("They form up as the Build Phase opens.", limit - 1)) line(words, "chrome.muted")
    // Who fell, when there is room above the controls: the result says the rest.
    const fell = wrapWords(pulse.result.commander ?? "", limit - 1)
    if (fell.length <= controlsTop(layout, pulse) - layout.panelRow - at) for (const words of fell) line(words, "chrome.value")
    // A Pulse with no mission goes nowhere: the game menu's Restart is the way back.
    if (pulse.result.goOn === undefined) {
      gap()
      for (const hint of wrapWords("For a new Build Phase: Esc, then Restart.", limit - 1)) line(hint, "chrome.muted")
    }
  } else {
    line("RECENT", "chrome.label")
    for (const entry of recentLines(pulse)) line(entry.text, entry.role)
  }

  // Her line, while she (or the row it sits on beside her) is out of view: under the feed — or under who is left to regroup
  // did, once the result stands — her glyph and name over it, as the dialog titles her, the words quoted and
  // typed in. Never into the controls: with too little room the name goes first, then the line (it is in the
  // Activity Logs).
  const voice = pulse.voice
  if (voice !== undefined && voice.where === "panel") {
    const rows = barkPanelRows(voice.text, limit - 1)
    const room = controlsTop(layout, pulse) - layout.panelRow - at
    if (rows.length <= room) {
      const role = playerRole(voice.player)
      const look: DrawExtra = voice.fading ? { dim: true } : {}
      if (rows.length < room) line(`${entityGlyph(voice.contentId, voice.player, { x: 0, y: 0 })} ${voice.name.toUpperCase()}`, role, { bold: !voice.fading, ...look })
      let typed = voice.typed
      for (const row of rows) {
        line(row.slice(0, Math.max(0, typed)), role, look)
        // The space the wrap took between this row and the next was typed too.
        typed -= row.length + 1
      }
    }
  }

  // The controls, where the mouse can reach them: the hotkey in its own colour, then what it does.
  // Once the result stands, the row that goes on — to the next round, or the mission again — where Pause
  // was: Enter, Space, `n` or a click.
  const goOn = pulse.phase === "home" ? pulse.result.goOn : undefined
  if (goOn !== undefined) {
    const row = nextRoundRow(layout)
    text(cells, band, column, row, "[enter]", "chrome.hotkey", { bold: true, limit })
    text(cells, band, column + 8, row, goOn, "chrome.value", { limit: limit - 8 })
    // The other way on, when the result has one (a Skirmish's New seed), on the row above: `n` or a click.
    const alternative = pulse.result.alternative
    if (alternative !== undefined) {
      const above = alternativeRow(layout)
      text(cells, band, column, above, "[n]", "chrome.hotkey", { bold: true, limit })
      text(cells, band, column + 8, above, alternative, "chrome.value", { limit: limit - 8 })
    }
    // And the setup screen, when it has one (a Skirmish's), above that: `m` or a click.
    const setup = pulse.result.setup
    if (setup !== undefined) {
      const row = setupRow(layout)
      text(cells, band, column, row, `[${SETUP_KEY}]`, "chrome.hotkey", { bold: true, limit })
      text(cells, band, column + 8, row, setup, "chrome.value", { limit: limit - 8 })
    }
  }
  for (const control of pulseControlRows(layout)) {
    if (control.control === "toggle" && pulse.phase === "home") continue
    const label = control.control === "toggle" ? (pulse.paused ? "Resume" : "Pause") : "Replay"
    text(cells, band, column, control.row, `[${control.hotkey}]`, "chrome.hotkey", { bold: true, limit })
    text(cells, band, column + control.hotkey.length + 3, control.row, label, "chrome.value", {
      limit: limit - control.hotkey.length - 3,
    })
  }
}

/** Ten characters of `#` and `-`: how much of `max` is left in `current`, never empty while anything is. */
function forceBar(current: number, max: number): string {
  const width = 10
  const filled = max <= 0 ? 0 : Math.max(current > 0 ? 1 : 0, Math.round((current / max) * width))
  return `${"#".repeat(Math.min(width, filled))}${"-".repeat(Math.max(0, width - filled))}`
}
