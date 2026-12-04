// Cards: what replaces the menu while something has the map's attention — Explore Map's (what is under
// the cursor) or a building's (the one being placed) — and the card reveal that turns the menu into one.
// What a card says is data built elsewhere (`src/build/card.ts`, from `src/content/cards.ts`); this file
// only draws it.

import { CARD_TEXT } from "../content/cards.ts"
import { portraitOf } from "./commander-moments.ts"
import type { Card, CardIcon } from "../build/card.ts"
import { currentCard } from "../build/card.ts"
import type { BuildLayout } from "../build/layout.ts"
import { CARD_FIRST_ROW, CARD_HEADER_ROW, CARD_SEPARATOR_ROW, menuEntryRow, menuFloor } from "../build/layout.ts"
import { wrapWords } from "./draw.ts"
import { cardEntry, menuEntries } from "../build/state.ts"
import { abilityLines } from "../engine/abilities/index.ts"
import { artFor } from "../content/art.ts"
import type { BandCell } from "./frame.ts"
import { BANDS } from "./frame.ts"
import { put, text } from "./draw.ts"
import type { ColorDepth } from "./roles.ts"
import { chromeGlyph, entityGlyph, playerRole, terrainGlyph } from "./theme.ts"
import type { GlyphPack } from "./theme.ts"
import { placementLook, placementSchedule } from "./placement.ts"
import { EASINGS } from "./tween.ts"
import type { BuildCompositionInput } from "./build.ts"
import { rightAlign, drawMenuRow, menuRowSpec, drawPanel, drawHighlightBar, rowParts, PRESSED_LOOK } from "./build-menu.ts"
import { isPressed } from "./pressed.ts"
import { popupSpec } from "../build/popup.ts"
import type { BuildCommand } from "../build/types.ts"
import { setting } from "../build/all-settings.ts"

/** The screen row a card's header is drawn on: the panel's first line. */
export const cardHeaderRow = (layout: BuildLayout): number => layout.panelRow + CARD_HEADER_ROW

/**
 * The menu turning into a card (Mario's idea), as the live loop times it: `elapsedMs`
 * into a reveal `lengthMs` long (the "Card reveal" Experiment's length); `fromMenu` says the menu was on
 * the panel before (its rows fade and the chosen row slides up), rather than another card (which gives
 * way at once, and only the card's own beat plays). Absent — every still frame — the finished card.
 */
export type CardReveal = Readonly<{ elapsedMs: number; lengthMs: number; fromMenu: boolean }>

/** How far through its reveal the card is, 0 to 1 and linear in time; a reveal of no length is over. */
const revealProgress = (reveal: CardReveal): number => (reveal.lengthMs <= 0 ? 1 : reveal.elapsedMs / reveal.lengthMs)

/**
 * The card reveal's three beats, as shares of its length (Mario: "all the menu disappears except for the
 * currently selected menu item that changed to the active state, then quickly interpolates (moves) the
 * item to the top, and then the detail card appears"): the other rows fade out; the chosen row, drawn
 * active, slides from its place on the menu to the header line; then the separator and the card fade in,
 * the card's name, subtitle and description typed out and a building's icon playing the frames of a
 * building going up. The card's beat is the longest, since it has the most to show; at 150 ms the three
 * are about 38, 45 and 67 ms.
 */
export const CARD_BEATS = { fade: 0.25, slide: 0.3, card: 0.45 } as const

/** How a card is drawn: finished (every still frame, and the end of its reveal), or partway through
 *  its reveal's last beat. */
type CardLook = Readonly<{
  /** The first characters of `text` shown so far — the typing — from one budget shared in reading
   *  order, so the name types first, then the subtitle, then the description. */
  typed: (value: string) => string
  /** Everything on the card below its header that is neither typed nor its icon — the separator, the
   *  numbers — fading in: 1 not there yet, 0 all there. */
  hidden: number
  colors: ColorDepth
  /** How far into its placement frames a building's icon is, and how long they run, or `null` for the
   *  finished icon. */
  icon: Readonly<{ elapsedMs: number; framesMs: number }> | null
}>

