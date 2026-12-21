// What each thing on the battlefield says about itself on a card (Mario, 2026-09-30: "the cards
// have title, subtitle, description, stats"): its name, one short line on what it is for, and two or
// three plain sentences with a little more detail. Keyed by the same ids as the content definitions and
// the terrain — like the art table beside it (`art.ts`), a table the battle engine never reads, so the words a
// player reads live with the content they describe and not in the view that draws them. A card's
// numbers are not here: they come from the content definition and the build menu (`src/build/card.ts`).
//
// Written to the info panel's width at the 80-column floor, where it is narrowest (27 glyphs): a
// subtitle sits beside the icon, under the title, and should fit on that one line; a description wraps
// between words and should leave the card's numbers room above the Start Battle Round row.
// `tests/build-card.test.ts` draws every card at 80 x 24 and fails if either does not fit.
//
// Plain and short, in the game's voice, and honest: a card says what the thing does in the game as it
// stands — never a mechanic the game does not have yet. Lore is a platform, not a plot; the battlefield wins.

import { ARMY_CONTENT } from "./army-content.ts"
import { baseContentId } from "./fitted.ts"

/** A card's words: its name, one line on what it is for, and a few sentences more. */
export type CardText = Readonly<{
  title: string
  subtitle: string
  description: string
  /** How a card's sentences name a Commander: every Commander's card says (the army loader checks it). */
  pronouns?: Readonly<{ subject: string; possessive: string }>
}>

const BUILT_IN_CARD_TEXT: Readonly<Record<string, CardText>> = {
  // --- What the Build Phase can build (the build menu's rows; the title is the menu row's label) --------
  "building.citizen.barracks": {
    title: "Barracks",
    subtitle: "Trains troopers",
    description: "Trains a wave of troopers, a few seconds into each Battle Round. They fight, and come home to it after.",
  },
  "building.bench.barracks": {
    title: "Practice Barracks",
    subtitle: "A wall that trains nothing",
    description: "A Barracks for the engine's own test maps: the same body, but it trains no troopers.",
  },
  "building.bench.nexus": {
    title: "Practice Nexus",
    subtitle: "A target that never shoots",
    description: "A Nexus for the engine's own test maps. If it falls, the battle is lost, but it never fights back.",
  },
  "building.bench.hatchery": {
    title: "Hatchery",
    subtitle: "Spawns swarmers",
    description: "Breeds a wave of small biting swarmers a few seconds into each Battle Round, all at once. They rush the enemy.",
  },
  "building.bench.beamturret": {
    title: "Turret",
    subtitle: "Shoots what comes near",
    description: "A gun on one tile. Its beam hits harder the longer it holds a target.",
  },

  // --- Already on the map ---------------------------------------------------------------------------
  "building.citizen.nexus": {
    title: "Citizen Nexus",
    subtitle: "Your base: guard it",
    description: "The heart of everything you build. It shoots one unit near it every few seconds and mends a little between rounds. If it falls, the battle is lost: put your defences in front of it.",
  },

  // --- On the map between rounds: survivors of both sides, the raid's camp, what is coming ---
  "unit.citizen.trooper": {
    title: "Trooper",
    subtitle: "Your foot soldier",
    description: "Fights in melee and holds the line. You start with a squad; a Barracks trains more.",
  },
  "unit.citizen.marksman": {
    title: "Marksman",
    subtitle: "Shoots from far back",
    description: "Hits from further away than a trooper, but falls quickly if the raid reaches it.",
  },
  "unit.bench.spawnling": {
    title: "Swarmer",
    subtitle: "From your Hatchery",
    description: "Small and quick. It rushes the enemy, and a Hatchery breeds more every Battle Round.",
  },
  "unit.ravel.runner": {
    title: "Runner",
    subtitle: "Fast raid biter",
    description: "Quick and light. It runs at the nearest thing of yours and bites, and explodes when it dies.",
  },
  "unit.ravel.raider": {
    title: "Raider",
    subtitle: "Heavy raid brawler",
    description: "Long and tough. It crashes into whatever of yours is nearest and hits hard in melee.",
  },
  "unit.ravel.slinger": {
    title: "Slinger",
    subtitle: "Raid's ranged thrower",
    description: "Throws from a few tiles away, so it can hurt a building from behind the others.",
  },
  "unit.ravel.corsair": {
    title: "Corsair",
    subtitle: "From your Roost",
    description: "A two-tile flyer that shoots from a few tiles off. Flies over rock and walls, and no melee can reach it.",
  },
  "building.ravel.den": {
    title: "Den",
    subtitle: "Ravel runner camp",
    description: "Scrap welded into a shelter. A Den of yours sends a wave of runners each Battle Round. It bursts when it falls.",
  },
  "building.ravel.nexus": {
    title: "Ravel Nexus",
    subtitle: "Their base: guard it",
    description: "The Ravel heart of a base. It shoots one unit near it every few seconds and mends a little between rounds. If it falls, the battle is lost, and it takes what stands beside it down with it.",
  },

  // --- Bare ground ----------------------------------------------------------------------------------
  "terrain.plain": {
    title: "Open ground",
    subtitle: "Buildings can go here",
    description: "Flat and empty. Nothing stands in the way of a building or a unit.",
  },
  "terrain.rock": {
    title: "Rock",
    subtitle: "Blocks everything",
    description: "Nothing can be built on it and no unit can cross it, so it shapes where a fight can go.",
  },
  "terrain.scrub": {
    title: "Scrub",
    subtitle: "Slow going",
    description: "Thorny ground: a unit takes twice as long to cross each tile of it, and a route goes round it when that is quicker. Buildings can go here.",
  },
  "terrain.deposit": {
    title: "Deposit",
    subtitle: "Resources lie here",
    description: "A seam of the credits you spend, under the same mark. For now you can build and walk on it.",
  },
}

/** Every card's words: the engine's own content and the terrain, and what each army file writes for the units and
 *  buildings it defines (`./army-content.ts`). */
export const CARD_TEXT: Readonly<Record<string, CardText>> = {
  ...BUILT_IN_CARD_TEXT,
  ...Object.fromEntries(ARMY_CONTENT.map((content) => [content.definition.id, content.card])),
}

/** A thing's words by its content id: a building that carries an upgrade or a mode says what its base says
 *  (`fittedId`), and its card adds what it carries (`src/build/card.ts`). `undefined` for content with no card. */
export function cardTextFor(contentId: string): CardText | undefined {
  return CARD_TEXT[baseContentId(contentId)]
}

/** A Commander's name as a player reads it — her card's title — for the lines that say she fell, is out
 *  or is back. */
export function commanderName(contentId: string): string {
  return CARD_TEXT[contentId]?.title ?? "Your Commander"
}
