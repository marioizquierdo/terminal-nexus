# Map-first controls — a proposal to try

_The Build Phase driven from the map, with the side panel as the map's helper on the right. An experiment first: the
owner plays each change as it lands, and only the direction he keeps is cleaned up into a pull request. From the owner's
notes after playing the rally point, 2026-11-26._

## Why

Playing the rally point showed where the decisions are: on the map. Today the menu runs the Build Phase. The player
goes to the menu, picks a building, the focus jumps to the map, and back again. The map-first flow turns that round: the
cursor lives on the map, and the panel offers what can be done with the tile under it.

## The three ways to play

This part is settled, and [`ui-patterns.md`](../../system-design/ui-patterns.md) holds it as a rule ("Three ways to
play"). Each way plays the whole game alone:

1. **The mouse alone.** A click is how the mouse looks at something (it has no hover), and a click on an action does it.
2. **Six keys**, as an old game pad: the arrows **move**, Enter or Space **accepts**, Esc, `x`, Backspace or Delete
   **goes back**. Shift with an arrow moves fast. Esc is also the pad's Start: with nothing left to go back from, it opens
   the game menu.
3. **Hotkeys**, for speed: the arrows still move the cursor, and a letter or a digit does an action at once (`b`
   build, a digit for a building, `n` Nexus Pulse, `s` Start Battle), skipping the steps in between.

The flow below is written for the six keys; the mouse and the hotkeys reach every step of it.

## The flow

**The screen.** The map on the left, taking the width; the side panel on the right (the eye reads from left to right,
and the map comes first); the top bar and the bottom line as today.

**The cursor is the hover.** The Build Phase opens with the keyboard on the map, the cursor beside the player's Nexus.
Moving the cursor is looking: the panel shows the card of what is under it (a building, a unit, a resource, open
ground), and the bottom line says what Enter and the hotkeys would do there and anything the tile's status needs said.
There is no Explore Map mode any more: exploring is what the map always does.

**Enter selects.** Enter on a tile gives the keyboard to the panel, which lists what can be done there, one to three
rows:

| Under the cursor | The panel's rows (Enter on the map) |
| --- | --- |
| Open ground | `[b] Build`, opened at once: Enter on ground is the same as `b`, so the list of buildings shows with the first highlighted |
| One of your buildings | its actions: upgrade, a building action (train, a fitting), remove while it is only planned |
| Your Nexus | the Nexus Pulse: the hand to pick from (Enter on the Nexus is the same as `n`), and `[s] Start Battle` |
| An enemy building or unit | nothing to do: Enter does nothing, and its card is already showing |

Esc goes back one step: from the building list to the tile's rows, from the rows to the map, the cursor where it was.

**Building.** A building picked in the list gives the keyboard back to the map with its ghost at the tile where Enter
was pressed (the arming spot rule, from that tile). The arrows move it, Enter places it, Esc cancels it. **Once placed,
the cursor waits beside the new building**, on the tile where a second one would fit (the arming spot rule again), so
building a row is Enter, Enter, Enter. The loop is: walk the map, Enter, pick, place, walk on.

**The Nexus and the round.** Selecting the Nexus is the Nexus Pulse, so a power can be picked by walking to it or by
`n` from anywhere. Starting the round is `s` from anywhere, or the Nexus's row: it goes straight to the rally point (the
rally point's own flow), and Enter there starts the Battle Round.

**The mouse.** A click on a tile moves the cursor there: the panel shows its card and its rows. A click on a row does
it (`Build` opens the list, a building arms it, the ghost on the clicked tile); a second click on the same tile is Enter
(placing does this today). A right click goes back. So the mouse walks the same steps as the six keys.

**The hotkeys.** A building's digit arms it from the map at the cursor, as today; `b` opens the list; `n` the Nexus
Pulse; `s` Start Battle; `u` undo. Every hotkey still shows on screen where its action is offered.

## The patterns (second cut, after the first playtest)

The first cut was played on 2026-12-04, and the owner kept the direction ("map-first is the way to go") and reshaped
it. These are the patterns the second cut builds, each one a rule the cleanup writes into
[`ui-patterns.md`](../../system-design/ui-patterns.md) once it is kept:

1. **Exploring is the resting state.** The Build Phase opens on the map, the cursor on open ground beside the Nexus;
   moving the cursor is looking, and there is no mode to enter or leave. Everything else is a short trip from here and
   back.
2. **The information panel**, on the left (it stays where it was). It always shows the card of what is under the
   cursor, top to bottom: the icon, the title and subtitle, the description, the numbers, then the **quick actions**,
   each under its hotkey. What does not fit is simply below the panel's last row (no scrolling yet). The actions depend
   on the tile, and **the first is what Enter does there**:
   - open ground in the base: `[b] Build`, `[n] Nexus` (the cursor glides to the Nexus, then its popup opens),
     `[s] Start Battle`;
   - open ground outside the base: `[g] Back to base` (to the nearest open ground inside it) in Build's place;
   - the player's Nexus: `[n] Nexus Pulse`, `[s] Start Battle`;
   - a building of the player's: `[enter] Actions`, then its own actions under their keys;
   - a building being placed: `[enter] Place`, `[esc] Cancel`;
   - a unit, an enemy, rock: none (its card is all there is).
   There is no menu any more: no Explore Map row, no Nexus Pulse row, no list of buildings on the panel.
3. **The popup beside the cursor.** Enter on a tile, a second click on it, or its hotkey opens a small popup next to
   the cursor, to its right, or to its left when the map's right edge is too near, so the choices are where the eye
   and the mouse already are. It opens and closes at once, with no motion. Its first row is the first thing to do
   there, highlighted; below a rule come the rows that leave or undo — `[d] Delete`, `[s] Start Battle` — and
   `[x] Close` is always last. Open ground: the buildings, each under its digit with its cost (dim when it cannot be
   afforded), then the rule, Start Battle and Close. A building of the player's: its actions, the rule, Delete while it
   is only planned, Start Battle and Close. The Nexus opens the larger Nexus Pulse popup, which ends the same way.
   While a popup is open the panel leaves out the action that opened it and every action the popup also offers: each
   action is in one place on screen, and opening the popup reads as those actions moving to the cursor. What the
   popup does not offer stays on the panel (`[n] Nexus` beside the list of buildings).
9. **The base shows where it ends.** Outside the base the panel offers `[g] Back to base`, and Enter does it; `b`
   there answers with a notice ("This ground is outside your base…") and the map shows the build range while it
   stands. The build range also shows while the list of buildings is open. From inside the base `g` goes to the
   Nexus.
10. **After a placement the cursor steps outward.** It leaves what was just placed for the nearest spot the same
   building fits in the base, and between spots alike it takes the one toward the enemy's Nexus: a base grows toward
   the fight.
4. **Buttons press and release.** Every hotkey on screen — a quick action, a popup row, `menu [esc]` — has the same
   four looks: plain, highlighted (the keyboard is on it), pressed (its key or the mouse button is down), and it acts
   on the release. Enter and Space press the highlighted row (the first quick action on the map); the back keys press
   `[x] Close` and the Esc label. A terminal that does not report key releases acts on the press and shows the
   pressed look for a flash.
5. **One back action.** Esc, `x`, Backspace and Delete are the same key: one step back — a popup closed, a placement
   cancelled — and on the map, with nothing to go back from, the game menu. Backspace no longer removes a building;
   Delete is the building's own popup row.
6. **Notices instead of the bottom line.** The bottom bar is gone (the map takes its rows). The answer of a command —
   a building placed, a spot refused, a Battle Round's result — is typed out over the map's top-left corner and gone
   a few seconds later; the rally point's line stays while it is being placed. The standing hints are gone: the card
   and its actions say what can be done. The cursor going under a notice clears it. The credits and the army's supply
   moved to the top bar.
7. **The cursor blinks when left still.** Steady while it moves and for a moment after, then it blinks like a
   terminal's text cursor: the sign of where the keyboard is. The rally point, while it is the cursor, does the same;
   its four arrows and their reminder flashes are gone.
8. **Attention effects, quiet.** A Nexus power waiting to be picked is no longer a menu badge: every few seconds the
   Nexus's glyphs light up and a few sparks rise off it and go out, subtle enough to play in the background.

**What others do** (a short search, 2026-12-04; the owner trusts our own instinct over it): the console tactics games
(Advance Wars, Fire Emblem) are the closest — a cursor on the map, the terrain and unit windows showing what it is on,
A opening the unit's command menu next to it, B backing out one step, the info windows flipping away when the cursor
comes near them; Halo Wars, the console RTS, builds from a radial menu opened on the base and keeps at most eight
choices on it; roguelikes like Cogmind label what the cursor passes over and let the sidebar's contents become buttons.
The second cut follows the tactics games' shape: hover informs, accept opens a small menu at the cursor, back steps out.

## Details to settle while playing

- **What the panel shows on open ground before Enter.** The ground's card says little. The panel's spare room could hold
  what the menu shows today: the credits, the raid coming and where your troops head. Try it there first.
- **Where the credits live.** On the top bar, so they show whatever the panel holds; the list of buildings shows each
  cost and dims what cannot be afforded.
- **Enter on open ground: the list, or the rows first?** The owner asked for the list at once. Keep it unless a second
  action on the ground appears (a rally point of a building's own, later).
- **The list remembers.** The building list opens on the last building placed, so building another of the same is
  Enter, Enter.
- **Tab** keeps moving the keyboard between the map and the panel, for players who want the menu.
- **The Battle Round.** The same rule while the round plays: the cursor looks, the panel shows the card of what is
  under it, and Enter has nothing to do yet.
- **Motion.** The hand-off motions follow the keyboard both ways: the focus arrow from the cursor to the panel when
  Enter opens it, and from the list's row back to the ghost when a building is picked.
- **What goes away if this works:** Explore Map as a mode (exploring is the default), plain navigation and Explore Map as
  two map modes (one is left, besides placing), the menu's Explore Map row, and the rule that the Build Phase opens on
  the menu.

## How to build it: experiment first

The owner plays the game on his own computer while a local agent changes it, and decides by playing. So this work does
not follow the usual rules for a change until a direction is chosen:

- **No Experiments, settings or flags.** Change the code directly; try a version, let him play it, change it again.
  Two ways of doing a thing are not kept side by side behind a switch.
- **No measurement first, no new tests yet.** Keep the type check passing and the game starting; tests that assume the
  menu runs the Build Phase may fail meanwhile, and are not worth fixing until the flow is settled. Note which ones
  fail.
- **Small steps he can play at once.** Each change is runnable as soon as it is made (`./bin/terminal-nexus.ts`, a
  Skirmish), and the agent says in one line what changed and what to try.
- **Keep a short log** of what was tried and what he said, in this file under "What was tried", so the cleanup knows
  why the final shape is the one it is.
- **Commit as you go on a branch of its own**, never on `main`; no pull request yet.

**Then the cleanup, in its own pass**, once he says the flow is right:

- The design documents: [`ui-patterns.md`](../../system-design/ui-patterns.md) (the screen's regions, the focus, the map's
  modes, the menu rows, the cards, the hand-offs, back and cancel) and [`input.md`](../../system-design/input.md) (the
  cursor and the focus) say the new flow, and every RULE they hold is true again.
- The tests: the failing ones rewritten for the new flow, a test for each new rule, the old modes' tests removed.
- Dead code removed (Explore Map's mode, the menu's rows that went), the glossary's words checked: the second cut uses
  **notice**, **quick action** and **popup beside the cursor** (new), and stops using the **menu** and the **bottom
  line** as screen regions.
- A pull request written with the `pr-description` skill, its Demo a GIF of building a few buildings from the map.

## Where to start in the code

- The layout: `src/build/layout.ts` (`buildLayout`: the panel's side, the map's box) and `src/view/build-frame.ts`.
- The focus and the modes: `src/build/state.ts` (`focus`, `exploreMap`, `returnTo`, `armingSpot`, `menuEntries`) and
  `src/build/keyboard.ts`.
- The panel: `src/view/build-menu.ts` and the cards (`src/build/card.ts`, `drawCardBody`).
- The bottom line: `src/build/help.ts` (`HINTS`).
- The hand-offs: `src/view/build-live.ts`.
- The scripted playtest (`node scripts/playtest.mjs`) to count the keys a flow takes before and after: building a
  Barracks beside the Nexus should take fewer presses than today.

## What was tried

**First cut, 2026-11-26** (branch `claude/eloquent-bardeen-i6pexc`), waiting for the owner to play it:

- **The panel on the right.** The map on the left from the frame's border; the divider is the map's east side and the
  panel's west. Popups docked to the panel open over it on the right.
- **The cursor is the hover.** The Build Phase opens with the keyboard on the map, the cursor on the nearest open ground
  beside the Nexus. The panel always shows the card under the cursor (there is no plain navigation now), and the bottom
  line says what Enter does there.
- **Enter selects.** Open ground: the list of buildings (the old menu, its first row renamed `[e] Map`), on the last
  building placed or the first. The Nexus: the Nexus Pulse, with a `[s] Start Battle` row under the hand. A building of
  yours: its actions as rows docked over the panel (Remove while it is only planned). A unit or an enemy: nothing.
- **Esc goes back one step**: the list to the map, placing to the map, and on the map the game menu. `x` stops on the map.
- **Placing**: the ghost from the selected tile (the arming spot rule), and once placed the cursor waits on the next
  spot that fits the same building, so another is Enter, Enter, Enter (list, pick, place).
- **The mouse**: a click on a tile moves the cursor; a second click on it is Enter; a click on the panel while it shows
  the card is Enter.
- **Not yet**: `b` as the list's hotkey (it is a building action's key today), the ground's panel holding the credits
  and the raid, the hand-off motions, the Battle Round's hover.
- **Tests failing meanwhile**: the focus and hand-off tests in `tests/` that assume the menu opens the Build Phase
  (at least 60 on the first run: the focus and opening tests, the cards and their reveal, Explore Map's way back, the
  arming-spot flows, the panel-on-the-left layout tests, the driver and mouse equivalence frames); rewritten in the
  cleanup.

**The owner's first playtest, 2026-12-04** (on the playable page): a good start, and map-first is the way to go. Keep
the panel on the left, with no setting for it. The cursor should blink like a terminal's after a delay, and the rally
point should follow the same cursor pattern instead of its arrows. Remove the `[e] Map` and `[n] Nexus Pulse` rows;
show a waiting power with a subtle effect on the Nexus instead. Remove the bottom bar: notices typed over the map's
top-left corner, cleared when the cursor goes under them, and no standing hints. The panel becomes an information
panel with quick actions under the card, the first being Enter's. Every hotkey on screen has plain, highlighted and
pressed looks and acts on release. Backspace and Delete are back, like Esc and `x`. Enter or a second click opens a
popup beside the cursor: `[x] Close` first, the buildings on open ground with `[s] Start Battle` under a rule, a
building's actions and `[d] Delete`, the Nexus's larger popup. He asked for the patterns to be researched and written
down, and for the next version built.

**Second cut, 2026-12-04**, built from that playtest (the patterns above), with `main` merged in (the rally point
already goes straight from Start to placing it):

- Built: every pattern in "The patterns". The panel's card is drawn from its first row, its quick actions last; the
  popups beside the cursor are ordinary popups placed by the cursor's cell; the notice, the cursor's idle blink, the
  Nexus's shine and the pressed look are presentation clocks in the live loop, pure functions of time.
- Choices made while building, for the owner to try: the build popup always opens on `[x] Close` (the spec's "the list
  remembers the last building" was left out, since he asked for Close first); `b` is Build wherever no building of
  yours answers `b` (a building whose action is under `b` keeps it); the march line to the rally point stays, only the
  four arrows went; the Nexus Pulse popup keeps a `[s] Start Battle` row; `[enter] Actions` heads a building's quick
  actions so the first row is always Enter's.
- Not built yet: the hand-off motions into and out of the popup beside the cursor, the Battle Round's own hover
  (its panel is the playback controls as before), scrolling a card taller than the panel.
- Tests failing meanwhile: more than the first cut's, since the menu, the bottom bar and Backspace's removal are gone;
  rewritten in the cleanup.

**The owner's second playtest, 2026-12-04** (on the playable page): it looks very good, and moving the interface
around "starts feeling more and more comfortable". Changes asked for: Close on top looks odd — the popup opens on its
first real choice, with the rows that leave (Delete, Start Battle) under a rule and Close always last; pressing Enter
on a building should take its actions off the panel, so they show in one place, moving toward the cursor; no effects on
opening a popup (opening and closing at once feels nice; the motion belongs to placing a building); the build popup
opens on the first building; Build outside the base says so and shows the build range; after a placement the cursor
steps outward, toward the enemy's Nexus, in doubt. He asked for our own round of looking for what reads oddly.

**Third cut, 2026-12-04**, from that playtest (patterns 3, 9 and 10 above):

- Built: the popups' new order (first choice highlighted; Delete, Start Battle and Close below a rule; Close last); the
  panel's quick actions hidden while a popup beside the cursor or the Nexus Pulse is open; Build outside the base
  refused with a notice and the build range shown, the panel's Build dim there (a building reaching in from one tile
  beside the cursor counts as inside, as a placement does); the build range shown while the list of buildings is open;
  the cursor after a placement leaning toward the enemy's Nexus (the map's middle when none is on the map), a spot
  behind the building costing as if it were far.