const finishedCard = (colors: ColorDepth): CardLook => ({ typed: (value) => value, hidden: 0, colors, icon: null })

/** Whether a tier can show a continuous fade (`CellStyle.fade` resolves only there). */
const blends = (colors: ColorDepth): boolean => colors !== "monochrome"

/**
 * One panel cell, `hidden` of the way to gone (0 as it is, 1 not drawn): the `fade` style where a tier
 * blends, and where it cannot — monochrome — the cell drawn dim for the half nearer gone,
 * so every tier sees the step. `null` when it is not drawn at all.
 */
function fadedCell(entry: BandCell, hidden: number, colors: ColorDepth): BandCell | null {
  if (hidden <= 0) return entry
  if (hidden >= 1) return null
  if (!("cell" in entry)) return entry
  const patch = blends(colors) ? { fade: hidden } : hidden >= 0.5 ? { dim: true } : null
  return patch === null ? entry : { ...entry, cell: { glyph: entry.cell.glyph, style: { ...entry.cell.style, ...patch } } }
}

/** Fade every cell pushed onto `cells` from index `from` on. */
function fadeFrom(cells: BandCell[], from: number, hidden: number, colors: ColorDepth): void {
  const drawn = cells.splice(from)
  for (const entry of drawn) {
    const faded = fadedCell(entry, hidden, colors)
    if (faded !== null) cells.push(faded)
  }
}

/**
 * The side panel while a card shows: finished, or — while the live loop says the card is being
 * revealed — partway through its three beats (`CARD_BEATS`). Presentation only: the state is the
 * card's all along, and a still frame draws the finished card.
 */
export function drawCard(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack, colors: ColorDepth): void {
  const reveal = input.cardReveal
  const entry = cardEntry(input.state)
  if (reveal === undefined || entry === null || revealProgress(reveal) >= 1) {
    drawCardPanel(cells, input, pack, finishedCard(colors))
    return
  }
  const { context, layout } = input
  const t = Math.max(0, revealProgress(reveal))
  const header = cardHeaderRow(layout)
  const target = menuEntries(context)[entry]
  const home = (target === undefined ? null : menuEntryRow(layout, context.catalog, target)) ?? header
  const menuEnds = reveal.fromMenu ? CARD_BEATS.fade + CARD_BEATS.slide : 0
  if (reveal.fromMenu && t < CARD_BEATS.fade) {
    // Beat 1: the menu as it stands — its chosen row already active — with every other row fading out.
    const menu: BandCell[] = []
    drawPanel(menu, input, pack, colors)
    const hidden = t / CARD_BEATS.fade
    for (const drawn of menu) {
      const faded = drawn.y === home ? drawn : fadedCell(drawn, hidden, colors)
      if (faded !== null) cells.push(faded)
    }
    return
  }
  const spec = menuRowSpec(input, entry)
  if (reveal.fromMenu && t < menuEnds) {
    // Beat 2: the chosen row alone, sliding a whole row at a time from its place to the header line.
    if (spec === null) return
    // Slow at both ends: a row that starts from rest and comes to rest on the header line.
    const along = EASINGS.easeInOut((t - CARD_BEATS.fade) / CARD_BEATS.slide)
    drawMenuRow(cells, layout, Math.round(home + (header - home) * along), spec, colors)
    return
  }
  // Beat 3 (the whole reveal, from another card): the card itself.
  const shown = (t - menuEnds) / (1 - menuEnds)
  const lengthMs = Math.max(0, reveal.lengthMs) * (1 - menuEnds)
  let total = 0
  drawCardPanel([], input, pack, {
    typed: (value) => {
      total += value.length
      return value
    },
    hidden: 0,
    colors,
    icon: null,
  })
  let budget = Math.floor(total * shown)
  drawCardPanel(cells, input, pack, {
    typed: (value) => {
      const visible = value.slice(0, Math.max(0, budget))
      budget -= value.length
      return visible
    },
    hidden: 1 - shown,
    colors,
    icon: lengthMs > 0 ? { elapsedMs: shown * lengthMs, framesMs: lengthMs } : null,
  })
}

