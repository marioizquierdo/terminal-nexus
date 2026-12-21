// The Commander highlighted by her moments (step 8D): she appears at the Nexus with a ring and a line of her own, a
// vignette opens beside where she falls, a dim glyph keeps her place while she is out, the card on her shows her
// portrait and lights a ring round her, the Nexus Pulse that restores her says so, and the Activity Logs record her
// life. The owner, 2026-10-14: "the commander is just another unit ... So I suggest highlighting the commander in
// different ways."

import { test } from "node:test"
import assert from "node:assert/strict"
import vasse from "../armies/vasse/army.json" with { type: "json" }
import { ARMY_FILES, ArmyError, loadArmies } from "../src/armies/index.ts"
import { commanderFallsLevel } from "./commander-fixture.ts"
import { commanderLines, popupSpec } from "../src/build/popup.ts"
import type { BuildContext } from "../src/build/state.ts"
import { createBuildState, nexusTile } from "../src/build/state.ts"
import { buildLayout, cellForTile } from "../src/build/layout.ts"
import { starterContext } from "../src/cli/starter.ts"
import { FIXTURE_REGISTRY } from "../src/content/index.ts"
import { ACTIVITY_FILTERS, filteredEntries } from "../src/log/activity.ts"
import { parseKeyScript } from "../src/playtest/keys.ts"
import { runBuildPlaytest } from "../src/playtest/build.ts"
import type { BuildPlaytest } from "../src/playtest/build.ts"
import { BuildAnimation } from "../src/view/build-live.ts"
import { composeBuildFrame } from "../src/view/build.ts"
import {
  APPEAR,
  appearanceLine,
  appearanceRing,
  appearing,
  commanderArt,
  commanderHidden,
  vignetteFace,
  vignetteGlyphs,
  vignetteLengthMs,
  vignettePlace,
} from "../src/view/commander-moments.ts"
import { cellAt, frameToText } from "../src/view/frame.ts"
import { lineLength } from "../src/view/pulse-voice.ts"
import { buildSide, compose, keys, panelLines, cardLines } from "./build-helpers.ts"

const VASSE = "unit.citizen.vasse"

/** What loading the game's armies with Vasse's entry changed reports. */
function problemsWith(change: object): readonly string[] {
  const changed = { ...vasse, commander: { ...vasse.commander, ...change } }
  try {
    loadArmies({ armies: ARMY_FILES.map((file) => (file === vasse ? changed : file)) }, { registry: FIXTURE_REGISTRY })
    return []
  } catch (error) {
    assert.ok(error instanceof ArmyError, String(error))
    return error.problems
  }
}

/** The Skirmish she falls in (`commanderFallsLevel`), from its round 2, as a player who builds nothing, with the keys
 *  given after the loaded save's line is read past. */
function cadence(keys: string): BuildPlaytest {
  // Next round on manual: these walks read the result before Enter (the default goes straight on).
  return runBuildPlaytest({ steps: parseKeyScript(`Esc ${keys}`), experiments: { nextRound: "key" }, at: { kind: "level", level: commanderFallsLevel(), round: 1 } })
}

/** Two rounds of it played through, nothing built and no power picked: the Battle Round's result stands at the end
 *  of each, and Enter goes on; round 3 opens on the Nexus Pulse restoring her, which Esc closes. 34 seconds a round,
 *  past the 30 of a round that runs to its time: since army groups answer a fight in their alert range, round 2 no
 *  longer ends early, and 24 seconds left the Enter mid-battle. */
const TWO_ROUNDS = "s s wait~1000*34 Enter Esc s s wait~1000*34 Enter"

/** Her tile as the starter map's first round opens: she arrives beside the Nexus with her troops. */
function herTile(context: BuildContext) {
  const her = (context.incoming ?? []).find((entity) => entity.contentId === VASSE)
  assert.ok(her !== undefined, "she does not arrive in the first round")
  return her.anchor
}

test("a Commander's portrait is three rows of plain ASCII, and the frames of her fall are shaped like it, or refused by name", () => {
  assert.deepEqual(problemsWith({}), [])
  assert.match(problemsWith({ portrait: ["(-_-)", "/|@|\\"] }).join("\n"), /portrait has 2 rows; it takes 3/)
  assert.match(problemsWith({ portrait: [" _@_", "(-_-)", "/|@|\\"] }).join("\n"), /row 2 is 5 glyphs wide and row 1 is 4/)
  assert.match(problemsWith({ portrait: ["(--_--)", "(--_--)", "(--_--)"] }).join("\n"), /row 1 is 7 glyphs wide; a row is 1 to 5/)
  assert.match(problemsWith({ portraitFalls: [["(x_x)", "(x_x)"]] }).join("\n"), /fall frame 1 is not shaped like her portrait/)
  // Her art builds on her glyph: her `@` is in her portrait.
  const art = commanderArt(VASSE)
  assert.ok(art !== null)
  assert.ok(art.portrait.some((row) => row.includes("@")), "her portrait does not build on her @")
})

