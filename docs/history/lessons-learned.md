# Terminal Nexus — lessons learned

Four rounds of Mario's playtest feedback on the Build Phase, each one built, merged and put back in
front of him within hours. Nothing here is a rule; the procedure is the
[`feedback-round`](../../.claude/skills/feedback-round/SKILL.md) skill, and where a lesson became a rule
it says where.

## What worked, and why it is worth keeping

1. **His words, logged verbatim, item by item, with a status.** `docs/history/feedback/` turned four long
   messages into 40 numbered items, none dropped, each ending in "Built" and a plain paragraph. He
   can check his own words against what was built, and the next agent starts from what he said rather
   than from what a summary remembers.
2. **A choice he can feel beats a paragraph he must judge.** Experiments plus the settings export turned
   "which speed feels right?" into one paste: seven numbers and four open questions were settled by
   a single export (round 4). It also gave agents a way to *reproduce what he saw* (`--settings`).
3. **Pure functions of time paid for themselves.** The reducer has no clock; interpolation, the
   animation tracks and the key ramp are pure, so a test asks "what is drawn 80 ms after this?"
   without waiting. Every one of this session's timing features was tested in milliseconds.
4. **Playing it without a terminal.** The scripted playtest (`scripts/playtest.mjs`) and `--keys`
   meant every claim was checked by pressing the keys. It found real things tests had not: the undo
   message read "barracks undone", `--keys` was silently dropped by the argument parser, and the pull
   request's own Demo step ("Esc, then `s`") did not work from the map.
5. **Parallel agents in their own worktrees, from a pinned commit.** Two to three agents at a time,
   each owning files, returning *proposed* canon text that one person (the orchestrator) applied. The
   canon stayed in one voice and the version bumped once per round.
6. **The Demo sized to the change.** A code block for a doc change, a screenshot for a look, a GIF for
   motion, a playable page only when it has to be played — his own rule, and it kept rounds cheap.
7. **Re-reading his quote against what an agent built.** Round 3 asked to "keep clicking … to keep
   scrolling, and double click will place". The agent built "a click activates" and correctly left
   armed clicks still (the canon said so); only re-reading the quote found the missing half.
8. **Small pure primitives named after what game engines already call them.** Tweens, animation
   tracks, particles and shading (`ascii-effects.md` 1.2) are four small modules. "Formalise it like a
   game engine" was the right instinct: each is a page of code and a page of tests.

## What bit us

1. **Parallel agents collide in shared files.** `debug.ts`, `state.ts`, `view/build.ts` and the
   screenshot script were touched by three agents at once. Asking each to append its flags as a block of
   its own kept `debug.ts` clean; the Settings work still conflicted in eight files, and the right fix
   was to send it back to the agent that wrote it, not to resolve it blind.
2. **Scripts that count rows break with every Experiment.** "`d Down*6`" and "v 18 more" were recounted
   three times. Fix: set an Experiment by name (`--settings`) wherever a flow only needs the value
   (pending: `docs/milestones/next-steps.md`).
3. **One fact, five homes.** The armed-click rule lived in AGENTS.md, `engine.md`, `ui-patterns.md`, a
   test name and a feedback log; after Mario reversed it, one copy stayed stale for a whole round. On a
   reversal, grep the old sentence.
4. **A bulk edit almost ate the register.** A script meant to move one open question found "the next
   `### `" — which, for the last entry, was in the Answered section — and would have cut about 900
   lines. Its own size assertion stopped it before writing. Assert what you cut.
5. **Time-based tests flake under load.** With four agents building, the frame-budget tests failed once
   and passed alone and in every later run (machine load about 10). We measured before and after
   instead of loosening them.
6. **Silent parsers.** An unknown command-line option is treated as a flag, so `--keys "…"` did
   nothing and said nothing. A test that the option *arrives* would have caught it on day one.
7. **A number tuned on one keyboard.** His 150 ms "hold window" is right for a fast key repeat and turns
   a slow one's first repeat into a tap. The game guesses "held" from gaps because a terminal sends no
   key-up; that guess is the reason for Q66.
8. **Naming debt.** Debug Mode became Settings with Experiments, but `debug.ts`, `DebugFlags` and
   `BuildState.debug` kept the old name, and dozens of comments said "Debug Mode" until this cleanup.
   A rename is mechanical but touches ~200 lines; do it in a pull request of its own. (Paid on
   2026-09-30, below: `experiments.ts`, and `popup` for what the code called an overlay.)
9. **The gate history in `AGENTS.md` grows a paragraph per gate.** Section 2 is now ~120 lines every
   session reads first. Compact it after Mario accepts a milestone (`docs/milestones/next-steps.md`).
10. **Tooling wrinkles, none serious.** The GitHub connector adds a second footer to a pull request body
    (read it back). The Artifact tool refuses a republish until you have read the live version. The
    connector and the check-in trigger disconnected or failed a few times: retry, and keep no state
    only in a trigger.

11. **A red assertion in the live-loop test looks like a hang** (gate 6A round 2).
    `tests/build-lifecycle.test.ts` leaves the terminal loop running when an assertion throws, so Node
    never exits and a fifteen-minute "run" is really a one-line failure. Run it alone with
    `node --test --test-timeout=30000`, and run the whole suite the same way when editing it.
12. **"Only this flashes" needs a scope.** Reversed video is also the cursor and a spark out on the map,
    so a test that says "nothing else is reversed" over the whole frame is false on the first fight.
    Assert inside the panel, and assert the light's cells on the border.
13. **A colour cue is tuned by looking at it in four places.** The light read well in the dark theme and
    needed checking in the light theme (where "toward white" is dark ink), in monochrome (bold) and at
    16 colours (a step, not a blend) before the pull request could call it done.

## The menu spike's second round and the general review (2026-09-30)

1. **Renames first, by one hand, then parallel agents.** The review wanted about a dozen renames that
   touch every layer (popup, see-through, experiments, the game menu, the Battle Round). Doing them
   sequentially, by hand, before starting the three fix agents meant the agents all built on the new
   names, and their merges met one conflict (an import line in a test). The reverse order would have
   put the same rename into three branches.
2. **Let the compiler find a renamed string literal.** Changing a union member (`"menu"` to
   `"game-menu"`) and reading the type errors found every comparison, `case` and assignment in the
   source; only runtime assertions in tests (`assert.equal(x, "menu")`) escaped it, and one failing test
   named each of those.
3. **A worktree agent may start from `main`, not from the branch.** All three fix agents found their
   worktree at `main`'s commit and fast-forwarded to the branch tip because the prompt named the commit
   to start from. Always name it, and say what to do if the worktree is elsewhere.
4. **Two agents' changes can meet only when merged.** The renderers agent's capture script read
   `SETTINGS_ORDER`; the reducer agent deleted it in the same hour. Both passed their own tests; the
   capture script (plain JavaScript, not typechecked) failed only when run after the merge. Run the
   evidence script after merging, not only each agent's checks.
5. **A review agent that only reads is cheap and finds real bugs.** Four read-only reviewers (by
   area) returned about seventy-five findings, three of them bugs confirmed by running the code. Asking
   each to say which findings it had verified, and to mark mechanical versus behavioural, made triage
   quick.
