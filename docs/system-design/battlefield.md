# Terminal Nexus — the battlefield

_The play surface: its size and shape, orientation, the viewport and scrolling, layers and collision masks, placement and footprints, distance and movement._

## 1. What the battlefield is

The **battlefield** is the rectangle of tiles a battle is fought on; on screen, the **map** draws it. Each side's
**Nexus** stands on it. A Nexus is a flag
on a content definition, the `nexus` field (RULE — `src/content/types.ts`; [`architecture.md`](architecture.md)).

## 2. Size and shape

A battlefield may be any integer size. Content and tools standardise on a small matrix of presets so that
maps, sandboxes and compositions can be reasoned about without measuring each one. The matrix is
GUIDANCE: add, drop or rename a preset when content shows a better set.

**Shape** is the ratio of width to height in tiles. A tile is twice as tall as it is wide (section 7), so on screen,
and by the rules' own distance, a `wide` battlefield is as wide as it is tall and a `squared` one twice as tall as it is
wide:

| Shape | Width : height |
| --- | --- |
| `squared` | 1 : 1 |
| `wide` | 2 : 1 |
| `extra-wide` | 3 : 1 |

**Size** sets the short side:

| Size | Short side, in tiles |
| --- | --- |
| `small` | 12 |
| `medium` | 16 |
| `large` | 20 |
| `extra-large` | 24 |

Which gives twelve presets:

| | `squared` | `wide` | `extra-wide` |
| --- | --- | --- | --- |
| `small` | 12 × 12 | 24 × 12 | 36 × 12 |
| `medium` | 16 × 16 | 32 × 16 | **48 × 16** |
| `large` | 20 × 20 | 40 × 20 | 60 × 20 |
| `extra-large` | 24 × 24 | 48 × 24 | 72 × 24 |

**RULE — `src/skirmish/opening/presets.ts`, `tests/sandboxes.test.ts`: the default preset is `medium-extra-wide`
(48 × 16)** and the one every early sandbox uses. It is locked because the floor is derived from it: a
tile is one column ([`presentation.md`](presentation.md)), so 48 tiles + 2 border + a 30-column info panel =
**exactly 80 columns**, and 16 rows of battlefield within the 8-row chrome budget below = **exactly 24 rows**. Change
48 × 16 and the 80 × 24 floor stops falling out of one number.

A preset is a convenience, not a constraint. A sandbox may declare explicit dimensions.

**The Build Phase's vertical chrome is 6 rows**: 2 border, a 2-row header (the top bar's line and the rule that
closes the battlefield's top) and a 2-row footer (the rule that closes the battlefield's bottom, then one line of contextual
help). **The floor measures against 8 rows** (RULE — `tests/build-camera.test.ts`): the resize gate keeps the old
8-row budget, so 16 + 8 = **24 rows** and 80 × 24 stays a literal floor, and the two rows the one-line footer saves
go to the battlefield: 18 rows of battlefield at 80 × 24 (whether 80 × 24 is a hard minimum was Q12, answered).

## 3. Orientation is a rendering choice — RULE

A battlefield has no orientation. **Portrait and landscape are presentation transforms**, chosen by the
renderer to fit the display, and they change nothing about the battlefield, the Pulse or any coordinate in
an event log. A tall narrow display may transpose a `wide` battlefield and lose nothing.

Map authors never think about orientation. They design a battlefield; the renderer decides how to show it.

## 4. Viewport, screen size and scrolling

A battlefield may be larger than the screen. The **viewport** is the window onto it, measured in **tiles**.
**RULE — `tests/build-camera.test.ts`, `src/build/camera.ts`: it is clamped at both ends.**

| | Tiles | Why |
| --- | --- | --- |
| **Minimum viewport** | 48 × 16 | The default preset. Below this the game is not playable, and the renderer shows a resize gate |
| **Maximum viewport** | 72 × 24 | The largest battlefield preset. Nobody sees more of the battlefield than this, however large their monitor |

The clamp is a range, not a size: a terminal shows however many tiles fit between the two ends. An
80 × 24 terminal shows 49 × 18 tiles, one point inside the range (the floor guarantees at least
48 × 16, and the shared divider column and the one-line footer give it a little more).

