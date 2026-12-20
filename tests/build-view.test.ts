import type { BuildContext } from "../src/build/state.ts"
// The Build Phase's frame, at both ends of the supported terminal size range. What is being
// checked is what docs/system-design/battlefield.md requires *in place of a minimap* — the weight of the map's sides
// where there is more map — plus the placement preview, which is the only thing on screen that says
// whether Enter will work before it is pressed, and the notice over the map's corner.

import { test } from "node:test"
import assert from "node:assert/strict"
import { buildLayout, cellForTile } from "../src/build/layout.ts"
import { BuildSession } from "../src/view/build-session.ts"
import type { BuildSessionOptions } from "../src/view/build-session.ts"
import { STARTER_ALLOTMENT, STARTER_BUILD_MENU, testBase } from "./starter-fixture.ts"
import { remaining } from "../src/build/state.ts"
import { popupSpec } from "../src/build/popup.ts"
import type { KeyboardContext } from "../src/build/keyboard.ts"
import { wrapWords } from "../src/view/draw.ts"
import { composeBuildFrame } from "../src/view/build.ts"
import { cellAt, frameToText, offendingGlyph } from "../src/view/frame.ts"
import { COLOR_DEPTHS } from "../src/view/roles.ts"
import type { MapTerrain, TerrainId } from "../src/engine/geometry/types.ts"
import { buildKeyboardCommand } from "../src/build/keyboard.ts"
import { MAXIMUM, MINIMUM, RIGHT, WIDE, noticeText } from "./build-helpers.ts"

/**
 * Every test here is about rendering — not about the Nexus Pulse that stands in front of
 * everything else. Every `BuildSession` starts past that draft already, on the first placeholder
 * option, so the screens under test look exactly as they did before the draft existed.
 */
/** A picked power that adds nothing to the budget, so every test that is not about the Nexus
 *  draft itself sees exactly the allotment its own numbers already assume. */
const NEUTRAL_NEXUS_DRAFT = [
  { hotkey: "1", name: "Test Pick", description: "No effect.", bonusAllotment: 0, card: { id: "test-pick", name: "Test Pick", description: "No effect.", effect: { credits: 0 }, rarity: "common", role: "economy" } },
] as const

/** Every caller passes a context whose `nexusDraft` is already `NEUTRAL_NEXUS_DRAFT` — this only
 *  picks it, so the same context object a caller renders with is the one the pick was made against. */
function readyBuildSession(options: BuildSessionOptions): BuildSession {
  const build = new BuildSession(options)
  build.dispatch({ kind: "pick-nexus", index: 0 })
  return build
}

/** `testBase()`, with the neutral draft baked in from the start so every place that builds a
 *  session from it and every place that renders from it agree on what was picked. */
function neutralContext(): ReturnType<typeof testBase> {
  return { ...testBase(), nexusDraft: NEUTRAL_NEXUS_DRAFT }
}


function screenAt(
  terminal: { columns: number; rows: number },
  drive: (build: BuildSession, layout: ReturnType<typeof buildLayout>) => void = () => {},
) {
  const context: BuildContext = neutralContext()
  const layout = buildLayout(terminal, context.terrain)
  const build = readyBuildSession({ context, cursor: { x: 18, y: 13 }, viewport: layout.viewport })
  drive(build, layout)
  const frame = composeBuildFrame({ context, state: build.state, layout }, "monochrome")
  return { context, layout, build, frame, text: frameToText(frame) }
}

/** The screen a session already driven draws now, as `screenAt` returns it. */
function screenOf(context: BuildContext, build: BuildSession, layout: ReturnType<typeof buildLayout>): ReturnType<typeof screenAt> {
  const frame = composeBuildFrame({ context, state: build.state, layout }, "monochrome")
  return { context, layout, build, frame, text: frameToText(frame) }
}

/** What the notice says on `screen`, checked to be drawn there whole: each of its wrapped lines on the frame. */
/** Where the notice's first letter is drawn: over the map's bottom-left corner, or beside the cursor. */
function noticeStart(screen: ReturnType<typeof screenAt>): Readonly<{ x: number; y: number }> {
  const first = wrapWords(noticeText(screen), Math.min(40, screen.layout.viewport.width - 2))[0] ?? ""
  const rows = screen.text.split("\n")
  const y = rows.findIndex((row) => row.includes(first))
  assert.ok(first !== "" && y >= 0, "no notice drawn")
  return { x: (rows[y] as string).indexOf(first), y }
}

function noticeOf(screen: ReturnType<typeof screenAt>): string {
  const notice = noticeText(screen)
  const width = Math.min(40, screen.layout.viewport.width - 2)
  for (const line of wrapWords(notice, width)) assert.ok(screen.text.includes(line), `the notice's "${line}" is not drawn`)
  return notice
}

test("the frame is exactly the terminal's size, at the minimum and at the maximum", () => {
  assert.equal(screenAt(MINIMUM).frame.width, 80)
  assert.equal(screenAt(MINIMUM).frame.height, 24)
  assert.equal(screenAt(MAXIMUM).frame.width, 104)
  assert.equal(screenAt(MAXIMUM).frame.height, 32)
  // 1 border + 48 tiles + 1 border + 30 panel = 80: the floor. The panel's divider is the battlefield's west side, so the
  // panel takes 29 of those columns and the battlefield 49, a column a tile. A wider terminal is a tile a column more, up
  // to the widest view: at 128 columns, 72 tiles fill 103 of them, centred.
  assert.equal(screenAt(MINIMUM).layout.viewport.width, 49)
  assert.equal(screenAt(MINIMUM).layout.composition.width, 80)
  const wide = screenAt(WIDE)
  assert.equal(wide.layout.viewport.width, 72)
  assert.equal(wide.layout.composition.width, 2 + 29 + 72)
  assert.equal(wide.frame.width, 128)
})