6. **Keep the tests for last when the code under them moves.** Reorganising the tests while three
   agents changed the code they test would have conflicted everywhere; one test agent afterwards, on the
   merged code, had a stable target.
7. **Timing tests flake while agents build.** The frame-budget test failed once in three runs with two
   agents testing at the same time (load 8 on 4 cores) and passed alone. Re-run before believing it.
8. **Settle the export and add the round's Experiment slots before splitting** (third round). Doing the
   export's retirements and adding both new Experiments' fields by hand first meant neither agent had to
   touch the Experiments list, the one file every round's agents had collided in; the two merges met no
   conflict at all.

## The documentation reorganisation (2026-10-01)

Six pull requests in one day turned five folders and 25,000 lines of mixed documents into three shelves,
with no versioning ceremony left. What it taught:

1. **Plan the structure first, in a file Mario can edit, with the open choices listed and a
   recommendation each.** He answered six choices in one message; nothing was moved before that.
2. **Move text and change what it says in different pull requests.** The move pass was reviewed as "did
   anything get lost"; the rewrite passes as "is this true now". Mixing them would have hidden both.
3. **Snapshot every link before a move, recompute after.** A script recorded each Markdown link's
   absolute target, then rewrote 694 references in 113 files; the link checker proved it. Hand-fixing
   would have missed the relative links inside moved folders.
4. **Make the validator warn before it fails.** Retiring the old words everywhere took four passes;
   the check reported hits as warnings while the plan file existed and became a failure the day the
   plan was deleted. Nobody had to remember the rule, and no pass was red.
5. **Do the cross-cutting rename alone, then fan out.** The `--spike` rename touched every area; done
   first by one hand, six agents then cleaned comments on disjoint files with no conflicts.
6. **Give each agent a file list, a grep that must come back empty, and the tests for its area only.**
   Running the whole suite from six agents at once would have flaked the timing tests; the
   orchestrator ran it once at the end.
7. **An agent's "left on purpose" list is the review.** Each report named what it did not change and
   why (a hashed version string, player-visible strings, a game concept that shares a retired word);
   those became the pull request's known issues, not surprises.

## The feedback loop itself (2026-10-01)

The end of the menu spike was the smoothest stretch yet: Mario played on a laptop and a phone, sent notes,
and each round was built, shown and back in front of him within hours. What made the loop work, rather
than any one feature:

1. **The settings became the channel, so they got a structure.** Experiments began as a debug popup. Now
   every setting is declared once with its tier (the player's own, an Experiment for Mario, or a tuned
   constant), so an agent asking a question, Mario answering it, and the answer becoming a constant are
   each a one-word edit (`src/build/all-settings.ts`). When a way of talking to the owner works, give it
   a real place in the code.
2. **An export is a message, and old messages must still read.** A renamed setting maps to its new name
   and a settled one is skipped quietly, so a paste from last week still shows what he saw.
3. **Recorded timing made feel reproducible.** The playtest notation learned timing (`Right~250`), so
   "the third quick tap should speed up" became a script, a test and a GIF.
4. **Rounds grow opportunistic fixes; name them.** A round always turns up small refactors and bugs
   beside what was asked. The pull request's **Additional changes** section says so openly instead of
   burying them.
5. **Check "merged" against the remote before acting on it.** Mario said a pull request was merged;
   `main` did not contain it. Checking before resetting the branch kept the follow-up on the right pull
   request.
6. **A log answers what a setting cannot.** "Which feels right?" is an Experiment; "what happened when it
   felt wrong?" needs a record. The Activity Logs declare each event in a schema and export through the
   game menu, so a playtester pastes the evidence instead of describing it.
7. **A proposal is cheap; write it before building it.** The deep dive on a feedback pipeline took an hour
   and Mario cut it to something far simpler the next morning; nothing built was thrown away
   (`docs/history/reports/2026-10-01-feedback-pipeline-parked.md`).
8. **The numbers that index his words are for agents.** "I don't understand references like F87, they are
   not very useful to me": replies, pull requests and documents he reads name the request in words.
9. **Review the branch with an agent that only reads, before opening the pull request.** It found the
   Activity logs list was a cut-off rather than a copy (a full log dropped rows from under the reader),
   held keys filling the log, and a demo with broken keys failing silently, all fixed before anyone saw
   them.
10. **A documentation reorganisation can land while a pull request is open.** Merge it, take the new
    documents wholesale, then re-apply your additions in their new homes and new words; and grep your own
    new code comments for the old citation style (feedback numbers, section numbers, dates), which the
    reorganisation had just removed everywhere else.

## The Barracks that trains (2026-10-01)

1. **Opt a rule in, and absent means absent.** A recipe on the shared Barracks would have moved the hash
   of every map with a barracks on it. Giving the recipe through the mission, and keeping a producer's
   timers off every state that has no producer (the canonical form skips an absent key), left every
   existing hash and the state's schema version where they were. A field that is `0` on everything is
   not the same as a field that is not there.
2. **Measure the mission before choosing a default.** A first guess of a trooper every eight seconds let
   a plan that builds nothing win PERIMETER, through a timing edge in the annihilation rule rather than
   through defence. A table of every pace the Experiments offer (in the step's report) took a minute and
   picked a default that keeps the waves' tuning.
3. **"Add your filter at the top" is a convention the tests do not share.** Eleven Activity logs tests walk
   the filters by position; a new first filter broke them all. The question's filter went last instead,
   one Left from where the window opens.

## The Commander (2026-10-01)

1. **A new unit on a fixture side moves every outcome, so measure the mission before and after.** Adding
   Vasse to PERIMETER's squads let a plan that built nothing win (through the old annihilation rule), ended
   round 1 before the Barracks's first trooper, and, listed last rather than first, moved every squad
   member's starting tile and had her fall behind every Turret plan. Each was found by playing the mission
   round by round across a few plans and her numbers, not by the tests that failed.
2. **A decided rule a new feature leans on goes first, in its own commit.** Mario had just answered that only
   the Nexus falling loses a round, and asked for it later. The Commander made the old rule decide the
   mission, so the rule was built first, alone, green on its own, and the Commander built on top of it: the
   history says which change moved which outcome.
3. **A test that samples a Pulse in steps can step over a short phase.** One-second steps happened to land in
   the half-second cease fire until round 1's length moved. Sample at a fraction of the shortest phase you
   assert on.
4. **Measure again before the pull request repeats a claim.** The report's outcome table shortened two rows to
   "held", and a fixture's comment carried the milestone's hope (PERIMETER does not force her death) as a
   fact. Measured again for the description, she falls in the last round of every plan at every health. A
   hope from the plan is not a result until a run says so.

## The Commander's second round (2026-10-03)

1. **A trail must be the way the kernel walks, not a straight line.** The first trail ran straight from the
   ridge to the Barracks, across rock the raid walks round; units step greedily toward their target and can
   stand pressed against a ridge face. The trail is now the kernel's own steps, from the unit whose walk
   arrives, and shows the raid pressing on the ridge when none gets through.
2. **A screen that opens something by itself changes every test that starts there.** PERIMETER's intro would
   have taken the first keys of every round-1 test and key script. The session decides whether scenes play
   (on in the game, the browser page and the playtest; off for a session a test builds, unless asked), so the
   tests kept their meaning and only the documented key scripts gained an `Esc`.
3. **Parallel workers collide in the files they share, not the ones they own.** The session's options, the
   composition's input and the round loop each took additions from both sides; naming in each prompt which
   hunks the other worker would add kept every conflict a keep-both, resolved in minutes.

## The Commander's third round (2026-10-04)

1. **Write the seam before splitting the work.** Routes and bundles both needed "a level by id, opened at a
   round". Building that one small module first (`src/cli/levels.ts`, with its tests) and naming it in both
   prompts let the two workers build on it at once without touching each other's files.
2. **An address part can hold `&` and `=` of its own.** The browser page once read `#settings=` up to the
   next `&`, which a route's query or a settings text in `a=1&b=2` form would cut in half. A part now runs
   to the next part the page knows (`&at=`, `&settings=`, `&keys=`), so links are written as plainly as a
   command line (`src/web/address.ts`).
3. **The browser page's sandbox has only the language's own builtins.** The bundle loader first froze a
   `structuredClone` of what it read; the page's sandbox test, which runs the bundled code with no host
   features, failed on it. It now copies by hand. A pure module that may reach the page uses the language,
   not the host.
4. **Data that names code can force code to move.** The bundles name the starter map, and the catalog now
   reads the bundles, so the map could no longer live in the catalog without a circular import; it moved to
   `src/build/maps.ts`, re-exported where it was, and no importer changed.

## The Commander's fourth round (2026-10-04)

1. **A new placement rule moves every test that places a building.** Construction territory refused dozens of
   placements chosen years of rounds ago for the camera's convenience. Pin a placement to what it means (inside
   the range, beside the Barracks), not to a coordinate, and the next rule moves fewer of them.
