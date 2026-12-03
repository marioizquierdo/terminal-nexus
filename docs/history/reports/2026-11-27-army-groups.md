# Army groups, measured — 2026-11-27

**The question**: do army groups (the half-speed rule within an army group, an army group forming up when it
arrives at its rally point, the regroup by army group with reinforcement units) leave the game as fair as it was,
and do they put an arriving army in ranks?

**The thresholds, written before the code**: on both maps, `steady` against `steady`, every Commander pairing, seeds
1-12, 8 rounds, neither end of the map wins more than 65% and every battle ends within its rounds; and a mixed army
group that arrives at its rally point stands with every melee unit no further back than any ranged unit
(`sandboxes/movement/army-group-forms-up.save.json`, held by `tests/march.test.ts`).

Before is `d04ab7d2` (the rally point session merged); after is `760f8ae5` for the tallies and sandboxes and
`d054a8b2` (the same battles byte for byte, only faster) for the kept runs.

## The whole game: both thresholds held

```bash
node bin/skirmish.ts --map <crossing|pocket> --p1 script:steady --p2 script:steady --commanders all --seeds 1-12 --rounds 8 --play-to end
```

| | West won | East won | By a Nexus falling | Rounds on average |
| --- | --- | --- | --- | --- |
| The Crossing, before | 36 | 36 | 54 of 72 | 6.3 |
| The Crossing, after | 35 | 37 | 48 of 72 | 6.7 |
| The Pocket, before | 39 | 33 | 72 of 72 | 3.6 |
| The Pocket, after | 34 | 38 | 72 of 72 | 3.4 |

By pairing (every battle both ways round):

| Pairing | Crossing before | Crossing after | Pocket before | Pocket after |
| --- | --- | --- | --- | --- |
| Vasse against Averno | 4-20 | 3-21 | 11-13 | 12-12 |
| Vasse against Dob | 24-0 | 24-0 | 16-8 | 21-3 |
| Averno against Dob | 24-0 | 24-0 | 22-2 | 21-3 |