test("a terminal larger than the maximum viewport spends the difference on centring", () => {
  // 200 columns have room for 169 tiles; the viewport still stops at 72, and the 97 columns left over become
  // margin on both sides rather than more map or wider tiles.
  const huge = screenAt({ columns: 200, rows: 44 })
  assert.deepEqual(huge.layout.viewport, { width: 72, height: 24 })
  assert.equal(huge.layout.composition.width, 2 + 29 + 72)
  assert.ok(huge.layout.offset.column > 0 && huge.layout.offset.row > 0, "the composition is centred")
  assert.equal(huge.frame.width, 200)
})

/** Whether the frame cell at this position is drawn as the game's "soft" (dim, more-battlefield-this-way)
 *  line rather than a plain or heavy one — checked against the frame's own style, not the glyph
 *  alone, since the soft line is the frame's own `-`/`|` and dimness is the actual signal. */
function isSoftEdge(frame: ReturnType<typeof composeBuildFrame>, x: number, y: number): boolean {
  return cellAt(frame, x, y).style.dim === true
}

test("the map is a closed rectangle: a line directly above, below, and beside it", () => {
  // The owner could not tell where the battlefield ended (2026-09-26): two blank header rows sat between its
  // top edge and the nearest line, and the footer sat against its bottom edge with no line at all.
  // Every side of the map is now a frame line touching the battlefield's own first or last row/column.
  for (const glyphPack of ["ascii", "unicode"] as const) {
    const context = neutralContext()
    const layout = buildLayout(MINIMUM, context.terrain)
    const build = readyBuildSession({ context, cursor: { x: 18, y: 13 }, viewport: layout.viewport })
    const frame = composeBuildFrame({ context, state: build.state, layout, glyphPack }, "monochrome")
    const { mapBox, origin, viewport } = layout
    assert.equal(mapBox.top, origin.row - 1, "the top rule sits directly on the battlefield's first row")
    assert.equal(mapBox.bottom, origin.row + viewport.height, "the bottom rule directly under its last")
    assert.equal(mapBox.bottom, layout.offset.row + layout.composition.height - 1, "the bottom rule is the frame's own border")
    // A solid (reverse-video) cell is a line too — the heavy edge where the map ends.
    const blank = (x: number, y: number): boolean =>
      cellAt(frame, x, y).glyph === " " && cellAt(frame, x, y).style.inverse !== true
    for (let x = mapBox.left + 1; x < mapBox.right; x += 1) {
      assert.ok(!blank(x, mapBox.top), `${glyphPack}: a gap in the top rule at column ${x}`)
      assert.ok(!blank(x, mapBox.bottom), `${glyphPack}: a gap in the bottom rule at column ${x}`)
    }
    for (let y = mapBox.top + 1; y < mapBox.bottom; y += 1) {
      assert.ok(!blank(mapBox.left, y), `${glyphPack}: a gap in the left side at row ${y}`)
      assert.ok(!blank(mapBox.right, y), `${glyphPack}: a gap in the right side at row ${y}`)
    }
    // The rules meet the frame and the divider in a real junction, not a line running past them. The
    // divider starts at the top rule rather than crossing it (the top bar runs the whole
    // width), so its top end is a tee, not a crossing.
    // Here the view touches the map's west and north edges, so those sides are the map's edge, in its own style (the
    // starter map's fence) and the quiet edge colour; the east corners are real junctions: the fence meeting the frame's
    // side in a tee, and the bottom rule — the frame's own border since the bottom row went — in the frame's corner.
    const junctions = glyphPack === "ascii" ? ["+", "+"] : ["┥", "┘"]
    assert.equal(cellAt(frame, mapBox.right, mapBox.top).glyph, junctions[0])
    assert.equal(cellAt(frame, mapBox.right, mapBox.bottom).glyph, junctions[1])
    assert.equal(cellAt(frame, mapBox.left, mapBox.top).style.fgRole, "chrome.edge")
    assert.notEqual(cellAt(frame, mapBox.left, mapBox.top).style.dim, true)
  }
})

