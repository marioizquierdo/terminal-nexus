// The recent games (docs/system-design/skirmish-saves.md, "The recent games"): every Skirmish played in a terminal is
// recorded on its own, a folder a game in `recent/` beside the settings file, one file a round. Each round's file is a
// note with no line (`./notes.ts`, `recordOf`): the round as its Build Phase opened, a save Load game lists and the game
// loads, and every command pressed since, which `--note` replays, Battle Round included. It is written when the Build
// Phase opens (so a crash loses nothing but that round's keys), again when the Battle Round begins and when its result
// stands, and when the player quits. The newest ten games are kept; an older one is deleted when a new game begins.
//
// Kept apart from `./notes.ts`, which the browser page reads too and which therefore names no file system.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { defaultSettingsPath } from "../settings/index.ts"
import type { Profiles, SaveFile } from "../skirmish/save.ts"
import type { NoteFile } from "./notes.ts"
import { noteText, readNote } from "./notes.ts"
import type { SaveEntry } from "./title-screens.ts"

/** How many games the recent games keep. */
export const RECENT_GAMES = 10

/** How many of them Load game lists, above the player's own saves, so those still fit its page. */
export const RECENT_LISTED = 5

/** The folder the recent games are recorded into: `recent/` beside the settings file. */
export function recentFolder(): string {
  return join(dirname(defaultSettingsPath()), "recent")
}

/** A recent game's folder name: when it began, its map and its Commanders (`20261203-020240-crossing-vasse-v-dob`). */
export function gameFolderName(now: Date, save: SaveFile): string {
  const pad = (value: number): string => String(value).padStart(2, "0")
  const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  const plain = (text: string): string => text.toLowerCase().replace(/^.*\./u, "").replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "")
  const { slots } = save.setup
  return `${day}-${time}-${plain(mapKey(save))}-${plain(slots.p1.commander ?? "none")}-v-${plain(slots.p2.commander ?? "none")}`
}

/** A save's map as a name: a built-in map's id, or `map` for one drawn in full. */
const mapKey = (save: SaveFile): string => (typeof save.setup.map === "string" ? save.setup.map : "map")

/** A round's file in its game's folder: `round-03.note.json`. */
export function roundFileName(round: number): string {
  return `round-${String(round).padStart(2, "0")}.note.json`
}

/** What a game folder's name starts with: when it began. Only such folders are ever deleted. */
const GAME_FOLDER = /^\d{8}-\d{6}-/u

/** The round a recorded note is at, from its save: the round its Build Phase opened on. */
const roundOf = (note: NoteFile): number => note.save?.state?.round ?? 1

/** A recorder: hands each recorded round to its game's folder, and says where it went (or `null`, not written). */
export type Recorder = Readonly<{ write: (note: NoteFile) => string | null }>

/**
 * **A terminal's recorder**, into `folder`. A game's folder is made with its first round; a round numbered no later than
 * the last one written (a new battle, or the same one begun again) begins a new game. Making a game's folder deletes the
 * oldest beyond `keep`. A round's file is written again each time it is recorded, so it ends as the round's last moment.
 */
export function terminalRecorder(folder: string = recentFolder(), now: () => Date = () => new Date(), keep: number = RECENT_GAMES): Recorder {
  let game: Readonly<{ path: string; seed: number; map: string; round: number }> | null = null
  const begin = (save: SaveFile, round: number): string => {
    mkdirSync(folder, { recursive: true })
    let path = join(folder, gameFolderName(now(), save))
    for (let attempt = 2; existsSync(path); attempt += 1) path = join(folder, `${gameFolderName(now(), save)}-${attempt}`)
    mkdirSync(path)
    game = { path, seed: save.setup.seed, map: mapKey(save), round }
    const games = readdirSync(folder)
      .filter((name) => GAME_FOLDER.test(name) && statSync(join(folder, name)).isDirectory())
      .sort()
      .reverse()
    for (const old of games.slice(keep)) rmSync(join(folder, old), { recursive: true, force: true })
    return path
  }
  return {
    write(note) {
      const save = note.save
      if (save === undefined) return null
      const round = roundOf(note)
      const current: Readonly<{ path: string; seed: number; map: string; round: number }> | null = game
      const same = current !== null && current.seed === save.setup.seed && current.map === mapKey(save) && round >= current.round && existsSync(current.path)
      const path = same ? current.path : begin(save, round)
      if (same) game = { ...current, round }
      const file = join(path, roundFileName(round))
      writeFileSync(file, noteText(note), "utf8")
      return file
    },
  }
}

/**
 * **The recent games Load game lists**, newest first: one entry a game, at its last round recorded, carrying its earlier
 * rounds (`SaveEntry.rounds`, oldest first) for Load game's Round row. A round that cannot be read is left out; a game
 * with none is listed saying why.
 */
export function listRecent(profiles: Profiles, folder: string = recentFolder(), shown: (path: string) => string = (path) => path): readonly SaveEntry[] {
  if (!existsSync(folder)) return []
  const games = readdirSync(folder)
    .filter((name) => GAME_FOLDER.test(name) && statSync(join(folder, name)).isDirectory())
    .sort()
    .reverse()
  return games.map((name): SaveEntry => {
    const path = join(folder, name)
    const rounds: SaveEntry[] = []
    let problem: string | undefined
    for (const file of readdirSync(path).filter((entry) => /^round-\d+\.note\.json$/u.test(entry)).sort()) {
      const roundPath = join(path, file)
      try {
        const { note, problems } = readNote(readFileSync(roundPath, "utf8"), profiles)
        if (note?.save !== undefined) rounds.push({ path: roundPath, shown: shown(roundPath), save: note.save, recent: name })
        else problem ??= problems[0] ?? "no round in it"
      } catch (error) {
        problem ??= error instanceof Error ? error.message : String(error)
      }
    }
    const last = rounds.at(-1)
    if (last === undefined) return { path, shown: shown(path), save: null, problem: problem ?? "no round recorded", recent: name }
    return { ...last, rounds }
  })
}