- Played with the keys alone: open ground, Enter, Enter arms the first building at the nearest spot, Enter places,
  the cursor steps off it; Enter again opens the list again. In round 1 the base reaches only six tiles from the
  Nexus, so after a building on its eastern edge the next spot is behind it — the lean only chooses among spots alike.

**The owner's third playtest, 2026-12-04**: "starting to look much better"; he will play it for a few days before the
pull request. Asked for: `[g] Back to base` on ground outside the base; `[n] Nexus` on open ground, the cursor moving
there with the glide and then the Nexus Pulse opening; while a popup is open the panel keeps what the popup does not
offer (Nexus). Then a list of what a player does in a Build Phase, how moving around in the Battle Round should work,
and the words and patterns written down, to review against the glossary he is writing on another branch.

**Fourth cut, 2026-12-04**: `[g] Back to base` (Enter's outside the base; `g` from inside goes to the Nexus, replacing
"go to the Nexus"); `[n] Nexus` on open ground, the popup held back by the view until the cursor's glide lands; the
panel hides only the opener and what the popup repeats, and a click on a panel row reads the row it lands on. The
next sections are this round's proposals, not built.

**The owner's notes on the pull request, 2026-12-05** ([the log](../feedback/2026-12-05-map-first-pr.md)):

- [x] Enter on a tile always opens a popup: away from the base, the tile popup (Back to base, Enemy Nexus); `e` goes
  to the enemy's Nexus.