2. **Two checks for one invariant leave a loophole between them.** Removal was first checked with "still
   linked", placement with "inside the range": a stepping-stone building could be placed, built past, then
   removed. Check the invariant you mean (the plan could still be placed, a building at a time).
3. **A faint wash is invisible at 16 colours, the player's default, and in monochrome.** An area needs a glyph
   at every depth: the build range is the ground's own dots, the wash only adds light where colours blend.
4. **Do the renames before the split.** Renaming bundles to armies and removing a word from the game touched
   forty files; done first, on its own commit, it cost four agents nothing.
5. **A label that follows a moving unit tile by tile cannot be read.** When presentation knows the future (a
   resolved Pulse), choose a label's place once from everything it will be shown over, and hold it still.
6. **A see-through wash over a glyph changes its hue at 256 colours.** An area's wash belongs on the ground's
   band, under what stands.
7. **A planner that knows the future plans every line around a cut-in**, so nothing is ever cut in on; let a
   line being read give way, once it has been on screen long enough to read.
8. **Two rules that change a fight are measured together.** The aura alone let a plan that builds nothing
   hold PERIMETER; the troops' target alone made a lone Hatchery or Barracks lose. Measured together, the level
   kept its shape. One agent built both and re-measured once, which also kept the hash pins moving once.
9. **To compare a page before and after a refactor, freeze its clock.** A breathing dialog or a playing Pulse
   draws a different frame every time it is looked at; with `Date.now` and `performance.now` pinned before the
   page loads, every opening is the same frame run to run.
10. **A negative zero in a coordinate slows every frame.** `-across` at a diamond's tip, or `-1 * 0` for a
    spark that has not moved, is `-0`, which V8 cannot keep as a small integer. One stored in an `{ x, y }`
    makes V8 store that field as a double in every object of that shape from then on, and every cell drawn
    after it pays to convert: the build range's diamond made the Build Phase frame a third dearer, and CI's
    busier machine ran it past the 16 ms frame (the sparks had cost main a little all along). Count tiles in
    their own coordinates (`centre.x - across` to `centre.x + across`), never as offsets that can be `-0`, and
    `| 0` a product that can be. `node --no-sparkplug --trace-generalization` names the store that did it;
    `--trace-migration` counts what it costs.

## The Commander's fifth round (2026-10-05)

1. **Changing what a building makes can flip a level.** Four troopers at five seconds, instead of one every ten,
   made PERIMETER's last round hold with nothing built. Measure the level's plans whenever a building's numbers
   change, and say what moved in the pull request rather than retuning quietly.
2. **A battle's content comes from the level's offer.** A hand-written mission played on a campaign level's
   context inherits that level's spawning buildings; the test mission plays on `placeholderContext()` so its
   pins hold.
3. **A rule that takes something away moves every flow that leaned on it.** Without chaining, every fixture
   that placed a building beyond another planned one moved into the standing range, and the screenshot script's
   flows had been failing unnoticed since round 4. A script whose flows nobody runs rots: check every flow's
   expected text with the renderer stubbed, which takes a minute.
4. **Check a new mark against every mark in its colour, not only its glyph.** A unit's reach in the raid's
   colour read as more of the raid's trail, whose diagonal steps use the same strokes.
5. **An animation that never settles changes what "idle" means.** The moving trail made "an idle screen draws
   nothing" hang a test: give such a test a round with nothing ambient, and test the ambient pace on its own.
   Start a motion's clock from the first frame that draws it moving, or "a route opens the screen you reach by
   playing there" breaks.
6. **A merge can break a test both sides passed.** The explored-unit reach test assumed the trail's old marks;
   the merged trail keeps its whole way clear. Run the whole suite after every merge.
7. **The capture scripts delete `.capture-tmp/` when they finish.** Tell an agent to keep the scratch it needs
   elsewhere in its worktree, and ask for the key scripts rather than the files.

## Tall tiles, felt (2026-10-05)

1. **Time a race by where the runners are, not by their first blows.** The Ground test's first blows measured who
   the player's troops stepped out to first, so under rows x2 the northern raid still struck first though both
   walked the screen at one pace. Time each runner's front coming a set distance in, before anyone meets it.
2. **A test map's edge can hide the shape it is for.** The Ground test's Nexus stood two rows from the bottom, so a
   Turret's reach lost its lower half off the map under every choice but one. Leave a reach's room on every side
   of where it is placed, and look at the picture before trusting the test.
3. **A look-ahead shorter than a stair makes a direction flip.** Under rows x2 a diagonal way is two steps across
   and one down; trail arrows that looked two steps on turned from `<` to `/` and back as they moved. Look a whole
   stair on, and read the slope as the battle measures it.
4. **Check a slope rule against screen angles before changing it.** The trail's `across >= 2 * down` reads like a
   row weighted twice, but its two thresholds were mirror images in tiles; the spike's report had it wrong.
5. **A design sentence about what the eye sees is worth a picture.** The presentation design said one column a
   tile squashes the Grid "horizontally" into a wide rectangle; a tile is tall, so a square reach is drawn tall.
6. **Read strictly what the build writes, leniently what a person pastes.** The page build read a demo's settings
   text as a pasted export is read, skipping what it did not know, so a misspelt value opened the demo with the
   default and said nothing.
7. **A scratch copy of the repository inside a worktree is read as the repository**: the validator and Bun's
   runner both walk `tmp/`. Keep such copies outside the worktree.

## Rows x2, the rule (2026-10-06)

1. **Pin the kept path's hash before removing the others.** Taking out the Ground's four choices reproduced, event
   for event, the hash the rows x2 choice had pinned: the proof that one rule replaced four without changing the
   one that was kept.