The maximum exists for **fairness and for bounded arithmetic**. A player on a huge display must not
be able to see meaningfully more of the battlefield than a player on a laptop, and every layout, cursor and
scroll calculation gets a fixed upper bound to reason about. Terminal space beyond the maximum is
spent on centring and on a larger inspection panel, **never on more map**. Cropping the battlefield to fit
without scrolling is not allowed: below the minimum the renderer gates, and it never silently hides
part of the battlefield.

**Fitting, in order** (RULE — `tests/build-camera.test.ts`):

1. Subtract chrome from the terminal: the border, the top bar, and a 29-column info panel whose
   divider is the battlefield's west side (below). What is left is the tiles the terminal has room for, a tile
   to a column ([`presentation.md`](presentation.md)).
2. `viewport = min(availableTiles, maximumViewport, mapSize)`.
3. Gate when `availableTiles < min(minimumViewport, mapSize)`, measured against the floor's own 30-column
   panel and 8-row budget, so 80 × 24 stays the floor. **A battlefield smaller than the minimum viewport needs only
   its own size**, so a small tutorial battlefield is never gated on a terminal that can show all of it. Below that,
   show the resize gate and freeze presentation time.

Which gives these terminal sizes:

| | Terminal |
| --- | --- |
| Minimum viewport (48 × 16) | **80 × 24** |
| Maximum viewport (72 × 24) | 103 × 30 |

The minimum row is the resize gate's, which measures against the floor's 30-column panel and 8-row
budget. The maximum row is where the Build Phase's actual 29-column panel and 6-row chrome first show
72 × 24 tiles: 72 + 2 + 29 = 103 columns and 24 + 6 = 30 rows. The shots and the camera test use 104 × 30,
one column past it. Any terminal larger than that buys margin, never more map: at 200 columns the view is 72
tiles, centred.

**80 × 24 is the floor and the acceptance target.** Everything must work there.

### Scrolling

**RULE — `tests/build-camera.test.ts`: when the battlefield is larger than the viewport, the camera scrolls.
There is no minimap.**

- The camera position is in tiles and is clamped so the viewport never leaves the battlefield.
- **The cursor drives it.** Move the cursor within the **scroll margin** of a viewport edge and the
  camera follows. That is the whole interaction: no separate pan mode, no modifier keys, no second
  cursor. It works identically in the Build Phase and during a Battle Round. The margin is a share of the
  view's width for the sides and of its height for the top and bottom, **30%** (GUIDANCE, a tuned value
  in `src/build/tuning.ts`; `--scroll-margin <percent>` sets it), rounded, and capped so an axis's two
  margins never meet (`tests/build-motion.test.ts`). That a margin exists, and that the cursor drives
  it, is the rule; the number is not.
- **The margin is a follow rule, not an invariant** (RULE — `tests/build-camera.test.ts`). It says
  where the camera must be relative to the cursor *when it can be*. At the battlefield's own edge the camera
  has nowhere left to go, so the cursor legitimately reaches the edge of the screen, which is correct
  because there is no more map to reveal by scrolling further. "The margin holds wherever the camera
  can still scroll" is a checkable sentence where "the margin holds" is not.
- **The UI must show that there is more map.** Without a minimap the burden falls on **the weight of
  the map's own sides**: every side with more map beyond it reads differently from a side where
  the map ends (below). The footer carries no position readout; the sides carry the signal alone.
- Small battlefields that fit entirely inside the viewport never scroll, and every side of their rectangle
  reads as the map's edge. Tutorials and opening missions should use them deliberately: `small` and
  `medium` presets fit the minimum viewport, so a new player meets the game without ever learning to
  scroll.
- **The map is a closed rectangle of its own** (RULE — `tests/build-edge.test.ts`). A line runs directly above
  the battlefield's first visible row and directly below its last, and down both sides, with no header or footer between it
  and the battlefield, so the sides say whether there is more map at the edge they are about.
- **The edge marker is the weight of that rectangle's sides** (RULE — `tests/build-edge.test.ts`, `src/view/edge.ts`).
  A side with **more map to scroll to** is the frame's own line drawn dim (`-`, `|`); a side that has **reached the
  battlefield's own edge** is drawn in **the map's own edge style** (solid, half, heavy, double, shade or fence; a solid bar
  for a map that names none, a fence for the starter map) in the quieter edge colour (`chrome.edge`), the same weight
  on every side, in every glyph pack and in monochrome. A corner takes the edge wherever an edge side runs into it; a
  patterned edge is fixed to the map and scrolls with it. When the whole battlefield fits, every side and all four corners
  are the edge: "this is the whole map". The outer border and the rules where they cross the info panel stay plain.
  How each style draws is in [`ui-patterns.md`](ui-patterns.md), the map. A `[m] Map` popup showing the whole battlefield is
  an **IDEA**, not built (Q59).
