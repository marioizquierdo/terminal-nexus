// Cards (docs/system-design/ui-patterns.md, "Cards" and "Motion and transitions"). The panel is always a card: what is
// under the cursor — open ground, the Nexus, a building standing or planned, a unit the round brings — or the building
// being placed. It opens on the panel's first line with its icon, title and subtitle, then its description, its numbers
// and its quick actions, each under its key; it carries no credits (the top bar has them). Arming a building
// reveals its card — the words typed, the icon going up — which the live loop times (`BuildAnimation`, driven here with a
// clock the test holds) and the view draws at an instant (`composeBuildFrame`). No length is hardcoded: each is read from
// the tuned value.

import { portraitOf } from "../src/view/commander-moments.ts"
import { test } from "node:test"
import { showsBuildList } from "../src/build/build-list.ts"
import assert from "node:assert/strict"
import { setting } from "../src/build/all-settings.ts"
import { currentCard, wavesStat } from "../src/build/card.ts"
import { STARTER_BUILD_MENU, STARTER_STANDING, testBase } from "./starter-fixture.ts"
import { remaining } from "../src/build/state.ts"
import { TUNING } from "../src/build/tuning.ts"
import type { CardReveal } from "../src/view/build.ts"
import { BuildAnimation, livePresentation } from "../src/view/build-live.ts"
import { terrainGlyph } from "../src/view/theme.ts"
import { ENTER, ESC, MAXIMUM, MINIMUM, OPEN_GROUND, ROOMY, buildSide, compose, keys, panelLines, screenText, ARM } from "./build-helpers.ts"
import type { Side } from "./build-helpers.ts"

/** The card reveal `progress` of the way through its default length. */
function reveal(progress: number): CardReveal {
  const lengthMs = TUNING.cardRevealMs
  return { elapsedMs: progress * lengthMs, lengthMs }
}

/** Move the map cursor onto `tile`, wherever it is now. */
function moveTo(side: Side, tile: Readonly<{ x: number; y: number }>): void {
  const { cursor } = side.build.state
  side.build.run([{ kind: "move-cursor", dx: tile.x - cursor.x, dy: tile.y - cursor.y }])
  assert.deepEqual(side.build.state.cursor, tile, "the cursor did not reach the tile")
}

/** The cursor onto the first unit of `contentId` the round brings — PERIMETER's squads, Vasse, the raid — found where
 *  the round sets it down rather than at a pinned tile. */
function onIncoming(side: Side, contentId: string): void {
  const unit = (side.context.incoming ?? []).find((entity) => entity.contentId === contentId)
  assert.ok(unit !== undefined, `the round brings no ${contentId}`)
  moveTo(side, unit.anchor)
  assert.deepEqual(currentCard(side.context, side.build.state)?.icon, { kind: "entity", contentId, player: unit.player }, `the cursor is not on the ${contentId}`)
}

// --- The card ----------------------------------------------------------------------------------------

test("a card opens on the panel's first line: its icon, its title, its subtitle — no header row above it", () => {
  // Open ground's panel is the build menu (tests/build-list.test.ts); a card is everything else.
  for (const [name, open, title] of [
    ["a building being placed", [ARM(1)], /^\[b\] +Barracks/],
  ] as const) {
    const side = buildSide()
    keys(side, ...open)
    assert.match(panelLines(side, compose(side))[0] as string, title, name)
  }
})

test("no credits on a card — open ground's, a building's being placed or planned, in either glyph pack", () => {
  for (const pack of ["ascii", "unicode"] as const) {
    const symbol = terrainGlyph("terrain.deposit", pack).glyph
    for (const open of [[], [ARM(1)], [ARM(2)], [ARM(3)]]) {
      const side = buildSide()
      keys(side, ...open)
      const credits = `${symbol} ${remaining(side.context, side.build.state)}`
      const lines = panelLines(side, compose(side, { glyphPack: pack }))
      assert.ok(!lines.some((line) => line.includes(credits)), `${JSON.stringify(open)}: the credits are on the card`)
      assert.ok(screenText(side).split("\n")[1]?.includes(`* ${remaining(side.context, side.build.state)}`), "the top bar has no credits")
    }
  }
})