test("the battlefield's sides: a side goes soft where there is more map, and heavy where there is not", () => {
  // Hard against the battlefield's north-west corner: nothing north of here, nothing west of here.
  const corner = screenAt(MINIMUM, (build) => {
    build.run([{ kind: "move-cursor", dx: -999, dy: -999 }])
  })
  const { mapBox } = corner.layout
  const midMapColumn = corner.layout.origin.column + 5
  const midMapRow = corner.layout.origin.row + 5
  assert.equal(
    isSoftEdge(corner.frame, midMapColumn, mapBox.top),
    false,
    "nothing north of the battlefield's own top edge",
  )
  assert.equal(
    isSoftEdge(corner.frame, mapBox.left, midMapRow),
    false,
    "nothing west of the battlefield's own left edge",
  )
  // The map's west edge is drawn on the menu's divider, which is the battlefield's west side (owner,
  // 2026-09-29): in the map's own edge style and the quiet edge colour, never soft.
  assert.equal(mapBox.left, corner.layout.dividerColumn, "the divider is the battlefield's west side")
  assert.equal(cellAt(corner.frame, mapBox.left, midMapRow).style.fgRole, "chrome.edge", "the west edge is the map's edge")
  assert.ok(isSoftEdge(corner.frame, midMapColumn, mapBox.bottom), "more map to the south")
  assert.ok(isSoftEdge(corner.frame, mapBox.right, midMapRow), "more map to the east")

  // Walk into the middle and every side has more map beyond it.
  const middle = screenAt(MINIMUM, (build) => {
    build.run([{ kind: "move-cursor", dx: 30, dy: 12 }])
  })
  const box = middle.layout.mapBox
  const midColumn = middle.layout.origin.column + 5
  const midRow = middle.layout.origin.row + 5
  assert.ok(isSoftEdge(middle.frame, midColumn, box.top), "north, from the middle")
  assert.ok(isSoftEdge(middle.frame, midColumn, box.bottom), "south, from the middle")
  // West, the light side is the divider itself, which is the battlefield's west side.
  assert.equal(box.left, middle.layout.dividerColumn)
  assert.ok(isSoftEdge(middle.frame, middle.layout.dividerColumn, midRow), "west, from the middle")
  assert.ok(isSoftEdge(middle.frame, box.right, midRow), "east, from the middle")
  // Soft is the frame's own line, drawn dim — not the ground lattice's dot, which is what made the
  // earlier dotted edge read as "arbitrary" beside a field of the same dots.
  assert.equal(cellAt(middle.frame, midColumn, box.top).glyph, "-")
  assert.equal(cellAt(middle.frame, middle.layout.dividerColumn, midRow).glyph, "|")

  // The outer border and the rules where they cross the info panel never scroll, so they stay plain
  // regardless.
  assert.equal(isSoftEdge(middle.frame, box.right + 3, box.top), false, "the rule over the panel")
  assert.equal(isSoftEdge(middle.frame, midColumn, middle.layout.offset.row), false, "the outer top border")
})

test("no bottom row: the map runs down to the frame's border, and the largest view shows more map than the floor's", () => {
  // The owner, 2026-12-04: "Remove the status bar at the bottom." The weight of the map rectangle's sides is the signal
  // that there is more map (the battlefield's-sides tests above and below); the notice and the card say the rest.
  for (const terminal of [MINIMUM, MAXIMUM]) {
    const { layout } = screenAt(terminal)
    assert.equal(layout.mapBox.bottom, layout.offset.row + layout.composition.height - 1, "a row between the map and the frame's border")
  }
  // The maximum viewport genuinely shows more map than the minimum: 72 tiles across, not 49.
  assert.equal(screenAt(MAXIMUM).layout.viewport.width, 72)
  assert.equal(screenAt(MINIMUM).layout.viewport.width, 49)
})

test("the battlefield drawn is the battlefield under the camera, not the battlefield's north-west corner", () => {
  const scrolled = screenAt(MINIMUM, (build) => {
    build.run([{ kind: "move-cursor", dx: 50, dy: 20 }])
  })
  const { layout, build, context } = scrolled
  // A south-east rock block, three-quarters of the way across a battlefield whose north-west corner is the
  // only part that was ever on screen before. It should be drawn exactly where the camera puts it —
  // which is the whole claim made here about scrolling.
  const tile = { x: 66, y: 31 }
  assert.equal(context.terrain.tiles[tile.y * context.terrain.width + tile.x], "terrain.rock")
  const cell = cellForTile(layout, build.state.camera, tile)
  assert.equal(cellAt(scrolled.frame, cell.x, cell.y).glyph, "#")
})

test("the placement preview says whether Enter will work, by shape rather than by colour", () => {
  const legal = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8, dy: 0 }])
  })
  const legalCell = cellForTile(legal.layout, legal.build.state.camera, { x: 26, y: 13 })
  assert.notEqual(cellAt(legal.frame, legalCell.x, legalCell.y).glyph, "x")

  const illegal = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    // Onto the north-west wall: rock at 8,5 through 21,5.
    build.run([{ kind: "move-cursor", dx: 8 - 18, dy: 5 - 13 }])
  })
  const illegalCell = cellForTile(illegal.layout, illegal.build.state.camera, { x: 8, y: 5 })
  assert.equal(
    cellAt(illegal.frame, illegalCell.x, illegalCell.y).glyph,
    "x",
    "an illegal footprint reads as illegal in monochrome, where colour says nothing",
  )
})

test("the cursor keeps whatever glyph is beneath it", () => {
  const onNexus = screenAt(MINIMUM, (build) => {
    // The standing Nexus occupies 17,10 through 19,11.
    build.run([{ kind: "move-cursor", dx: 0, dy: -3 }])
  })
  const cell = cellForTile(onNexus.layout, onNexus.build.state.camera, { x: 18, y: 10 })
  const drawn = cellAt(onNexus.frame, cell.x, cell.y)
  assert.equal(drawn.style.inverse, true, "the cursor is there")
  assert.notEqual(drawn.glyph, " ", "and the Nexus is still visible under it")
})

test("a planned building is drawn at full strength, like one already standing", () => {
  // Owner, 2026-09-27: "not sure why they are greyed out, it will look better if they are fully
  // built." Undo and remove are what keep build actions revisable, not the grey.
  const planned = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  })
  const cell = cellForTile(planned.layout, planned.build.state.camera, { x: 26, y: 13 })
  assert.notEqual(cellAt(planned.frame, cell.x, cell.y).style.dim, true, "build actions are not dimmed")
  assert.equal(cellAt(planned.frame, cell.x, cell.y).style.bold, true)
})