- **The info panel's divider is the battlefield's west side** (RULE — `tests/build-edge.test.ts`, `src/build/layout.ts`): one
  column, a plain line beside the menu's rows and a light or map-edge side beside the battlefield's rows. The column goes to
  the battlefield, 49 tiles at 80 × 24, while `FLOOR_PANEL_COLUMNS` in `src/build/camera.ts` keeps the floor measured against
  30 columns.
- **A battlefield shorter than the pane closes directly under its own last row** (RULE — `tests/build-edge.test.ts`). The pane
  keeps the minimum viewport's 16 rows while the terminal has them, because the info panel is designed at that height
  ([`presentation.md`](presentation.md)); a shorter battlefield sits at the top with its own bottom edge drawn across the battlefield
  pane alone.
  (GUIDANCE; held by `tests/build-motion.test.ts`; the numbers, the hold window and the key-release tiers are in
  [`input.md`](input.md), the Experiments in Settings' Keyboard navigation section, `src/build/all-settings.ts`).
  Nothing accelerates: quick taps and long holds go no further. The fast move (Shift and its fallbacks) is a
  **jump of nine tiles across and six up or down** (a row is about twice as tall on screen as a column is wide), the
  view following by the ordinary margin rather than re-centring. **RULE — `tests/build-motion.test.ts`: timing lives
  in the input path (`src/build/motion.ts`); the reducer receives an ordinary `move-cursor` of the chosen size and
  stays a pure function of commands.** Every list moves the same way: no wrapping, a first tap one row, taps and
  holds at the same pace, clamped at the ends, the fast move going to the first or last row
  (`tests/build-lists.test.ts`).
- **A click scrolls the view the same way, armed or not** (RULE — `tests/build-motion.test.ts`). A click inside an
  edge zone (a third of the view to start; a tuned value) carries the clicked tile toward the middle in proportion to
  its depth: all the way at the very edge, not at all at the zone's inner boundary. With a structure armed, the
  preview follows the click. **A double click places where its first click pointed** (two left clicks on the same
  screen cell within 400 ms, a tuned value, even if the first scrolled the view): the input path reads the clicks'
  timing and sends the reducer an ordinary click on the first click's tile, so a driver script means the same thing.
  A slow second click on a spot the view moved away from is a fresh first click.
- **Everything that moves is interpolated: the camera slides and the cursor glides** (RULE —
  `tests/build-motion.test.ts`). Every camera change eases over a few frames (100 ms) and every cursor move glides
  from the tile it was drawn on (100 ms), on the screen's frame timer, which runs only while something animates. Both
  are **tweens** ([`effects.md`](effects.md)): pure functions of time, and a move in the middle of another continues
  from wherever things are drawn. The cursor is never drawn outside the view; the armed preview travels with it. Only
  a resize snaps, and reduced motion snaps both. State, commands and scripted playtests hold the destination; the
  mouse hit-tests the drawn camera, so a click lands on the tile under the pointer.

## 5. Layers and collision masks

### 5.1 Layers — RULE

**RULE — `src/engine/geometry/types.ts`, `tests/layers.test.ts`.** The battlefield is not one plane of tiles. It is five,
stacked:

| # | Layer | Holds |
| --- | --- | --- |
| 1 | `terrain` | ground type, movement cost, buildability, resource deposits |
| 2 | `obstacles` | structures, walls, rubble, destructible and immutable blockers |
| 3 | `workers` | workers and other non-combat labour |
| 4 | `units` | ground combat units, the Commander |
| 5 | `air` | air units |

**What a layer is for, and this is the only hard rule: layers define render order.** Lower numbers
draw first, higher numbers draw over them (the bands are in [`presentation.md`](presentation.md)).
Beyond that, layers are how the game *organises its assets*, a way to say what kind of thing
something is. **Layers do not define collision.** That is a separate question, and it is a query.

### 5.2 Collision masks — RULE

**RULE — `src/engine/geometry/occupancy.ts`, `tests/layers.test.ts`.** Occupancy and blocking are computed by
composing layers into a **collision mask**, a per-tile boolean grid built from a chosen set of layers
and a predicate:

```ts
type CollisionMask = { blocked(tile: Coord): boolean }

function maskFrom(
  terrain: MapTerrain,
  layers: readonly Layer[],
  predicate?: (entity: Entity) => boolean,
): CollisionMask
```

Different questions compose different masks, and that is the point:

| Question | Mask |
| --- | --- |
| Where may a ground unit step? | `terrain` (impassable) + `obstacles` + `units` |
| Where may a worker step? | `terrain` (impassable) + `obstacles` + `workers` |
| Where may an air unit fly? | `air` only |
| Where may a structure be placed? | `terrain` (unbuildable) + `obstacles` + `workers` + `units` |
| What can this unit see or shoot? | every layer holding a hostile entity |

So a worker and a soldier of one side may share a tile, because neither one's movement mask includes the other's
layer: not because of a rule about layers, but because of how their masks are composed. And a unit
still collides with a building on a different layer, because its mask includes `obstacles`. Both
follow from the same mechanism, and cross-layer collision is normal.

**A worker crosses its own troops and never the enemy's** (RULE — `sideLayerOf`, `src/engine/pulse/shared.ts`,
`tests/route-saves.test.ts`). The ground layer a unit does not collide with — `units` for a worker, `workers` for
a trooper — is added to its mask for the enemy's occupants only (`MaskSpec.sideLayers`): the owner's "workers walk
over their own side's units", and the enemy's stop them. A building's wave is never set down on an enemy's worker or
trooper either.