test("as a level begins she appears beside the Nexus a moment after the round opens: a ring closes on her, then her line", () => {
  const context = starterContext()
  const now = appearing(context)
  assert.deepEqual(now, { contentId: VASSE, at: herTile(context), moment: "appears" })
  // A round whose scene has her speaking says it there; the starter map's opening lines are the game's own, so she
  // says hers as she appears.
  assert.equal(appearanceLine({ ...context, scene: [{ speaker: "Vasse", side: "A", unit: VASSE, text: "By the book.", focus: null }] }), null)
  assert.ok((commanderArt(VASSE)?.lines.appears ?? []).includes(appearanceLine(context) as string))
  const quiet = { ...context, scene: [] }
  assert.ok((commanderArt(VASSE)?.lines.appears ?? []).includes(appearanceLine(quiet) as string), "her line is not one of her own")
  // Not on the map for the first moment, then there.
  assert.equal(commanderHidden(context, 0, false), true)
  assert.equal(commanderHidden(context, APPEAR.delayMs, false), false)
  assert.equal(commanderHidden(context, 0, true), false, "under reduced motion she is there from the start")
  assert.equal(commanderHidden(context, undefined, false), false, "a still frame shows her")
  const side = buildSide({ context: quiet })
  const at = cellForTile(side.layout, side.build.state.camera, herTile(context))
  assert.notEqual(cellAt(compose(side, { roundElapsed: { elapsedMs: 100 } }), at.x, at.y).glyph, "@")
  assert.equal(cellAt(compose(side), at.x, at.y).glyph, "@")
  // The ring closes: wide, then tight round her; she flashes in, inverse, as she lands.
  const wide = appearanceRing(herTile(context), 0, false)
  const tight = appearanceRing(herTile(context), APPEAR.ringMs, false)
  assert.ok(wide.length > 0 && tight.length > 0)
  assert.ok(Math.max(...wide.map((cell) => Math.abs(cell.tile.y - herTile(context).y))) > 1)
  assert.ok(tight.every((cell) => Math.abs(cell.tile.y - herTile(context).y) <= 1))
  const landed = compose(side, { roundElapsed: { elapsedMs: APPEAR.delayMs + APPEAR.ringMs + 10 } })
  assert.equal(cellAt(landed, at.x, at.y).style.inverse, true)
  // Her line, typed in beside her.
  const typed = APPEAR.delayMs + APPEAR.ringMs + APPEAR.flashMs + APPEAR.lineAfterMs + lineLength(appearanceLine(quiet) as string).typeMs + 100
  const speaking = frameToText(compose(side, { roundElapsed: { elapsedMs: typed } }))
  assert.ok(speaking.includes(`"${appearanceLine(quiet) as string}"`), speaking)
})

test("the round the Nexus Pulse restores her, she appears with a line of her own for it", () => {
  const context: BuildContext = {
    ...starterContext(),
    round: { number: 2, of: 3 },
    incoming: [],
    scene: [],
    field: [{ contentId: VASSE, anchor: { x: 20, y: 9 }, player: "A", hp: 80 }],
    restored: [{ player: "A", contentId: VASSE }],
  }
  assert.equal(appearing(context)?.moment, "restored")
  assert.ok((commanderArt(VASSE)?.lines.restored ?? []).includes(appearanceLine(context) as string))
  // A round she was standing in already: no appearance.
  assert.equal(appearing({ ...context, restored: [] }), null)
})

test("the live loop hands the round's clock to the view only while her appearance runs", () => {
  const animation = new BuildAnimation()
  const state = buildSide().build.state
  const first = animation.frame(state, 1000, { appearsForMs: 3000 })
  assert.deepEqual(first.roundElapsed, { elapsedMs: 0 })
  assert.ok(first.busyUntil !== null && first.busyUntil >= 4000)
  assert.deepEqual(animation.frame(state, 2500, { appearsForMs: 3000 }).roundElapsed, { elapsedMs: 1500 })
  assert.equal(animation.frame(state, 4500, { appearsForMs: 3000 }).roundElapsed, undefined)
  assert.equal(new BuildAnimation().frame(state, 1000, {}).roundElapsed, undefined)
})

