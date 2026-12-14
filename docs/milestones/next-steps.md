# Terminal Nexus — next steps

*What waits on Mario, the small carry-over from finished work, and the cleanup queue. Delete an item when
it is done.*

## Waiting on Mario

**At most five asks** (the validator counts them), because his time is the scarcest thing the project has. Each says
whether it is to **play**, **watch**, **decide** or **do**, and about how long it takes; each was tried by an agent first.
A new ask replaces an old one or waits its turn. Asks retired on 2026-11-12, and where each went, are in
[the history](../history/retired-asks-2026-11-12.md).

- **Play, about ten minutes: the Skirmish session** (the milestone's own test). `./bin/terminal-nexus.ts`, `1`
  Skirmish, `1` New game: pick a map, a Commander and who plays each side (`Scripted: agro`, `defensive`, `steady`), `s`
  to start. Play a round or two, then Esc, Esc, `v` to Save game. Quit, start again, `1`, `2` Load game, open your save
  and carry on; or change p1 to a script (`1` on its row) and watch both scripts play. Press `!` wherever something
  confuses you: the note saves that very moment. Every game is also recorded on its own now: Load game lists it as
  `recent` with its time, and a Round row opens any round it reached. Then ask me to play your save on with scripts on
  both sides, or to look at any recent game.
- **Play, about fifteen minutes: the rally point and the prelude** (from your three rounds on it).
  `./bin/terminal-nexus.ts --map crossing --p1-commander vasse --p2-commander vasse --p2 script:steady`, Esc skips the
  opening lines. Build, press `s`: the cursor flies to the rally point in front of your base; move it or not, Enter.
  Watch both sides' arrows and the enemy's new buildings come in, then the fight. Since army groups, an army that
  reaches its rally point with no fight in range forms up there in ranks facing the nearest enemy (melee in front,
  ranged behind); a fight within 12 tiles of an army group calls it away and it comes back after; between rounds a
  fighting army steps back for 2 seconds and forms up where it stands, and stragglers head for their army or their
  building. Try a home rally point against `--p2 script:agro`: does the army answer raids on the base, and does the
  enemy step back out of it between rounds? Do the ranks read as an army holding ground? Between rounds, read what the battle destroyed; the game menu's `w` replays the
  last battle. A round that settles fast-forwards, labelled; any key slows it back. The view now goes to the enemy's
  new buildings while they come in and back to your Nexus for the fight: press `d`, find Prelude camera, and flip
  `enemy` (the default) against `yours` (the old view, on your Nexus). Which do you want?
- **Watch, five minutes: troops at a narrow door.** `npm run skirmish -- --load sandboxes/engage/engage-gap2-melee-vs-mix.save.json --play-to next --show 0,60,120,240,end`,
  then the same with `engage-gap2-airmix-vs-mix`: twelve troopers lose at a door two rows wide, and the same
  number with half of them in the air win. Does that read as good ground (a choice that matters) or as air too strong
  where the ground is tight? Does a unit that keeps its target read as commitment or as stubbornness?
- **Decide, one line: which terminal do you play in?** A key drawn pressed while it is down, acting on its release,
  needs a terminal that reports releases: kitty, Ghostty, WezTerm, foot or Alacritty do; macOS Terminal does not, and
  there a key acts on its press with only a flash. If yours does not, the choice is to live with the flash or to play
  in one that does.
- **Do, one minute: turn on GitHub Discussions** (the repository's Settings, General, Features) with an Announcements
  category, so the About screen can point friends to it when they play. Why this and not Discord:
  [the parked feedback pipeline](../history/reports/2026-10-01-feedback-pipeline-parked.md).

## Carry-over

Small, none blocking. What rounds on PERIMETER left unfinished is in
[the first missions' milestone](milestone-10-first-and-second-missions.md), which waits with Story.

- A rarity on a Nexus Pulse card should read at a glance by a mark the monochrome floor keeps, not only by its style
  role (from the retired Nexus Pulse milestone).

**From step 8A's third round** ([Mario's notes](../history/feedback/2026-10-04-commander-round-3.md)):

- Only Nexus powers carry rarity and role, though the game modes design says every card does from the day it is
  authored: `tier` waits for Story's technology choice, which gates by it, and buildings carry no tags until something deals them.
- The army loader does not check that a Nexus power's line fits a panel row (28 columns at 80 × 24).
- The units' and buildings' definitions (stats, footprints) are still TypeScript in `src/content`; an army
  names them by id. Moving them into the army files is the next step for content.
- A claude.ai link cannot carry `#at=`; the published page opens a place through a demo's route instead.

**From the colour work of 2026-10-15** ([the colour depths](../history/feedback/2026-10-15-drop-16-colours.md) and
[the background](../history/feedback/2026-10-15-colours-and-background.md); the lessons file has the reasons):

- The ANSI writer sends the whole frame every time. With the game's background painted that is about 13 KB for a
  104 x 30 truecolor frame (8 KB before) and 24 KB at 200 x 60, a few milliseconds to build: nothing locally, but a
  diff against the last frame (only the cells that changed) would be the first thing to do for play over SSH.
- At 256 colours a faint wash (a territory's tint, a half-faded `player.a`) lands on the nearest of very few dark or
  pale colours, so it can read greyer or pinker than in millions. The matching is by how colours look now and the
  hue is kept down to a faint tint, but the cube is coarse at both ends; nothing more is tuned for it.
- The light theme's muted text is the palette's quietest readable text, 2.15:1 against the paper after its dim (the
  dark theme's is 2.9:1); the palette test holds 2:1. Darkening it costs the hierarchy with `chrome.value`.
- `NO_COLOR` (and `FORCE_COLOR`) are not read: the first-launch guess is `COLORTERM` and `TERM` only.
- The committed pictures under `docs/` were taken before the game painted its background (each carries its own page
  backdrop), and are regenerated, not rewritten, the next time a round touches them.
- OpenTUI's background is drawn through the test harness only; its live backend runs under Bun on a real terminal,
  and nobody has looked at it there since.
**From step 6C** ([the Barracks report](../history/reports/2026-10-01-barracks-trains.md) has the outcomes):

- A recipe costs nothing and nothing competes, so the seeded contention process is not built; it comes with
  cost and supply in the worker economy.
- A building spawns in a mission's battles, and in a Battle Round sandbox, as its army's card says (Mario's
  decision, [Q94](../history/answered-questions.md)); a map that merely has a barracks on it in the Build Phase does not.

**From the Build Phase and the menu spike** ([report](../history/reports/2026-09-30-menu-spike.md)):

- The restart-needed message has no live trigger: no Experiment needs a restart today. When the first
  one appears, play it.
- The Controls page is written by hand (`controlsPage`, `src/build/help.ts`): a new key needs a line there
  as well as in `src/build/keyboard.ts`. A test holds every bracketed key a hint names to a real binding;
  the page's own lines are checked by eye.
- Three same-state tests click tiles chosen outside the click's edge zones (build-phase, build-nexus,
  build-experiments); if the edge zone changes, move those tiles.
- The committed plan's fallback panel still prints `[esc] menu` beside the top bar's own `menu [esc]`;
  it only shows when no Battle Round can start. Removing the line is one edit.
- **Polish navigation in a session of its own** (his request, third round of menu spike feedback): tune
  the hold cadence to his feel and play Key releases `auto` against `off` in iTerm2, then take the rest of
  the list in [`input.md`](../system-design/input.md) (a learned hold window, a hold that starts without
  waiting for the first repeat, the title menu's timing).

## Cleanup and refactor queue

| Item | Why | Size |
| --- | --- | --- |
| The Build Phase capture script still drives the old menu | `scripts/capture-build-phase-screenshots.mjs` presses keys and waits for text (`[e] Explore Map`) from before the map-first screen; its lines are marked stale-ok. Rewrite its scenes for the map at rest, the popups and the notice, or retire the scenes the skills no longer use | small to medium |
| Rename the code to the glossary's words | Mario wants the code to say what the glossary says, soon after the glossary pull request merges: the list is the glossary's "Code names to rename" (rally point and area, build actions, building layout, range, building, battle, slots), one pull request each with the cleanup each finds; the movement states, the round number and the build menu item are done. Then delete that section | medium |
| Battles on the Crossing stall | Since the regroup steps a fighting army back and the alert range pulls armies into the nearest fight, `steady` against `steady` on the Crossing never touches a Nexus in Vasse against Averno (24 battles to round 8, decided on damage). Watch whether a player breaks through; if not, look at what lets an attack carry (from the army groups report) | small to medium |
| What only missions fed, still in the view | Story stopped (2026-11-26), and nothing draws these now: the raid forecast (its panel, trail and troops' target, `src/view/raid-panel.ts`, `src/view/troops-post.ts`), a mission's verdict on the result (`MISSION COMPLETE`), the round's own words (`BuildContext.roundText`) and named places (`landmarks`), and the word *mission* in the view's types (`MissionRound`, `MissionEnding`, Settings' `mission` section id). Remove them, or keep them for Story's return and say so | small to medium |
| Map files still declare a `hold` area | Nothing reads it since the rally point replaced the stance; remove it from the map format, the maps and the docs, or give it a job | small |
| The Save game test fails on a Mac | It types the temporary folder's path into the game, and macOS's has a capital letter the key script turns into something else; type a lower-case folder or pass the path another way | small |
| A headless mirror runs past its rounds | `skirmish --map crossing --p1 script:steady --p2 script:steady --commanders all --play-to end` without `--rounds` ran for a day; one battle reported round 100 though the default is 8. Find why, and make a run that cannot end say so | small to medium |
| The routing timing test on CI | "a tick's worth of fields … fits well inside a frame" (11 ms) failed once on a slow GitHub runner and passed on a re-run; measure its spread on CI before deciding anything, never loosen it blindly | small |
| A `ScreenHost` interface and an `InputEvent` with `phase` | Fewer TTY fakes, real key releases, gamepad and touch-hold | see [`portability.md`](../system-design/portability.md) |
| A host-conformance test: run a key script through the terminal path and the page (headless Chromium) and compare frames | Turns the by-hand check we did into a test; Milestone 20 needs it before friends play the page | small to medium |

## Not measured yet

- iTerm2: key releases (the probe), Option and Esc handling as measured in step 5A's table, OSC 52 clipboard once "Applications in terminal may access clipboard" is on.
- Any terminal but iTerm2 and tmux: WezTerm, Ghostty, kitty, Alacritty, Windows Terminal, GNOME/VTE.
- The playtest page on a real phone and on an iPad with a hardware keyboard (Esc, Option).
- The thin map-edge glyphs on a terminal font that lacks box-drawing weights.