**Make masks cheap and make them explicit.** A unit definition declares which layers it collides with.
Nothing may compute occupancy by scanning entity lists in an inner loop, and nothing may assume a
layer's collision behaviour from its position in the render order.

How masks are held is also a rule (RULE — `src/engine/geometry/occupancy.ts`), because arbitration mutates
claimed tiles part-way through a tick and a naive once-per-tick cache is stale exactly when it
matters. **A mask is never materialised:**

- one occupancy index holds, per entity layer, one integer per tile, built when a tick begins and
  mutated in place when a move settles;
- a `CollisionMask` is a **lazy view** over that index: a layer list, a terrain rule, an ignore set.
  Constructing one is `O(1)` and allocates no grid, so composing a fresh mask per query is cheap
  enough that nothing is tempted to keep one;
- arbitration writes granted claims into an **overlay** on the same index, so a query made later in
  the same phase sees tiles claimed earlier in it (tick order is in [`pulse.md`](pulse.md)).

There is no window in which a mask can answer from stale data, because there is no copy to go stale.
The cost is one indexed lookup per layer per query. **The index itself is not free of scale, even
though the mask is**: it is sized to `width * height` per layer and rebuilt every tick, so it is the
one place cost is coupled to map area rather than actor count. The fuller cost assessment at hundreds
or thousands of units is in [`runtime.md`](runtime.md).

## 6. Placement, footprint, anchor and facing

**Coordinates** (RULE — `tests/sandboxes.test.ts`, `src/engine/geometry/coords.ts`). `(0,0)` is the battlefield's
north-west tile; `x` grows **east**, `y` grows **south**. The direction `n` points toward `y - 1`. A
sandbox's terrain and placement rows are listed north to south, so the file reads the way the
battlefield draws. Every module (engine, loader, compositor) uses this one convention; it is the cheapest
possible source of mirror-image bugs.

Every entity on the battlefield has a placement (RULE — `src/engine/geometry/types.ts`):

```ts
type Coord = Readonly<{ x: number; y: number }>
type Footprint = readonly Coord[]          // offsets relative to the anchor
type Direction = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw"

interface Placement {
  readonly layer: Layer
  readonly anchor: Coord                   // the entity's coordinate
  readonly footprint: Footprint            // [{x:0,y:0}] for a one-tile actor
  readonly facing: Direction
}
```

- **Entities occupy one tile or many, and both are normal** (RULE — `tests/layers.test.ts`). Many units
  are one tile. Structures usually are not: a Nexus or a barracks covers several. **Large units
  exist and matter strategically**: a Ravel raider drawn `>x<` is one unit spanning three tiles, and
  the collision system handles it as such. Multi-tile is a first-class case, never a later extension.
  Write the footprint loop once, at the start, and every entity is the same code path.