2. **A promise like "walking time is distance" needs a test over every rate, not the table's.** Credit capped at a
   step's cost threw away a different remainder across than down, so eight of the twenty-eight rates walked down
   faster than across; the cadence test only held rates that divide evenly. A step now takes whole beats, and a test
   walks every unit both ways.
3. **Cap where the step is taken, not only where it is chosen.** A unit that lost its claim on a step down took two
   quick steps across: the "no banked sprint" promise held on the intents path and not in arbitration.
4. **A reach the rules work out can break a rule the content keeps.** A worker's flight, its attacker's range and two
   more, was 3 against melee: the one odd reach left, and it missed a threat straight above. Test derived reaches
   beside declared ones.
5. **Mutation-test what a design document claims.** Deleting the placement preference, the touching clause for
   contact triggers, or the forecast's stop condition passed the whole suite; each now has a test that states it.
6. **Say the length of a walk, not of a line.** The distance map first read as the distance on screen "whichever way
   it lies"; off the axes a walk is longer than the straight line. A sentence about geometry needs the same check as
   a number.
7. **A lazy pattern over an empty block reaches into the next one.** The pictures' first redraw matched from an
   empty code block to the next fence and swallowed the text between; read a block line by line up to its own fence.
8. **Draw a design document's pictures with the game's own code.** The grid design's six pictures are drawn by the
   rules' functions, the kernel's walks and the opening's own search, and a test fails if one drifts, so the
   explanation cannot quietly stop being the game.
9. **Setting a group down round changes when its blow lands.** Round groups spread along their way in, so a raid's
   first blow came later and a test's "the Nexus falls with no defenders" needed a heavier raid of its own.

## Genre words (2026-10-07)

1. **A name a player reads comes from one place: the card.** The battle feed built names from content ids and the
   bottom line from the content's short name, so a Turret fired as "beam" and a Swarmer was trained as
   "spawnling"; no test read a feed line naming a bench building. A view that names a thing asks the card for it.
2. **Read the game's words the way a player of the genre would.** "Touching", "arms", "stop and go back", "40
   back" and "goes for" each read plainly to the person who wrote them and as invented to a player who knows
   "melee", "select", "cancel", "refunded" and "targets". A review of every string, by someone who did not write
   them, found about thirty to weigh.
3. **Bun stops a test at five seconds; Node never does.** One dialog test plays PERIMETER twice and takes 5.4 to 6.5
   seconds under Bun in a cloud container, on `main` as well, while CI's runners pass it. Measure a slow test on
   `main` before blaming the change, and never loosen it to make a slow machine pass.

## The Nexus draft (2026-10-07)

1. **A walk to a later round makes no choice a player would see.** The route that opens round 2 or 3 kept the first
   power dealt so the round could start; while every power was credits that changed nothing, and once powers were
   real "the first" was Drill Schedule, so the route reached a battle no player who builds nothing sees. A walk now
   keeps nothing, which the optional pick allows.
2. **Give a new kind of randomness a stream of its own.** The dealer draws from its own seeded stream, so adding it
   moved no battle and no pinned hash; the test that holds it plays two different hands with nothing kept and
   compares the battles.
3. **"Active" means still in force.** A Reserve Callup kept in round 1 stayed on the active list in rounds 2 and 3,
   as if two more troopers came every round; a power spent when it is used (credits, units called up) is active
   only in the round it is kept. Playing three rounds found it, not the tests.

## The draft's design (2026-10-07)

1. **Quote voice notes as they arrived, and bracket the meaning.** His notes come through voice transcription: "sub
   counters" was soft counters, "a texture" the tech tree. A first draft of the design quoted him with the words
   fixed, which put words in his mouth; the documents now keep his words and say in brackets what a misheard one
   meant.
2. **Draw examples before writing rules.** Drafting four Commanders' hands round by round, kept out of the
   repository at his request, showed that what the Commanders needed was a short list of things they may bend
   (hand size, the schedule, redraws, a second pool, what shows), not a feature each. The rules came out shorter for
   it.

## The Nexus Pulse (2026-10-07)

1. **A word that changes meaning cannot be renamed by a script.** "Pulse" meant the battle and now names the round's
   opening, the Nexus Pulse. A bulk replace of the battle's "Pulse" with "Battle Round" in comments also rewrote six
   new lines that meant the Nexus Pulse. Exclude the new compound from the pattern, then read every hit by hand.
2. **Two seeds often deal the same hand from a small pool.** A test that the dealer draws from a stream of its own
   assumed a nearby seed would deal another hand, but PERIMETER's first round has two commons for its two common
   cards, so only the uncommon can change, and that seed dealt the same one. The test now looks for the first nearby
   seed that deals a different hand, and says why.

## The Commander on screen (2026-10-13)

1. **A playtest that fails leaves the last run's screens behind.** With its output thrown away, a broken run of
   `scripts/playtest.mjs` looked like a working one: `.playtest/<name>.txt` still held the run before the change. The
   change had made an import cycle (a new view module importing the map's module, which imports the menu's, which
   imported the new one), and a constant was read before it was set. Read the command's own last line before the
   file, or give each run a new `--name`.
2. **A new block in a full panel takes its rows from something.** The Commander panel's three rows cost the raid's
   words their kinds, then a group, at 80 × 24. Say which comes first, and fall back to a smaller form (her one line)
   instead of cutting what is more important.

3. **An animation at a round's opening is real time the live screen spends.** Her appearance asks for frames for its
   first few seconds, and two tests that wait for an idle screen in real time failed, and ran long, until it was
   tied to the switch that turns a round's opening scene off. A new moving thing needs a way to be off, and every
   test that waits for stillness needs to know it exists.
4. **Remove a feature the owner reverses whole, by restoring its files.** The Commander panel touched the raid's
   words, the menu and the battle panel; restoring those files to the commit before it took one command and left no
   half-removed branches. Keep a feature's changes in its own files where you can, so it can leave as cleanly.

## Dropping the 16-colour depth (2026-10-15)

1. **A depth whose colours the terminal defines cannot be derived, mixed or checked.** The sixteen ANSI colours are
   the player's terminal theme's, so there was nothing to match against and nothing to blend toward. Matching them
   against xterm's defaults had already been measured and rejected (it sent muted text to bright black and gave both
   sides the same grey), so the table stayed hand-authored: twenty-six roles on eleven codes in the dark theme and
   eight in the light one, where the player's colour, the danger colour and the blast were one red. A depth that
   needs its own table needs its own playtest, and the owner had the bandwidth for one look, truecolor.
2. **Pin the rule, not the incident.** The 16-colour tests were "never ANSI 90 for the frame", "never cyan for
   orange": each a past bug, none the reason it was a bug, and nothing that said two roles must differ. The 256
   tier's reason to be safe is one sentence, held for every role in both themes, tinted and faded: it never draws
   index 0 to 15, because those are the terminal's (`tests/roles.test.ts`).
3. **Fail toward the floor.** A terminal that advertises nothing gets monochrome, which sends no colour code and so
   cannot print garbage or fight the terminal's theme; the other error, colour codes sent to a terminal that cannot
   read them, can. A saved setting that names a depth that is gone reads as the default (also monochrome), field by
   field, and keeps the file's other settings.