test("a building's card: its glyphs, its title and subtitle, its description, its numbers with the cost first, then Place and Cancel", () => {
  for (const terminal of [MINIMUM, ROOMY]) {
    const side = buildSide({ terminal })
    keys(side, ARM(1)) // the Barracks
    const lines = panelLines(side, compose(side))
    const card = lines.join("\n")
    assert.match(lines[0] as string, /^\[b\] +Barracks/)
    // The subtitle beside the icon's second row (owner: "use that subtitle space for the subtitle").
    assert.match(lines[1] as string, /^\|_\| +Trains troopers +$/)
    assert.match(card, /Trains a wave of troopers,/)
    assert.match(card, /^COST +40$/m)
    assert.match(card, /^HEALTH +120$/m)
    assert.match(card, /^SIZE +3x2$/m)
    // Cost first, as the owner listed them ("cost, health, size, attack").
    assert.ok(card.indexOf("COST") < card.indexOf("HEALTH"))
    // Its quick actions are the two that placing has, and nothing of the rest of the game.
    assert.match(card, /^\[enter\] Place *$/m)
    assert.match(card, /^\[esc\] Cancel *$/m)
    // Only the Start Battle button below them, which the panel always ends on.
    assert.match(lines[lines.length - 1] as string, /^ *\[s\] Start Battle *$/)
    assert.doesNotMatch(lines.slice(0, -1).join("\n"), /\[\d\]|\[n\]|\[s\]|\[b\] Build/)
    assert.doesNotMatch(card, /undo|remove|bksp/)
  }
})

test("a building's card says the wave it spawns — how many of what, and when — from its army's own numbers", () => {
  const side = buildSide()
  keys(side, ARM(1)) // the Barracks
  assert.match(panelLines(side, compose(side)).join("\n"), /^WAVE +4 troopers at 5s$/m)
  // The Hatchery's brood, the same way.
  const hatchery = buildSide()
  keys(hatchery, ARM(2))
  assert.match(panelLines(hatchery, compose(hatchery)).join("\n"), /^WAVE +3 swarmers at 5s$/m)
  // Nothing else makes units: the Turret's card has no such line.
  const turret = buildSide()
  keys(turret, ARM(3))
  assert.doesNotMatch(panelLines(turret, compose(turret)).join("\n"), /WAVE/)

  // A building with several waves (a Nexus power's to give, one day) says when each comes.
  const barracks = STARTER_BUILD_MENU.find((item) => item.contentId === "building.citizen.barracks")
  assert.ok(barracks?.spawns !== undefined)
  const three = { ...side.context, buildMenu: [{ ...barracks, spawns: { ...barracks.spawns, waves: 3 } }] }
  assert.deepEqual(wavesStat(three, barracks.contentId, side.build.state), { label: "WAVES", value: "4 at 5s, 15s, 25s" })
  assert.ok("WAVES 4 at 5s, 15s, 25s".length <= side.layout.panelLimit, "three waves do not fit the narrowest card")
})

// --- A range ----------------------------------------------------------------------------------------

test("a turret's card shows its attack: how hard it hits, then its range as one number, the range across", () => {
  const side = buildSide()
  keys(side, ARM(3))
  assert.equal(side.build.state.armed, 2)
  const card = panelLines(side, compose(side)).join("\n")
  assert.match(card, /Turret/)
  const attack = side.context.registry.get("building.bench.beamturret").attack
  assert.ok(attack !== undefined && attack.range > 1)
  assert.match(card, new RegExp(`^ATTACK +${attack.damage}\\nRANGE +${attack.range}$`, "m"))
  // A row counts two columns, so a range of 6 also reaches 3 rows up and down; the map draws that, the card does
  // not say it.
  assert.doesNotMatch(card, /across|up\/down|touching/, "the card still says a range's shape")
  assert.doesNotMatch(card, /Barracks/)
})

test("a unit that fights hand to hand says melee for its range; one that shoots says its range as one number", () => {
  for (const [contentId, melee] of [
    ["unit.citizen.trooper", true],
    ["unit.ravel.runner", true],
    ["unit.citizen.marksman", false],
    ["unit.citizen.vasse", false],
  ] as const) {
    const side = buildSide()
    onIncoming(side, contentId)
    const attack = side.context.registry.get(contentId).attack
    assert.ok(attack !== undefined)
    assert.equal(attack.kind === "melee", melee, `${contentId}: a ${attack.kind} attack`)
    const card = panelLines(side, compose(side)).join("\n")
    const range = melee ? "melee" : String(attack.range)
    assert.match(card, new RegExp(`^ATTACK +${attack.damage}\\nRANGE +${range}$`, "m"), contentId)
  }
})