test("when she falls a vignette opens beside her: her portrait, her face falling, then the window evaporating", () => {
  const art = commanderArt(VASSE)
  assert.ok(art !== null && art.falls.length > 0)
  assert.deepEqual(vignetteFace(art, 0, false), { rows: art.portrait, evaporated: 0 })
  assert.deepEqual(vignetteFace(art, 10_000, false).rows, art.falls.at(-1))
  assert.equal(vignetteFace(art, vignetteLengthMs(art.falls.length) - 1, false).evaporated > 0.9, true)
  // Under reduced motion: her last face, still, never evaporating.
  assert.deepEqual(vignetteFace(art, 0, true), { rows: art.falls.at(-1), evaporated: 0 })
  // A window of 9 by 5, her name in its top border.
  const glyphs = vignetteGlyphs(art, art.portrait, "ascii")
  assert.deepEqual(glyphs, ["+-VASSE-+", "|  _@_  |", "| (-_-) |", "| /|@|\\ |", "+-------+"])
  // Placed beside her, never over her, where it covers least.
  const range = { firstX: 0, lastX: 48, firstY: 0, lastY: 17 }
  const place = vignettePlace({ x: 20, y: 9 }, { width: 9, height: 5 }, range, () => false)
  assert.deepEqual(place, { x: 22, y: 4 })
  const crowded = vignettePlace({ x: 20, y: 9 }, { width: 9, height: 5 }, range, (tile) => tile.y < 9 && tile.x > 20)
  assert.deepEqual(crowded, { x: 10, y: 4 })
})

test("played: her vignette opens over the battle as she falls and is gone after, her dim glyph left beside the Nexus", () => {
  const run = cadence("s s wait~1000*5 wait~400*10 wait~1000*4")
  const texts = run.frames.map((frame) => frameToText(frame.frame))
  const open = texts.findIndex((textOf) => textOf.includes("+-VASSE-+"))
  assert.ok(open > 0, "no vignette opened as she fell")
  assert.ok(texts.slice(open).some((textOf) => textOf.includes("(x_x)")), "her face never fell")
  assert.ok(!(texts.at(-1) as string).includes("VASSE-+"), "the vignette stayed open")
  // Her own glyph, dim, beside the Nexus, from the moment she fell.
  const last = run.frames.at(-1)?.frame
  assert.ok(last !== undefined)
  assert.ok(last.cells.some((cell) => cell.glyph === "@" && cell.style.dim === true), "no dim @ keeps her place")
})

test("the cursor on her shows her portrait on her card, every number kept at 80 x 24, and a ring of light round her", () => {
  const context = starterContext()
  const side = buildSide({ context, cursor: herTile(context) })
  const frame = compose(side, {}, "truecolor")
  const lines = cardLines(side, frame)
  assert.match(lines[0] ?? "", /^ _@_ +Vasse/)
  assert.match(lines[1] ?? "", /^\(-_-\)/)
  for (const label of ["HEALTH", "ATTACK", "RANGE"]) assert.ok(lines.some((line) => line.startsWith(label)), `${label} is cut from her card`)
  const beside = cellForTile(side.layout, side.build.state.camera, { x: herTile(context).x + 1, y: herTile(context).y })
  assert.equal(cellAt(frame, beside.x, beside.y).style.seeThrough?.role, "fx.flash", "no ring of light round her")
})

test("the Nexus box says what the Pulse did for her: restored, or out and when she is back", () => {
  const context = starterContext()
  const rows = (given: BuildContext) => commanderLines(given).map((line) => line.text)
  assert.deepEqual(rows(context), [], "a Pulse with her standing says nothing of her")
  assert.deepEqual(rows({ ...context, round: { number: 3, of: 3 }, restored: [{ player: "A", contentId: VASSE }] }), ["Vasse restored beside the Nexus."])
  const out: BuildContext = { ...context, round: { number: 2, of: 3 }, absent: [{ player: "A", contentId: VASSE, fellInRound: 1, returnsInRound: 3 }] }
  assert.deepEqual(rows(out), ["Vasse is out; back for round 3."])
  // On screen, in the box beside the hand.
  const layout = buildLayout({ columns: 80, rows: 24 }, out.terrain)
  const state = { ...createBuildState(out, nexusTile(out) ?? { x: 0, y: 0 }, layout.viewport), popup: "nexus-powers" as const }
  const text = frameToText(composeBuildFrame({ context: out, state, layout }, "monochrome"))
  // Under the Nexus art, before the rounds.
  assert.match(text, /Vasse is out; back for/)
})

test("the Activity Logs record her life across the battle, under the Commander filter", () => {
  const run = cadence(TWO_ROUNDS)
  const filter = ACTIVITY_FILTERS.find((each) => each.name === "Commander")
  assert.ok(filter !== undefined)
  const story = [...filteredEntries(run.activity.entries(), filter)].reverse().map((entry) => [entry.event, entry.props])
  assert.deepEqual(
    story.filter(([event]) => String(event).startsWith("commander.")),
    [
      ["commander.fell", { name: "Vasse", round: 2, back: 3 }],
      ["commander.restored", { name: "Vasse", round: 3 }],
    ],
  )
  assert.deepEqual(
    story.map(([event]) => event).filter((event) => String(event).startsWith("pulse.")),
    ["pulse.start", "pulse.end", "pulse.start", "pulse.end"],
  )
})
