// The recent games (src/cli/recent-files.ts): every Skirmish played in a terminal is recorded on its own, one folder a
// game and one note a round, the newest ten games kept; Load game lists them and opens any round they reached.

import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readNote } from "../src/cli/notes.ts"
import { listRecent, terminalRecorder } from "../src/cli/recent-files.ts"
import { recentName, saveLine } from "../src/cli/title-screens.ts"
import { playtestOpening } from "../src/playtest/build.ts"
import { runGamePlaytest } from "../src/playtest/game.ts"
import { parseKeyScript } from "../src/playtest/keys.ts"
import { readSave } from "../src/skirmish/save.ts"
import { frameToText } from "../src/view/frame.ts"
import { SHIPPED_PROFILES } from "../src/skirmish/shipped-players.ts"

const inFolder = (run: (folder: string) => void): void => {
  const folder = mkdtempSync(join(tmpdir(), "tn-recent-"))
  try {
    run(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

test("a game played is recorded on its own: a note a round, as it opened, with every key pressed and the battle's result", { timeout: 120_000 }, () => {
  inFolder((folder) => {
    let second = 0
    const recorder = terminalRecorder(folder, () => new Date(2026, 11, 3, 2, 2, second++))
    const opening = playtestOpening({}, "--keys", { load: "saves/crossing-round-4.save.json" })
    // Round 4: a power, the rally point placed, the battle played to its end; then round 5 opens and the player quits
    // (Esc opens the game menu, q quits: since army groups, this save's round 5 opens with no popup to close first).
    runGamePlaytest({ start: opening.at, recorder, steps: parseKeyScript("Esc n Enter s Enter wait~1000*200 Esc q") })
    const games = readdirSync(folder)
    assert.equal(games.length, 1, "one game, one folder")
    assert.match(games[0]!, /^20261203-020200-crossing-/u)
    const rounds = readdirSync(join(folder, games[0]!)).sort()
    assert.deepEqual(rounds, ["round-04.note.json", "round-05.note.json"])
    const { note, problems } = readNote(readFileSync(join(folder, games[0]!, "round-04.note.json"), "utf8"), SHIPPED_PROFILES)
    assert.deepEqual(problems, [])
    assert.equal(note?.recorded, "result", "round 4's last record is its result")
    assert.equal(note?.line, "")
    assert.equal(note?.save?.state?.round, 4, "its save is the round as its Build Phase opened")
    assert.ok(note?.pressed.some((entry) => entry.command.kind === "place-rally-point"), "with the keys pressed, the battle's start included")
    assert.ok(note?.activity.some((line) => /pulse\.end|unit\.state/u.test(line)), "its Activity Logs reach the result")
    const last = readNote(readFileSync(join(folder, games[0]!, "round-05.note.json"), "utf8"), SHIPPED_PROFILES).note
    assert.equal(last?.recorded, "quit")
    assert.equal(last?.save?.state?.round, 5)
    // Load game: one row for the game, at its last round, and both rounds to open.
    const listed = listRecent(SHIPPED_PROFILES, folder)
    assert.equal(listed.length, 1)
    assert.equal(listed[0]?.save?.state?.round, 5)
    assert.deepEqual(listed[0]?.rounds?.map((round) => round.save?.state?.round), [4, 5])
    assert.match(saveLine(listed[0]!), /^recent 12-03 02:02\s+round 5\s+Edda Vasse v Dob Hunter$/u)
    // Opened from Load game: its Round row steps back to round 4, and Open plays round 4's Build Phase.
    const load = runGamePlaytest({ start: { kind: "title", place: "menu" }, saves: () => listed, steps: parseKeyScript("1 2 1 r s") })
    assert.match(frameToText(load.frames.at(-2)!.frame), /Round\s+4 \(1 of 2 recorded\)/u)
    assert.match(frameToText(load.frames.at(-1)!.frame), /Build Phase, round 4 of 8/u)
  })
})

test("the newest ten games are kept: a new game deletes the oldest, and nothing but a game's folder", () => {
  inFolder((folder) => {
    mkdirSync(join(folder, "mine"))
    const { save } = readSave(readFileSync("saves/crossing-round-4.save.json", "utf8"), SHIPPED_PROFILES)
    assert.ok(save !== null)
    for (let game = 0; game < 12; game += 1) {
      // Each its own game: the same battle begun again is a new one.
      const recorder = terminalRecorder(folder, () => new Date(2026, 11, 3, 2, game, 0))
      recorder.write({ format: "terminal-nexus.note/1", line: "", at: "skirmish", save, pressed: [], noteAt: 0, screen: "", activity: [] })
    }
    const left = readdirSync(folder).sort()
    assert.equal(left.length, 11)
    assert.ok(!left.some((name) => name.startsWith("20261203-0200") || name.startsWith("20261203-0201")), "the two oldest are gone")
    assert.ok(left.includes("mine"), "a folder that is no game is never deleted")
  })
})

test("a recent game's name on Load game is when it began", () => {
  assert.equal(recentName("20261203-020240-crossing-vasse-v-dob"), "recent 12-03 02:02")
})
