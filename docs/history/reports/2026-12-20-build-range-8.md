# Build range 8, measured — 2026-12-20

**The question:** does a build range of 8 tiles, up from 6, change who wins or end battles early?

Every building that projects a build range now has 8 as its own `constructionRadius` (it was the Build range
Experiment's 6). Measured on Node, `main` (f7e3c11b, 6 tiles) against 79c5dd10 (8 tiles), the same way each time.

## The quick spec and the maps

```bash
node bin/measure.ts compare docs/history/measurements/2026-12-03-regroup-and-alert-quick.json docs/history/measurements/2026-12-20-build-range-8-quick.json
```

| On the Crossing (18 pairings, 124 battles) | 6 tiles | 8 tiles |
| --- | --- | --- |
| who beat whom | Averno 4–0 Dob, Averno 4–0 Vasse, Vasse 4–0 Dob | the same |
| rounds on average | 6.9 | 6.8 |
| over by the end of round 3 | 0 | 0 |
| mirrors won by west / east | 4 / 2 | 3 / 3 |
| stalled units | 493 | 290 |
| armies met, columns from the middle | 8.9 | 8.4 |

The full spec's maps (`--parts saves`, `2026-12-20-build-range-8-maps.json`) played the same, battle for battle: their
battlefields are set up by hand, so nothing is built under the build range.

## The Pocket

The Pocket is the smallest map, and at 8 tiles the two Nexuses' build ranges meet in the middle. It is not in the
spec, so it was played with the `skirmish` command, seeds 1 to 8, Vasse (west) against Dob (east):

| Scripts | 6 tiles | 8 tiles |
| --- | --- | --- |
| agro against defensive | Dob 8–0, 2.0 rounds; none in round 1 | Dob 8–0, 1.8 rounds; seeds 1 and 7 over in round 1 |
| steady against steady | Vasse 8–0, 3.0 rounds | the same |
| agro against agro | Dob 8–0, 4.0 rounds | Dob 6–2, 5.1 rounds |

At 8 an aggressive script builds next to the enemy's base, and a battle can end in round 1.

## What it means

On the Crossing, 8 tiles changes no winner; armies meet a little nearer the middle and stand blocked less. On the
Pocket, the sides can build into each other. Mario kept 8 (2026-12-20); a larger area on each side's own half of the map
waits for its own session, with workers and resources. Scripted players say nothing about how 8 feels to place by hand.
