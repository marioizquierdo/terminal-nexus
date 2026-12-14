// The Activity Logs — what the player did, what the game answered, and what went wrong, recorded so a
// playtester can open **Activity logs** in the game menu, pick a filter and export what it shows into a
// pull request comment. It is the second half of the feedback loop the Experiments
// started (`src/build/all-settings.ts`): an Experiment asks "which feels right?"; a log answers "what
// happened when it felt wrong?".
//
// **For an agent preparing a demo**, this file is the place to start:
//
// - **Every event is declared here first**, with its default level, what it means, and each property's
//   type and meaning. `activity.log(event, props)` accepts only what is declared (`src/log/logger.ts`).
//   Add an event for the interaction you want feedback on, log it where it happens (never from the
//   engine or the rules between rounds, which may not reach this folder), and default it to `debug` when it is
//   chatty.
// - **Add a filter for your question** at the top of `ACTIVITY_FILTERS` — the window opens on the
//   first — naming the question in words a playtester reads ("Tap speed-up: how far each tap moved").
//   Then ask in the pull request: "play it, open Esc → Activity logs, export, paste it here".
// - **Remove both once the question is answered**, as an Experiment is removed — unless the event has
//   earned a place as part of the game's ordinary record.
//
// The global `activity` logger lives as long as the program; the Build Phase, the title menu and the
// shells log into it, and the browser playtest page shares it across screens.

import type { EventSchema, LogEntry, LogFilter, Logger } from "./logger.ts"
import { createLogger, matchesFilter } from "./logger.ts"
import { formatLogLine } from "./text.ts"