test("the panel says what is under the cursor as it moves: the build menu on open ground, the Nexus and its numbers, a planned building and its cost", () => {
  const side = buildSide()
  assert.match(panelLines(side, compose(side))[0] ?? "", /^BUILD/)
  side.build.run([{ kind: "move-cursor", dx: 0, dy: -2 }]) // onto the Nexus
  const nexus = screenText(side)
  assert.match(nexus, /Citizen Nexus/)
  assert.match(nexus, /HEALTH {2,}400/)
  assert.match(nexus, /SIZE {2,}3x2/)

  const planned = buildSide()
  keys(planned, ARM(1))
  planned.build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  const barracks = planned.build.state.planned[0]
  assert.ok(barracks !== undefined, "nothing was planned")
  moveTo(planned, barracks.anchor) // placing moves the cursor on; back onto what was planned
  const text = screenText(planned)
  assert.match(text, /Barracks/)
  assert.match(text, /COST {2,}40/)
  assert.match(text, /Trains troopers/)
  planned.build.run([{ kind: "move-cursor", dx: 0, dy: 4 }])
  assert.match(panelLines(planned, compose(planned))[0] ?? "", /^BUILD/)
})

test("a building's build range is one number: now for one standing, for next round for one being placed or planned, none for one cut off", () => {
  // Only what stands gives build range; a building planned this round gives its own once it stands. The number is
  // the "Build range" Experiment's value, said as any range is, whatever the value is.
  const range = (side: Side) => currentCard(side.context, side.build.state)?.stats.find((stat) => stat.label === "BUILD RANGE")
  const side = buildSide()
  const radius = setting(side.build.state, "buildRange")
  keys(side, ARM(3))
  assert.deepEqual(range(side), { label: "BUILD RANGE", value: `${radius} (next round)` }, "the card of a building being placed")
  assert.match(panelLines(side, compose(side)).join("\n"), new RegExp(`^BUILD RANGE +${radius} \\(next round\\)$`, "m"), "the words do not fit the panel")
  keys(side, ENTER)
  moveTo(side, OPEN_GROUND)
  assert.equal(currentCard(side.context, side.build.state)?.title, "Turret")
  assert.deepEqual(range(side), { label: "BUILD RANGE", value: `${radius} (next round)` }, "the card of a planned building")
  moveTo(side, { x: 26, y: 10 })
  assert.deepEqual(range(side), { label: "BUILD RANGE", value: String(radius) }, "the card of the standing Barracks")
  assert.match(panelLines(side, compose(side)).join("\n"), new RegExp(`^BUILD RANGE +${radius}$`, "m"), "the standing Barracks's build range is not on its row")
  // A Barracks standing beyond the range of every building linked to the Nexus is cut off, and gives none, at
  // every build range offered.
  const far = { x: 34, y: 18 }
  const apart = buildSide({
    context: testBase(undefined, { standing: [...STARTER_STANDING, { contentId: "building.citizen.barracks", anchor: far }] }),
  })
  moveTo(apart, far)
  const cutOff = (): void =>
    assert.deepEqual(range(apart), { label: "BUILD RANGE", value: "cut off" }, `at a build range of ${setting(apart.build.state, "buildRange")}`)
  cutOff()
  for (const step of [1, -1, -1] as const) {
    apart.build.dispatch({ kind: "experiment-adjust", field: "buildRange", step })
    cutOff()
  }
})

/** Every card the Build Phase can show: each building being placed, and the cursor over open ground, rock, a deposit,
 *  the Nexus, a standing building and a planned one, and the units the round brings — Vasse's the tallest card of all,
 *  her skill above her numbers. */