test("right after a placement the tile reads as built, and the notice says so with the budget", () => {
  // The bug an owner playtest found (2026-09-26): still armed and the cursor still on the tile just
  // placed, the ghost preview used to recompute legality fresh, find the build actions' own last entry "in
  // the way", and paint an illegal block over a building that had just been correctly built - and
  // the info panel independently made the identical mistake with its own refusal block.
  const justPlaced = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  })
  assert.doesNotMatch(justPlaced.text, /Cannot build here/i, "nothing refuses the tile it just built on")
  const cell = cellForTile(justPlaced.layout, justPlaced.build.state.camera, { x: 26, y: 13 })
  assert.notEqual(cellAt(justPlaced.frame, cell.x, cell.y).glyph, "x", "no illegal block over the built building")
  // Owner, 2026-09-27: "hatch placed (credits: 30) - [u] undo" — what is left, and the way back.
  assert.equal(noticeOf(justPlaced), "Barracks placed (credits: 60) - [u] undo", "the notice reports the success")
  assert.equal(justPlaced.build.state.armed, null)
})

test("undoing the placement just made lets the same tile be built on again at once", () => {
  // The just-placed tile absorbs a repeated Enter — but only while it is still what was just placed.
  // Undo or remove it and that stops being true; a stale suppression would swallow the next Enter
  // silently, on a tile that is now empty.
  for (const revise of ["undo", "remove"] as const) {
    const context = neutralContext()
    const layout = buildLayout(MINIMUM, context.terrain)
    const build = readyBuildSession({ context, cursor: { x: 18, y: 13 }, viewport: layout.viewport })
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
    if (revise === "undo") build.run([{ kind: "undo" }])
    else {
      // Placing moved the cursor on: back onto what was placed, and removed there.
      build.run([{ kind: "move-cursor", dx: 26 - build.state.cursor.x, dy: 13 - build.state.cursor.y }, { kind: "remove" }])
    }
    assert.equal(build.state.planned.length, 0, `${revise} did not take the placement back`)
    build.dispatch({ kind: "arm", index: 0 }) // placing disarmed; arm again
    const cell = cellForTile(layout, build.state.camera, build.state.cursor)
    const frame = composeBuildFrame({ context, state: build.state, layout }, "monochrome")
    assert.notEqual(cellAt(frame, cell.x, cell.y).glyph, " ", `after ${revise} the ghost is back`)
    build.dispatch({ kind: "place" })
    assert.equal(build.state.planned.length, 1, `after ${revise}, Enter on the same tile places again`)
  }
})

test("every colour depth puts identical glyphs on screen", () => {
  const context = neutralContext()
  const layout = buildLayout(MINIMUM, context.terrain)
  const build = readyBuildSession({ context, cursor: { x: 30, y: 20 }, viewport: layout.viewport })
  build.dispatch({ kind: "arm", index: 0 })
  const texts = COLOR_DEPTHS.map((colors) =>
    frameToText(composeBuildFrame({ context, state: build.state, layout }, colors)),
  )
  for (const text of texts) assert.equal(text, texts[0])
})

test("every glyph on the frame is one cell wide, at both sizes and in both packs", () => {
  for (const terminal of [MINIMUM, MAXIMUM, WIDE]) {
    for (const glyphPack of ["ascii", "unicode"] as const) {
      const context = neutralContext()
      const layout = buildLayout(terminal, context.terrain)
      const build = readyBuildSession({ context, cursor: { x: 40, y: 20 }, viewport: layout.viewport })
      build.dispatch({ kind: "arm", index: 1 })
      const frame = composeBuildFrame({ context, state: build.state, layout, glyphPack }, "truecolor")
      assert.equal(
        offendingGlyph(frame),
        null,
        `${terminal.columns}x${terminal.rows} in ${glyphPack}`,
      )
    }
  }
})

test("the panel says what a building does only in the build menu or while one is armed", () => {
  // "Simple and direct" (Mario, accepting the first build screen): the build menu lists each building with its short
  // line once Enter opens it (the owner, 2026-12-19: "when navigating the ground, we should not show all the
  // buildings"); at rest the panel is the card of what is under the cursor.
  const idle = screenAt(MINIMUM)
  assert.doesNotMatch(idle.text, /Spawns swarmers|Trains troopers/)
  assert.doesNotMatch(idle.text, /Cannot build here/i)
  // Only the highlighted building says its short line (the owner, 2026-12-19: "when you hover them before selecting,
  // you can read the subtitle").
  const menu = neutralContext().buildMenu
  const listed = screenAt(MINIMUM, (build) => build.run([{ kind: "open-build" }]))
  const said = (text: string): string[] => [/Spawns swarmers/, /Trains troopers/].filter((line) => line.test(text)).map(String)
  assert.equal(said(listed.text).length, 1, "the first building's line, and only it")
  const next = screenAt(MINIMUM, (build) => build.run([{ kind: "open-build", row: 1 }]))
  assert.equal(said(next.text).length, 1)
  assert.notDeepEqual(said(next.text), said(listed.text), `the line follows the highlight (${menu.length} buildings)`)
  const onNexus = screenAt(MINIMUM, (build) => build.run([{ kind: "move-cursor", dx: 0, dy: -2 }]))
  assert.doesNotMatch(onNexus.text, /Spawns swarmers/)
  assert.doesNotMatch(onNexus.text, /Trains troopers/)
  // But the credits are always there, on the top bar.
  assert.match(idle.text.split("\n")[1] as string, /\* 100/)
})