/** Every event the Activity Logs record. Names are `area.action`; see the header for adding one. */
export const ACTIVITY_EVENTS = {
  "session.start": {
    defaultLevel: "info",
    description: "A screen started: which one, from which build, where, and at what size.",
    props: {
      screen: { type: "string", description: "Which screen: menu (the title menu) or build (the Build Phase)." },
      build: { type: "string", description: "The commit the game was built from, '+changes' when it had local edits.", optional: true },
      host: { type: "string", description: "Where it runs: terminal or web (the browser playtest page)." },
      columns: { type: "number", description: "The terminal's width in columns." },
      rows: { type: "number", description: "The terminal's height in rows." },
      colors: { type: "string", description: "The colour depth drawn with, as --colors names it: monochrome, color256 or truecolor." },
      at: { type: "string", description: "The route the screen opened at: menu, settings, skirmish?seed=7.", optional: true },
    },
  },
  "session.resize": {
    defaultLevel: "debug",
    description: "The terminal changed size.",
    props: {
      columns: { type: "number", description: "The new width in columns." },
      rows: { type: "number", description: "The new height in rows." },
    },
  },
  "session.error": {
    defaultLevel: "error",
    description: "Something failed that the player may have seen, or that stopped something working.",
    props: {
      where: { type: "string", description: "What was being done: render, save, export, start-keys (a --keys script), pulse (starting a Battle Round), page (the browser playtest page)." },
      message: { type: "string", description: "The error's own message." },
    },
  },
  "menu.select": {
    defaultLevel: "info",
    description: "A row picked on the title menu or one of its screens.",
    props: {
      screen: { type: "string", description: "The screen the row is on: top, settings, about, skirmish." },
      item: { type: "string", description: "The row's id: skirmish, settings, about, exit, back, ..." },
      route: { type: "string", description: "The route the row opens, when it opens a place: settings, about.", optional: true },
    },
  },
  "build.command": {
    defaultLevel: "debug",
    description: "A command the Build Phase received — from the keyboard, the mouse or a driver — and the notice's answer to it.",
    props: {
      command: { type: "string", description: "The command's kind: arm, click-tile, highlight, activate, cancel, ..." },
      answer: { type: "string", description: "What the notice said after it, if anything.", optional: true },
    },
  },
  "build.refused": {
    defaultLevel: "info",
    description: "The Build Phase refused something the player tried, and said why.",
    props: {
      command: { type: "string", description: "The command's kind." },
      reason: { type: "string", description: "What the notice said." },
      x: { type: "number", description: "The tile it was about, if any: column.", optional: true },
      y: { type: "number", description: "The tile it was about, if any: row.", optional: true },
    },
  },
  "build.placed": {
    defaultLevel: "info",
    description: "A building was placed this round.",
    props: {
      building: { type: "string", description: "The building's name." },
      x: { type: "number", description: "Its tile: column." },
      y: { type: "number", description: "Its tile: row." },
      credits: { type: "number", description: "Credits left to spend after it." },
    },
  },
  "build.removed": {
    defaultLevel: "info",
    description: "A building placed this round was taken back.",
    props: {
      building: { type: "string", description: "The building's name." },
      x: { type: "number", description: "Its tile: column." },
      y: { type: "number", description: "Its tile: row." },
      credits: { type: "number", description: "Credits left to spend after it." },
    },
  },
  "build.action": {
    defaultLevel: "info",
    description: "A building's action was taken in the Build Phase — an upgrade bought, a mode switched, an order given — or taken back.",
    props: {
      building: { type: "string", description: "The building's name." },
      action: { type: "string", description: "The action's label, as its card says it." },
      kind: { type: "string", description: "upgrade, mode or order." },
      taken: { type: "boolean", description: "Whether it was taken (true) or taken back (false)." },
      x: { type: "number", description: "The building's tile: column." },
      y: { type: "number", description: "The building's tile: row." },
      credits: { type: "number", description: "Credits left to spend after it." },
    },
  },
  "popup.open": {
    defaultLevel: "info",
    description: "A popup opened over the Build Phase.",
    props: {
      popup: { type: "string", description: "Which: nexus-powers, battle-round, game-menu, settings, export, controls, activity-logs, message, dialog, save-game, note, banner-place (the rally point being moved)." },
    },
  },
  "game.save": {
    defaultLevel: "info",
    description: "Save game wrote the battle and the build actions so far to a file, or could not.",
    props: {
      name: { type: "string", description: "The name typed." },
      saved: { type: "boolean", description: "Whether the file was written." },
      answer: { type: "string", description: "What the notice said: where it went, or why not." },
      round: { type: "number", description: "The Battle Round whose Build Phase was saved." },
    },
  },
  "game.note": {
    defaultLevel: "info",
    description: "A playtest note (the ! key) was saved with its moment, or could not be.",
    props: {
      line: { type: "string", description: "The line typed." },
      saved: { type: "boolean", description: "Whether the note was written." },
      answer: { type: "string", description: "What the notice said: where it went, or why not." },
    },
  },
  "setting.change": {
    defaultLevel: "info",
    description: "A setting was changed in Settings.",
    props: {
      setting: { type: "string", description: "The setting's name, as an export writes it." },
      value: { type: "string", description: "Its new value, as Settings shows it." },
      tier: { type: "string", description: "player (saved) or experiment (for playtests)." },
    },
  },
  "pulse.start": {
    defaultLevel: "info",
    description: "A Battle Round's battle started.",
    props: {
      round: { type: "number", description: "Which Battle Round." },
      buildings: { type: "number", description: "How many buildings the build actions placed." },
    },
  },
  "pulse.end": {
    defaultLevel: "info",
    description: "A Battle Round's battle ended and its result stands.",
    props: {
      result: { type: "string", description: "won, lost, drawn or timed out." },
      reason: { type: "string", description: "Why, as the result line says it." },
    },
  },
  "pulse.trained": {
    defaultLevel: "info",
    description: "What the player's buildings spawned in their waves in the battle just ended, and what came of them.",
    props: {
      round: { type: "number", description: "Which Battle Round." },
      buildings: { type: "number", description: "How many of the player's buildings could spawn units this round." },
      trained: { type: "number", description: "How many units they spawned, every wave's together." },
      first: { type: "number", description: "The second of the round the first of them came out at.", optional: true },
      home: { type: "number", description: "How many of those trained came home alive at the end." },
      ended: { type: "number", description: "The second the round's fighting stopped: a round ends early once the raid's units are all dead, or the Nexus falls." },
    },
  },
  export: {
    defaultLevel: "info",
    description: "The player exported settings or activity logs.",
    props: {
      kind: { type: "string", description: "settings or activity." },
      events: { type: "number", description: "How many events an activity export held.", optional: true },
    },
  },
  "dialog.line": {
    defaultLevel: "info",
    description: "A line of a round's opening scene was shown in the dialog at the bottom of the map.",
    props: {
      round: { type: "number", description: "Which round's Build Phase the scene opened." },
      line: { type: "number", description: "Which line of the scene, from 1." },
      of: { type: "number", description: "How many lines the scene has." },
      speaker: { type: "string", description: "Who says it, as the dialog names them: game for the game's own voice." },
    },
  },
  "dialog.skip": {
    defaultLevel: "info",
    description: "The rest of a scene was skipped — Esc, x or a right click — with lines still unread.",
    props: {
      round: { type: "number", description: "Which round's Build Phase the scene opened." },
      line: { type: "number", description: "The line on screen when it was skipped, from 1." },
      of: { type: "number", description: "How many lines the scene has." },
    },
  },
  "voice.line": {
    defaultLevel: "info",
    description: "A Commander said a line during a Battle Round: beside her on the map, or in the info panel while she was out of view.",
    props: {
      speaker: { type: "string", description: "Who said it, by the name the screen gives her: Vasse." },
      round: { type: "number", description: "Which Battle Round." },
      second: { type: "number", description: "When in the round she said it, in seconds from its start, as the feed counts them." },
      moment: { type: "string", description: "What she was answering: round-start, first-contact, raid-arrives, unit-lost, building-lost, badly-hurt, nexus-hit, falls or round-won." },
      line: { type: "string", description: "What she said." },
      shown: { type: "string", description: "Where it was shown: beside (beside her on the map) or panel (under the info panel's feed, because she was out of view as it began)." },
    },
  },
  "commander.fell": {
    defaultLevel: "info",
    description: "The player's Commander fell in a Battle Round: she is out for the rest of it, and for the rounds after it her Commander sits out (none for Vasse).",
    props: {
      name: { type: "string", description: "Who, by the name the screen gives her: Vasse." },
      round: { type: "number", description: "The Battle Round she fell in." },
      back: { type: "number", description: "The round the Nexus Pulse restores her at the start of; 0 when that is past the battle's last round." },
    },
  },
  "commander.out": {
    defaultLevel: "info",
    description: "A round opened without the player's Commander: she fell in an earlier round and sits this one out.",
    props: {
      name: { type: "string", description: "Who, by the name the screen gives her." },
      round: { type: "number", description: "The round that opened without her." },
      back: { type: "number", description: "The round she is back for; 0 when that is past the battle's last round." },
    },
  },
  "commander.restored": {
    defaultLevel: "info",
    description: "The Nexus Pulse that opened a round restored the player's Commander beside the Nexus, at full health.",
    props: {
      name: { type: "string", description: "Who, by the name the screen gives her." },
      round: { type: "number", description: "The round she is back for." },
    },
  },
  "move.step": {
    defaultLevel: "debug",
    description: "How far one cursor key moved the map cursor or a list's highlight, and why.",
    props: {
      key: { type: "string", description: "The direction: up, down, left, right." },
      move: { type: "string", description: "The motion rule's call: tap, hold, jump or release." },
      tiles: { type: "number", description: "How many tiles (or rows) the motion rule moved it — at a list's end, what it would have moved. A held key's repeats that move nothing are not logged." },
    },
  },
  "unit.state": {
    defaultLevel: "debug",
    description: "A unit changed movement state in the Battle Round just ended: marching (walking for its side's goal, or nothing to fight), in-combat (turned to an enemy) or retreating (running from one). Read back from the round once it ends (src/report/move-states.ts), every side's units, a line each change.",
    props: {
      round: { type: "number", description: "Which Battle Round." },
      second: { type: "number", description: "When in the round it changed, in seconds from its start, to a tenth." },
      unit: { type: "string", description: "Which unit, as the battle report names it: A:unit.citizen.trooper#3 (A is the player's side)." },
      from: { type: "string", description: "The state it left: march, battle or retreat." },
      to: { type: "string", description: "The state it took: march, battle or retreat." },
      x: { type: "number", description: "Where it stood: column." },
      y: { type: "number", description: "Where it stood: row." },
    },
  },
} as const satisfies EventSchema

