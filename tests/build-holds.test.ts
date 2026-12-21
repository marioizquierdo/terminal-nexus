// An armed building holds the keyboard (docs/system-design/ui-patterns.md, "An armed building holds the keyboard"): it
// stays armed until it is placed or cancelled — another building's key and Start Battle are refused, nothing changes,
// and the notice names the ways out; its own key cancels it as Esc does; and popups still open over it and hand it
// back, still armed. And a building the tech tree has not reached is refused with what it needs. Driven through raw
// bytes into the real adapters, and through the driver where the lock is the reducer's.

import { test } from "node:test"
import assert from "node:assert/strict"
import { STARTER_START_CURSOR } from "../src/build/build-menu.ts"
import { popupSpec } from "../src/build/popup.ts"
import type { BuildCommand } from "../src/build/types.ts"
import { starterContext } from "../src/cli/starter.ts"
import { ENTER, ESC, buildSide, goToPopupRow, keys, noticeText, ARM } from "./build-helpers.ts"

const PLACE_OR_CANCEL = "Place the Barracks or cancel it first: [enter] or [esc]."

test("while a building is armed, s and p are refused: nothing changes, and the notice says to place it or cancel it; b goes back to the build menu", () => {
  const back = buildSide()
  keys(back, ARM(1))
  keys(back, "b")
  assert.equal(back.build.state.armed, null, "b cancelled the placement")
  assert.equal(back.build.state.popup, "build", "and opened the build menu")
  assert.equal(back.build.state.popupHighlight, 0, "on the same building")
  for (const key of ["s", "p"]) {
    const side = buildSide()
    keys(side, ARM(1))
    const before = side.build.state
    keys(side, key)
    const after = side.build.state
    assert.equal(after.armed, 0, `${key} disarmed the Barracks`)
    assert.equal(after.popup, null, `${key} opened something`)
    assert.deepEqual([after.cursor, after.planned], [before.cursor, before.planned], `${key} changed the build actions or moved the cursor`)
    assert.equal(noticeText(side), PLACE_OR_CANCEL, key)
  }
  // The driver's commands are refused the same way: the lock is the reducer's, not the keyboard's.
  const commands: readonly BuildCommand[] = [{ kind: "arm", index: 1 }, { kind: "open-battle-round" }]
  for (const command of commands) {
    const side = buildSide()
    side.build.run([{ kind: "arm", index: 0 }, command])
    assert.equal(side.build.state.armed, 0, command.kind)
    assert.equal(side.build.state.status.text, PLACE_OR_CANCEL, command.kind)
  }
})

test("a building's own key cancels it, exactly as Esc does", () => {
  const byKey = buildSide()
  keys(byKey, ARM(1), ARM(1))
  const byEsc = buildSide()
  keys(byEsc, ARM(1), ESC)
  assert.equal(byKey.build.state.armed, null)
  assert.deepEqual(byKey.build.state, byEsc.build.state)
})

test("the Nexus powers, the game menu, Controls and Settings open over an armed building and give it back, still armed", () => {
  for (const [open, popup] of [["n", "nexus-powers"], ["q", "game-menu"], ["?", "controls"], ["d", "settings"]] as const) {
    const side = buildSide()
    keys(side, ARM(1))
    const ghost = side.build.state.cursor
    keys(side, open)
    assert.equal(side.build.state.popup, popup, `${open} did not open over the armed building`)
    assert.equal(side.build.state.armed, 0, `${open} disarmed it`)
    keys(side, ESC)
    assert.equal(side.build.state.popup, null)
    assert.equal(side.build.state.armed, 0, `closing ${popup} disarmed it`)
    assert.deepEqual(side.build.state.cursor, ghost, `closing ${popup} moved the ghost`)
  }
})

test("a building the tech tree has not reached is refused with what it needs, and is quiet in the build menu", () => {
  // The starter map: the Garrison needs a Barracks standing, and nothing stands but the Nexus.
  const side = buildSide({ context: starterContext(), cursor: STARTER_START_CURSOR })
  const garrison = side.context.buildMenu.findIndex((item) => item.label === "Garrison")
  assert.ok(garrison >= 0, "the starter map offers no Garrison")
  keys(side, "b")
  goToPopupRow(side, garrison)
  keys(side, ENTER)
  assert.equal(side.build.state.armed, null, "a locked building was armed")
  assert.equal(side.build.state.popup, "build", "the refusal closed the build menu")
  assert.equal(noticeText(side), "Garrison is locked: it needs a Barracks standing.")
  const row = popupSpec(side.context, side.build.state)?.rows.find((each) => each.kind === "option" && each.label === "Garrison")
  assert.ok(row !== undefined && row.kind === "option", "no Garrison row in the build menu")
  assert.equal(row.muted, true, "the locked Garrison's row is not quiet")
})