test("the notice says why a placement would be refused, and which tile it means", () => {
  // Moved off the info panel, where the owner never looked for it (2026-09-26), to the bottom row, and with map-first
  // to the notice over the map's corner (2026-12-04). The card keeps what the armed building does, and nothing else.
  const onRock = screenAt(MINIMUM, (build, layout) => {
    // At a build range of 4 the Nexus's own range reaches the row under the north-west wall's rock.
    build.dispatch({ kind: "experiment-adjust", field: "buildRange", step: 1 })
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 19 - build.state.cursor.x, dy: 5 - build.state.cursor.y }])
  })
  assert.equal(noticeOf(onRock), "Cannot build here: rock in the way at 18,5.")
  assert.doesNotMatch(onRock.text, /CANNOT BUILD HERE/, "not shouted, and not on the panel as well")
  assert.match(onRock.text, /Trains troopers/, "the panel still says what the armed building does")

  const onNexus = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 0, dy: -3 }])
  })
  assert.match(noticeOf(onNexus), /^Cannot build here: the Citizen Nexus is here at \d+,\d+\.$/)

  // Beyond the build range, the first of the ghost's tiles outside it.
  const beyond = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8 - 18, dy: 5 - 13 }])
  })
  assert.equal(noticeOf(beyond), "Cannot build here: outside your build range at 7,5.")

  // And it is gone the moment the placement is legal again, rather than lingering.
  const fine = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8, dy: 0 }])
  })
  assert.doesNotMatch(fine.text, /Cannot build here/i)
})

test("looking at an illegal tile reads quietly, trying to build there reads in red", () => {
  // The owner found the all-red illegal ghost too intense: "we should try grey instead, and if the
  // user tries to click, then flash the cursor so the UI shows that the action has been received
  // but it can't be done in there." Grey while looking; red — in the notice — once tried.
  const looking = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8 - 18, dy: 5 - 13 }])
  })
  // A tile of the ghost's footprint beside the cursor's own, which the cursor highlight would restyle.
  const ghost = cellForTile(looking.layout, looking.build.state.camera, { x: 7, y: 5 })
  const ghostCell = cellAt(looking.frame, ghost.x, ghost.y)
  assert.equal(ghostCell.glyph, "x", "shape still carries it, for monochrome")
  assert.equal(ghostCell.style.fgRole, "chrome.muted", "the illegal ghost is grey, not red")
  assert.notEqual(ghostCell.style.bold, true)
  // The notice's first letter, wherever it is drawn.
  const at = noticeStart(looking)
  const quiet = cellAt(looking.frame, at.x, at.y).style
  assert.equal(quiet.fgRole, "chrome.value", "a refusal nobody has tried yet is not an alarm")

  const tried = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8 - 18, dy: 5 - 13 }, { kind: "place" }])
  })
  assert.equal(noticeOf(tried), "Cannot build here: outside your build range at 7,5.", "the same sentence")
  const triedAt = noticeStart(tried)
  const loud = cellAt(tried.frame, triedAt.x, triedAt.y).style
  assert.equal(loud.fgRole, "notice.gate", "an attempt that was refused is")
  assert.equal(loud.bold, true)
  assert.equal(tried.build.state.planned.length, 0)
})

test("while the rally point is placed, the notice says its two actions, whatever the ghost would say", () => {
  // A refusal is about what Enter would do right now; with the rally point being placed, Enter places it, so the
  // ghost and its refusal both step aside. Start does not go there over an armed building at all: `s` is
  // refused, and the notice says so rather than what the ghost on rock would say — a command's
  // answer comes first. Cancelled, Start makes the cursor the rally point.
  const armed = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8 - 18, dy: 5 - 13 }, { kind: "open-battle-round" }])
  })
  assert.equal(armed.build.state.popup, null)
  assert.match(noticeOf(armed), /^Place the Barracks or cancel it first: \[enter\] or \[esc\]\.$/)
  const asking = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8 - 18, dy: 5 - 13 }, { kind: "cancel" }, { kind: "open-battle-round" }])
  })
  assert.equal(noticeOf(asking), "[arrows] Set Rally Point. [enter] Start battle.")
  const ghost = cellForTile(asking.layout, asking.build.state.camera, { x: 8, y: 5 })
  assert.notEqual(cellAt(asking.frame, ghost.x, ghost.y).glyph, "x", "no ghost behind the rally point")
})

test("the budget on screen is the budget the reducer is enforcing", () => {
  const context = neutralContext()
  const layout = buildLayout(MINIMUM, context.terrain)
  const build = readyBuildSession({ context, cursor: { x: 18, y: 13 }, viewport: layout.viewport })
  const show = (): string => frameToText(composeBuildFrame({ context, state: build.state, layout }, "monochrome"))
  const topBar = (): string => show().split("\n")[1] as string
  assert.match(topBar(), new RegExp(`\\* ${STARTER_ALLOTMENT} `))
  build.dispatch({ kind: "arm", index: 0 })
  build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  assert.match(topBar(), new RegExp(`\\* ${remaining(context, build.state)} `))
  build.dispatch({ kind: "arm", index: 0 }) // placing disarms; arming again goes to the nearest spot in the build range
  build.run([{ kind: "place" }])
  assert.ok(remaining(context, build.state) < STARTER_BUILD_MENU[0]!.cost, "not actually unaffordable")
  // In the build menu a row that can no longer be afforded is drawn quietly (`muted`). Checked on an unhighlighted row:
  // the highlighted one is inverse video.
  build.handleData("b", layout)
  build.run([{ kind: "select-row", row: 0 }])
  build.run([{ kind: "highlight", delta: 1 }])
  const spec = popupSpec(context, build.state)
  const options = (spec?.rows ?? []).flatMap((row) => (row.kind === "option" ? [row] : []))
  assert.deepEqual(options.slice(0, 3).map((option) => [option.label, option.muted === true]), [["Barracks", true], ["Hatchery", true], ["Turret", false]])
  const frame = composeBuildFrame({ context, state: build.state, layout }, "monochrome")
  const rows = frameToText(frame).split("\n")
  const at = (label: string): Readonly<{ x: number; y: number }> => {
    const y = rows.findIndex((row) => row.includes(label))
    assert.ok(y >= 0, `no ${label} row`)
    return { x: (rows[y] as string).indexOf(label), y }
  }
  const barracks = at("Barracks")
  const turret = at("Turret")
  assert.notDeepEqual(cellAt(frame, barracks.x, barracks.y).style, cellAt(frame, turret.x, turret.y).style, "a row the player can no longer afford looks like one they can")
})