4. **A tier that "degrades" still has a floor to author.** Truecolor to 256 is free, and monochrome is free as a
   depth, but every blend (fade, tint, see-through) still needs its monochrome form (a glyph, a weight, inverse video)
   wherever it carries information. Dropping the middle tier removed the third form to write, not the second.
5. **The terminal's background is not the game's.** The ANSI writer sets no background on a plain cell, so the
   terminal's own shows through while fades and mixes blend toward the game's assumed ground. It does not show on a
   near-black terminal, which is what the screenshot tool simulates (`#0c0c0c`), and it is the real answer to "what
   about Solarized" (Q79), not the sixteen colours.

## The game owns its colours (2026-10-15)

A second round on colour, the day the 16-colour depth went. What it taught:

1. **A name that is three names is a bug.** The setting was `--capability` on the command line, "Colour depth" on the
   screen and `CapabilityMode` in the code, and "capability" suggested a fact to detect when it is a choice to make.
   Name a thing once, for what it does, and let one table (`DEVELOPMENT.md`, "The display options") list the flag, the
   label, the saved field and the values. Keep the old name readable in saved files and refused, with the new name, on the
   command line, so a note or a settings file from last week still works.
2. **Leaving the terminal's background to show through was the cause of the light theme "not working".** Dark text on
   a theme the player had picked, over whatever their terminal's background was, is dark on dark on any dark terminal.
   The earlier fix (brighter and darker palettes, then a note that the theme should match the terminal) treated the
   symptom; painting the background made the theme a choice of look and the symptom disappeared. When a colour looks wrong
   on one terminal and right on another, look for a colour the game never set.
3. **Every terminal attribute that means "whatever this terminal does" is a colour the game does not control.** Default
   colour, faint and reverse video each differ from one terminal to the next (faint is a blend toward a background, a
   darkening, or nothing). With colours the game now resolves each into the two colours a cell has, and sends colour
   alone; only monochrome, which has no colours to resolve them into, sends the attributes. One function works the
   colours out exactly, then one last pass turns them into the depth, so a new effect has nothing to write per depth.
4. **Match colours by how they look, not by how far apart their channels are.** A nearest match in RGB sent a dark
   green to a grey and a faded red to a brown; the same search in Lab keeps the hue. Both stay limited by the xterm
   cube, which is coarse at its dark and pale ends, so the real fix for a role that lands badly is a few points of
   nudge toward the cube, held by a test, not a cleverer search.
5. **A number bought at the cost of the colour is not a win.** The light theme's `player.b` was made near-black to
   reach a mutual contrast of 3:1 for red-green colour blindness, and became plain text (and a grey at 256 colours).
   Measured instead by simulating protanopia and deuteranopia, the readable green is as far from the rust as the
   near-black one was; the 3:1 floor guarded something the simulation says was never at risk. Test the thing you mean
   (apart for a colour-blind player, a faction that reads as its colour) rather than a proxy for it.