export type ActivityEvent = keyof typeof ACTIVITY_EVENTS

/** Where a screen runs, as `session.start` says it: a terminal, or the browser playtest page. */
export type HostName = "terminal" | "web"

/** How many entries the Activity Logs keep before the oldest are dropped: a long playtest's worth of
 *  info and debug, a megabyte or so. */
export const ACTIVITY_CAPACITY = 5000

/** An Activity Logs of its own — a scripted playtest's on the script's clock, a test's — shaped exactly
 *  like the game's. */
export function createActivityLog(now?: () => number, capacity = ACTIVITY_CAPACITY): Logger<typeof ACTIVITY_EVENTS> {
  return createLogger({ name: "activity", events: ACTIVITY_EVENTS, capacity, ...(now === undefined ? {} : { now }) })
}

/** The game's activity log. */
export const activity = createActivityLog()

export type ActivityLog = typeof activity

/**
 * The filters the Activity logs window offers, Left and Right stepping between them. **It opens on the
 * first**: an agent asking for feedback on one interaction puts its own filter here, at the top, for the
 * pull request that asks.
 */
export const ACTIVITY_FILTERS: readonly LogFilter[] = [
  {
    name: "Interactions",
    question: "What you did and what the game answered: buildings placed and refused, popups, settings, the battle, errors.",
    level: "info",
  },
  { name: "Problems", question: "Only errors and warnings.", level: "warn" },
  { name: "Everything", question: "Every event recorded, down to each command and each key's move.", level: "debug" },
  // The Commander round's question — was the intro read? — last for the same reason. Remove it once answered.
  {
    name: "Intro",
    question: "Whether the lines a round opens with were read: each line the dialog showed, and where the rest was skipped.",
    level: "info",
    events: ["dialog.line", "dialog.skip", "pulse.start"],
  },
  // The Commander step's question — does her death and her return read? — last, beside the Intro's: Left from the window's
  // first filter reaches it. Remove it once answered.
  {
    name: "Commander",
    question: "The Commander's life across the battle: each Battle Round, when she fell, the rounds she sat out and when the Nexus Pulse restored her.",
    level: "info",
    events: ["pulse.start", "pulse.end", "commander.fell", "commander.out", "commander.restored"],
  },
  // Troop movement's three states (docs/system-design/movement.md): last, so Left from the window's first filter reaches
  // it. Every change is a debug line, so the filter reads at debug.
  {
    name: "Movement",
    question: "How the units moved in each Battle Round: every time one went from marching to battle, from battle to retreat, and back.",
    level: "debug",
    events: ["pulse.start", "pulse.end", "unit.state"],
  },
]