- [x] Esc, `x` and Backspace close a popup on the key's press, not its release.
- [x] An arrow read late is never split into Esc (it opened the game menu).
- [x] A tap at a list of choices' end comes round; a held key stops at the end.
- [ ] The pressed look for keys: built where the terminal reports releases; which terminal he plays in is his to say.
- [ ] Fast forward: still plays where a round settles; a note from a round that should have sped up would show why
  his did not.

## What a player does in a Build Phase

Each use, and how the map-first controls serve it today; a gap is marked **gap**, with the proposal after it.

1. **Make a building.** Enter (or `b`) on ground in the base, a digit or Enter on the list, Enter to place; the cursor
   steps to the next spot. Placing several of one kind is Enter, Enter, Enter. **Gap:** a digit on the map arms that
   building at once (no list) — worth showing on the card as a hint the first time, or not at all.
2. **Check how my buildings are doing.** Hover: the card shows each one's health, wave, upgrades and whether it is
   linked. **Gap:** walking from building to building is many arrow presses. Proposal: `Tab` / `Shift+Tab` step the
   cursor through the player's own buildings (the glide shows each hop), the classic "next unit" key of tactics games.
3. **Upgrade or switch a building.** Enter on it, the action in the popup — or its hotkey straight from the panel.
4. **Look at the enemy base.** Arrows or a click; Shift for the fast move. **Gap:** no quick way there and back.
   Proposal: `[e] Enemy` on every card's quick actions while the cursor is in the base (the glide to their Nexus),
   `g` back.