const EVERY_CARD: readonly (readonly [string, (side: Side) => void])[] = [
  ...STARTER_BUILD_MENU.map((item, index) => [`placing the ${item.label}`, (side: Side) => keys(side, ARM(index + 1))] as const),
  ...(
    [
      ["rock", { x: 8, y: 10 }],
      ["a deposit", { x: 14, y: 12 }],
      ["the Nexus", { x: 18, y: 10 }],
      ["the standing Barracks", { x: 26, y: 10 }],
    ] as const
  ).map(([name, tile]) => [`over ${name}`, (side: Side) => moveTo(side, tile)] as const),
  ["over a planned Turret", (side: Side) => {
    keys(side, ARM(3), ENTER)
    moveTo(side, OPEN_GROUND)
  }],
  ...["unit.citizen.vasse", "unit.citizen.trooper", "unit.citizen.marksman", "unit.ravel.slinger", "unit.ravel.runner"].map(
    (contentId) => [`exploring the incoming ${contentId}`, (side: Side) => onIncoming(side, contentId)] as const,
  ),
]

test("every card is a title, a subtitle, a description and its numbers — and says nothing about planned, standing or to build", () => {
  // The owner: "no need to show the 'planned' or 'to build' state. That is obvious from the rest of
  // the UI ... So the cards have title, subtitle, description, stats."
  const kinds = new Set<string>()
  for (const [name, open] of EVERY_CARD) {
    const side = buildSide()
    open(side)
    const card = currentCard(side.context, side.build.state)
    assert.ok(card !== null, `${name}: no card`)
    kinds.add(card.icon.kind === "terrain" ? card.icon.terrainId : card.icon.contentId)
    assert.ok(card.title !== "" && card.subtitle !== "" && card.description !== "", `${name}: a part of the card is missing`)
    assert.ok(card.stats.length > 0, `${name}: no numbers`)
    const text = panelLines(side, compose(side)).join("\n")
    assert.doesNotMatch(text, /\b(planned|standing|to build)\b/i, `${name}: the card still says where the building stands`)
  }
  // Every kind of thing the cursor can land on in the Build Phase has a card of its own.
  // Open ground's panel is the build menu (tests/build-list.test.ts), not a card.
  for (const kind of ["terrain.rock", "terrain.deposit", "building.citizen.nexus", ...STARTER_BUILD_MENU.map((item) => item.contentId)]) {
    assert.ok(kinds.has(kind), `no card was drawn for ${kind}`)
  }
})

test("every card fits the panel whole — its subtitle on one line beside the icon, its description never cut, every number and quick action on the panel — at 80x24 and 104x32, in ASCII and Unicode", () => {
  for (const terminal of [MINIMUM, MAXIMUM]) {
    for (const pack of ["ascii", "unicode"] as const) {
      for (const [name, open] of EVERY_CARD) {
        const where = `${name}, ${terminal.columns}x${terminal.rows}, ${pack}`
        const side = buildSide({ terminal })
        open(side)
        // The build menu holding the keyboard shows the list, not a card.
        if (showsBuildList(side.build.state)) continue
        const card = currentCard(side.context, side.build.state)
        assert.ok(card !== null, `${where}: no card`)
        // Bare ground is the panel's default view: the phase and the round, `[enter] Build`, then the ground's card.
        const ground = card.icon.kind === "terrain" && side.build.state.armed === null
        const all = panelLines(side, compose(side, { glyphPack: pack }))
        const lines = ground ? all.slice(4) : all
        assert.equal(lines[1]?.trim().endsWith(card.subtitle), true, `${where}: the subtitle is not on one line under the title`)
        // The description, read back off the panel, is all there, word for word.
        // Under the icon: two rows (title and subtitle), or a Commander's portrait, three.
        const portrait = card.icon.kind === "entity" && side.context.registry.get(card.icon.contentId).commander === true ? (portraitOf(card.icon.contentId) ?? []) : []
        const body = lines.slice(Math.max(2, portrait.length)).map((line) => line.trim()).filter((line) => line !== "")
        assert.ok(body.join(" ").startsWith(card.description), `${where}: the description is cut`)
        // Every number, its label and its value on one row.
        for (const stat of card.stats) {
          assert.ok(
            body.some((line) => line.startsWith(stat.label) && line.endsWith(stat.value)),
            `${where}: ${stat.label} is missing`,
          )
        }
        // Every quick action, its key and its label, on the panel's rows: none cut off at the bottom.
        if (ground && (card.actions ?? []).length > 0) assert.equal(all[2]?.trim(), "[enter] Build", `${where}: [enter] Build is missing`)
        for (const action of ground ? [] : (card.actions ?? [])) {
          assert.ok(body.some((line) => line.startsWith(`[${action.hotkey}] ${action.label}`)), `${where}: [${action.hotkey}] ${action.label} is missing`)
        }
      }
    }
  }
})

