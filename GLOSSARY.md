# Terminal Nexus — glossary

One word names one thing: in the documents, on screen, in a save, on the command line and in the code. Every agent has
this page in context, so the documents use these words without explaining them again. Each section names the page that
holds its rules. _Avoid_ lists words that mean the same thing and are not used for it. To add, split or retire a word,
see [Changing this page](#changing-this-page).

## Terminal Nexus

The words to know first. Every section below builds on them.

- **Terminal Nexus** — the name of this game: a strategy game played in a terminal, drawn in ASCII. Two sides each
  defend a Nexus. Every round both build their base in secret, then watch their armies play it out on their own,
  deterministically. In the lore, some believe every battle between Nexuses is one step of an ancient contest that will
  name one of them the Terminal Nexus; no story says whether that is true. The concept:
  [`concept.md`](docs/game-design/concept.md).
- **battle** — one battlefield, two sides, rounds until a result: the unit of play. Skirmish, one battle against a
  scripted Commander Army, is the mode built first. _Avoid_: duel, match, game (for one battle).
- **round** — one Nexus Pulse, one Build Phase and one Battle Round, in that order ("round 2 of 3"). A battle lasts at
  most its **round limit**. Each part has its entry under [The round](#the-round). _Avoid_: turn.
- **Nexus** — the pyramid each side defends, which must not fall. It is named for its faction ("the Citizen Nexus"),
  never given a proper name. In the lore ([`lore.md`](docs/game-design/lore.md)) it is a replica the **Prime Nexus**
  sends from home to fight for its claim. _Avoid_: Nexus Proxy.
- **faction** — the people a Commander belongs to, with their Nexus, units and buildings. Citizen and Ravel are built;
  Glitch, Feudal and Alder are designed in the lore and not built.
- **Commander** — the leader a player plays, with their own unit, powers and army: Vasse, Averno and Dob so far. On the
  battlefield a Commander is an `@` (Averno's is `&`) that fights in the army. Commanders fall in most battles, and the
  Nexus Pulse **restores** them. The lore also calls them **Nexus Symbols**.
- **Commander Army** — everything one player brings: faction, Commander, starting units and buildings, blueprints,
  upgrades, Nexus powers and Specials. Its data is an **army file** (`armies/<id>/army.json`), stacked on top of
  `armies/all` and the faction's army. Mario calls it a *deck*; the word names the package and never means deck rules.
- **unit**, **building** — what fights and moves, and what a player places on the battlefield; a Commander is a unit
  too. Some buildings make units (producers), some shoot. _Avoid_: structure.
- **the four layers** — the code, each layer knowing nothing of those above it: the **battle engine** (`src/engine/`,
  one Battle Round, tick by tick), the **rules between rounds** (`src/between-rounds/`, each Battle Round's opening), **the
  game** (`src/battle/`, `src/skirmish/`: hands, credits, build actions, rounds, saves) and the **doors** (what runs
  the game for someone: the screen, the `skirmish` command, the `measure` command, the scripted playtest). A rule lives
  in the lowest layer that can hold it, never in a door. Rules: [`architecture.md`](docs/system-design/architecture.md).
- **Mario** — the owner: the person who decides the design and plays every change last. Many documents say "the
  owner" when quoting him.

## The round

- **Nexus Pulse** — the moment a round opens, when the Nexus deals its Commander a **hand** of Nexus powers. _Avoid_:
  Nexus draft.
- **Nexus power** — a named effect with a one-line description, dealt into a hand from the side's **Nexus power pool**
  (never just "pool"). The player may **keep** one, which is then shown as ACTIVE. Choosing from the hand is the
  **draft**.
- **Build Phase** — the hidden, simultaneous, untimed phase where each side makes its build actions. A game can be saved
  only here. _Avoid_: planning phase, Veil.
- **build actions** — what a side hands in for a round, blind to the other side: the power it keeps, what it builds and
  where, its building actions, its building layout and its rally point. _Avoid_: plan (in new formats, commands or
  pages).
- **Battle Round** — the part that ends each round, where both sides' build actions play out on their own: 360 ticks
  (30 in-game seconds) unless the setup says otherwise. It is the player's word everywhere; the main action that starts
  one reads **Start Battle** (Mario's word, 2026-12-20, back from Start round). _Avoid_: Pulse, Battle step or wave (for
  the round's battle), Start round (the button's label for a day).
- **regroup** — the survivors' rest at the start of the Build Phase: 10 in-game seconds, played while the player
  builds (the Build Phase itself has no clock). Army groups within 12 tiles of the enemy step back for 2 seconds, the
  main army group holds, and stragglers march toward a larger army group or their own building. Then each army group
  forms up where it stands. _Avoid_: Recall, the kept front.
- **result** — how a battle ends: `BATTLE WON`, `BATTLE LOST`, `BATTLE DRAWN`, or `<COMMANDER> WINS` when two scripts
  play each other. A Battle Round ends `VICTORY`, `DEFEAT`, `DRAW` or `TIME'S UP`.
- **goal** — what wins a battle. The only goal built is **Elimination**: destroy the enemy Nexus, or have the healthier
  one after the last round.
- **score** — who would win, and on what, if the battle ended now: share of Nexus health, then damage dealt.
- **mode** — what decides which battles are played and what carries between them: **Skirmish** (one battle against a
  scripted Commander Army, or two scripts against each other; the centre of the game and of its testing), **Story** (a
  Commander's **missions** in order; a mission exists only inside Story, and Story waits until Skirmish is solid) and
  **Versus** (later). _Avoid_: campaign, Challenge, run. Rules: [`game-modes.md`](docs/game-design/game-modes.md).
- **setup** — everything chosen before round 1: the map, seed, slots, goal, modifiers, round limit and ticks.
- **slot** — one side of a Skirmish, `p1` (west) or `p2` (east): its Commander and its **controller** (`player`,
  `script:<profile>`, later `agent:<profile>`). The **opponent** is the controller on the other side, a script profile
  driving a Commander Army.

## Armies

Rules: [`commander-armies.md`](docs/game-design/commander-armies.md),
[`army-authoring.md`](docs/system-design/army-authoring.md).

- **army** — every unit a side has on the battlefield, its Commander included. Not the Commander Army.
- **producer** — a building that makes units.
- **worker**, **flyer** — a unit with no attack that does the base's labour; a unit that flies over rock. Neither
  keeps a place in a formation.
- **wave** — the units a producer makes at once, set down together on its **roof** (its own tiles). Never a round, and
  never the units a Story mission brings on.
- **card** — a building or Nexus power that an army file defines and a mode offers, tagged with its **rarity**, **tier**
  (1 to 3) and **role**. `Offer` in the code.
- **credits** — the one currency. Each round's income follows the **credits curve**, part of the **expected power
  curve** that every army is designed against (`src/armies/curve.ts`).
- **supply** — the cap on how many units a side may field.
- **building layout** — the build action that sets where a side's producers stand: touching (`block`), spread out
  (`apart`) or where each placement says (`zones`).
- **building action** — an upgrade, a mode or an order ("Hold production") given to a standing building. No building has
  levels.
- **tech tree**, **blueprint**, **Special**, **research**, **upgrade** — what grows an army between rounds. A blueprint
  is what a player may build. Only the tech tree **unlocks**; a Nexus power **adds** ("Adds building: Aid Station").
- **hard counter**, **soft counter** — an answer that wins outright against one threat and is worth little against
  anything else (the Flak Nest against flyers), always a tree building every player can reach; and one that leans a
  battle without deciding it, which the Nexus Pulse may deal. Rules: [`commander-armies.md`](docs/game-design/commander-armies.md), section 3.
- **ability** — something a unit does on its own, of a kind from one table (`src/engine/abilities/`): an aura, a bounty.
  A Commander's own ability is a **skill**.

## The battlefield

Rules: [`battlefield.md`](docs/system-design/battlefield.md).

- **battlefield** — the rectangle of tiles a battle is fought on. _Avoid_: Grid, board.
- **map** — the ground and its slots, saying where each Nexus stands: the Crossing, the Pocket, or a map file
  (`BattleMap`). On screen, the region that draws the battlefield is also called the map.
- **tile** — one place on the battlefield, drawn one column wide. A row is two columns tall on screen.
- **distance** — the shortest measure between two bodies: columns across plus two for each row up or down, between their
  nearest tiles. A walk round rock is a path, not a distance. A count in tiles (5 tiles, 12 tiles) is a distance.
- **range** — the area a distance covers around a unit or another origin: a diamond that looks round on screen. A range
  of 1 means touching. The ranges: **attack range** (a card shows it as `RANGE 6` or `melee`), **vision range** (how far
  a unit sees an enemy and turns to fight it: 6 columns and 3 rows unless content says otherwise), **alert range**,
  **build range**, and an aura's range. _Avoid_: reach.
- **build range** — where a new building may go: it needs a tile within the construction radius of the Nexus or of a
  standing building linked to it.
- **footprint** — the tiles a body covers. Its **anchor** and **facing** fix where it stands.
- **rock**, **scrub**, **burning ground** — ground nothing walks through (flyers pass over), ground that costs two
  steps, and a patch a shell set alight, which costs four. Burning ground is state, not an effect.

## Troop movement

Rules: [`movement.md`](docs/system-design/movement.md). **Troop movement** is Mario's word for all of it: where an army
goes, how it forms up and how it fights its way there. _Avoid_: pathfinding.

- **rally point** — where a side's troops head and hold for a Battle Round: a tile, `HOME_NEXUS` or `ENEMY_NEXUS`,
  placed in the Build Phase. The ground it covers is the **rally area**. It gives a direction, not a must: the alert
  range can pull an army group away for a while. Its flag on screen is the **banner**. _Avoid_: stance (`hold` is now
  `HOME_NEXUS`, `attack` is `ENEMY_NEXUS`).
- **army group** — a side's units that fight and buildings that shoot, chained within 5 tiles of one another (the same
  distance an engagement spans). Workers and buildings that only train are never in one, and each Nexus is an army group
  of its own. Its **centre** is its Commander, or else the unit nearest its middle. Its **army group front** is the side
  facing its **nearest enemy army group**, the one with the smallest gap; its back faces away. The **main army group**
  is the one nearest the side's rally point. Always said in full. _Avoid_: group (alone), squad.
- **formation** — an army group's ranks, facing its nearest enemy army group, in the order of the **priority list**
  front to back: **flankers** (units that go round the front for what stands behind it), melee, ranged; shorter range
  first; then tank, fighter, support, siege. Marching troops keep the priority list's order on the way; an army group
  **forms up** when it moves deliberately into its ranks.
- **marching** — walking toward the rally point in priority-list order. A unit slows to half speed while an ally ahead
  of it in the priority list is not yet in front of it. An army group has **arrived** when its centre is within 5 tiles
  of the rally point and it is not **in combat** (no enemy is in a member's vision range, and no member is within an
  enemy's attack range). It then forms up there.
- **combat**, **target** — a unit with an enemy in its vision range leaves the march and engages in combat; the enemy it
  attacks is its target. **Re-targeting** is choosing a new one: the target fell, or a better one came within attack
  range. An army group is in combat while any member is.
- **engagement** — a combat as the round's report records it: it starts at a first hit, takes in every hit within 5
  tiles of one already in it, and ends after 5 seconds with no hit. _Avoid_: engaged, engaging (say in combat).
- **attack**, **alert range** — an attack is an enemy hitting a side's unit or building. An attack within the alert
  range (12 tiles) of any member of an army group, and that it can walk to round the rock, calls the whole army group to
  it; afterwards it returns to its rally point. _Avoid_: fight (as a term; it stays everyday English).
- **reinforcements** — units or an army group added to the battlefield: a wave, a returning Commander, a Story mission's
  arrivals.
- **straggler** — a unit on its own: an army group of one. In the regroup, a straggler or a small army group marches
  toward a larger army group, or toward the building that trained it. _Avoid_: reinforcement unit.
- **movement state** — what a unit is doing: **idle**, **marching**, **in combat**, **retreating** or **forming up**.
  The general idea only; [`movement.md`](docs/system-design/movement.md) holds the rules.
- **distance field** — the walking cost from every tile to one goal, shared by every unit going there
  (`src/engine/routing/`).

## The engine and time

Rules: [`architecture.md`](docs/system-design/architecture.md), [`pulse.md`](docs/system-design/pulse.md).

- **battle engine** — `src/engine/`, the deterministic core. Given a state on a map, content and a seed, it plays a
  Battle Round tick by tick and records events. It knows no rounds, credits, players or screens, and reads no clock and
  no `Math.random`. _Avoid_: engine (alone), kernel.
- **the Pulse** — the battle engine's tick loop (`src/engine/pulse/`). Not the Nexus Pulse, and never shown on screen.
- **rules between rounds** — `src/between-rounds/`: they build each Battle Round's **opening** (the state it starts from) out of
  the battle so far: the regroup, rally points, returning Commanders, training.
- **the three worlds** — **state** (what is true), **the Pulse** (how it changes) and **presentation** (how it looks).
  Only the Pulse changes state.
- **tick**, **in-game second** — one step of the simulation; 12 ticks make an in-game second. Durations inside the
  simulation are said in these, never in milliseconds.
- **real time**, **frame** — clock time in milliseconds, used only outside the simulation (playback speed, effects, key
  timing); one drawing of the screen.
- **seed**, **gameplay stream**, **cosmetic seed** — the number a battle's randomness starts from; the seeded PCG32
  stream the rules draw from; the hash that effects draw from. The last two never touch.
- **event** — what the battle engine emits as a tick resolves (`entity.died`). An Activity Logs event is a different
  thing, declared in `src/log/`.

## The screen

Rules: [`ui-patterns.md`](docs/system-design/ui-patterns.md), [`effects.md`](docs/system-design/effects.md). The
screen's own words (Back to base, list movement, the effect words such as glide and shine) are defined there, and
where ui-patterns and this page disagree, ui-patterns wins.

- **named command** — an action with a name. The keyboard, the mouse and a scripted **driver** are three adapters that
  send the same commands.
- **controller actions** — the four things any input does: **Move** (the arrows, or a first click, which points),
  **Select** (Enter or Space, or a click on what is already pointed at: it opens a popup), **Back** (Esc, Backspace,
  `x`; only Esc goes on to the game menu) and **Shortcut** (a hotkey). Each is a named command.
- **row**, **hotkey** — one line of a list, and its key shown as `[x]`. A hotkey that is not shown does not exist.
- **hovered**, **pressed**, **armed** — what the pointer is over; a button held down; a building being placed, which
  holds the keyboard. _Avoid_: placing (as a mode).
- **top bar**, **info panel**, **map**, **the notice** — the screen's regions: the title, credits and supply, and what
  Esc does; the panel at the left, the panel's actions at its top and under them one card (on bare ground the ground's,
  which says the round), or the build menu or the hand; the battlefield, at rest when nothing is armed or open (it has no modes); a command's answer, typed over the
  map's bottom-left corner, or beside the cursor when short and about its tile, for a few seconds. _Avoid_: side panel, bottom
  line, bottom bar, Explore Map, plain navigation, the credits line, menu (for the panel), focus and highlight bar (as
  where the keyboard is).
- **card** — what the info panel shows for the thing under the cursor (icon, title, subtitle, description,
  numbers). It has no buttons: what can be done is the panel's actions. _Avoid_: quick action (retired 2026-12-20).
- **the panel's actions**, **main actions**, **default action** — the info panel's rows to press, one menu with the
  build menu under it: at its top the main actions, Start Battle, Nexus powers and Build, always the first three, grey
  when they have nothing left to do and still taken; under them the context's actions (the building under the
  cursor's, its **main building action** first, Undo building last while it is planned; Place while a building is armed; Undo
  power while the hand shows the power kept). Enter on the map gives them the keyboard on the default action: Build,
  unless what is under the cursor names its own (the player's Nexus: Nexus powers; a building of the player's: its
  main building action, its first upgrade, the one it is mostly for). Main actions are the panel's three; a main
  building action is one building's. The cursor waits as a `<` beside the row, `>>` beside the hand. _Avoid_: building popup, context popup
  (both retired 2026-12-20).
- **hand** — the Nexus powers dealt this round, listed in the info panel under the main actions while Nexus powers has the
  keyboard; the powers kept so far are in the **Nexus box** at the map's top left beside it.
- **popup** — a one-shape overlay with `[x]` in its title bar, holding only its choices: no Close row, no Start row. A
  **modal popup** opens in the middle; the **game menu** is the modal popup Esc opens, for what is outside the battle; a
  **message** has nothing to choose. **Highlight** is the chosen row of a popup, of the panel's actions or of the build
  menu, and only that. _Avoid_: build popup, tile popup (both retired 2026-12-18).
- **title menu** — the first screen.
- **build menu** — the buildings that can be placed this round (`buildMenu` in the code), listed in the info panel
  under the units and credits once Enter on open ground (or `b`) gives it the keyboard: each its picture, name and cost,
  the highlighted one's subtitle under them. Up, Down and Enter arm one; meanwhile the map has no cursor. _Avoid_:
  catalog, construct menu, build popup.
- **style role** — what a cell carries in place of a colour (`src/view/roles.ts`). A **reserved colour** means one thing
  only (red: the player's own Nexus is hurt).
- **effect** — a pure function from presentation time to cells, which never touches state. Its **four families** are
  animations, particles, shading and tweens, and each needs **three forms**: full, reduced motion and monochrome. **The
  corruption law**: an effect may recolour a glyph but never replace it.
- **Settings**, **Experiment**, **tuned value** — one list, declared in `src/build/all-settings.ts`. An Experiment is a
  design choice put behind a switch for a playtest so Mario can feel both answers; it names the question it serves, and
  once settled it is deleted, the code keeping only his answer. A tuned value is a feel number of the interface with no
  better home (kept in `src/build/tuning.ts`). A **settings export** is every value as
  text; `--settings` reads it back.
- **Activity Logs** — the screen's record of what happened, as declared events (`src/log/`), exported as text. A log
  records; nothing reads it as input.
- **route** — a place in the game written like a web address without the site (`skirmish?map=pocket`). Rules:
  [`routing.md`](docs/system-design/routing.md).

## Making and testing

Rules: [`DEVELOPMENT.md`](DEVELOPMENT.md), [`testing.md`](docs/system-design/testing.md),
[`skirmish-saves.md`](docs/system-design/skirmish-saves.md), [`battles.md`](docs/system-design/battles.md),
[`measurement.md`](docs/system-design/measurement.md).

- **the `skirmish` command** — `bin/skirmish.ts`, the game played headless; `--help` is its manual.
- **save file** — a setup plus the battle as it stands at the start of a Build Phase (`*.save.json`). Every way into a
  Skirmish opens one. The **starter map** (`saves/starter.save.json`) is the one the Build Phase's tests open.
- **sandbox** — a save whose `start` sets the battlefield up by hand: one Battle Round from that setup, testing one
  rule, effect, movement or ability (`sandboxes/`). It measures what happens on the battlefield, not who wins. _Avoid_:
  testing save, trial, board.
- **script**, **script profile** — a coded player (`balanced`, `rush`, `turtle`, `reactive`), and one with its options
  (`players/scripts/agro.json`). None plays well.
- **brief** — what a player reads before a round: battlefield, hand, credits, costs, score and the last round's battle
  reading. A person, a script and a model read the same one.
- **battle reading** — a fact about a battle, read in one place (`src/battle/reading/`): score, armies and their **army
  value** (in credits), losses, buildings, **advance** (how far each army moved toward the enemy Nexus), engagements.
  All readings are public; the Build Phase's credits, hand and build actions are private.
- **ASCII screenshot**, **screenshot** — the battlefield written out as text (`skirmish --show`); an image (PNG) of the
  screen, made by the scripted playtest.
- **measurement** — the same battles played before and after a change, so the numbers compare (`bin/measure.ts`).
- **pairing** — two Commanders' armies played against each other, a mirror included, each Commander from both sides.
  The `measure` command plays every pairing (`--parts pairings`), as does `skirmish --commanders all`. _Avoid_: matchup.
- **pin** — a test that holds one battle's exact number or hash, so any change that moves it is noticed. A moved pin is
  **re-pinned** with a reason, never loosened (the `remeasure` skill).
- **unit test**, **verifier** — a check kept in `tests/`, fast, holding one rule at the layer that owns it; and a check
  a session runs to show its own task works, kept only if it becomes a unit test.
- **playtest** — playing a change: Mario at the screen, or an agent pressing keys through the **scripted playtest**
  (`scripts/playtest.mjs`).
- **milestone**, **step** — one question about the game, small enough to play and judge; and one pull request's worth of
  it. The **current step** is the one in scope.
- **feedback round** — one batch of Mario's feedback, logged point by point and worked through. Never a battle's round.
- **ask** — something waiting on Mario, opening with **Play**, **Watch**, **Decide** or **Do**; at most five.
- **open question** — a decision only Mario can make, registered with a recommendation.
- **RULE**, **GUIDANCE**, **IDEA** — a statement that is built and held by a test; the default; a sketch.
## Words that do two jobs

Say which job every time.

| Word | One job | The other |
| --- | --- | --- |
| goal | what wins a battle | where one unit's walk ends |
| route | a place in the game (`skirmish?seed=1`) | a unit's walk round rock and buildings |
| card | a building or power an army offers | what the info panel shows for the thing under the cursor |
| map | the ground (the Crossing, a map file) | the screen region that draws the battlefield |
| round | a Nexus Pulse, a Build Phase and a Battle Round | a feedback round |
| step | a milestone step | a unit's step on the battlefield |
| pulse | the Nexus Pulse (the player's word) | the Pulse (the engine's tick loop); the popup pulse (`popupPulseMs`) is a light effect |
| skill | a Commander's own ability | an agent skill in `.claude/skills/` |
| door | the top layer of the code: what runs the game for someone | a narrow gap in the rock |

## Code names to rename

The code still uses older names for these; renames land one pull request at a time. Until each lands, read them as
the glossary's word: side A and B (`p1` and `p2`).

## Changing this page

A word earns an entry when a player, a designer or an agent meets it in more than one place. A detail of one module (a
field, a helper, one step of one rule) belongs on that module's page or in a code comment.

When a feature needs a word, a word means two things, or Mario's word differs from this page, follow the
`domain-modeling` skill. In short:

1. **Look it up first.** If the thing already has a word, use it. If the word is taken, pick another or split the old
   one in the table above.
2. **Ask Mario when the word is his to choose**: one multiple-choice question, with a recommendation.
3. **Write the entry in the same pull request** that brings the word in: the word in bold, then one or two sentences
   on what the thing *is* (not how it is built), then _Avoid_ for the words it replaces.
4. **Keep the page short.** Remove an entry when its thing is gone or only one module uses the word. A retired word
   goes in _Avoid_, and in `scripts/check-repository.sh` if it must never come back.

Words retired before this page existed, with the reason for each, are in
[`docs/history/retired-words.md`](docs/history/retired-words.md).