/**
 * A **card** in place of the menu (shaped over several playtests):
 * the row that opened it as its header on the panel's first line, drawn active — `[e] Explore Map  >`,
 * or `[1] Barracks  >` while a building is being placed, its own hotkey, which ends it — its flashes
 * playing there; a separator across the panel (`-` in ASCII, `─` in Unicode); and under it the card
 * itself (`currentCard`) — in Explore Map whatever is under the cursor, following it as it moves; while
 * placing, the building about to be placed ("This will create visual consistency for anything that
 * gains focus on the map"). No credits and no Start Battle Round: both belong to the menu. A click
 * anywhere on the panel goes back, as Esc does.
 */
function drawCardPanel(cells: BandCell[], input: BuildCompositionInput, pack: GlyphPack, look: CardLook): void {
  const { context, state, layout } = input
  // Map-first: the panel is the card for what is under the cursor, from its first row — no header, no menu.
  const card = currentCard(context, state)
  if (card !== null) drawCardBody(cells, input, pack, layout.panelRow, card, look)
}

/**
 * One card, drawn one way (Mario: "title, subtitle, description, stats"): its icon — a building's
 * own glyphs, or a bare tile's — with its title beside it and its subtitle under the title, wrapped
 * there should it ever be wider than the room beside the icon; then its description, wrapped between
 * words and never cut; then a Commander's skill; then its numbers as label/value rows, as many as the panel
 * has room for. The same for every card: a building
 * being placed, a planned or standing one, open ground, rock, a deposit, a unit of either side.
 *
 * **The one place a card's look would change with where it shows** — placing a building (whose title
 * the header row above already says: "the title may not be needed when building"), exploring in the
 * Build Phase, exploring during a Pulse (live health, say). The owner left those for later polish
 * rounds; a later round passes that setting here and changes only this function, never the card's data.
 *
 * While the card is being revealed its words are typed in reading order — title, subtitle,
 * description — its numbers and a tile's icon fade in, and a building's icon plays the building's
 * placement frames, the very frames a building going up on the map plays (`placementSchedule`,
 * `placementLook`), squeezed into the card's beat.
 */