- **A multi-tile mover tests its whole footprint** (RULE — `tests/layers.test.ts`). A step is legal only
  if every destination tile is clear in that entity's collision mask. Damage, targeting and
  destruction apply to the entity, not to a tile: a three-tile raider hit anywhere is one raider
  taking one hit.
- **The anchor is the entity's coordinate** and its centre of authority. Events report it, targeting
  ties break on it, presentation hangs badges and portraits off it, and it is what "where is that
  thing" means.
- **Range is measured to the nearest occupied tile** of the target's footprint, not to its anchor
  (RULE — `tests/layers.test.ts`), in the distance section 7 describes. A large structure is easier to reach
  because it is large, which is the intuitive answer.
- **Facing is presentation-only for now** (RULE for now; whether it should ever affect rules is an open
  question, Q9, answered as no). It is derived from the last movement step, or from the current target when
  stationary. Nothing in the rules reads it; it is in state so that a renderer does not guess and jitter, and
  because arcs may want it later. It is the one deliberate exception to "state carries nothing only presentation
  reads" ([`architecture.md`](architecture.md)).

## 7. Distance, range and movement

The battlefield's geometry fits in one sentence: **a unit stands two squares tall.** A terminal cell is about twice as tall
as it is wide, and a tile is one cell. Cut every tile across its middle and the ground is a grid of squares, each a
column wide and half a row tall, so every tile is two squares, one above the other. How far is far, what a range
covers, how long a walk takes, what touching means and why an army group fights wider than it fights deep all follow
from that. Six pictures below — the distances, the ranges, whole rows, the two walks and the rings — are drawn by
the game's own code (`scripts/battlefield-pictures.ts`), and `tests/battlefield-pictures.test.ts` fails if one stops being what
the game does; the rest are drawn by hand.

### 7.1 A row counts two columns

**Distance is counted on the squares, the four ways a unit walks** (RULE — `tileDistance` and `ROW_DISTANCE`,
`src/engine/geometry/coords.ts`; `tests/rows.test.ts`). A tile across is one square away, and a tile up or down is two:

```text
distance = columns across + 2 × rows up or down
```

Every tile's distance from a unit at `T`:

<!-- battlefield-picture: distance -->
```text
876545678
654323456
4321T1234
654323456
876545678
```

Read it the way the screen shows it, not as a table: each number is the length of a walk from `T`, in columns,
along the rows and columns a unit walks. Straight across or straight up and down it is also how far the tile is on
screen: the 4 that stands four columns to the right and the 4 that stands two rows up are the same length from `T`,
because a row is as tall as two columns are wide, so equal numbers ring `T` as wide as they are tall. Off the axes a
walk is longer than a straight line: the 8 in a corner is about 5.7 columns from `T` as the crow flies, and 8 by
any walk there. Every range and radius in the game is this distance — melee aside, whose range of 1 is
touching — measured between the nearest tiles of two footprints (section 6), and every distance is worked out by
the functions in `src/engine/geometry/coords.ts` and `src/engine/geometry/range.ts`, never by hand.

**Touching is a side shared** (RULE — `tileSteps`, `footprintSteps`): beside, or straight above or below. It asks
whether two bodies meet, not how far apart their middles are, so it is the one count in which a row is one step,
the same as a column. Each letter on the right is one square:

```text
                on screen      on the squares

side by side       rt               rt
                                    rt

one above          r                r
the other          t                r
                                    t
                                    t
```

Side by side, two tall bodies meet along their long sides, their middles one square apart. One above the other,
they meet end to end, their middles two squares apart. Both touch: **melee reaches what touches it**, a unit
gathered beside another touches it, and two units meeting at a corner do not touch.

### 7.2 A range is a diamond that looks round

**Within a range of R** is every tile at distance R or less; **a range of 1 is touching**, the tiles beside and the
tiles straight above and below, and every longer range covers what touches too (RULE — `footprintWithin`,
`tilesWithin` in `src/engine/geometry/range.ts`):

<!-- battlefield-picture: ranges -->
```text
                                            .
                            .             .....
   .           .          .....         .........
  .T.        ..T..      ....T....     ......T......
   .           .          .....         .........
                            .             .....
                                            .

range 1     range 2      range 4         range 6
5 tiles     7 tiles     21 tiles        43 tiles
```