test("a card speaks for itself: arming says nothing in the notice, and going back says it was cancelled", () => {
  const side = buildSide()
  keys(side, ARM(1))
  assert.equal(side.build.state.status.text, "")
  keys(side, ESC)
  assert.equal(side.build.state.status.text, "Cancelled.")
})

// --- The card reveal -------------------------------------------------------------------------------------

test("arming reveals the card: its words typed in reading order, more as it goes, and at its end the still frame", () => {
  const side = buildSide()
  keys(side, ARM(1)) // the Barracks, whose placement frames are authored
  const still = compose(side, {}, "truecolor")
  const typed = (progress: number): number => panelLines(side, compose(side, { cardReveal: reveal(progress) }, "truecolor")).join("").replace(/\s+/gu, "").length
  assert.ok(typed(0.05) < typed(0.5), "nothing more was typed halfway")
  assert.ok(typed(0.5) < panelLines(side, still).join("").replace(/\s+/gu, "").length, "the card was whole halfway")
  // The icon goes up: early on it is not yet the finished building.
  const icon = (lines: readonly string[]): string => lines.slice(0, 2).join("|")
  assert.notEqual(icon(panelLines(side, compose(side, { cardReveal: reveal(0.05) }, "truecolor"))), icon(panelLines(side, still)), "the icon is already finished")
  assert.deepEqual(compose(side, { cardReveal: reveal(1) }, "truecolor"), still)
})

test("the live loop plays the reveal from the frame a building is armed, keeps the timer running, and stops at its end; going back is instant, and arming again plays it again", () => {
  const length = TUNING.cardRevealMs
  const side = buildSide()
  const animation = new BuildAnimation()
  assert.equal(animation.frame(side.build.state, 0).cardReveal, undefined, "a reveal on the first frame")
  keys(side, ARM(1))
  const first = animation.frame(side.build.state, 1000)
  assert.deepEqual(first.cardReveal, reveal(0))
  assert.ok((first.busyUntil ?? 0) >= 1000 + length)
  assert.deepEqual(animation.frame(side.build.state, 1000 + length / 2).cardReveal, reveal(0.5))
  assert.deepEqual(livePresentation(animation.frame(side.build.state, 1000 + length / 2)).cardReveal, reveal(0.5))
  assert.equal(animation.frame(side.build.state, 1000 + length).cardReveal, undefined)
  // The ghost moving, a popup over it and gone: the same card, nothing replays.
  side.build.dispatch({ kind: "move-cursor", dx: 1, dy: 0 })
  assert.equal(animation.frame(side.build.state, 1500).cardReveal, undefined)
  keys(side, "n")
  assert.equal(animation.frame(side.build.state, 1600).cardReveal, undefined)
  keys(side, ESC)
  assert.equal(side.build.state.armed, 0)
  assert.equal(animation.frame(side.build.state, 1700).cardReveal, undefined)
  // Going back to the card under the cursor is instant; arming again plays it again.
  keys(side, ESC)
  assert.equal(animation.frame(side.build.state, 2000).cardReveal, undefined)
  keys(side, ARM(2))
  assert.deepEqual(animation.frame(side.build.state, 3000).cardReveal, reveal(0))
})

test("no reveal under reduced motion, or with a length of 0", () => {
  const reduced = buildSide()
  const animation = new BuildAnimation()
  animation.frame(reduced.build.state, 0, { reducedMotion: true })
  keys(reduced, ARM(1))
  assert.equal(animation.frame(reduced.build.state, 1000, { reducedMotion: true }).cardReveal, undefined)

  const off = buildSide()
  const quiet = new BuildAnimation({ ...TUNING, cardRevealMs: 0 })
  quiet.frame(off.build.state, 0)
  keys(off, ARM(1))
  assert.equal(quiet.frame(off.build.state, 1000).cardReveal, undefined)
})