function drawCardBody(
  cells: BandCell[],
  input: BuildCompositionInput,
  pack: GlyphPack,
  top: number,
  card: Card,
  look: CardLook,
  actionRows?: { row: number; command: BuildCommand }[],
): void {
  const { layout } = input
  const band = BANDS.chrome
  const column = layout.panelColumn
  const limit = layout.panelLimit
  // Map-first: the whole panel is the card's, to its last row.
  const floor = layout.panelLastRow

  const icon = drawCardIcon(cells, input, top, card.icon, pack, look)
  const textColumn = column + icon.width + 2
  const textLimit = column + limit - textColumn
  text(cells, band, textColumn, top, look.typed(card.title), "chrome.title", { bold: true, limit: textLimit })
  const subtitle = wrapWords(card.subtitle, textLimit)
  subtitle.forEach((line, index) => {
    text(cells, band, textColumn, top + 1 + index, look.typed(line), "chrome.muted", { limit: textLimit })
  })
  // A blank row under the icon — none under a portrait, three rows tall already: at 80 x 24 a Commander's card,
  // the tallest, has no row to spare.
  let row = top + Math.max(icon.height, 1 + subtitle.length) + (icon.height > 2 ? 0 : 1)

  // Wrapped at word boundaries: the panel is 27 glyphs wide at the floor, and a description cut
  // mid-sentence was the first thing the screenshots of this panel showed (2026-09-27). The words are
  // written to fit (`src/content/cards.ts`, and a test draws every card at 80 x 24); the floor is only
  // a guard.
  const description = wrapWords(card.description, limit)
  for (const line of description) {
    if (row > floor) return
    text(cells, band, column, row, look.typed(line), "chrome.value", { limit })
    row += 1
  }

  // What follows the description: a Commander's skill, then the numbers, a row each. A blank line comes before
  // each while there is room for it and every line after it — the one before the skill first — so at 80 x 24 the
  // tallest card, Vasse's, closes them up rather than lose a number.
  const skill = skillLines(input, card, limit)
  const numberRows = card.stats
  if (description.length > 0 && row + skill.lines.length + numberRows.length <= floor) row += 1

  // A Commander's skill that works on its own, the way a Nexus power is written: its name, bold, opening one
  // plain sentence.
  let name = skill.name.length // how much of the name is still to draw, should it ever wrap
  for (const line of skill.lines) {
    if (row > floor) return
    const typed = look.typed(line)
    const strong = Math.max(0, Math.min(name, line.length))
    text(cells, band, column, row, typed.slice(0, strong), "chrome.title", { bold: true, limit })
    text(cells, band, column + strong, row, typed.slice(strong), "chrome.value", { limit: limit - strong })
    name -= line.length + 1
    row += 1
  }
  if (skill.lines.length > 0 && row + numberRows.length <= floor) row += 1

  const numbers = cells.length
  for (const stat of numberRows) {
    if (row > floor) break
    text(cells, band, column, row, stat.label, "chrome.label", { limit })
    rightAlign(cells, layout, row, stat.value, "chrome.value")
    row += 1
  }
  fadeFrom(cells, numbers, look.hidden, look.colors)

  // Map-first: the quick actions last, under the numbers, a blank row before them — what can be done here, the first
  // what Enter does. Rows that do not fit are simply below the panel (no scrolling yet). While a popup beside the
  // cursor is open the panel leaves out what moved into it: one place on screen for each action.
  const actions = (card.actions ?? []).filter((_, index) => !inOpenPopup(input, card, index))
  if (actions.length > 0) row += 1
  for (const [index, action] of actions.entries()) {
    if (row > floor) return
    actionRows?.push({ row, command: action.command })
    const key = `[${action.hotkey}]`
    const said = action.value ?? ""
    const words = action.dim === true ? "chrome.muted" : "chrome.value"
    // Pressed while its key or its click is down — the first row is Enter's too — with the popups' own look.
    const pressed = input.state.popup === null && isPressed(input, action.command, action.hotkey, index === 0)
    const part = rowParts(cells, row, pressed ? PRESSED_LOOK : null)
    if (pressed) drawHighlightBar(cells, column, row, limit, PRESSED_LOOK)
    part(column, key, "chrome.hotkey", { bold: true, limit })
    part(column + key.length + 1, look.typed(action.label), words, { limit: limit - key.length - 1 - (said === "" ? 0 : said.length + 1) })
    if (said !== "") part(column + limit - said.length, said, words, { limit: said.length })
    row += 1
  }
}

/** Whether a card's quick action is held by the popup the cursor opened: the first (Enter's, which opened it), and
 *  any whose command is one of the popup's rows. Actions the popup does not offer (`[n] Nexus` beside Build) stay. */
function inOpenPopup(input: BuildCompositionInput, card: Card, index: number): boolean {
  const { popup } = input.state
  if (popup !== "build" && popup !== "building-actions" && popup !== "nexus-powers") return false
  if (index === 0) return true
  const action = card.actions?.[index]
  const spec = popupSpec(input.context, input.state)
  if (action === undefined || spec === null) return false
  const said = JSON.stringify(action.command)
  return spec.rows.some((row) => row.kind === "option" && JSON.stringify(row.command) === said)
}

/**
 * The panel rows a card's actions are drawn on, in order — what a click on one of them lands on (`MouseUiState.actions`,
 * the rule that a click activates what it lands on). Worked out as `drawCardBody` places them: under the icon or the
 * subtitle, after the description, a blank row before them when the panel has room. Only a building's card has
 * actions, and a building's icon is its own art.
 */
export function cardActionRows(input: Pick<BuildCompositionInput, "context" | "state" | "layout">, card: Card): { row: number; command: BuildCommand }[] {
  const rows: { row: number; command: BuildCommand }[] = []
  drawCardBody([], input as BuildCompositionInput, "ascii" as GlyphPack, input.layout.panelRow, card, finishedCard("monochrome"), rows)
  return rows
}