No battle ran past its 8 rounds and none was drawn. On the Crossing fewer battles end with a Nexus falling (Vasse
against Averno: 3 of 24, from 8), so more are decided on Nexus health after round 8. On the Pocket Dob wins fewer. No
balance is changed here (the owner's word, F341: UX first); the pairings are leads for later, not results.

## The quick spec and the full spec's maps

```bash
node bin/measure.ts compare docs/history/measurements/2026-11-26-before-army-groups-quick.json docs/history/measurements/2026-11-27-army-groups-quick.json
node bin/measure.ts compare docs/history/measurements/2026-11-27-before-army-groups-maps.json docs/history/measurements/2026-11-27-army-groups-maps.json
```

- **Duels** (18, the Crossing): every pairing's winner the same (Averno 4-0 Dob, Averno 4-0 Vasse, Vasse 4-0 Dob), the
  mirrors the same (west 2, east 4). 9 ended by a Nexus falling, from 10; 6.9 rounds on average, from 6.6.
- **Route sandboxes**: every one byte for byte as before.
- **Missions**: one verdict moved. Averno's test level with nothing built is now lost in round 5 (won before); its
  defended base still wins, with 5,052 unit-ticks blocked, from 761. Story leaves the game in the next pull request
  (F325), so this is recorded, not chased; the cleanup queue's "curve levels' empty-base walk" item said this level was
  the one closest to tipping.
- **The full spec's maps**: 21 of 60 sandboxes play differently; three change their result. `march-lines` now ends
  with B's Nexus falling (the closed-up ranks arrive sooner). In `mortar-burning-ground` the block's army group arrives
  at its target just before the first shell, starts toward its ranks and stands a row looser when the fire lands, so
  one trooper outlives the round (a draw, from a win at tick 200). In `bench-sky-ground-asymmetry` the flak trooper and
  the grunt march as one army group, the flak trooper waiting for the grunt to get ahead, so the skyraider meets them
  in another order and kills the flak trooper (a draw, from a loss at tick 80). The rule each sandbox is about holds,
  and its test passes.
- **The engage sandboxes** (`sandboxes/engage/`): every winner the same, losses within one unit.

## Cost

A tick took 0.88 ms on average with 4 processes side by side, from 0.73 ms (+21%). The first build was twice as slow
over three battles (6.5 s against 2.8 s); working out an army group's arrival, its forward line and its nearest enemy
group once a tick brought it to 3.8 s, part of which is battles that now last longer. The routing timing test still
passes.

## What changed on screen

Round 1 on the Crossing, nine seconds in: before, the army stands in a clump round its rally point, a marksman in
front; after, it has arrived and stands in ranks on the rally point facing the enemy, troopers and Vasse in front,
marksmen a rank behind, and the round fast-forwards. A side that held at home all round needs no walk between rounds:
the regroup lays out the slots it already stands on.

## Found while building

- **"Engaged" by sight alone let a group form up under fire.** A mortar shells from beyond a unit's vision; the block
  counted as arrived, and every trooper that burned to death changed its membership, so the ranks were laid out again
  and the block kept shuffling in the fire ("stuck, circling"). An army group is now also engaged while a member stands
  where an enemy's attack reaches it.
- **A rally point on a building** (a Nexus) put the front rank inside the building: the front rank now stands on the
  ring just in front of it.
- **Two armies back to back walked home** (found preparing the owner's playtest): the rule that holds two facing fronts
  6 columns apart read an army at the enemy's Nexus and the enemy's raid in its own base as overlapping fronts, and
  pushed both 22 columns back between rounds. Fronts are now held apart only when each side's main army group faces the
  other's (`tests/regroup.test.ts`).
- **Ranks swung between two enemies** (found the same way): an arrived group faced the enemy group nearest its members,
  and with a turret to the north and the enemy Nexus to the east about as far off, the troops' own steps toward their
  slots swapped which was nearer, and the ranks rocked without end. A formed group now faces the enemy group nearest its
  rally point, which stands still (`sandboxes/movement/army-group-faces-turret.save.json`).

After both fixes, the same tallies: the Crossing 35-37 (50 by a Nexus falling, 6.6 rounds), the Pocket 34-38 (Vasse
against Averno 10-14, Vasse against Dob 21-3, Averno against Dob 23-1). The kept quick and maps runs predate them.

## What scripted players cannot say

Whether ranks that form up on arrival read as an army holding ground, and whether reinforcement units falling back to
their building read as sensible, is the owner's to judge by playing.

## The fifth round of feedback, 2026-12-03

The owner played `main` and sent four points ([the log](../feedback/2026-11-25-rally-point.md), the fifth round). Three
still happened on this branch; all four are built here.

**The regroup, rewritten.** Thresholds written before the code, counted over 84 round ends of 24 Crossing battles
(`steady`, `agro` and `defensive` scripts; each round's end replayed under the rules before and after):

| | Before | After |
| --- | --- | --- |
| Units fighting at the round's end that end the regroup nearer the enemy's Nexus | 343 of 1,271 | 56 of 1,360 |
| ... of them more than 10 nearer (walked into a base) | 111 (largest 26) | 0 (largest 7) |
| Units standing on their slot when the regroup ends | 80.1% | 98.0% |

The threshold set first was "none nearer"; it is not met to the letter. The 56 left are a row's shift while the ranks
form, and a fighting group that steps back within reach of its main group, which held, and forms up in its ranks a
little ahead of where its own step back stopped (largest 7, about three tiles).

**The alert range.** `sandboxes/movement/alert-range.save.json`: an army group on its rally point, a raid on its
Barracks 10 tiles off. First strike 85 ticks after the raid's first hit before, 26 after (threshold: 60); the Barracks
fell before, stands after.

**The whole game** (`steady` against `steady`, every pairing, seeds 1-12, 8 rounds): the Crossing 36-36, the Pocket
33-39, no draws, every battle in its rounds. The pairings moved: on the Crossing Averno beats Vasse 24-0 with no Nexus
falling (every battle to round 8), on the Pocket Vasse beats Averno 20-4. Balance waits (his word of 2026-11-26); recorded as leads.

**The quick spec and the full spec's maps** (`2026-12-03-regroup-and-alert-*.json`; Story's levels have left the
quick spec): every duel's winner the same; mirrors 4-2 (2-4 before, six battles); a tick 1.05 ms (0.88); units stand
blocked longer (362,233 unit-ticks from 275,554) as army groups answer fights together. On the maps, the flyer against
ground sandbox is back to its first result.

## Why Averno now sweeps Vasse on the Crossing, and what a tick costs

**The sweep is a stalemate, not strength.** On `main` Averno already beat Vasse 20-4 there (`steady` scripts, seeds
1-12, both ends); before the fifth round 21-3; after it 24-0. Every battle now ends after round 8 "by damage": neither
Nexus takes a point. Before, Vasse's three wins were on Nexus health (seed 9: her army broke through in round 6 and hit
Averno's Nexus for 231). Two changes meet: a fighting army now steps back between rounds instead of keeping its front
at the enemy's door, and the alert range pulls each army into the nearest fight instead of past it. Rounds become field
battles nobody breaks, and the tiebreak, damage dealt, goes to the army that trades better in the open. Queued as a
lead (next-steps), since balance waits.

**A tick.** Over the same three Crossing battles, the battle engine's time went from 2.29 s on `main` to about 3.0 s;
army groups' own work is about 0.07 ms a tick, some 25 ms per 30-second round: invisible on screen, felt only in bulk
runs. Working them out once or twice a second would mean keeping them in the battle state (every save and pin moves)
to save at most that. Instead, the ground a body could walk to round the rock is now kept per map, not worked out every
tick (the alert range's check fell from 77 to 20 ms over those battles).