6. **A picture is the only check that finds a palette fault.** Both the near-black green and the hairline between rows
   at 256 colours (the screenshot's own page, a different colour from the background) were found by looking at the light and
   the 256-colour frames, not by any assertion; the assertions were written afterwards to keep them found.

## The curve on the Grid (2026-10-15)

1. **A trigger id names one trigger in one mission, not in the file.** A script that tuned the new level's raids
   found `raid-1` by searching the army file and edited PERIMETER's, which comes first; fifteen tests failed at once,
   none of them about the new level. Scope a data edit to the level it is for (find the level, then the trigger
   inside it), and diff the file against the last commit before measuring anything with it.
2. **A level's later rounds must be reachable by a player who builds nothing.** Routes open a round by playing the
   ones before it with nothing built, so a level whose Nexus falls in round 4 to an empty plan has no round 5 to
   open. The curve level keeps it with a rule a player can read (the Nexus sends two troopers each round), not by
   tuning raids until an empty plan scrapes through.
3. **Measure what was bought, not what walked out.** Counting a unit for the round it first stood made the opening
   look small; counting it for the round its building was bought (the spawn event's `trainedBy`) showed the opening
   paying for the whole match. The question a design asks decides the attribution.
4. **A multi-tile unit can jam its own building.** Survivors come home round their buildings, so a wave of 2x2
   sentinels found room for one or two of three. A building's unit should fit the ring it comes out on.

## Supply and building actions (2026-10-16)

1. **A cap frees places only as units fall.** The supply cap held the army's size, and the opening's share barely
   moved, because on an easy level the early units live. Before expecting a rule to change a measure, ask what has to
   happen on the Grid for it to bite; here, attrition.
2. **A free-looking letter may be an arrow.** `h` was the obvious key for Hold, and `h j k l` move the cursor
   everywhere; the keyboard tests caught it. Grep the keyboard adapter for the letter before naming a key.
3. **Arithmetic two layers share belongs below both.** Supply was first written in the kernel, and the Build Phase
   could not import it (the reducer never reaches the kernel). Content's own arithmetic lives with the content, where
   every layer may read it.

## Averno beside Vasse (2026-10-16)

1. **Identical numbers for two different things are a finding, not a result.** The first comparison gave Averno's
   and Vasse's sides the same damage, losses and timings to the tick. Neither Commander was fighting: the scripted
   plan built right beside the muster and walled both in, and Averno, melee, stood behind his own line out of every
   reach. When a measure cannot tell two things apart, trace one entity through a round before believing it.
2. **A measure capped by its opponent says nothing.** Damage dealt was the raid's whole health on every winning
   round, whoever led. Count what can differ: how soon the raid falls, what it costs, who falls.
3. **A route walk is a player too.** The route test reaches a round by building nothing; a Commander who costs more
   when he falls made that player lose his level a round early. Decide what the level asks of the player, then shape
   the level, rather than tuning the Commander until the walk survives.

## The army structure and duels (2026-10-17)

1. **A hook placed where it is convenient catches more than it should.** Loaded dice first sat on every damage a
   unit caused and multiplied Dob's death burst too, 48 damage from a 12 blast. Put a hook at the one moment its
   words name (here, an attack landing), and test the case it must leave alone.
2. **Model players find what scripts do not.** The scripts only built what the brief listed; a model asked for a
   Ravel building as Averno, and the brief had listed it: a Commander's arsenal had leaked his faction's neighbour.
   Let a curious player at a new rule before trusting it, and make the rule the loader's, not the brief's.
3. **A symmetric map is not a symmetric game.** Mirror duels went east about nine times in ten: facing and placement
   ties were fixed, and what is left is the kernel reading the Grid west to east. Play both sides before reading a
   number, and look for reading-order tie-breaks wherever two sides should be equal.
4. **Small agents wander.** A few cheap-model players called a tool they were told not to (each refused or
   harmless). Name the only commands an agent may run and tell it to call no other tool.

## No side wins by where it stands (2026-10-19)

1. **Run a battle beside its mirror and find the first tick they part.** The east side's edge was nine tie-breaks
   deep; a harness that mirrors a state west to east, swaps the sides, and compares every tick named each one in
   turn, where a bench of win counts only said something was wrong. Renumber the mirror as the opening would, or an
   ordinal tie-break follows its unit and hides.
2. **A draw is fair but not a mirror.** Two sides drawing in turn from one stream get different numbers, so a battle
   with a tie in it mirrors only over seeds. Test exact mirrors on battles with nothing tied, and fairness on the rest
   by counting wins.
3. **The lower ordinal was doing a job.** Breaking target ties by ordinal made a squad fire into the same enemy; a
   plain draw split its fire, and two levels an empty base had just survived fell a round early. Least health first
   kept the focus and the fairness. Before replacing a tie-break, ask what its accidental order was buying.
4. **A one-character substring replacement can hit twice.** `watch?.(current, sides.A)` is inside
   `    watch?.(current, sides.A)`: one replace changed both call sites and the duel's watcher saw no events, which its
   test, counting only ticks, did not notice. Test what a hook is for, not only that it is called.

## Showing the game to someone who has not played it (2026-11-11)

A demo built for an investor's friend (a mirror level and a battle of about eighty units) found four things no playtest of
the owner's had, and the owner's verdict on it is in [the feedback](feedback/2026-11-11-showing-the-game.md).

- **A number that fits at the size you test breaks at the size you show.** The side panel's unit count ran into the side's
  name (`ENEMY46`) the first time a battle had ten units a side; every test had five or seven. Look at a battle ten times the
  size of the tests once, by eye, before showing one.
- **A control that does nothing is worse than none.** The start panel offers to move the battle banner in a duel, and a duel
  does not carry it. The demo hid it; the runs still show it. Check what a prompt promises against what the rules read.
- **Measure the threat, not only the winner.** The easy scripted enemy lost to a plain plan every time, with the player's
  Nexus never scratched, so the level was easy and also flat. Report the damage a plain plan takes, not who won.
- **When the best plan is "buy what you can afford", the missing thing is in the rules, not the opponent.** Tuning the
  enemy moved the round the Nexus fell in, not what the player had to decide; what a person could weigh needs a second
  resource and units that counter each other.

## Reading the battle, and whose words a note holds (2026-11-13)

1. **A quote in a test is not the owner's word because the comment says so.** "Barracks placed (resources: 60)" was
   cited as his for weeks in a test's comment; it was an agent's note. Quote him only with a link to his words in a
   feedback log, and treat a small detail (wording, a number, a label) as changeable whoever wrote it
   (DEVELOPMENT.md, which past decisions bind).
2. **A typed save rejects a fraction.** The battle's state is hashed as integers only, so a reading kept in a round's
   report must be whole numbers: the first front, a share from 0 to 1, failed the save tests; whole percent passed.
3. **A script that reads one round flips.** Reading only the last round's trade, the reactive script attacked, lost,
   held, lost, attacked, giving back the kept front each time. Reading the whole battle's trades by stance settled it.
4. **A forced shape can leave credits unspent.** A block for every building fit the Crossing and not the Pocket's
   small build range, where refused buildings left a third of the credits unspent and lost 2 to 16. Measure a script's
   rule on both maps before keeping it.
5. **Draw the screen's picture with the screen's code.** A text picture written apart from the view disagreed with it
   (units drawn over buildings differently); the ASCII screenshot now draws with the frame's own layers, and what text
   cannot show (what is under a unit, which side a symbol is) is listed beside it.

## Habits to keep

- Say what you did not verify: "no human has played this build", "the probe has not run in iTerm2".
- Put the reason a number is what it is beside the number (`DEFAULT_MOVEMENT`), and the device it was
  tuned on.
- Leave the branch clean for the next session: merged worktrees removed, the branch reset to `main`,
  the trigger deleted.

### A function named `declare` does not parse under Bun

2026-10-20, the pathfinding milestone. A helper called `declare(...)`, called at the start of a statement, type-checked
and ran under Node and failed to parse under Bun ("Unexpected }"), because Bun's parser reads a statement that begins
with `declare` as TypeScript's `declare` keyword. Every scenario's Node-and-Bun hash test failed at once, which pointed
at a parse error rather than a rule. TypeScript's contextual keywords (`declare`, `type`, `module`, `namespace`,
`abstract`, `readonly`) make poor function names; `bun build <file> --no-bundle` finds such a problem in a second.

### A cloud session's Bun saves memory, and is slower for it

2026-10-20, the pathfinding milestone. In a Claude Code on the web session every `bun` runs with `--smol` (the shell
sets `BUN_OPTIONS`), which collects garbage far more often. Battle tests that take 4 seconds under plain Bun took
over 5 there and hit Bun's per-test limit; one dialog test already did before any routing existed. Before reading a
Bun timeout as a slowdown, run the file again with `BUN_OPTIONS= bun test <file>` and compare with the commit before.
A real slowdown still shows: routing made a duel twice as slow, and a profile (`node --cpu-prof`) named the cause,
a whole-map search every tick for each unit that could not reach its goal.

### A measure can agree with itself

2026-10-20, the pathfinding milestone's last step. The catch-up measure said the side ahead after round 2 won 54 of 54
duels. Two thirds of that was arithmetic: 35 of those duels were already over by round 2, and the rest were judged at
the end by damage dealt, the same number the lead was measured by. Before reading a measure's verdict, take out the
cases where the measure and the outcome are the same thing, and say what is left (here: the side that dealt more
damage early won all 19 duels that went on and were decided). The luck half had the opposite fault: judged by
rarity, it never told two hands apart, because the dealer gives both sides the same rarities each round.

### Check a claim about a level against its events

2026-10-21, the Nexus that fights back. The next steps first told Mario to start PERIMETER's first round and watch the
Nexus shoot; counting the Nexus's hits in every level round with nothing built showed it never fires there — the squads
stop the raid before it comes within reach — and first fires in the third round. The same day a commit message said
PERIMETER's first round had changed, when the round that changed was the engine's placeholder test map. Before a
sentence tells him where to look, find the moment in the events (a few lines over `LEVELS` and `startPulse`) and name
the round it happens in.

### A route's weight is not a step's price

2026-10-21, burning ground. Intents took a step's credit cost from the distance field's weights, which was harmless
while only terrain weighed ground. The first weight that belonged to a route alone (burning ground, four times its
ground) made a step cost more than credit can ever hold, and units froze inside the fire with no event to say so. A
step's credit now comes from the terrain; a field may weigh ground dearer than walking it costs. When a new thing
makes ground dear to a route, ask separately what it costs to walk.

### Count what a structure costs to make, and time ticks by the wall clock

On Node, making a typed array costs microseconds whatever its size, so a structure made dozens of times a tick (a
distance field made five of them) should make as few as it can; and `process.cpuUsage` is a system call that can cost
as much as a small tick in a sandbox, so time ticks by `performance.now`. Wall-clock budget tests fail under parallel
load at the base commit too: when one fails while agents build side by side, run it on the base before suspecting the
change. (The pathfinding wrap-up, 2026-10-21: routes made a fifth faster with every battle's events byte for byte the
same, `scripts/profile-routes.ts`.)

### Commit nothing while a measurement plays

`measure run --jobs` plays its parts as processes of their own, each reading the build as it starts; a commit made
while it played (documents only) gave its parts two builds, and `merge` refused them at the end, half an hour later.
Write the report and the documents in the scratchpad while it plays, and commit after. (The pathfinding wrap-up,
2026-10-21.)

### The quick spec cannot see what only one kind of player does

The march was measured on the quick spec, which plays the balanced player alone, and looked fine; the full spec's rush
duels showed Dob's Nexus falling in round 1 or 2 in 20 of 24, because every runner had been made a backliner and a
rush is all runners. A change to how a common unit chooses or moves is measured with every player, the full spec's
duels at least. And a role meant for a special unit (going beyond the line) empties an army when its mainstay takes it.

### A rule that moves units needs somewhere for them to go

Making way for a wave sent every unit on a base's roofs down to the nearest ground, even where the ground round a
crowded base was full and even for a wave the army had no place for. The units walked and never moved, everyone routed
through them, and the curve level stood blocked ten times as long. The fix was at the source: Recall keeps a wave's room
on each roof, so the rule rarely has to move anyone, and it moves units only for a wave that can come out. When a rule
sends units somewhere, ask what happens when there is nowhere, and measure the most crowded level, not the first.

### Count what a rule does before you design it

"Units change target too often" was a feeling until twelve scripted duels were replayed and every `target.selected`
counted: a trooper held a living target a median of four ticks, and the Nexus's gun re-aimed 724 times, almost all at
targets it could not even reach. The causes were plain once counted (a fresh nearest-by-range pick every tick; a walk a
little longer than vision dropping a candidate at the edge of sight). A rule written to the count (keep it until it falls
or 30 ticks unable to strike) took the changes away from a living target from 2,453 to 164 for troopers. The count also
showed what the rule alone would not fix: a building that cannot walk was cycling through far targets every 30 ticks, so a
building takes only what its attack reaches. Replay the diagnosis after the fix; it finds the part the design missed.

### Find where the waiting is before you tune who waits

Units stalled in the late rounds of scripted duels, and the first guess was the new half speed in the formation. Playing
the same duels with the slowing off gave the same stalls (about 4.5 a round in rounds 5 to 8, none in rounds 1 to 4), so
that was not it. Following who held up whom to the head of each queue found a cause: 60% ended at a unit with no route
to the enemy it held, standing beside a fight that surrounded its target. Letting go of a target a unit cannot reach, and
looking further afield for one it can, took a third to two thirds of that standing away and a tenth to a fifth of the
blocked time in a narrow pass. Cheap ideas that looked right were wrong or no gain: a shorter patience before choosing
again made stalls 3.6 times worse on the open field, and spreading attackers, a speed boost, a charge and a higher cost
for tiles of blocked allies changed nothing. The queue left is mostly geometry: a one-tile enemy has four faces.

### A measurement must be set up as the game sets it up, and a count of waiting counts only units that try

The same round reported, twice, that a rule helped. A scenario's blocked unit-ticks fell by nine tenths, and a new arena
decided battles nine points sooner. Both were units standing idle: told to march on with nowhere to march (the scenarios
and the arena gave no side a target, which the game always does), a unit stands, and a standing unit is never "blocked".
What caught it was reading one battle's log and asking why a measure moved so much for so small a rule, then giving each
side the enemy Nexus as its target as a duel's attack stance does and rerunning: every variant came out within 5%. Give a
harness what the game gives, read one run by eye, count units that struck beside units that waited, vary the starting
layout by seed (a mirrored army with one layout turns on tie draws alone), and play twelve or more seeds before a
difference of a few percent means anything. Before building a rule on a number that large, look for what stopped doing
something.

### Play a mirror before trusting a bench

The engage maps were drawn as mirrors and measured for a whole round before the first trial played the mixed army
against itself from both ends: one end won 27 battles to 7. Side B's Nexus stood two columns nearer the middle and both
targets missed their Nexus by a column, because the generator placed a three-wide Nexus's symbol where its corner goes.
A map meant to be even is checked even (the same army on both sides, `--swap`, a dozen seeds) before any result on it is
read; and a variant's own mirror twice over is the map again (`tests/trial.test.ts`), so the check itself can be trusted.

### When a document moves, grep its name, not its links

The game modes reorganisation moved two design documents and rewrote every Markdown link to them; the link checker
passed. A third kind of reference survived: a path in backticks (`docs/game-design/runs.md` in a table cell), which no
link checker reads, found only by a fresh audit. After a move, grep the bare file name across docs, code comments and
skills, and fix every hit, whether or not it is a link.

### An ask list nobody prunes stops being read

By 2026-11-12 the "Waiting on Mario" list held twenty-three asks, some six weeks old, most written for a map that no
longer tested anything. Agents added an ask with every pull request and none removed one, so his scarce playtime faced
a list no evening could clear. It is now held to five, each tagged play, watch, decide or do, and the validator counts
them. When a change makes an ask stale, retire the ask in the same pull request.

### Bun's strict deep-equal refuses arrays from another realm

The browser-bundle test runs the bundled game in a `vm` sandbox and compared its frame lists with Node's by
`assert.deepEqual`. Under Bun it failed for weeks with "same structure but not reference-equal": every hash matched,
but the sandbox's arrays carry the sandbox's `Array` prototype. Copy a value out of a sandbox (`[...frames]`) before
comparing it. Read an assertion's whole message before calling a failure a difference.

### A control on screen is not done until the battle reads it

The banner was built for PERIMETER, then reached the Skirmish screen with the Build Phase it lives in: the panel, the
lines and the planting all worked, every test of them passed, and the troops ignored it, because the Skirmish's plan
never carried it to the round (`buildActionsOf` wrote `stance: "attack"`, with a comment saying the Build Phase had no
stance). Mario found it in his first battle. A test of a control that changes the battle counts where the units went,
not what the panel says; and when a screen is reused by a new mode, list every choice it offers and follow each one to
the round.

### The screen and the round must agree on what is allowed

Twice in one session the Build Phase accepted something the round then treated differently: a rally point the round
refused when the enemy built round it that same round (the troops stayed home), and buildings that looked cancelled
but had been destroyed with nothing said. Each time the round was right by its own rules and the player saw a broken
promise. When the screen offers a choice, the round honours it or says, at the next opening, exactly what happened.

### Run the whole suite after changing a default, not only its own tests

Moving the rally point's default in front of the base passed its own tests, and three others that leaned on the old
default failed only when an agent ran the whole suite. A default is read in more places than its name suggests.

### Cap a headless tally's rounds

A tally on the Crossing with no `--rounds` ran for over a day: one mirror battle went on to round 100. Give every
measurement `--rounds` and a time limit, and kill a run that passes it.

### "Engaged" has to mean more than "an enemy in sight"

The first build of army groups called a group engaged only while a member saw an enemy. A Citizen mortar shoots from
beyond sight, so a block under its fire counted as arrived and formed up; each trooper that burned to death changed the
group, the ranks were laid out again, and the block kept shuffling inside the fire. The engine warned ("stuck,
circling") and a pinned battle's result moved, which is how it was found. A state that turns a fight off (arrived,
settled, safe) must count every way the enemy can reach a unit: its sight and the enemy's reach.

### A per-tick reading is memoized per tick, or it runs once per question

Army groups' arrival was a method asked by every unit's purpose, and a purpose is asked several times a tick: the
battles took twice as long until arrival, the forward line and the nearest enemy group were kept for the tick. Profile
before and after against the same battles (`node --cpu-prof`, inclusive time by function); a pinned battle's hash
proves the speed-up changed nothing.

### A pinned test's inputs can stop reaching it when a change makes the world calmer

Three tests failed after army groups because nothing happened any more: an army that held at home formed up mid-round
on the very slots the regroup gives, so "the next Build Phase holds the regroup's walks" had no walk to hold. The claim
was right and the inputs were stale: a side that attacks gives it walks again. Read a failure for what it can no longer
see before reading it as a broken rule.

### A reveal is not shown until it is on screen

The prelude's tests counted the enemy's reveals, their order and their timing, and all passed while on the Crossing at
80 × 24 nearly all of them came in off screen: the view stayed on the player's Nexus and the map is wider than the view
(22 of 262 reveals in view; the Pocket, which fits whole, 296 of 296). A test of an effect that is meant to be seen
asks where the camera is: count what is inside the view when it plays, on the map that is wider than the view.

### A rule that reaches across the map needs the map's own reachability

The alert range first called a block of troopers to a mortar shelling them from behind a ridge; they walked to the
ridge and burned under it. "Within 12 tiles" is a straight-line rule on a battlefield with rock in it: a pull toward a
place must ask whether the unit could walk there (the ground's patches, `patchesOf`), as targeting already does.

### Count what a measure says before trusting its sum

Reading "gain 1-2" off a tally whose columns were one word off said every unit that advanced moved a row; the right
column said 111 walked more than 10 tiles into a base. Print one row whole before summing a column.

### `git checkout <file>` undoes everything uncommitted in it

Undoing a probe edit (a bad line put in to test the validator) with `git checkout` also threw away a whole uncommitted
rewrite of the same file; a backup taken before the probe saved it. Probe on a copy, or commit first.

- **Separate what a test is about from what it walks through.** A test of a level's layout opened its later rounds by playing every battle with nothing built, so its pass depended on a property of the level's content it did not mean to check. Walk the structure with the battles forced to go on, and check the content property once, by name, with a failure message that gives the margin.

- **A word renamed by script is renamed inside strings too.** Renaming a concept across the code with a word-boundary
  substitution also rewrote the string literals and regular expressions that held it: a folder path in a test helper
  (`join(root, "...")`), an escaped path in a test's regex, a `git status` path, an older build's file name kept on
  purpose for `--against`. The type checker saw none of it; the tests did. Rename identifiers by script, then read
  every changed string by hand, and keep a hash of every battle from before to diff against after.

- **"No Chromium here" was a path, not a missing browser.** Three agents in a row reported that pictures could not be
  made because no Chromium was installed. It was installed, under Playwright's newer folder name (`chrome-linux64`, not
  `chrome-linux`), with a plain `chromium` link beside it; the capture script looked only for the old name. When a tool
  says something is missing, look for it before believing it (`ls /opt/pw-browsers`).

- **A loaded file offered back can be a file in the repository.** Save game offers the name of the file a battle was
  loaded from, which is right for the player's own saves and wrong for the examples that ship in `saves/`: the scripted
  playtest opens one by default, so pressing Enter in the Save game popup would have written over a checked-in file. It
  was seen only in a picture of the popup. A default that writes a file now never names a shipped one.

- **A harness replaced is checked against what it wrote, not against the tests.** Before moving the measurement onto
  the Skirmish's loop and the testing saves onto one path, the quick measurement, the formations bench and four testing
  saves through `grid` and `skirmish` were written to files; after, the same runs were compared with them, record for
  record. The tests would have passed on a measurement that drifted (they check a duel's shape, not its numbers); the
  comparison could not.

- **Testers with a goal find what tests with an assertion miss.** Six agents given one job each (audit the reading,
  read the ASCII screenshots, author a sandbox, check the documents, play to win, on two models) found in an hour two
  real bugs the suite passed: engagements dropped every killing blow (the dying unit was gone from the tick's state, so
  its position was looked up and not found), and the JSON brief carried the other side's credits, hand and note, which
  the text brief's own line said were private. Each finding became an invariant in a test (an engagement's damage sums
  to the side's; the other side's private fields are absent). An auditor who sums one number two ways is the cheapest
  test there is; give every new reading a second way to count it.

- **A flag that ignores its input is a bug, not a convenience.** `--show` said nothing when given a tick past the round,
  `--seeds` or a sandbox; each looked like a picture that was empty. Refuse or name what is not done.

- **A stronger model finds the contradiction; a quicker one finds the gap.** The Sonnet player won in round 3 and
  wanted what it could not see (the enemy's credits, a refusal's reason); the Opus player won in round 1 and found the
  brief contradicting itself (no units in round 1, a Nexus at 400 beside a score at 97%, JSON that would not parse).
  Both readings were worth having; the second costs more.

- **Walk the instructions as a fresh agent before calling a rewrite done.** After the writing pass, a tester given two
  made-up tasks and only AGENTS.md's pointers found what no editor saw from inside one file: the manual's before step
  named the skirmish tally while its after step compared with `measure compare`, which reads only `measure run` files;
  and the "Waiting on Mario" list read as the agent's own work. Each editor had made its own page right; only a reader
  crossing the pages found the seam.

### A tally run beside the test suite can die without a word

During the Story cleanup (2026-11-26) the `skirmish` command, run alongside `check-repository.sh` (which runs the
suite), ended with exit 194 and no output, and the empty file diffed as a changed tally. Run a before-and-after tally
alone, check its exit code, and read the file before comparing it.

### A test base laid on a real mode keeps a hundred tests' geometry

When PERIMETER left, the Build Phase tests lost their standing Barracks and their four-building menu. Laying both on the
Skirmish round in one fixture (`tests/starter-fixture.ts`) took about 140 failures to 40, and what remained were tests
that really did depend on the mission; those got Skirmish fixtures of their own. Reach for the fixture before
rewriting coordinates.

### A failed assert inside a live-session test hangs the whole file

In the map-first test rewrite (2026-12-05), a Build Phase test that drives a live session with timers stopped at its
first failing assert and left the session's timer running, so `node --test` never finished the file and printed
nothing. Run a file that hangs with `--test-reporter=tap` into a file and read it: the failure is there before the hang.

### Buttons act on release, so a raw click is a press and a release

A quick action or a popup row fires when the button comes up, not when it goes down. A test or a playtest script that
sends only the press sees nothing happen, and a terminal's key repeat of the held button must not send it early. The
session had that last bug, and only a test that sent a repeat between press and release found it. The playtest's
`click:` step takes a tile and sends both halves.

### A visual removed from the screen can leave its clock running

The rally point's call (four arrows round it) was taken off the screen, but its timing was still asked for every frame,
so the live loop kept drawing at the full rate while nothing moved. A frame-rate test (`busyUntil`) caught it. When a
visual goes, remove its clock and its Experiment in the same change, and check that an idle screen goes quiet.

### A counter whose blast hurts units stops being a counter

The first sapper (milestone 12's first content pass, 2026-12-21) burst on a building and, like every Ravel blast, on
anyone near it when it was killed first. Against a wall of Turrets it did its job; against the troopers meant to stop
it, every sapper struck in melee burst among them, and the army that should have been its answer lost six of nine.
Shaping the charge (`hits: "buildings"`) made the counter web close. Play each counter against its own answer, not only
against its target, before tuning its numbers.

### A whole-game tally can say nothing about a counter

Dob's sappers against the `turtle` script changed no result and no count of Turrets lost, because his runners already
broke the turtle's two Turrets a round; the sandbox at equal credits was the only place the wall held against a swarm
and fell to sappers. Read what the scripts build before reading a tally as a verdict on a card.