/** The entries a filter shows, newest first, up to and including sequence number `upTo`. */
export function filteredEntries(entries: readonly LogEntry[], filter: LogFilter, upTo = Number.POSITIVE_INFINITY): readonly LogEntry[] {
  return entries.filter((entry) => entry.seq <= upTo && matchesFilter(filter, entry)).reverse()
}

/** What an Activity logs export says at its top. */
export const ACTIVITY_EXPORT_TITLE = "Terminal Nexus activity logs"

/**
 * An export: a header — the build, the filter and its question, how many events it holds and how many
 * the log has dropped — then the filter's entries, **oldest first** so it reads as a story, one line
 * each (`src/log/text.ts`). What a playtester pastes into a pull request comment.
 */
export function formatActivityExport(
  options: Readonly<{ entries: readonly LogEntry[]; filter: LogFilter; startedAt: number; dropped?: number; build?: string }>,
): string {
  const shown = [...filteredEntries(options.entries, options.filter)].reverse()
  const dropped = options.dropped ?? 0
  const lines = [
    ACTIVITY_EXPORT_TITLE,
    `build: ${options.build ?? "unknown"} · started: ${new Date(options.startedAt).toISOString()}`,
    `filter: ${options.filter.name} - ${options.filter.question}`,
    `${shown.length} of ${options.entries.length} events, oldest first${dropped > 0 ? `; ${dropped} older ones were dropped` : ""}`,
    "",
    ...shown.map((entry) => formatLogLine(entry, options.startedAt)),
  ]
  return `${lines.join("\n")}\n`
}