5. **Think about what to build next.** Hover a building in the list: the card already shows the hovered row's card.
   **Gap:** the enemy's raid and what arrives next round are drawn see-through on the map; their cards say little
   about why they matter. Proposal: an incoming group's card says what it goes for first.
6. **Pick a Nexus power.** `n` from anywhere, Enter on a power. The Nexus shines while one waits.
7. **Know my credits and supply.** The top bar: credits and units now/limit. **Gap:** a refusal for cost is a notice;
   a building in the list that cannot be afforded is dim but does not say by how much. Proposal: its tag reads the
   shortfall ("-15") instead of the cost.
8. **Review my units.** Hover each one. **Gap:** units are small and move; the same `Tab` as buildings, with a second
   ring for units, would reach them.
9. **Start the battle and place the rally point.** `s` from anywhere, the cursor becomes the banner, Enter plants it.
10. **Undo a mistake.** `u` undoes the last placement; a planned building's popup has Delete.
11. **Leave, save, change settings.** Esc on the map with nothing open: the game menu.

## Watching the Battle Round (proposal, not built)

The same map, the same cursor and the same card, so nothing has to be relearned:

- **The cursor moves as in the Build Phase** — arrows, Shift, the mouse — and the panel shows the card of what is under
  it, updated as the battle moves. There are no quick actions on cards during a battle: nothing on the map can be
  changed.