/** What a card says of the skill its unit has on its own: the lines it is drawn in, and the name that opens the
 *  first of them, drawn bold — the name, then a colon, then the sentence. Nothing for anything else. */
export type SkillLines = Readonly<{ name: string; lines: readonly string[] }>

const NO_SKILL: SkillLines = { name: "", lines: [] }

/**
 * What a card says of the skills its unit has on its own — a Commander's aura, a bounty, a lucky hit: each ability's
 * own sentence (`abilityLines`, `src/engine/abilities/`), its name opening it ("By the Book: she and her units within range 4
 * take 25% less damage."), wrapped to the panel. The first ability's name is drawn bold. Nothing for anything without
 * one. The name opens the sentence rather than standing on a line of its own, so it takes no more rows than it needs:
 * at 80 x 24 a Commander's card has none to spare.
 */
export function skillLines(input: Pick<BuildCompositionInput, "context">, card: Card, limit: number): SkillLines {
  if (card.icon.kind !== "entity") return NO_SKILL
  const definition = input.context.registry.get(card.icon.contentId)
  const pronouns = CARD_TEXT[card.icon.contentId]?.pronouns ?? { subject: "it", possessive: "its" }
  const sentences = abilityLines(definition, pronouns)
  const [first] = sentences
  if (first === undefined) return NO_SKILL
  const name = first.slice(0, first.indexOf(":") + 1)
  return { name, lines: sentences.flatMap((sentence) => wrapWords(sentence, limit)) }
}

/** A card's icon at `top`: a thing's own glyphs as its side draws them — or, while the card is
 *  revealed, its placement frames — or a bare tile's glyph, fading in. Returns the room it took. */
function drawCardIcon(
  cells: BandCell[],
  input: BuildCompositionInput,
  top: number,
  icon: CardIcon,
  pack: GlyphPack,
  look: CardLook,
): Readonly<{ width: number; height: number }> {
  const band = BANDS.chrome
  const column = input.layout.panelColumn
  if (icon.kind === "terrain") {
    const { glyph, role } = terrainGlyph(icon.terrainId, pack)
    const from = cells.length
    put(cells, band, column, top, glyph === " " ? "." : glyph, role, {})
    fadeFrom(cells, from, look.hidden, look.colors)
    return { width: 1, height: 1 }
  }
  const { contentId } = icon
  // Whose it is: the player's own, or the raid's — a unit on the map after a round.
  const player = icon.player ?? "A"
  const definition = input.context.registry.get(contentId)
  // A Commander's card shows her portrait, which grows out of her glyph (her army's art, `commander-moments.ts`):
  // where her art is reserved for, Explore Map on her.
  const portrait = definition.commander === true ? portraitOf(contentId) : null
  if (portrait !== null) {
    const from = cells.length
    portrait.forEach((line, index) => text(cells, band, column, top + index, line, playerRole(player), { bold: true }))
    fadeFrom(cells, from, look.hidden, look.colors)
    return { width: Math.max(...portrait.map((line) => line.length)), height: portrait.length }
  }
  const art = artFor(contentId) ?? [definition.short.charAt(0)]
  // Only a building rises through placement frames as its card opens; a unit's icon is simply itself.
  const rising =
    look.icon === null || definition.layer !== "obstacles"
      ? null
      : placementSchedule(
          { ordinal: 0, contentId, anchor: { x: 0, y: 0 } },
          definition.footprint,
          false,
          { placeFramesMs: look.icon.framesMs, placeGlowMs: 0, placeSparks: 0 },
        )
  art.forEach((line, index) => {
    ;[...line].forEach((_drawn, offset) => {
      if (rising !== null && look.icon !== null) {
        const frame = placementLook(rising, contentId, { x: offset, y: index }, look.icon.elapsedMs)
        if (frame.glyph !== null) put(cells, band, column + offset, top + index, frame.glyph, playerRole("A"), frame.bold ? { bold: true } : {})
        return
      }
      put(cells, band, column + offset, top + index, entityGlyph(contentId, player, { x: offset, y: index }), playerRole(player), { bold: true })
    })
  })
  return { width: Math.max(...art.map((line) => line.length)), height: art.length }
}