test("selecting something unaffordable says so before the player tries it", () => {
  const context = neutralContext()
  const layout = buildLayout(MINIMUM, context.terrain)
  const build = readyBuildSession({ context, cursor: { x: 18, y: 13 }, viewport: layout.viewport })
  build.dispatch({ kind: "arm", index: 0 })
  build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  build.dispatch({ kind: "arm", index: 0 }) // armed again at the nearest spot in the build range, and placed there
  build.run([{ kind: "place" }])
  // Arming the barracks again, now unaffordable wherever the cursor is: refused at the menu, before
  // any tile question, and the row stays unarmed.
  build.dispatch({ kind: "arm", index: 0 })
  assert.equal(build.state.armed, null, "an unaffordable row was armed")
  // Affordability first, before any tile problem — and it is not about a tile, so none is named.
  assert.equal(noticeOf(screenOf(context, build, layout)), "Cannot build here: costs 40, 20 left.")
})

test("the notice never names a key the keyboard adapter does not bind", () => {
  // A retired binding that is still printed is worse than one that never existed. Every key a notice names in
  // brackets, checked against the real adapter in the state it is shown in.
  const named: Readonly<Record<string, string>> = { enter: "\r", esc: "\u001b", arrows: RIGHT }
  const states: readonly ((build: BuildSession, layout: ReturnType<typeof buildLayout>) => void)[] = [
    (build, layout) => {
      build.dispatch({ kind: "arm", index: 0 })
      build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
    },
    (build, layout) => {
      build.dispatch({ kind: "arm", index: 0 })
      build.run([{ kind: "open-battle-round" }])
    },
    (build) => build.run([{ kind: "open-battle-round" }]),
  ]
  for (const drive of states) {
    const shown = screenAt(MINIMUM, drive)
    const text = noticeOf(shown)
    const { state } = shown.build
    const context: KeyboardContext = { itemCount: 3, armed: state.armed !== null, popup: state.popup, popupSpec: popupSpec(shown.context, state) }
    const keys = [...text.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1] as string)
    assert.ok(keys.length > 0, `"${text}" names no key`)
    for (const key of keys) assert.notEqual(buildKeyboardCommand(named[key] ?? key, context), null, `"${text}" names [${key}], which is not bound`)
  }
})

test("no top bar line or quick action is cut off at the 80-column floor", () => {
  // 80x24 is the acceptance target, and the map is only 49 columns of it. Every line below has been truncated mid-word
  // at some point and only a screenshot showed it, so each one is now asserted whole at the narrowest size that must work.
  const { text } = screenAt(MINIMUM)
  const top = text.split("\n")[1] as string
  assert.match(top, /^\| TERMINAL NEXUS +units/, "the top bar says no phase in the Build Phase: the info panel does")
  assert.match(top, /units 5\/12 {2}\* 100 {3}menu \[esc\] \|$/, "the army's supply, the credits and the Esc label, whole")
  // The round on open ground's card, `[b] Build` under it; the Start Battle button, whole and centred.
  assert.match(text, /\| Build Phase, round 1 of 8\. +[|+]/)
  assert.match(text, /\| \[b\] Build +[|+]/)
  assert.match(text, /\| +\[s\] Start Battle +\|/)
})

test("a building that costs more than is left cannot be armed: the notice says why", () => {
  // Since a placement disarms and budgets only fall by placing, an armed building can never become
  // unaffordable while armed; the refusal moved to the moment of arming, and names the cost first.
  const context = neutralContext()
  const layout = buildLayout(MINIMUM, context.terrain)
  const build = readyBuildSession({ context, cursor: { x: 18, y: 13 }, viewport: layout.viewport })
  build.dispatch({ kind: "arm", index: 0 })
  build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
  build.dispatch({ kind: "arm", index: 0 }) // armed again at the nearest spot in the build range, and placed there
  build.run([{ kind: "place" }])
  assert.ok(remaining(context, build.state) < STARTER_BUILD_MENU[0]!.cost, "not actually unaffordable")
  build.dispatch({ kind: "arm", index: 0 })
  assert.equal(build.state.armed, null)
  assert.equal(noticeOf(screenOf(context, build, layout)), "Cannot build here: costs 40, 20 left.")
})