- **Following.** Enter or a click on a unit makes the cursor follow it as it moves (the cursor rides the unit and the
  card stays on it); the first arrow press or a click elsewhere lets go. A unit that dies is let go, its card saying so
  for a moment.
- **The battle's own controls** move to the top bar beside the round, under their keys: Space pause, `[` `]` speed (1×,
  2×, 4×), `r` watch again — the same pressed look as every button. Esc is still the game menu.
- **Notices** keep their place on the map's top-left: "Your Nexus is under fire", "A wave left the Hatchery", the
  result.

## The words and the patterns (for the glossary review)

Words this proposal uses, each one thing; the cleanup checks them against the glossary once his branch is merged:

- **Map-first** — the Build Phase played from the map: the cursor is where everything starts.
- **Cursor** — the one place the keyboard and the mouse point at on the map; **hover** is what the cursor is on, shown
  by the card. **Glide** — the cursor's quick motion to a far tile (a jump, `n`, `g`, Back to base).
- **Information panel**, **card** — the panel on the left, always the card of what is under the cursor: icon, title,
  subtitle, description, numbers, quick actions.
- **Quick action** — a row at the bottom of a card, a hotkey and a label; the first is **Enter's**.
- **Popup beside the cursor** (contextual popup) — the small list Enter opens on a tile: first choice highlighted, a
  rule, then the rows that leave or undo, **Close** last.
- **Build popup** (the list of buildings), **building popup** (a building's actions), the **Nexus Pulse popup**.
- **Build range** / **base** — where buildings can go; "outside your base" is outside the build range.
- **Notice** — a command's answer typed over the map's top-left, gone after a few seconds. Retires the **bottom line**
  and the **menu** of the Build Phase.
- **Button looks** — plain, highlighted, **pressed** (key or mouse down), acting on **release**.
- **Back** — Esc, `x`, Backspace, Delete: one step back; on the map, the game menu.
- **Idle blink** — the cursor blinking after it has been still; the **shine** — the Nexus while a power waits.
- **Rally point** — the banner Start Battle asks for, placed with the cursor.

The patterns are the ten above under "The patterns"; the cleanup moves them into
[`ui-patterns.md`](../../system-design/ui-patterns.md).
