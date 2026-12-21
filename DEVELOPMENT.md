# Developing Terminal Nexus

The practices manual: how to run, develop, test and see the game, how work is planned and tried, how Mario's
feedback flows back in, and how a design change lands. Start at section 2, the order a change is developed in. Each
section says what the practice is and why it is shaped that way; the exact runnable procedures are the skills under
`.claude/skills/`, linked from the practice they serve. Nothing here is history; the dated record is `docs/history/`.

## 1. Toolchain and commands

Node 22.18 or newer, or Bun 1.3 or newer, run the TypeScript sources directly. **There is no build
step**, so relative imports carry explicit `.ts` extensions and the code stays inside erasable-syntax
TypeScript (no enums, no parameter properties). `tsconfig.json` is for type checking and editors.

```bash
npm install         # only type checking and the OpenTUI backend need it; the battle engine has no dependency

npm run typecheck   # tsc --noEmit, then the browser page's one DOM file against tsconfig.web.json
npm test            # Node's runner over tests/*.test.ts
npm run test:bun    # the same suite under Bun, one file at a time
npm run check       # ./scripts/check-repository.sh — the repository validator
npm run test:all    # typecheck, then both runtimes: what to run before every push

# skirmish — the game, headless, for agents and tests (--help is its manual; the skirmish skill has the procedures).
./bin/skirmish.ts --map crossing --p1 build: --p2 script:agro                         # a new battle: p1's brief
./bin/skirmish.ts -f s.save.json --p1 build:b.json --play-to next                     # a round played from a save
./bin/skirmish.ts --map crossing --p1 script:steady --p2 script:steady --commanders all --seeds 1-6 --play-to end
./bin/skirmish.ts --load sandboxes/rules/melee-kill.save.json --play-to next --show 0,end --log-level info   # a battlefield set up by hand

# measure — many battles, the same way before and after a change (measurement.md, the remeasure skill).
node bin/measure.ts run --spec quick --jobs 4

# terminal-nexus — the game. No map: the title menu, or the place a route names (--help lists them).
./bin/terminal-nexus.ts                                                      # the title menu
./bin/terminal-nexus.ts --at settings                                        # a title menu screen: settings, about
./bin/terminal-nexus.ts --at 'skirmish?setup=new'                           # the setup screen: map, Commanders, who plays, Start
./bin/terminal-nexus.ts --at 'skirmish?setup=load'                          # Load game: the saves folder, then saves/
./bin/terminal-nexus.ts --at 'skirmish?seed=7'                              # a Skirmish: Vasse against Dob Hunter's balanced script
./bin/terminal-nexus.ts --load mine.save.json --p2 script:rush              # a save (Esc, Save game), another script in p2
./bin/terminal-nexus.ts --load saves/mirror-vasse.save.json                 # both slots scripts: spectating
./bin/terminal-nexus.ts --note ~/.terminal-nexus/notes/<note>.note.json     # a playtest note (!), at its moment
./bin/terminal-nexus.ts --load saves/starter.save.json                       # the starter map: the Build Phase's test base
./bin/terminal-nexus.ts --load saves/crossing-new.save.json --settings "$(pbpaste)"   # start from a pasted settings export (or 'keyReleases=off&reducedMotion=true')
./bin/terminal-nexus.ts --load saves/crossing-new.save.json --keys "Esc n Enter build:1 Enter"  # open already in a state (Esc skips the opening lines)

bun scripts/build-web.mjs                                             # the browser playtest page
```