test("on a battlefield short enough to shrink the panel, the card and the notice are drawn whole, over nothing", () => {
  // `isGated` deliberately never gates a battlefield that fits the screen entirely ("a small tutorial battlefield
  // is never gated"), so the viewport can be much shorter and narrower than the starter map's. Found by review, not by
  // use: no battlefield this small is wired up today, and nothing in the layout prevented it.
  const small: MapTerrain = {
    width: 20,
    height: 10,
    tiles: new Array<TerrainId>(200).fill("terrain.plain"),
  }
  const context = { ...neutralContext(), terrain: small, standing: [] }
  const layout = buildLayout(MINIMUM, small)
  const build = readyBuildSession({ context, cursor: { x: 12, y: 7 }, viewport: layout.viewport })
  const screen = screenOf(context, build, layout)
  // The notice, narrower here, keeps whole words on each of its lines.
  assert.equal(noticeOf(screen), "Test Pick picked.")
  build.dispatch({ kind: "arm", index: 0 })
  const armed = screenOf(context, build, layout)
  // The building's card is still there, its quick actions too.
  assert.match(armed.text, /\[b\] +Barracks/)
  assert.match(armed.text, /\[enter\] Place/)
  assert.match(armed.text, /\[esc\] Cancel/)
  // Every line is still exactly the width it should be: nothing was written over anything.
  for (const row of armed.text.split("\n")) assert.ok(row.length <= 80, `a row ran past 80: "${row}"`)
})

test("a panel with room for the card's words still draws them", () => {
  // The other half of the clamp: it must give way only when it genuinely has to.
  const roomy = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8 - 18, dy: 5 - 13 }])
  })
  assert.match(roomy.text, /Trains troopers/)
  assert.match(roomy.text, /home to it after\./, "the description is cut short")
})

test("on a small battlefield the ground's card, [b] Build and the Start Battle button are drawn whole", () => {
  // The panel's height is the viewport's, and the viewport shrinks to fit a battlefield smaller than the
  // screen (`isGated` deliberately passes one that fits entirely); every quick action must still be drawn whole.
  for (const [width, height] of [[20, 10], [8, 6]] as const) {
    const small: MapTerrain = { width, height, tiles: new Array<TerrainId>(width * height).fill("terrain.plain") }
    const context = { ...neutralContext(), terrain: small, standing: [] }
    const layout = buildLayout(MINIMUM, small)
    const build = readyBuildSession({ context, cursor: { x: 2, y: 2 }, viewport: layout.viewport })
    const text = frameToText(composeBuildFrame({ context, state: build.state, layout }, "monochrome"))
    // No base on this battlefield, so the cursor is outside one: Build is there, quiet, whole, and the button.
    assert.match(text, /\| Build Phase, round 1 of 8\. +[|+]/, `${width}x${height}: the round`)
    assert.match(text, /\| \[b\] Build +[|+]/, `${width}x${height}: [b] Build`)
    assert.match(text, /\| +\[s\] Start Battle +\|/, `${width}x${height}: Start Battle`)
  }
})

test("the battlefield's sides: the soft border runs the whole battlefield-pane segment, at the floor and on a wide terminal", () => {
  // A signal that only reaches some of a wide border is a signal a player can miss. The whole
  // segment beside the map goes soft together, at 80 columns and at 160.
  const wholeSegmentIsSoft = (terminal: { columns: number; rows: number }): void => {
    const { frame, layout } = screenAt(terminal, (build) => {
      build.run([{ kind: "move-cursor", dx: 20, dy: 20 }])
    })
    for (let x = layout.mapBox.left + 1; x < layout.mapBox.right; x += 1) {
      assert.ok(
        cellAt(frame, x, layout.mapBox.top).style.dim === true,
        `column ${x} of the north border should be soft at ${terminal.columns} columns`,
      )
    }
  }
  wholeSegmentIsSoft(MINIMUM)
  wholeSegmentIsSoft({ columns: 160, rows: 40 })
})

test("no line is drawn over another, at every terminal size in the supported range", () => {
  // The range is 48x16 to 72x24 tiles, and the screenshots only ever catch the sizes somebody
  // thought to capture. Every size in between is swept here instead: the frame stays the terminal's
  // own size, the notice is drawn whole, and the map runs down to the frame's border.
  for (let columns = 80; columns <= 106; columns += 1) {
    for (let rows = 24; rows <= 32; rows += 1) {
      const { text, layout, frame } = screenAt({ columns, rows }, (build, l) => {
        build.dispatch({ kind: "arm", index: 0 })
        build.run([{ kind: "move-cursor", dx: 8 - 18, dy: 5 - 13 }])
      })
      assert.equal(frame.width, columns, `frame width at ${columns}x${rows}`)
      assert.equal(frame.height, rows, `frame height at ${columns}x${rows}`)
      // The notice reads the live refusal, tile and all, rather than whatever arming said a moment ago — and it stays
      // whole through the whole range.
      const notice = "Cannot build here: outside your build range at 7,5."
      for (const line of wrapWords(notice, Math.min(40, layout.viewport.width - 2))) assert.ok(text.includes(line), `notice at ${columns}x${rows}`)
      // The battlefield's own rule closes it, and it is the frame's border.
      assert.equal(layout.mapBox.bottom, layout.offset.row + layout.composition.height - 1, `bottom border at ${columns}x${rows}`)
    }
  }
})

test("the battlefield's sides: the side border is soft on every row, not a broken column of carets", () => {
  // The west border is the rule between the info panel and the battlefield. A signal on only
  // some rows there reads as a caret pointing at whichever panel row it lands beside — `> [1]
  // Barracks` looks selected. Soft the whole way down is what makes it read as a border instead.
  // Far enough in that all four sides have more map beyond them.
  const { frame, layout } = screenAt(MINIMUM, (build) => {
    build.run([{ kind: "move-cursor", dx: 40, dy: 20 }])
  })
  assert.equal(layout.mapBox.left, layout.dividerColumn, "the divider is the battlefield's west side")
  for (let row = layout.origin.row; row < layout.origin.row + layout.viewport.height; row += 1) {
    assert.equal(
      cellAt(frame, layout.mapBox.right, row).style.dim,
      true,
      `the east edge is not soft on row ${row}`,
    )
    assert.equal(
      cellAt(frame, layout.dividerColumn, row).style.dim,
      true,
      `the west edge is not soft on row ${row}`,
    )
  }
})