In tiles, a range is a diamond twice as wide as it is tall. Every row is two squares tall, so on screen the same
diamond is as tall as it is wide: a square standing on one corner, and for an even range exactly R squares from its
middle to each of its four points. Every range the game draws is made of it (a Turret's drawn round it as it is
placed, a marksman's when the cursor explores it, Vasse's aura, the build range's dotted ground), and a card says it
as strategy games say a range, one number, the range across: `RANGE 6`, or `melee` for a melee attack's range of 1
(the cards in [`ui-patterns.md`](ui-patterns.md)); the map draws the rest of the diamond. A range of 1 is
the one range that is not every tile within its distance: it takes the tiles straight above and below, two away,
and not the tiles two columns across, also two away.

**The arithmetic is tidy** (RULE — `tests/battlefield-pictures.test.ts`). The tiles exactly r away form a ring of exactly
2r tiles, for every r from 1 up: an odd ring crosses r rows with a tile at each end of every one, and an even ring
crosses r + 1 rows, with a single tile at its top and its bottom. So a range of R, from 2 up, holds
1 + 2 + 4 + 6 + … + 2R = **R² + R + 1** tiles: 7 for a range of 2, 21 for 4, 43 for 6. A range of 1 holds five: its
own tile and the four that touch it, two beside and two straight above and below.

**Ranges are whole rows** (RULE for the content — `tests/rows.test.ts`). A range of R covers R ÷ 2 rows up and
down, rounded down (`rowsWithin`): a range of 4 and a range of 5 cover the same two rows, and the fifth point buys
only a column at each end of each row.

<!-- battlefield-picture: whole-rows -->
```text
        .                        ...
      .....                    .......
    ....T....                .....T.....
      .....                    .......
        .                        ...

     range 4                   range 5
2 rows up and down        2 rows up and down
```

An even range's last point adds a new row, a single tile at its top and its bottom; an odd range's last point
only lengthens the rows it already has. Every range the content and the Experiments offer is even, except 1, which
means touching, and a range the rules work out from them — the vision range a unit turns to fight within, a worker's flight
from its attacker (the attacker's range and two more) — is rounded up to whole rows (`wholeRows`): a worker runs from
a melee attacker within 4.

Whole rows also make ranges add up: two ranges of whole rows share a tile exactly when their middles are no
further apart than the two ranges together, which is how two buildings' build ranges link
(`src/build/territory.ts`). Two ranges of 3, three rows apart, share none, though 3 + 3 is their distance.

**A diamond, not a circle.** Units walk the four ways and a step takes as long as the distance it covers (7.3), so
the tiles a unit can reach in a given time form exactly this diamond: every tile on its edge is the same walk away,
straight along a row or round a corner. A circle would promise range along the diagonals that no walk delivers in
the same time. With a diamond, "in range" and "can get there in that time" are one question.

### 7.3 Walking: a row takes two beats

**Four-way movement**: the compass points, never a diagonal (RULE — `DIRECTIONS`). Every step reads as up, down,
left or right, so a viewer can always say where a unit goes next.

**A step takes as long as the distance it covers** (RULE — `stepLength`, and `stepCost` in
`src/engine/pulse/movement.ts`; `tests/rows.test.ts`): a unit's **beat** is the whole number of ticks its step across
takes, and a step up or down takes exactly two beats. The integer movement credit that spaces the steps in time is
in [`pulse.md`](pulse.md). So a walk takes as many beats as its distance, and each unit crosses as much ground on
screen per second whichever way it walks. Two troopers set off on the same tick, one eight columns across and one
four rows down; a trooper's beat is four ticks, a third of a second (`t` where a walk starts, each arrow the step
that reached its tile, `X` where it ends):

<!-- battlefield-picture: walking -->
```text
t>>>>>>>X    8 columns across: there at 2.7 s

t
v
v
v
X            4 rows down: there at 2.7 s
```

**A walk on a slant is a staircase along the screen's own diagonal** (RULE — `directionOf` and `rankSteps`; the
picture is the battle engine's own walk). Every step toward a goal closes distance in proportion to the time it takes, so
no step is better than another by pace alone, and the way straight at the goal decides: a mover steps along
whichever way has more columns left, a row counting two, and across on a tie. Toward a goal on the screen's 45° it
walks two columns across for every row down, and two columns by one row is that 45°; toward any other it walks
straight until the goal lies on that diagonal, then stairs down it:

<!-- battlefield-picture: stairs -->
```text
t>
 v>>
   v>>
     v>>
       vX
```

The staircase takes exactly as long as the L along its two sides, which is why every tile on a range's edge is the
same walk away.

**A shot flies as fast up the screen as across it**: its flight lasts the distance over the shot's speed, rounded
up (`flightWindowTicks`, [`pulse.md`](pulse.md)), so a shot two rows up lands when one four columns across does. A
shot on a slant takes the walk's distance, so it is drawn a little slower than one along a row or a column.

### 7.4 Formations: more fit side by side

A tile holds one unit and tiles are tall, so an army group that looks square on screen is twice as wide in tiles as it is
deep, and it meets twice as many enemies facing up or down as facing sideways:

```text
the same two squads, eight units each

facing up and down      facing sideways
       rrrr                rrrrtttt
       rrrr                rrrrtttt
       tttt
       tttt
  four pairs touch       two pairs touch
```

A front that runs across the screen holds twice as many fighters as one as long running down it, so its fight goes
about twice as fast. What stays the same whichever way an army group faces: it holds as many units for its area on
screen; a gap the same size on screen lets troops through at the same rate — four columns wide, four abreast taking
a row every two beats going down; two rows tall, two abreast taking a column every beat going across; and each unit
crosses as much ground on screen per second either way. The Controls page says it in one sentence: units stand
tall, so more fit side by side than one behind another.

**IDEA — a sparse formation** (the owner's): units prefer a free column beside them, and not to stand straight
above or below another, so a group spreads into a staggered pattern whose fronts are nearer equal both ways. A
preference, never a block: a unit behind waits a beat for the one ahead to move on, and the space between can still
be taken (`t` a unit, `.` a place in the stagger left free, which a unit may still take):

```text
 t t t . . t
t t t t . . t
```

**IDEA, held in reserve — square bodies**: every unit two columns wide, a footprint of two tiles across, would make
fronts match both ways, at the cost of two-character art for every unit and half as many units across.

### 7.5 Setting a group down

**A group set down round a point fills the rings of the battlefield's own distance**, nearest first and, within a ring,
nearest the side a unit comes from, then in reading order (RULE — `nearestFit` in
`src/between-rounds/placement.ts`, `ringOffsets`; `tests/between-rounds.test.ts`), so it comes out round on screen. The opening's
musters, the forecast of them, a mission's arrivals and a Commander's return all search the
same rings. The first thirteen places on open ground, `a` first, each unit claiming its tile before the next looks:

<!-- battlefield-picture: rings -->
```text
  hdi
jebacfk
  lgm
```

A building's wave is set down differently: on the free tiles of the ring round its footprint, corners included,
nearest where its units head, ties drawn (`spawnOneNear`, `footprintRing`), so the troops a Barracks sends stand on
its side facing the fight.

### 7.6 Where a route cannot reach

A unit walks a route (the Pulse's routes, [`pulse.md`](pulse.md)), so it goes round a wall or out of a pocket however
it meets it. Where no way exists at all (a body three tiles wide before every gap two wide, a target walled in) it
walks to the anchor it can reach nearest its goal and stands there, saying it has no route (`move.blocked`, reason
`no-route`).

### 7.7 Terrain and positions

**Terrain can make a step dearer** (RULE — `TerrainKind.stepWeight`, `src/engine/geometry/types.ts`; `route-slow-ground`,
`route-scrub-crossing`). Scrub weighs 2: a step onto it costs twice its length in movement credit, so a unit crosses
it at half its pace, and a route counts it so, going round a band of it when that is quicker. A wide body pays the
heaviest ground it would cover. Air ignores it, as it ignores rock. On slow ground a walk no longer takes its
distance, and "in range" and "can get there in that time" part, as they should there. Immutable terrain cannot be
attacked; only blockers explicitly marked destructible enter targeting and damage.

There is **no fractional authoritative position** (RULE — `src/engine/geometry/types.ts`). A unit stands on a whole tile, both
its squares at once; between-tile positions are something the renderer invents for smoothness and the battle engine never
hears about.