**A route** names a place in the game the way a web address names a page, without the site: the place, then `?` and
`name=value` pairs joined by `&`. The title menu's places are `menu`, `settings`, `about` and the Skirmish screens
(`skirmish?setup`, `skirmish?setup=new`, `skirmish?setup=load`); a Skirmish is `skirmish`, `skirmish?seed=<n>` or
`skirmish?load=<file>` (Story's `story?mission=<id>` waits with Story). Quote a route on a command line, since the shell reads `?` and `&` itself. The same routes serve the game's `--at`,
the scripted playtest's `--at`, the browser page's `#at=` and a demo's `at`; each title menu row names the route it opens; a route that is not a place is refused with
every problem at once and what exists instead. The grammar and its table, where adding a place is one entry, are
`src/cli/route.ts`; a route is read with the settings text and the key script as one launch, the same way for all four
(`src/cli/launch.ts`). Save game (Esc, `v`, on a Skirmish) writes a save into `~/.terminal-nexus/saves/` (or the folder its
name gives), and `--load <file>` opens it again. An argument the game does not read is refused.

Versions are pinned in `package.json` and `.github/workflows/ci.yml`. Notes that no file confesses: Node runs
TypeScript with no build step from 22.18; Bun runs the same sources to the same hashes; `typescript` and `@types/node`
are for type checking only; `@opentui/core` is the terminal backend and its native core loads under Bun, not Node;
`gifenc` and `pngjs` are dev-only (GIFs of a scripted playtest; "is this shot unchanged?").

Each command's manual is its `--help`; the skills under `.claude/skills/` are the procedures that use them.

### The display options

Four things decide how the screen is drawn, and each has one name everywhere, so a search for the flag finds
the setting, the field and the log property:

| Flag | Setting (Settings screen) | Saved field and export key | Values | Default |
| --- | --- | --- | --- | --- |
| `--colors` | Colours | `colors` | `monochrome`, `color256`, `truecolor` (the screen says none, 256, millions) | what the terminal advertises on a first launch (`COLORTERM`, then `TERM`), else `monochrome` |
| `--theme` | Background | `theme` | `dark`, `light` | `dark` |
| `--glyphs` | Symbols | `glyphPack` | `ascii`, `unicode` | `ascii` |
| `--reduced-motion` | Reduced motion | `reducedMotion` | on or off | off |

`--colors` was called `--capability` (`ColorDepth` was `CapabilityMode`): a saved settings file and a pasted
export written under the old name still read, and the old flag is refused with the new name. In code, `ColorDepth`,
`COLOR_DEPTHS`, `parseColorDepth` and `detectColorDepth` live in `src/terminal/display.ts` and
`src/cli/terminal-nexus.ts`, and a function that draws takes a `colors` argument.

The game takes the four above and `--backend auto|ansi|opentui`. The playtest and screenshot scripts take `--colors`, `--theme` and `--glyphs`
too. Each program refuses an argument it does not read, and a retired one says what changed (`--tile-width`:
a tile is one column at every size; `--capability`: it is `--colors`). ASCII and monochrome are the floor;
everything above them is fidelity, never information.

**The game paints its own background** (the screen's colour; "ground" in this project is the terrain). At 256
colours and in millions every cell has a fill, the theme's background unless a cell brings its own, so the
game looks the same on any terminal theme, the light theme works on a black terminal, and a fade or a
see-through mix blends toward a colour that is really there. Only `--colors monochrome` leaves the terminal's
own colours alone, and `--theme` means nothing there. So try a colour change in both themes and on a terminal
whose colours are *not* the game's (a light one, Solarized); a picture from the playtest script
(`scripts/playtest.mjs --theme light --colors color256 --png final`) is the quick way, since it draws the
background the way a terminal would.

**Where a colour change goes.** A new role is a row in each theme's table in `src/view/roles.ts` (the one
table every depth is made from) and nowhere else; nothing is authored per depth. Then `tests/palette.test.ts`
says whether it meets the bar (3:1 against the background, within a Delta E of 12 at 256 colours, hue kept, the
two sides apart for a colour-blind player), and a nudge of a few points toward the xterm cube is the fix when
it does not. There are three colour depths (monochrome, 256 colours, truecolor) and no sixteen-colour one, so
a change is looked at in truecolor, and in 256 colours and monochrome now and then (see
[`presentation.md`](docs/system-design/presentation.md)).

## 2. Developing and testing a change

A change is developed in this order: its measurement first, the build with a second count beside it, the same
measurement after, testers with a goal, and only then Mario. Each step ends on a condition you can check.

1. **Write the measurement before the change.** Write down the number it should move or the rule it must not break,
   with a threshold: "the side ahead after round 2 wins less than 70%", "engagement damage equals total damage". Pick the
   layer the change lives at and the check that reads it there: an engine rule on a battlefield set up by hand (a sandbox),
   the whole game through the **`skirmish` command** (Nexus, credits, rounds, who wins), the power curve through the
   **`measure` command** ([`testing.md`](docs/system-design/testing.md), unit tests and verifiers). *Done when* the sentence, the threshold and the command that counts it are written in the
   step's notes or the pull request, before any code.
2. **Take the before.** Commit first, then measure with the instrument step 1 named, on its own record:
   - **Whole game:** both maps, `crossing` and `pocket`, over seeds: `npm run skirmish -- --map <map> --p1 script:steady
     --p2 script:steady --commanders all --seeds 1-12 --play-to end > <date>-<what>-<map>-before.txt` (the `skirmish`
     skill). The tally is the record: the file name carries the date, and its first line the commit (`git rev-parse --short HEAD`).
   - **One rule, effect, movement or ability:** a sandbox played by the `skirmish` command, its log kept:
     `npm run skirmish -- --load <sandbox> --play-to next --log before.log --log-level info`, on a copy of the sandbox
     for each seed the question needs.
   - **The power curve or a route:** the kept run, `node bin/measure.ts run --out before.json` (the
     [`remeasure`](.claude/skills/remeasure/SKILL.md) skill, [`measurement.md`](docs/system-design/measurement.md)).
   *Done when* the before is saved with its date and the commit it ran on (no `+uncommitted`), for both maps when it is a
   whole-game measurement. Records kept for history go in `docs/history/measurements/`.
3. **Build it with its second count**, at the lowest layer that can hold it ([`architecture.md`](docs/system-design/architecture.md),
   the layers). Each new reading comes with a second way to count it, and that check is an
   invariant test ([`testing.md`](docs/system-design/testing.md), invariant tests). Every option you add refuses a value it
   does not use, or says what is not done, and is registered in `src/cli/args.ts` with a test that it arrives. *Done when*
   each new reading has a test that goes red when you break the reading, and each option refuses odd input.
4. **Take the after and compare**, with the same instrument, commands and seeds: two skirmish tallies side by side; two
   logs with `diff`; a kept run with `node bin/measure.ts compare <before> <after>`. Sort what the change broke
   before fixing any test (the `remeasure` skill; "Things that bite" below). *Done when* the number from step 1 met its
   threshold (on both maps, for the whole game), or the notes say what moved instead and why; a result the change makes stale
   is marked superseded ([`measurement.md`](docs/system-design/measurement.md), when a measurement goes stale).
5. **Send testers with a goal.** After the step, run three or four tester agents, each with one goal: audit a reading by
   counting it two ways, play to win against a script, break the command with odd input, check the documents against the
   code. Sonnet for most; one Opus at a milestone's end, for contradictions and adversarial play. The briefs, and what each
   model is good at, are in [`testing.md`](docs/system-design/testing.md), tester agents. *Done when* every finding is
   fixed or registered with a recommendation, each fixed one is held by an invariant test, and what was learned is in
   `docs/history/lessons-learned.md`.
6. **Hand Mario a build that works.** Only now play it yourself (section 3), then ask, and only for what numbers cannot
   reach: whether the rally point feels strategic, whether the screen reads, whether a battle is fun (section 6). *Done when* the
   pull request carries the numbers that held, the testers' findings that were fixed, and the asks, each tagged play,
   watch, decide or do.

**Run both runtimes before every push** (`npm run test:all`). Node's runner takes the whole glob at once and isolates each
file; `bun test` runs one file at a time through `scripts/run-tests.sh`, because its `node:test` shim rejects a test
registered while another file is running and lacks `t.skip()`. Cross-runtime agreement is the only cheap test of the
serialization and iteration assumptions many runs on one runtime never catch. What the suite proves, by area, is in
[`testing.md`](docs/system-design/testing.md).

Things that bite:

- **Bun has a 5000 ms per-test timeout; Node does not.** A test whose cost scales with the fixture
  count (`for (const name of sandboxFiles())`) creeps up on it silently. Give it an explicit
  `{ timeout: 120_000 }` (third-argument form; identical under Node). Run the Bun suite once before
  adding a sandbox.
- **Timing tests flake under load.** With agents building in parallel, or a measurement playing in the background,
  the frame-budget tests fail and pass alone. Re-run the file alone after the load ends; never loosen a test to make a
  busy machine pass.
- **A rule change can fail dozens of tests at once.** Sort them before fixing any: a pin that moved is re-pinned
  with its reason in its comment, a test whose premise the change broke gets a fixture that isolates its rule, a
  test whose inputs no longer reach its meaning gets new inputs from a probe; none is loosened or skipped (the
  `remeasure` skill).
- **A red assertion in the live-loop test looks like a hang.** `tests/lifecycle-build-phase.test.ts` leaves
  the terminal loop running when an assertion throws, so Node never exits. Run it alone with
  `node --test --test-timeout=30000`.
- **A flag that ignores its input is a bug.** The game's parser takes an unknown option for a flag; every command
  refuses what it does not read, and every value-taking option of the game is registered in `src/cli/args.ts`.
- **Probe on a copy.** `git checkout <file>` undoes everything uncommitted in it, a whole rewrite included; commit first.

The validator, `./scripts/check-repository.sh`, is the cheapest reviewer and runs in CI. It checks
the required files, that exactly one milestone is current and names its step, that every question
id cited resolves and every open question has a recommendation, that only RULE, GUIDANCE and IDEA
exist as markers, that retired words stay retired outside `docs/history/`, and that links resolve,
fences balance and the tree has no whitespace errors. Add a check whenever you catch yourself
remembering a rule instead of relying on one.

## 3. Seeing a change

A passing test says nothing about spacing, density or where the eye goes. Look.

**A Skirmish is where a change is seen** ([`game-modes.md`](docs/game-design/game-modes.md), one battle on screen or not).
Headless, a Skirmish is played from a save file, a round a command: `npm run skirmish -- -f <save>` prints the brief,
`--p1 build:b.json` checks a slot's build actions, `--play-to next` plays the round and saves the next Build Phase, and `--p2 script:rush`
changes who plays a side (the command's manual is `npm run skirmish -- --help`; how a verifier uses it is
[`testing.md`](docs/system-design/testing.md)). On
screen, `--load <save>` opens a save at its Build Phase, `--at 'skirmish?seed=<n>'` a new battle against Dob Hunter's
`balanced` script, and `--at 'skirmish?setup=new'` the setup screen; open a mission by its route only when the change is
about a mission. Which save shows what:

| Save | Shows |
| --- | --- |
| `saves/crossing-new.save.json` | A new battle, round 1: the opening lines, the first hand, an empty base (the scripted playtest's start) |
| `saves/crossing-round-4.save.json` | Three rounds in: bases built, armies regrouped, a Commander's return, Save game offering its own name |
| `saves/mirror-vasse.save.json` | Both slots scripted: spectating, the result naming a winner |
| `saves/pocket-short.save.json` | Four rounds on the small map: a whole battle to its result and `[m] Setup screen` in minutes |
| `sandboxes/<folder>/*.save.json` | One Battle Round from a battlefield set up by hand, one rule each: played and drawn by the `skirmish` command (`--play-to next --show 0,end`), not on the game's screen |

**The scripted playtest** (`node scripts/playtest.mjs`, the `playtest` skill) presses keys on the game's screens
without a terminal — a Skirmish from `saves/crossing-new.save.json` unless told otherwise, the title menu from a title
route, a mission from its route — follows the game from screen to screen (New game's Start opens the battle, a
result's `[m]` comes back to the setup screen), and keeps what the screen showed after every key: text for every step
in `.playtest/<name>.txt`, PNGs on request (`--png final`, `--png all`), an animated GIF of the whole
sequence (`--gif`). Keys go through the real keyboard and mouse adapters as the bytes a terminal
sends, one at a time, and every frame comes from the composer the live screen uses, so there is no
capture race. `--at <route>` opens a title menu screen (`menu`, `skirmish?setup=new`, `skirmish?setup=load`), a
mission at a round (a later round as a player who builds nothing reaches it, so a picture of round 3 needs no keys at
all) or a Skirmish (`skirmish?seed=<n>`), `--load <save>` a save with `--p1`/`--p2`, and `--note <file>` a playtest
note at its moment; `--settings "<text>"` starts from a pasted export; `--activity [filter]` prints what the
run recorded in the Activity Logs, as the game's window would export it; `--size`, `--colors`,
`--theme` and `--glyphs` set the terminal. The key names (`Down`, `S-Left`, `Name*N`, `Name~MS`, `wait~MS`,
`click:X,Y`, `Right/release`) are at the top of `src/playtest/keys.ts`.

```bash
node scripts/playtest.mjs --keys "Esc n Enter build:1 Enter"                         # a Skirmish from a save: a power, a Hatchery
node scripts/playtest.mjs --keys "Esc n Enter build:1 Enter" --gif --png final --name hatchery-run
node scripts/playtest.mjs --keys "Esc n Down Enter s s wait~1000*20"                # a Battle Round, twenty seconds in
node scripts/playtest.mjs --at skirmish?setup=new --keys "1 3 s Esc s"     # the setup screen: the Pocket, both scripts, watched
node scripts/playtest.mjs --load saves/crossing-round-4.save.json --png final   # round 4 as it opens
node scripts/playtest.mjs --note ~/.terminal-nexus/notes/note-20261112-153012.note.json   # a note, at its moment
```

Output goes to `.playtest/`, which git ignores, and so does every capture script's. **Pictures are not
stored in the tree.** A pull request's pictures are committed on its branch under `docs/pr-pictures/`
in one commit, the description links them by that commit's SHA
(`https://raw.githubusercontent.com/marioizquierdo/terminal-nexus/<sha>/docs/pr-pictures/<name>.png`),
and the branch's last commit removes the folder; the repository squash-merges, so `main` never carries
them and the pull request keeps them forever. Keep a GIF under about 300 KB (`--scale 1` quarters it)
and a PNG under 200 KB. A picture worth keeping for the record goes in `docs/history/screenshots/`
with a dated name and a row in its README, one or two per era.

**Screenshots of the real terminal**: `scripts/capture-build-phase-screenshots.mjs` covers the Build Phase at the sizes
that matter (80 × 24, 104 × 30, a wide 128 × 24, and 79 × 24 for the resize gate); most of its shots are composed
in-process through the scripted playtest, a few drive the game inside a tmux pseudo-terminal, because the terminal path
is what they prove, and render the pane to a PNG through the Chromium already present for Playwright. An unchanged shot
is not rewritten: every image records a hash of the page it came from, so a regeneration touches only the pictures a
change shows up in. Set an Experiment by name with `--settings`, never by counting rows.

**The browser playtest page** (`bun scripts/build-web.mjs`, one self-contained HTML file) runs the real menu, Build Phase
and Battle Round through a stand-in terminal, opening on a Skirmish, painted on a canvas, with an on-screen key bar for the
keys a phone lacks. It is a development tool, never a platform: the build fails if anything the page reaches imports a
Node-only module, and a terminal at 80 × 24 stays the acceptance target. It cannot show raw keyboard mode, terminal
cleanup, signals, a real terminal's own key encodings, the OpenTUI backend or frame timing. Publish it as a private
claude.ai page on a pull request only when a change must be played to be judged. It has a text box for each export (the
settings, the Activity Logs), and `--demos <file>` adds a button per demo, each opening the game at a route from a key
script with given settings and saying what to try (`scripts/build-web.mjs` describes the file; a bad route or key script
fails the build; keep a pull request's file in `scripts/demos/` until its question is answered). A copy on disk opens
wherever its address says: `#at=skirmish?map=pocket&seed=3`, with `&settings=` and `&keys=` after it. A claude.ai
link cannot carry an address with `=` in it, so a published page opens at a place through a demo.

**Skirmishes put two armies against each other** (`npm run skirmish -- ...`, the `skirmish` skill): each round both
sides keep a Nexus power and make their build actions blind, then a Battle Round plays between them
([`battles.md`](docs/system-design/battles.md)). Scripts play in one process; a model writes each round's build actions
from its brief (the task to give it is in [`testing.md`](docs/system-design/testing.md), verifying through the `skirmish`
command: a small, cheap model, each pairing from both sides, every round's report read for why).

```bash
npm run skirmish -- --map crossing --p1 script:steady --p2 script:steady --commanders all --seeds 1-6 --rounds 8 --play-to end
npm run skirmish -- --map crossing --p1 script:agro --p2 script:defensive --play-to end --out .playtest/rounds --log .playtest/battle.log
npm run skirmish -- --map crossing --p1 build: --p2 build: --seed 11 --save .playtest/m1.save.json   # one model agent a slot
```

**Measuring a change plays the same battles before and after it** (`node bin/measure.ts`,
[`measurement.md`](docs/system-design/measurement.md), the [`remeasure`](.claude/skills/remeasure/SKILL.md) skill),
written down as one JSON file per run and compared in plain words. Play only what the change can move, with the one
question it must answer; mark what a power-curve change supersedes; check every sentence that tells Mario where to look
against the events (the `skirmish` command's log) before writing it.

```bash
node bin/measure.ts run --spec quick --jobs 4 --question "<what it must answer>"   # a look while working
node bin/measure.ts run --spec full --jobs 4 --routing "<the rules>" --out docs/history/measurements/<date>-<what>.json
node bin/measure.ts compare <before.json> <after.json>
```

**The log is the feedback loop for the battle engine.** The `skirmish` command's `--log-level` writes fixed-column lines
to one stream, `[tick] LEVEL kind subject [-> object] detail...`, at `ERROR`, `WARN` (default), `INFO`,
`DEBUG` or `TRACE`, closed by a `report` line with the outcome, losses and hashes. It grows by adding
kinds, never by reshaping columns. When a test needs structure rather than a story, assert on the events themselves. The Build Phase and the menus have their own record, the **Activity Logs**:
one structured logger (`src/log/`) whose events are declared in `src/log/activity.ts` with a default
level and typed, described properties, and which the game menu's `[a] Activity logs` lists newest
first, filters and exports (the clipboard, and `activity-export.txt` beside the settings export).
`node scripts/lib/key-echo.mjs` prints exactly what each key sends in the
terminal it runs in; `node scripts/probe-modified-keys.mjs` surveys Shift+Arrow and friends. Measure a
terminal before trusting a remembered escape sequence.

## 4. Planning: milestones and steps

Work is planned in **milestones**, tracked in `docs/milestones/`. A milestone answers one question
about the game ("can a player start the Battle Round, watch it resolve, and land in the next Build Phase?")
and is small enough to be played and judged as a whole. Its file holds:

- the question, and what it depends on (named milestones, accepted);
- its **steps**: a checkbox list, each one pull request's worth, each with a definition of done in
  plain words;
- its status (`PLANNED`, `CURRENT`, `COMPLETE`) and, while current, its **current step**.

A step is in one of three states, written under its heading: **not started**, **built** (merged;
waiting for Mario to play it), or **done** (he has played it and said so). `docs/milestones/README.md`
is the sequence, the build order and the reason for it. Only one
milestone is current, and the validator holds the index and the file to the same answer. Milestone
numbers are identities, never an order: read the build-order column.

**A session takes one step.** It starts from the current step, builds it, proves it (tests, a
playtest, pictures), opens a pull request and stops. A step is done when its pull request is merged
and Mario has played it; ticking the box and adding one line to `docs/history/README.md` is the whole
bookkeeping. The next step waits for his word; "time remains" is never a reason to start it. A
milestone is complete when its steps are, and its file moves to `docs/history/milestones/`.
Promoting the next milestone is Mario's call, recorded in the index.

What belongs to no step goes in `docs/milestones/next-steps.md`: what waits on Mario, small carry-over,
the cleanup queue. Delete an item when it is done. Work no milestone owns yet is
`docs/milestones/backlog.md`.

The milestone sequence builds an enjoyable Skirmish first, one system at a time, shows it to people, and builds a
story around it after: the battle before the content, because a played loop early is worth more than any one part being
good. Prefer the honest, connected, ugly step over the beautiful one that dead-ends; playing the whole
thing is what says which part deserved the polish.

## 5. Spikes

A **spike** is a small, throwaway build that answers one question reading cannot: does this architecture absorb fourteen
new unit designs, can the page run in a browser at all. Use one when the design documents disagree, when a recommendation
was written before the thing existed, or when building both sides is the cheapest way to settle an argument.

- Keep it to the smallest thing that answers the question, on its own branch, with the question written at the top of the
  pull request.
- Promote what survives into the real place with its tests; delete the rest rather than leaving a second way of doing
  things.
- Its findings are the deliverable: the pull request description carries them, and a report in `docs/history/reports/`
  (named by date and subject) when they need more than a page. Surprises and discarded approaches come first.
- If it changes the design, change the design document in the same pull request (section 7).

The unit-architecture spike and the menu spike in `docs/history/reports/` are the pattern.

## 6. The feedback loop

Mario plays merged builds, several at a time, and sends long, specific feedback, sometimes with a
pasted **settings export**, an **Activity Logs export** or **playtest notes**. This is the most valuable input the project
gets; the loop is built to turn it around within hours. The exact procedure is the `feedback-round`
skill; the ideas behind it:

1. **Log his words first**, item by item, in `docs/history/feedback/<date>-<round>.md`, each with
   its status and, once done, a plain paragraph of what now happens. Nothing is dropped silently.
2. **Turn it into steps** on the current milestone, split across agents by files, not by feature.
3. **Ask him to feel a choice through an Experiment.** Settings (Esc on the menu, then `s`) lists the
   player's own saved settings and, below them under `d`, the **Experiments**: live-editable, never
   saved, each naming the question it serves. Every setting is declared once with its tier in
   `src/build/all-settings.ts`: *player* (shown and saved), *experiment* (shown for his playtests,
   exported) or *tuned* (a constant). When a choice is his to feel rather than read about, ship both
   answers behind an Experiment defaulting to the recommended one and ask him in the pull request, in
   plain words, to flip it: "press `d`, set Battle Round flash to 300 ms, and tell me which you
   prefer." A new behaviour whose worth is in doubt ships with an on/off Experiment. **An Experiment is
   scaffolding for a playtest, not a feature**: the settings system is what lasts, so a session that prepares
   something for him to play may add a few, and each one it adds is also an ask to settle it.
4. **Ask what happened with an Activity Logs filter.** When the question is not a feeling but an
   interaction ("what did the taps do when it felt slow?"), declare an event where it happens and a
   filter for it at the top of `ACTIVITY_FILTERS` in `src/log/activity.ts`, check with
   `playtest.mjs --activity` that a flow logs it, and ask him to play, open Esc then `a`, export and paste
   it. Remove both once answered, as an Experiment is.
5. **A note is the moment itself.** `!`, on any screen, takes one line and saves a note file (in
   `~/.terminal-nexus/notes/`; the browser page copies it): the round as its Build Phase opened, every command pressed
   since with its time, the screen as text, the settings and the last Activity Logs events. `--note <file>` on the game
   or the playtest script opens it at exactly that moment, so a note needs no paragraph saying how to get there: read
   its line, open it, and log it like any item (the `feedback-round` skill).
6. **His export is the answer.** Export settings (`e` in Settings) copies every setting and
   Experiment as `name = value` text; reproduce what he saw with `--settings "<text>"` on the game,
   the playtest script or `#settings=` on the browser page. Then settle each Experiment it answers, in
   the same pull request as the rest of the round, and leave the code as if the other answers had never
   existed: a choice keeps only its chosen branch, its other branches and their tests deleted; a number
   goes where the rule it tunes lives (a unit's or building's own field in its army, a constant beside
   the code), and only a feel value of the interface with no better home (a key's pace, a popup's
   breath) stays in the *tuned* tier, with who chose it and when. Add its old name to the settled names in
   `src/build/tuning.ts` so an old export still reads. A few stay longer (a number that depends on the
   player's keyboard or terminal) or graduate into real Settings. When the design later needs the value to
   move again, a new abstraction changes the code; an Experiment is not kept alive for it.
   **Experiments do not pile up**: one he has not settled after its playtest is an ask in
   `docs/milestones/next-steps.md` ("Decide: settle these at their defaults?"), and now and then a cleanup
   round settles what is left at its defaults, as on 2026-12-20.
7. **Size the Demo to the change** (the `pr-description` skill): a code block or nothing when nothing
   shows on screen, screenshots for a look, a GIF for motion, a playable page only when it must be
   played. Rewrite the pull request against `main` after every round, then wait; do not start the
   next step.

**His time is the scarcest thing the project has** (2026-11-12, [his words](docs/history/feedback/2026-11-12-the-new-focus.md):
"human testing is very slow… once I do it, I will find many small details and start correcting which takes a long
time"). So the loop spends it only on what a person alone can judge — is it fun, is it clear, does he want another:

- **Testers and measurements reach him first.** Before anything reaches him, play the flow yourself with the playtest script
  (and, once Milestone 20 builds it, the player's diary): the keys a task takes, what reads badly, what does nothing; and
  finish section 2, so he receives a build that already works and numbers that already hold. His time goes where numbers
  cannot reach: whether the rally point feels strategic, whether the screen reads, whether a battle is fun.
- **Every ask says what kind it is**: *play* (needs his hands, the only expensive kind), *watch* (a picture, a GIF or one
  command, readable on a phone), *decide* (one line, with a recommendation), or *do* (a chore only he can do), and about
  how long it takes. Batch the *play* asks into one Skirmish session.
- **At most five asks wait on him** (`docs/milestones/next-steps.md`; the validator counts them). A new one replaces an
  old one or waits its turn; an ask that no longer matches how the game is tested is retired, not kept.
- **His notes are the deliverable, not his fixes.** He plays and sends notes, in words, a voice note or, once built,
  note files that replay their moment; the fixing is a feedback round's agents. Never ask him to verify a detail an
  agent can verify.

What the rounds taught is in `docs/history/lessons-learned.md`.

## 7. Changing the design

The design documents (`docs/game-design/`, `docs/system-design/`) describe the current design.
Every statement is **RULE** (built and depended on; the code implements it and a named test holds it),
**GUIDANCE** (the recommended default; anything unmarked) or **IDEA** (a sketch nothing depends on).

- **Follow a RULE.** Changing one is a design change: the pull request changes the sentence, the code
  and the test together, says so in plain words for Mario, and names what the change costs.
- **Depart from GUIDANCE when the work shows better**, and say why in the pull request.
- **Build an IDEA only when a milestone step asks for it.**
- A document describes; it does not schedule. That something is described is never a reason to
  build it.

**What a session decides alone**: reversible module boundaries, names, local data shapes, test
organisation, diagnostics, fixtures, comparison modes, simplifying or discarding code built only to
answer a step's question, and reporting that the favoured answer failed.

**What a session never does alone**: promote a hypothesis into a RULE without it being built and
played; absorb a later milestone because the architecture makes it convenient; build a generic
framework before two concrete uses reveal its contract; treat a passing test as proof of how
something feels; hide a blocker by changing a pinned runtime, fixture or target; add a secret, a
service or an external write.

**Which past decisions bind** (the owner, 2026-11-13: "Decisions are important for general design, architecture, but
not small details"). The game is not playable yet, and the core mechanics (the rally point, the economy, the interface's
feel for a person) are still being tried. So:

- **They bind:** the rules that do not bend (`AGENTS.md`), the architecture, the modes and the shape of a battle, and
  every RULE in the design documents. Changing one is a design change, as above.
- **They do not bind:** small details: a line's wording, a number, a label, which of two near words a screen uses.
  Make them agree with the [glossary](GLOSSARY.md) and move on. When a later milestone settles the
  thing they describe (one resource or two waits for the worker economy), they change with it, together.
- **The priority now is the `skirmish` command and automated testing:** headless battles, readings an agent can act
  on, scripts worth playing against. It comes before any past detail it trips over.
- **Quote the owner only with a link to his words in a feedback log.** A note an agent wrote (in a test, a comment, a
  report) is never attributed to him: the placement line's "resources", long cited as his, was an agent's.

**When the design does not answer you**, in this order: decide it yourself if it is reversible; make
it observable (an Experiment, a toggle, a side-by-side fixture) so Mario can look at both answers;
register it in `docs/milestones/open-questions.md` if it is genuinely his call, with the question in a
sentence, why it blocks, the options, their costs and **a recommendation** (the validator rejects an
open question without one); then keep working on everything the answer does not touch. Stop entirely
only when proceeding under any assumption would waste the work. Question ids are permanent and never
reused; an answered question moves to `docs/history/answered-questions.md` with the decision and the
document that now owns it.

**When a rule is reversed, grep the old sentence.** The same fact tends to live in a design document,
the interface patterns, a test name and a feedback log, and the stale copy is always the one you did
not think of. One home per fact; everything else links.

**Retired words.** "Canon", "gate", "evidence", the old folder paths and the old document names (engine, ascii-effects, the governance document) are retired outside `docs/history/`; the validator rejects them in documents, skills, source, tests and scripts alike. <!-- stale-ok -->
Say "the design documents", "milestone step", "screenshots", "in scope", and cite a design page by its
current name. History keeps the words it was written with. The [glossary](GLOSSARY.md) lists each retired word under _Avoid_, beside the word to say instead.

## 8. Writing for Mario

Everything a person reads — pull requests, commit messages, chat replies, any document written for
Mario rather than for the next agent — says **what the thing is**, not where it is filed.

- Bad: "per the engine document's section on battle structure, proceeding under the recommendation
  for the open question about the Nexus Pulse."
- Good: "the Nexus offers the player a small choice of upgrades each round; nobody has designed what
  those are yet."

He does not have section numbers, question ids or feedback item numbers memorised and should not
have to; those index things for the next agent, and a reply that says "item 87" has failed. A sentence he
has to look up before he can judge it has failed. Name the rule, decision or idea in plain English;
if the source matters, put it in parentheses after the idea. Define a project word (milestone step,
Experiment, regroup) the first time it appears in anything he reads, or use an ordinary word. **The
[glossary](GLOSSARY.md) is where to check a word**: its entry is the definition to use, a word that does two jobs
says which, and a thing that needs a new name gets it there, in the same pull request. Say what
no person has tried yet and what is known to be broken. Internal shorthand is fine where the audience
is the next agent: a note in a design document for the next session, a code comment.

Interface work has its own rulebook: read [`docs/system-design/ui-patterns.md`](docs/system-design/ui-patterns.md),
its steps for a new screen, then its goals, before changing a screen, a menu, a popup, an effect or
a key; when two rules disagree, the goals decide; a change that adds, bends or retires a pattern
updates that document in the same pull request and names the pattern so the next screen reuses it.

## 9. Environments

- **Local checkout.** Any editor and terminal with the pinned toolchain. The validator needs Bash,
  Node and standard POSIX tools.
- **GitHub Codespaces.** `.devcontainer/devcontainer.json` supplies an editor, a shell, Node and the
  GitHub CLI.
- **Claude Code on the web.** An isolated task environment that works on a branch, verifies, and
  returns a pull request; [`docs/claude-web.md`](docs/claude-web.md) has the setup. Measured there:
  Bun and Node are present, Deno is not.

Update `README.md`, this file, the dev container, CI and the agent instructions together whenever a
development command changes.

## 10. Licensing

Code and technical work are Apache-2.0; lore and creative work are CC BY-SA 4.0. See `README.md`,
`NOTICE` and `CONTRIBUTING.md` before importing third-party code, art, fiction, fonts or assets.
