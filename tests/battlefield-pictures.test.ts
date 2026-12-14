// The battlefield design's pictures and arithmetic are the game's own (docs/system-design/battlefield.md, "Distance, range and
// movement"). Every picture there sits under a `<!-- battlefield-picture: name -->` marker and must be exactly what
// scripts/battlefield-pictures.ts draws from the rules' code; the counts the text states are checked here directly.

import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { BATTLEFIELD_DESIGN, battlefieldPictures, redraw } from "../scripts/battlefield-pictures.ts"
import { tileDistance, ringOffsets, rowsWithin, tilesWithin } from "../src/engine/geometry/index.ts"
import type { Footprint } from "../src/engine/geometry/index.ts"

const ONE: Footprint = [{ x: 0, y: 0 }]
const ORIGIN = { x: 0, y: 0 }

test("every picture in the battlefield design is the one the rules' own code draws, and every one is shown", () => {
  const { drifted, missing, unknown } = redraw(readFileSync(BATTLEFIELD_DESIGN, "utf8"), battlefieldPictures())
  assert.deepEqual(unknown, [], "a marker names no picture")
  assert.deepEqual(missing, [], "a picture the document does not show")
  assert.deepEqual(drifted, [], "the document's picture is not what the code draws: node scripts/battlefield-pictures.ts --write")
})

test("the ring at distance r holds exactly 2r tiles, so a range of R holds R² + R + 1, and a range of 1 the five touching", () => {
  for (let r = 1; r <= 24; r += 1) {
    const ring = ringOffsets(r)
    assert.equal(ring.length, 2 * r, `the ring at ${r}`)
    assert.ok(ring.every((tile) => tileDistance(ORIGIN, tile) === r), `a tile of the ring at ${r} is not ${r} away`)
  }
  assert.equal(tilesWithin(ORIGIN, ONE, 1).length, 5)
  for (let range = 2; range <= 24; range += 1) {
    assert.equal(tilesWithin(ORIGIN, ONE, range).length, range * range + range + 1, `a range of ${range}`)
  }
})

test("a range of R covers R columns either side and R / 2 rows up and down, rounded down: as tall on screen as it is wide", () => {
  for (let range = 1; range <= 24; range += 1) {
    const tiles = tilesWithin(ORIGIN, ONE, range)
    const across = Math.max(...tiles.map((tile) => Math.abs(tile.x)))
    const up = Math.max(...tiles.filter((tile) => tile.x === 0).map((tile) => Math.abs(tile.y)))
    assert.equal(across, range, `a range of ${range} across`)
    // A range of 1 is touching: it covers the tile straight above, which no other row of a range of 1 does.
    assert.equal(up, range === 1 ? 1 : rowsWithin(range), `a range of ${range} up and down`)
    assert.equal(rowsWithin(range), Math.floor(range / 2))
  }
})