test("the cursor is bold and undimmed over bare ground, so it reads over a dim ground glyph", () => {
  const idle = screenAt(MINIMUM)
  const cell = cellForTile(idle.layout, idle.build.state.camera, idle.build.state.cursor)
  const style = cellAt(idle.frame, cell.x, cell.y).style
  assert.equal(style.inverse, true)
  assert.equal(style.bold, true)
  assert.notEqual(style.dim, true, "bold and dim on the same cell fight each other")
})

test("the battlefield's sides: a map that names no edge style ends in a solid bar, on all four sides alike", () => {
  // Owner, 2026-09-27: the heavy edge must read the same horizontally and vertically — "the rectangle
  // needs to be a rectangle". A solid (reverse-video) bar is the same weight in both directions, in
  // every glyph pack, and needs no colour. Since 2026-09-29 a map may name its own edge style (the
  // starter map's fence; every style is checked in `tests/build-edge.test.ts`); the solid bar is what a
  // map that names none gets.
  const { edgeStyle: _fence, ...unnamed } = neutralContext()
  const cornerLayout = buildLayout(MINIMUM, unnamed.terrain)
  const cornerBuild = readyBuildSession({ context: unnamed, cursor: { x: 18, y: 13 }, viewport: cornerLayout.viewport })
  cornerBuild.run([{ kind: "move-cursor", dx: -999, dy: -999 }])
  const corner = {
    layout: cornerLayout,
    frame: composeBuildFrame({ context: unnamed, state: cornerBuild.state, layout: cornerLayout }, "monochrome"),
  }
  const { mapBox } = corner.layout
  const solid = (frame: typeof corner.frame, x: number, y: number): boolean =>
    cellAt(frame, x, y).glyph === " " && cellAt(frame, x, y).style.inverse === true
  assert.ok(solid(corner.frame, corner.layout.origin.column + 5, mapBox.top), "north edge")
  assert.ok(solid(corner.frame, mapBox.left, corner.layout.origin.row + 5), "west edge")
  assert.ok(solid(corner.frame, mapBox.left, mapBox.top), "the corner where both meet")
  // The sides with more map beyond them stay the thin, dim line.
  assert.ok(!solid(corner.frame, corner.layout.origin.column + 5, mapBox.bottom), "south has more map")
  assert.ok(!solid(corner.frame, mapBox.right, corner.layout.origin.row + 5), "east has more map")

  // A battlefield that fits the viewport whole is solid all round.
  const small: MapTerrain = { width: 20, height: 10, tiles: new Array<TerrainId>(200).fill("terrain.plain") }
  const context = { ...unnamed, terrain: small, standing: [] }
  const layout = buildLayout(MINIMUM, small)
  const build = readyBuildSession({ context, cursor: { x: 2, y: 2 }, viewport: layout.viewport })
  const frame = composeBuildFrame({ context, state: build.state, layout }, "monochrome")
  for (const [x, y] of [
    [layout.mapBox.left, layout.mapBox.top],
    [layout.mapBox.right, layout.mapBox.top],
    [layout.mapBox.left, layout.mapBox.bottom],
    [layout.mapBox.right, layout.mapBox.bottom],
    [layout.mapBox.left + 3, layout.mapBox.bottom],
    [layout.mapBox.right, layout.mapBox.top + 3],
  ] as const) {
    assert.ok(solid(frame, x, y), `the battlefield's edge at ${x},${y} is solid`)
  }
  // The outer frame is not the battlefield, and does not join in.
  assert.ok(!solid(frame, layout.offset.column, layout.offset.row))
})

test("Start makes the cursor the rally point on the battlefield: no popup, the flag at the cursor, the two actions in the notice", () => {
  const built = screenAt(MINIMUM, (build) => {
    build.dispatch({ kind: "open-battle-round" })
  })
  assert.equal(built.build.state.popup, "rally-point")
  assert.doesNotMatch(built.text, /Battle Round 1|\[s\] Start\b(?! Battle)/, "a confirmation popup")
  const cell = cellForTile(built.layout, built.build.state.camera, built.build.state.cursor)
  assert.equal(cellAt(built.frame, cell.x, cell.y).glyph, "!", "no flag at the cursor")
  assert.match(built.text, /back \[esc\]/)
  assert.equal(noticeOf(built), "[arrows] Set Rally Point. [enter] Start battle.")
})

test("the committed screen names the pick and the count, and the notice carries the full sentence", () => {
  const built = screenAt(MINIMUM, (build, layout) => {
    build.dispatch({ kind: "arm", index: 0 })
    build.run([{ kind: "move-cursor", dx: 8, dy: 0 }, { kind: "place" }])
    build.dispatch({ kind: "open-battle-round" })
    build.dispatch({ kind: "start-pulse" })
  })
  assert.match(built.text, /BUILD COMMITTED/)
  assert.match(built.text, /Nexus: Test Pick/)
  assert.match(built.text, /1 building planned/)
  assert.match(built.text, /\[esc\] menu/)
  // The committed screen a session draws when nothing starts a Pulse (no presenter here): the build actions are
  // frozen and the notice says so — it no longer promises a Pulse "would begin here".
  assert.equal(noticeOf(built), "Build committed - 1 planned.")
  assert.doesNotMatch(built.text, /would begin here/)
})
