# Terminal Nexus — interface patterns

_How every screen, menu, popup, effect and key behaves. Building or changing one: follow the steps, then read the sections you touch. When two rules disagree the goals decide. The model underneath is [`input.md`](input.md) (commands, adapters, the keymap), [`presentation.md`](presentation.md) (the cell frame, bands, composition) and [`effects.md`](effects.md) (the effect contract and vocabulary). Every unmarked statement is GUIDANCE._

## Building or changing a screen, a menu, a popup, an effect or a key

Work these in order; each step ends on a condition you can check.

1. **Pick the patterns.** A screen is built from the named patterns below (the controller, rows, lists, cards,
   popups, the notice); find yours in *Where to find a pattern*. *Done when* every element
   of the screen is an existing pattern, or a new one named in this document in the same pull request
   (a *card reveal*, a *see-through style*), and the name is used in code comments and the
   pull request too.
2. **Make the floor work: keyboard, click, driver.** Every action is a row with a visible
   `[key]`, and a click on it sends what its key sends. *Done when* a test drives the real adapters with raw keys
   and clicks and reaches every action with Move, Select and Back alone (*The controller*).
3. **Wire the way back.** Esc and `x` go back one level; only the game menu's Quit leaves; the top bar's right
   end names what Esc does there; a popup that must be answered says so in three places (the top bar offers
   no close, the notice says what to do, Esc says it again instead of closing). *Done when* `x x x`
   from the deepest state lands on the map at rest (`tests/build-cancel.test.ts`).
4. **Make every list a list.** A tap at a list of choices' end comes round; a held key, and a page that scrolls, stop
   there; a tap is one row and a hold keeps the game's pace; Shift,
   PageUp/PageDown and Home/End jump to the ends. *Done when* the list uses the one classifier
   (`src/terminal/list-keys.ts`) and a test holds the ends.
5. **Say where the player is and what happens next.** The panel's actions say what can be done where the
   cursor is, and the notice says what just happened; motion explains a change, then the screen is still. *Done
   when* every state of the screen shows its actions in the panel or in a popup, and an idle screen draws only on
   input and the slow blinks (*Motion and transitions*).
6. **Degrade.** The screen reads under reduced motion, in monochrome, in ASCII and at 80 × 24 (an effect also
   owes its three forms, see *Effects*). *Done when* you have looked at the playtest script's screens with
   `--colors monochrome --glyphs ascii` and `--settings reducedMotion=true`, and nothing needed colour,
   motion or width to be understood.
7. **Hand the owner only what a person must feel.** A choice he should feel is an Experiment (it names the
   question it serves); an interaction in doubt logs an event and gets an Activity Logs filter (see
   *Feedback loops*). *Done when* each Experiment or filter you added is in the pull request with the one
   line that asks him to flip or export it.
8. **See it.** `scripts/playtest.mjs` (the `playtest` skill) presses the keys and returns every screen.
   *Done when* you have read the screen of every state the change can reach, not only the one it was built for.

A rule's test is named in parentheses after it. A RULE names the test that holds it: changing one is a design
change, so the sentence, the code and the test change together in one pull request. Depart from GUIDANCE when
the work shows better, and say why. A change that breaks a rule or adds a pattern updates this document in
the same pull request and says why. **Numbers live in the code, not here** — the tuned values table
(`src/build/tuning.ts`) and the Experiments (`src/build/experiments.ts`); this document says what a number is for.

### Where to find a pattern

| You are building | Read |
| --- | --- |
| A key, or a click | *Keys and clicks*, *Back, cancel and close*, and the keymap in [`input.md`](input.md) |
| A key, a click, or what Enter does | *The controller*, *States*, *The panel's actions* |
| A menu or its rows | *Menu rows*, *Moving in lists*, *The panel's actions* |
| A card, or what the panel says | *The screen*, *The info panel*, *Cards*, *An armed building holds the keyboard* |
| Where arming puts the cursor | *Where arming puts the cursor* |
| A popup, a message, Settings, a dialog | *Popups* |
| A command's answer the player reads | *The notice* |
| What the map shows (ranges, the raid, the cursor) | *The map* |
| A flash, a glow, a particle, a colour that means something | *Effects*, then [`effects.md`](effects.md) |
| Anything on the Battle Round screen, a Commander's moment | *The Battle Round on screen* |
| A question for the owner | *Feedback loops* |
| A word on screen | *Words*, and the [glossary](../../GLOSSARY.md) |

## The goals

The rules are the letter; these are the spirit, read out of the owner's playtests.

1. **Point at it or press it, and the same thing happens.** Keyboard, mouse, a finger and a script are
   equal doors onto one set of commands. The floor of a menu is Up, Down and Enter; "the hotkeys and
   mouse clicks are the additional enhanced functionality."
2. **Tell me where I am and what happens next.** What is under way is marked, every situation has a hint,
   and a label says what a key will *do* (`back [esc]`), not what state we are in.
3. **Don't move things under the player.** A picked building appears where the cursor is; finishing goes
   back to where you began; a popup keeps its height; a double click places where you pointed.
4. **Suggest, never insist.** The game proposes — the nearest good spot, "restart later" as a warning —
   and one key overrules it. Recommend early and nearby; refuse late and in words.
5. **One pattern, said once.** One active style, one popup shape, one back, one way to move in a list,
   "so if we decide to change or style it later, it will be consistent to all menu items". Need a
   variant? Change the pattern.
6. **Every cell earns its place.** Remove what restates the obvious — "^ 9 more", `[esc]` in every popup,
   a position readout, a Back row — and give the space to what the player looks at.
7. **Motion explains change, then the screen is still.** "Interpolations are easy and powerful": reach
   for one before a jump cut. Done well, motion makes the game "look a LOT more legit, while also
   helping with usability".
8. **Taps are precise, Shift is fast.** One press is one step, however it is pressed — a held arrow
   repeats at the game's own pace and never accelerates (the owner, having tried both: acceleration
   "was a bad idea") — and a long move is one key, so speed is never required — on the map
   and in every list alike.
9. **The world may style its own frame.** A map names its own edge ("even in ascii mode"); the chrome
   stays legible in monochrome and ASCII first.
10. **Give him something to feel, not something to judge — and a way to say what happened.** A fork
    ships as an Experiment he can flip; an interaction in doubt records what it did; his exports are the
    answer, and every build can be played from a link (*Feedback loops*).
11. **Degrade gracefully, enhance progressively.** A bare terminal — ASCII, monochrome, no mouse, no
    key-up — works; Unicode, truecolour, a pointer and key releases make it better, never required.
12. **Keep what the player made safe.** Leaving asks, a stray key never loses build actions, undo exists.
13. **Portable by construction.** Styled cells plus a fixed set of commands; any host that draws cells
    and delivers keys and a pointer can run the game, and must do map navigation well
    ([`portability.md`](portability.md)).

## UX principles

What nine rounds of playtesting the Build Phase settled (the owner, 2026-12-20: "we have finally established the UX
patterns that really work for this game"). The goals say why; these say what a new screen does. Each is built in the
Build Phase and held by its tests; a new screen follows them, and a screen that cannot says why in its pull request.

1. **The map comes first, at rest.** The battlefield has no modes. Moving the cursor only points: the info panel shows
   the card of what is under it, and nothing opens on its own.
2. **One place holds the keyboard, and the cursor shows where.** On the map it is the cursor on its tile. When a part
   of the info panel takes the keyboard (its actions, the build menu, the hand) the cursor leaves the map and becomes a
   pointer beside that part: `<` beside a row, `>>` beside the hand (the power goes *into* the Nexus box). It glides
   between places, so the eye follows it.
3. **Enter is always the same door.** Enter anywhere on the map gives the panel's actions the keyboard, on **the
   default action**: Build, unless what is under the cursor names its own (the player's Nexus names Nexus powers; a
   building of the player's names its **main building action**, its first upgrade). A thing that names a default must have one the
   player wants nearly every time. A building action taken from the panel sends the keyboard back to the map, the card
   showing what changed.
4. **The panel reads top to bottom: what you can always do, what this thing lets you do, what it is.** At the top,
   the **main actions** (Start Battle, Nexus powers, Build), always there in the Build Phase and always in that order,
   a line under them. Then **the context's actions** and a line: the building under the cursor's (its main building
   action first, then its order and modes, Undo building); while a building is armed, Place; while the hand shows the power
   kept, Undo power. Then the information: the card, or the build menu or the hand. The panel is **one menu**: Up and
   Down walk the actions, and from Build down into the build menu under it, and back up. Nothing that can be done is
   anywhere else: no popup over a building, and the game menu holds only what is outside the battle.
5. **Grey means nothing left to do, never "not here".** A main action is grey when it has nothing to do this round
   (Build when nothing can be bought, or while a building is armed; Nexus powers once the power is kept) and it still
   works: it opens its part to look, or to undo. Where the player stands never greys an action; a refusal is said in
   the notice, short ("Can't build here.").
6. **Hotkeys are few, fixed and always there.** A key earns a hotkey only when it does one reliable thing that is
   available all the time and is pressed often: `b`, `n`, `s`, `u`, `g`, `e`, a building's own few. Choices in a list
   (a building, a power, a setting) have none: Up, Down and Enter choose. A part of the panel may later give a letter
   a meaning of its own while it holds the keyboard; none does yet. Every hotkey is shown where it works.
7. **A hotkey is drawn by one component.** `drawHotkeyLabel` (`src/view/hotkey-label.ts`) draws every row with a key:
   with Unicode symbols the key's letter in the label is underlined (B̲uild); in ASCII, and where the letter is not in
   the label, the key stands before it in brackets (`[b] Build`). The Symbols setting switches the two.
8. **Back is implicit and always safe.** Esc, `x`, Backspace and Delete go back one step: a list closed, a placement
   cancelled, the keyboard back to the map. No row says Cancel or Close. Only Esc goes on to the game menu.
9. **Undo is everywhere, and nothing counts until the round starts.** `u` gives back the building under the cursor or
   the last one, and in the hand this round's power. Credits come back and greyed actions light again. A choice the
   player hands in is final only at Start Battle.
10. **A key opens its part from anywhere, and its part again closes it.** `b` from the map, the actions, the hand or
    an armed building opens the build menu (an armed building goes back to its own row); `n` likewise the hand.
11. **A choice made is shown where it went.** A placed building stands on the map; a kept power stands in the Nexus
    box under its round. The list it came from shows the result, not the choice again.
12. **What is highlighted is previewed.** Highlighting a row shows what it is about before it is taken: Build shows
    the build menu under it and the build range on the map; Nexus powers lights the Nexus; Start Battle lights the
    rally point; a building in the list shows its subtitle; an armed building shows its ghost and its card. Moving
    the highlight never changes anything.
13. **After an action the cursor is where the next one starts.** Taking a building's action sends the keyboard back
    to the map on that building, its card showing what changed; placing a building moves the cursor to the open tile
    beside it toward the enemy, the way its units walk out, so Enter, Enter places another; arming a building away
    from the base moves the cursor into it.

_The patterns below are reference: one section per family, each rule with the test that holds it._

## The controller

**Every input is one of four controller actions** (RULE; the owner, 2026-12-05). A key, a click, a tap and a script
are ways to send one; a screen, a popup or a flow is finished only when each action reaches every step of it from the
keyboard alone, from the mouse alone, and from a script.

| Controller action | Keyboard | Mouse | What it does |
| --- | --- | --- | --- |
| **Move** | the arrows (or `h` `j` `k` `l`); with Shift, far | a click on what is not pointed at yet | The cursor goes there: a tile on the map, a row in a list. The info panel shows what it is on. |
| **Select** | Enter or Space | a click on what is already pointed at | Does the first thing there: on the map, the panel's actions on the default action; the hovered row in a popup. |
| **Back** | Esc, Backspace, Delete or `x` | a right click, a click outside a popup, the `[x]` in a popup's title bar | One step back: a popup closed, a placement cancelled. |
| **Shortcut** | a hotkey shown on screen | a click on a hotkey's row | Does that one thing at once, skipping Move and Select. |

- **Move, Select and Back are the floor**, as a game pad's arrows, A and B are: everything is reachable with them alone.
  A shortcut, like Shift, is optional speed, never the only way. A hotkey that is not shown does not exist.
- **The first click points.** On the map and in a list a click is Move; the same click again is Select (a second click
  on the tile a building is armed on places it). A row that is a button (one of the panel's actions, a popup's choice row, the top
  bar's Esc label) is a shortcut: one click presses it.
- **Esc and Backspace both go back; only Esc reaches the game menu.** On the map with nothing open, Esc opens the game
  menu and Esc again closes it, so Esc loops between the two and leaving takes the menu's Quit. Backspace, Delete and
  `x` stop at the map: pressing them over and over is always safe. The top bar's right end names what Esc does now —
  `menu [esc]`, `back [esc]` while placing, `close [esc]` over a popup — and a click on it is exactly Esc
  (`escLabel`, `src/build/layout.ts`).
- **The wheel** moves the cursor five tiles on the map and walks a popup's list.
- **Hotkeys follow the hands**: letters and digits name actions; `h` `j` `k` `l` are the arrows everywhere. A key means
  one thing on a screen.

Each controller action is a command in the one vocabulary ([`input.md`](input.md)); the keyboard (`src/build/keyboard.ts`),
the mouse (`src/build/mouse.ts`) and a driver are three adapters onto it, and tests drive the real adapters with raw
keys and clicks.

## States

**Anything that can be pressed — a tile, a row, one of the panel's actions, the Esc label — is in one of three states** (RULE):

- **plain** — nothing on it;
- **hovered** — the cursor is on it: the tile under the map cursor, the highlighted row of a popup. There is one cursor
  at a time: on the map, or in the open popup, never both;
- **pressed** — its key or the mouse button is down on it. **It acts on release**, and only if the release is still on
  it. A terminal that cannot report a key's release acts on the press and shows the pressed look for a flash
  (`BUTTON_FLASH_MS`); one that can is asked to (the kitty keyboard protocol: kitty, Ghostty, WezTerm, foot,
  Alacritty; the *Key releases* Experiment). **Back by its key acts on the press** (the owner, 2026-12-05: "it's a
  hotkey, not a move to the option"): Esc, Backspace and `x` close at once, and their release does nothing. A click on a
  popup's `[x]` still waits for the button to come up. (RULE — `tests/build-motion.test.ts`)

Two states belong to things in the game, not to buttons: **armed** — a building picked and waiting to be placed, its
**ghost** at the cursor; and **followed** — during the Battle Round, a unit the cursor rides until the next Move (not
built yet).

## The screen

The parts of the screen, by the words used for them in code, documents and talk:

- **Top bar** — the whole first row: the title, the round, the credits and supply, and at its right end what Esc does.
- **Info panel** — the left side, in three parts (the owner, round 9: "main actions, contextual actions, and then info
  for whatever info we're displaying"). At its top the **main actions**, a line under them; then the context's actions
  and a line, when there are any — the building's own under the cursor, Place, or Undo power (*The panel's actions*);
  then one **card** — what is under the cursor, or the building being armed — or the **build menu** (while Build is
  highlighted or it holds the keyboard) or the **hand** of Nexus powers.
- **Main actions** — Start Battle, Nexus powers and Build, always the panel's first three rows, all through the Build
  Phase, in one shade (the owner, round 9: "It's better if all the main actions have the same shade"), each key drawn
  by the hotkey component: `[b] Build` in ASCII, the B underlined with Unicode symbols. Build is last, next to the build
  menu it opens. With no player at the screen Start Battle is the only one. Start is not in the game menu (round 8:
  keep it "for things that are related to outside of the game").
- **Card** — top to bottom: the icon, the title and subtitle, the description, the numbers. A card has no buttons: an
  armed building's Place is the panel's actions' (*The panel's actions*).
- **Map** — the rest of the screen: the battlefield, the **cursor** on a **tile**, the **ghost** of an armed building,
  the **build range** while it matters.
- **Notice** — a command's answer, typed over the map's bottom-left corner (or beside the cursor, *The notice*) and gone after a few seconds; the cursor going
  under it hides it. There is no bottom line and no standing hint: the panel's actions say what can be done.
- **Popups**: the **modal popup** in the middle of the map (Settings, the Controls page, the Activity logs, a message),
  and the **game menu**, the modal popup Esc opens. A building's choices and the Nexus powers are no popup: they are
  the info panel's (*The panel's actions*). Every popup is built from **rows**: a **choice row** has a hotkey and a label, a
  **rule** is the line between its sections. **Every popup has `[x]` in its title bar**, at the right: a click on it
  closes the popup, as `x`, Esc, Backspace and a click outside do. No popup has a Close row. (RULE —
  `tests/build-popups.test.ts`)

### The panel's actions

**Enter anywhere on the map gives the panel's actions the keyboard**, on the default action (the owner, 2026-12-20: "It
doesn't matter where you are on the map, if you click 'enter' the cursor moves to the ... left-menu").
`src/build/state.ts` lists them (`panelActions`), `src/view/panel-actions.ts` draws them. (RULE —
`tests/build-list.test.ts`, `tests/build-phase.test.ts`)

- **The cursor goes to the panel**: it leaves its tile and is a `<` just right of the panel, level with the row it is
  on (the owner: "the cursor should move just outside of the menu, like a "<" character at the right of the menu").
  It glides there from the tile (`buildGlideListMs`), from row to row on Up and Down (`panelGlideRowMs`), and back to
  the tile when the keyboard returns to the map (`buildGlideMapMs`); the row it lands on from the map flashes once
  (`buildFlashMs`). Enter blinks it out while it is down. Up and Down come round, through the build menu when it shows; Enter takes the row; Esc, `x`,
  Backspace, a right click or a click on the map go back to the map, the cursor where it was.
- **The default action** is the row Enter lands on: Build, unless what is under the cursor names its own (the owner,
  2026-12-20: "the default pre-selected action is always build, unless the selected tile ... has a defaultAction
  override"). The player's own Nexus names Nexus powers; a building of the player's names its **main building
  action**, its first upgrade, bought or not (round 8: on a Barracks, "The default action should be production line"; round 9: "if I
  am on the barracks, it will keep sending me to the barracks action"). A building with no upgrade (a Garrison):
  Build.
- **Build shows the build menu under it** while it is highlighted and nothing else stands between (the owner, round 9:
  "having the build selected should already show the buildings below"), no building highlighted yet. Down from Build
  goes into the list on its first building; Enter on Build gives it the keyboard on the building armed last; `b` does
  the same from anywhere. Up from the list's first building goes back onto Build. A tap past the last building comes
  round to Start Battle, and Up from Start Battle to the last building.
- **A building action taken from the panel sends the keyboard back to the map** (round 8: "You press enter, and it
  goes back to the barracks, which is still showing the barracks information"): the card shows what changed (`WAVES 5
  at 5s, 15s`), and the notice says it. Refused, the keyboard stays on the row and the notice says why.
- **A main action is grey when it has nothing left to do, and still works.** Build once nothing in the menu can be
  bought, or while a building is armed; Nexus powers once the power is kept. `b` still opens the build menu, every row
  grey; `n` still opens the hand, to look or to undo.
- **While a building is armed**, the context's action is `[enter] Place`, under the main actions; Esc cancels, with
  no row. `b` cancels the placement and opens the build menu on the same building.
- **A building's actions** sit under the main actions, a line under them, its card below: its main building action first (the
  owner, round 9: "the main building action, which in this case will be production line, and then the other actions
  below"), then its order, upgrades and modes under their keys (`z`, `c v f`, `t`), then `[u] Undo building` while it
  is only planned. Their keys never collide with `b`, `n`
  and `s`. No building opens a popup.
- **Hovering a main action shows what it is about** on the map: Build, the build range (gone once another row is
  highlighted); Nexus powers, the Nexus's sparks boosted and a ring round it; Start, the rally point lit.
- **Every key works from the map too**: `b` Build, `n` Nexus powers, `s` (or `p`) Start, a building's keys on the
  building under the cursor, and **`u` undoes the planned building under the cursor, or else the last one placed**
  (the owner: "just doing 'u' would undo the last building, but hovering over another building and doing 'u' would
  undo that building specifically"). A click on a row is its key, also under the build menu and the hand.
- **A tile whose card offers nothing** still gives Enter the actions: Build, Nexus powers, Start.
- **Shortcuts to places**, on the Controls page (`?`): **`g`** is Back to base (from outside the base, to the nearest
  open ground inside it; from inside, to the Nexus); **`e`** is Enemy Nexus (onto the enemy's Nexus, the view
  following).
- **After a placement the cursor moves beside the building just placed**, nothing armed: to the nearest open ground
  where another of the same would fit (its price aside), else the nearest open ground in the base, else the building
  itself. So Enter on it goes to Build again, and Build opens the list on the same building (the owner, 2026-12-20,
  having placed several in a row: "after building, the cursor should move to the closest open area around").

## The build menu

Building starts from the info panel (the owner, 2026-12-18: "instead of building from a pop-up, the build menu should
be on the main menu on the left sidebar ... That will make building more central to the UI"), and the map stays where
the eye comes back to. `src/build/build-list.ts` places the rows, `src/view/build-list.ts` draws them and
`src/view/build-glide.ts` draws the glide. (RULE — `tests/build-list.test.ts`)

- **On bare ground the panel is the ground's own card**, built as every card is (the owner, 2026-12-19: "moving the
  title to the top to be exactly the same as when you're seeing anything else"): its icon and title, `Open ground`,
  its subtitle, then where a description would be the phase and the round and the battle in one line — `Build Phase,
  round 4 of 8. Edda Vasse against Dob Hunter on The Crossing.` (the round the top bar no longer says) — and its
  `TILE`. The buildings are not listed here: the list waits for Build, so there is one place the keyboard is.
- **Build — Enter on its row, `b` from anywhere, or a click on `[b] Build` — gives the build menu the keyboard** in the
  panel under the main actions, on the building armed last (the first, the first time); the main actions stay over it. Build is
  quiet outside the build range but still taken (the owner: "if you are out of the building area, then build is
  greyed out, but enter still works"). The units and the credits head the panel — `units 24/28` at its
  left, the credits at its right — and leave the top bar while it is open, so what a building costs in credits and in
  supply is read beside it (the owner, 2026-12-19: "adding more buildings means there's going to be more units as
  well"). Each building takes two
  rows: its picture as the map draws it (a box three columns by two rows, a bigger building cut to its middle), its
  name and cost beside the picture's top row, and the row under them blank — a space between the names — except on
  the highlighted building, where its subtitle is (the owner: "when you hover them before selecting, you can read the
  subtitle"). No digits. A building that cannot be afforded or that the tech tree has not reached is quiet. A list
  longer than the panel scrolls, `^` and `v` at its right saying more is above or below. **Up and Down come round
  inside the list** and never reach the actions under it; `s` still starts the battle from it, and `b` closes it.
- **The map while a building is chosen has no cursor and nothing in its place** (the owner, trying a grey ghost there:
  "it should go away").
- **The glide** draws the eye between the two: the `<` moves from Build to the highlighted building, and that row
  flashes once as it lands (`buildFlashMs`). The keyboard never waits for it: Up and Down move at once. As Enter arms,
  the streak runs back from the row to the cursor's tile (`buildGlideMapMs`), where the building takes its colour and
  the cursor reappears as it lands. It is presentation only and never replaces a glyph; reduced motion has none, and
  still frames none.
- **Armed**, the panel shows the building's full card, typed in by the card reveal; Enter places it, and the cursor
  moves beside it, where the next would go. Arming outside the build range first moves the cursor to the nearest
  open ground inside it. Enter on a quiet row keeps the list open and says why in the notice.
- **Everything going back goes back to the map** (the owner: "the map is the center of interaction"): Esc, Backspace,
  `x`, a right click or a click on the map leave the list; Esc while a building is armed cancels it, on the map; Esc
  on the map with nothing open is the game menu, as before.
- **The first click points, the second selects**: a click on a row highlights it, a click on the highlighted row arms
  it.
- **Placing outside the build range** is refused: `Can't build here.`, in red, beside the cursor, and nothing is
  placed (the owner: "a red inline message next to the cursor").
- **Enter always answers**: the cursor blinks out while Enter is down (for a button's flash where the terminal reports
  no release) and back as it is let go — on open ground, a unit, the enemy's ground, wherever Enter does nothing else.

## Words for effects

So a change to how something moves or glows can be asked for in one word ([`effects.md`](effects.md) holds each one's
contract):

- **glide** — the cursor's travel to a far tile (Shift, a click, `n`, `g`, a placement's step);
- **pan** — the camera following the cursor;
- **idle blink** — the cursor blinking after it has been still, as a terminal's text cursor does; the rally point,
  while it is the cursor, does the same;
- **shine** — something that wants attention: the Nexus while a power waits;
- **press look** — a button while it is pressed;
- **typewriter** — how a notice appears;
- **placement** — a building going up where it was placed.

## The game menu, saving and leaving

- **The game menu** holds what is outside the battle (the owner, round 8): `[o] Settings`, `[c] Controls and hotkeys`, `[a] Activity logs`, `[v] Save game`, `[r] Restart` (the
  plan lost, settings and Experiments kept) and `[q] Quit`. **Leaving always asks**; Ctrl+C is the one immediate way out.
  (RULE — `tests/build-settings.test.ts`, `tests/build-popups.test.ts`, `tests/lifecycle-build-phase.test.ts`)
- **Save game** (the owner, 2026-11-12: "it should be on the main menu settings "[esc]" instead of in the side menu")
  opens a popup over the game menu: what is saved and where a name alone goes (the saves folder beside the settings),
  then `Name:` with the name typed and a cursor after it, and `[enter] Save`. It offers the file the battle was loaded
  from or last saved to, or a new name by its setup (`vasse-dob-1234-round-3`). Every key a file's name can hold types
  into it, `x` and `q` included, Space types `-`, Backspace takes a character off, Enter saves and Esc goes back to the
  game menu. Saved, the popups close and the notice says where; a write that fails says why and leaves the name to
  change. **Saving happens only at a Build Phase**: the row is dimmed on a round no Skirmish names a file for
  ("Only a Skirmish can be saved.") and refused once the build actions are locked in for the Battle Round; the save holds the battle as the Build Phase
  opened and the build actions so far, and loading it returns to exactly that screen. (RULE — `tests/skirmish-play.test.ts`)

## Menu rows

- **A menu can always be walked with Up, Down and Enter alone.** Every action is a row in walking order,
  and Enter (or Space) does what its hotkey and a click do; an action with only a key or a button makes
  the menu incomplete. The same holds for a popup's options; a test walks the whole menu.
  (RULE — `tests/build-start.test.ts`)
- **Every row shows its hotkey** as `[x]` in the hotkey colour; the bracket carries it in monochrome.
  (RULE — `tests/title-menu-view.test.ts`, `tests/build-lists.test.ts`)
- **A title-menu screen that only has words to show** — About — has one row,
  `[1] Back`, where the rows start, with its words below it: headings bold, text wrapped at words to a
  comfortable reading width, a quiet line (the build) dimmed. Esc goes back too, and the highlight comes
  back to the row that opened it. It keeps a Back row, unlike a Build Phase popup, because the title menu
  has no top bar naming Esc and every action must be reachable with Up, Down and Enter alone.
  (RULE — `tests/title-menu-about-screen.test.ts`)
- **Skirmish** (`[1]`, the first row: the owner, 2026-11-11, "the center stone for game design and testing") opens
  ***the Skirmish screen***: `[1] New game`, `[2] Load game`, `[3] Back` (the route `skirmish?setup`). The round a battle
  opens on starts with a dialog in the game's own voice: the map, the seed, who against whom and how the other side
  plays (both sides, when both are scripts); a loaded save opens on one line saying what was loaded. The Battle Round
  calls the other side ENEMY; a battle's result reads BATTLE WON, BATTLE LOST or BATTLE DRAWN (watching two scripts,
  `<COMMANDER> WINS`), with `[enter] Same battle again` (the same seed, from round 1), on the row above `[n] New seed`,
  and above that `[m] Setup screen`, which goes back to New game on that battle's setup; a click on any of the three
  rows is its key. (RULE — `tests/skirmish-play.test.ts`, `tests/setup-screen.test.ts`,
  `tests/lifecycle-title-menu.test.ts`)
- ***The setup screen*** (a named pattern; the owner, 2026-11-12: "Select a map, which fixes the Nexus slots. Each slot
  gets a Commander and a controller"). **New game** (`skirmish?setup=new`) is one row a line, in the order the setup
  depends on: `[1] Map`, then each slot's Commander, who plays it and its credits share (`[2]`-`[7]`, p1 west then p2
  east), `[8] Goal` (Elimination, the only one built, shown), `[9]` and `[0]` the two modifiers on or off, `[e] Seed`,
  `[s] Start`, `[b] Back`. Each row shows its name and its value in one column; **choosing a row brings its value round**
  (its key, Enter on it or a click; Right does the same, Left steps back), as a Settings row does: the next map, Commander, controller (`Player: <name>`, the
  account's name in a terminal; `Scripted: <profile>` for each profile in `players/scripts/`; `Agent: curious`, dimmed,
  "not built yet"), credits share (50% to 200%; a profile's own share shown as `125% (agro-rich's)`). The seed is the
  one row typed into: chosen, its digits type, Backspace takes one off, Enter keeps it and Esc keeps the old one.
  **Every row has a default and the screen opens on Start** — Vasse as the player against Dob Hunter's `steady` profile
  on the Crossing, Elimination, no modifiers, a seed from the clock — so Enter starts at once. Two lines under the rows,
  dimmed, explain the highlighted one (a profile's own line, what a modifier does; on Start, who against whom). Start
  is dimmed and refused, the reason on the line under the rows, for an agent in a slot, two players ("Two players at one
  screen wait for Versus") or p2 as the only player. **Load game** (`skirmish?setup=load`) lists the five newest
  recent games (`recent 12-03 02:02`, at the last round each reached), then the saves folder, newest first, then the
  examples in `saves/`, a row each with its name, its round and its Commanders, under a digit or
  a letter (a save that cannot be loaded is listed dimmed, saying why); choosing one opens its own rows: who plays each
  slot, its credits, the modifiers, for a recent game `[r] Round` (Enter steps one round back
  through the rounds it recorded, from the first back to the last), then `[s] Open` (where it opens) and `[b] Back`, the save's round, map and
  Commanders said above them (those stay: the battle so far depends on them). The title menu's frame is 80 × 24 at
  every size, so the setup screen is too. (RULE — `tests/setup-screen.test.ts`)
- **A title menu row that opens a place names its route** ([`routing.md`](routing.md)), and choosing it
  follows that route: `--at settings` and pressing Settings open the same frame, and opening at a place
  leaves its row highlighted for Esc to come back to. (RULE — `tests/route-open.test.ts`)
- **A row's states are the three of *States***: hovered is an inverse bar across the row, in one colour, only while
  its list has the keyboard; pressed is a stronger bar in the hotkey colour while its key or the mouse button is down.
  (RULE — `tests/build-lists.test.ts`)
- **Disabled** rows (a building that cannot be afforded, Start Battle before the Nexus pick where the pick is required,
  or Start on a battle that is over: "The battle is over: there is no next round.", the words the `skirmish` command
  refuses with) are drawn quietly, and pressing one is refused with its reason in the notice. (RULE —
  `tests/build-start.test.ts`, `tests/build-view.test.ts`)
- **A building's actions are in the panel's actions** (the owner, 2026-10-16: "When a building is
  selected during build-phase map exploration, it should show the available actions, with hotkeys as usual"; in the
  panel since 2026-12-20). The cursor on a building of the player's lists, under the main actions, what it lets the
  player do, each as `[key] Label`; the key, a click on the row and a driver's `building-action` command are one command. Built: Hold
  production, `z`, on a building that makes units: it sends no wave this round's Battle Round, its WAVE row reads
  "held this round", the row turns to Resume production, and the notice says it trains again the round after. Not `h`, an arrow (h j k l). Its
  upgrades and modes follow (the owner, 2026-10-22, [`commander-armies.md`](../game-design/commander-armies.md), what
  changes between rounds), each as `[key] Label` with what it says at the right end: a price, `undo` for an upgrade
  bought this Build Phase. A set of modes is one row that toggles: `[t] Target   Nearest first`, `t` stepping it to the
  set's next mode (the owner, 2026-12-19: "we just toggle target nearest or units by pressing T"). A row the player cannot take now is dim, and pressing it says
  why (`Production line costs 15, 5 left.`). Taking one spends at once and can be undone before the Battle Round, as
  a placed building can; an upgrade carried from an earlier round is said as `UPGRADE  Production line` among the
  numbers, and the mode stays as switched. Keys: `z` the order, `c v f` its upgrades in its card's order, `t` its set
  of modes, `u` Undo building; never `b`, `n` or `s`, the main actions' (the owner: "B should always be build"). A unit has no actions. (RULE — `tests/building-actions.test.ts`,
  `tests/building-upgrades.test.ts`)
- **The army's supply is on the top bar, left of the credits**, `units 5/12`, and bold once full, when a building
  waits for a place ([`pulse.md`](pulse.md), supply). (RULE — `tests/build-help.test.ts`)
- **A building the tech tree has not reached is in the build menu, quiet**, in its place like any other,
  so no row moves when it opens and the tree's state is always in sight (the owner, 2026-10-15: locked buildings
  shown "with what they need"). Pressing it is refused in the notice — "Garrison is locked: it needs a Barracks
  standing." A building opens the round after what it needs is placed, once it stands. (RULE —
  `tests/build-holds.test.ts`)
- **Timing lives in the live loop, never the reducer**: the reducer records what happened with a sequence number
  (`BuildState.refusedTry`, the notice's answer) and `src/view/build-live.ts` times it from the frame that first sees
  it. Still frames carry none. (RULE — `tests/build-motion.test.ts`, `tests/build-card.test.ts`)

## Moving in lists

**List movement** is the map cursor's movement applied to rows, in every list — the panel's actions,
the build menu, the hand, the game menu, Settings, the export, the Controls page, the Activity logs window, the
title screen's menu.

- **A tap comes round, a hold stops**: in a list of choices (the panel's actions, the build menu, the hand, the game menu), Up on
  the first row goes to the last, and Down on the last goes to the first (the owner,
  2026-12-05). A held key runs to the end and stays there, without a flicker at each repeat ("if I keep down pressed,
  it should quickly move to the bottom and stay there"). A page that scrolls (Settings, the export, the Controls page,
  the Activity logs) stops at its ends. (RULE — `tests/build-lists.test.ts`)
- **A first tap is one row; taps and holds move a list exactly as they move the map cursor** (see *The
  map*): every tap one row, a held arrow keeping the game's pace, clamped at the ends; the map's arrow step never applies. The
  title screen's menu stops and jumps but does not count or keep a pace: its loop reads no clock. One
  key classifier serves every list (`src/terminal/list-keys.ts`).
  (RULE — `tests/build-lists.test.ts`, `tests/title-menu-list.test.ts`)
- **Shift+Up/Down, PageUp/PageDown and Home/End go to the first or last row.**
  (RULE — `tests/build-lists.test.ts`)
- **Rows that are not choices are skipped**: blank lines, rules, section headings.
  (RULE — `tests/build-all-settings.test.ts`, `tests/build-lists.test.ts`)

## The info panel

The info panel opens with the main actions; under them the context's actions (*The panel's actions*); under those a
card (*The screen*, *Cards*), or the build menu or the hand.

- **No help text in the panel**: what can be done is the panel's actions; what just happened is the notice's.
  (RULE — `tests/build-card.test.ts`)
- ***The raid in the panel*** (waits with Story: was RULE — the retired raid-view test; a named pattern: the owner's
  "reading the enemy intent is very important for basic ui/ux interaction"): what the coming round brings, under when
  it comes (`AS THE ROUND STARTS`, `7 SECONDS IN`): each group's count and where from (a compass point from the Nexus,
  as the map is drawn: a row weighs as two columns, `inColumns`), its kinds, and what it targets first (`targets your
  Barracks`). Information, not rows: nothing to highlight or click. Short of room it drops the kinds, then whole
  groups (`+2 more`), and a count is never split from its kind. When it returns it needs a place on the card.
- ***Your troops' target*** (waits with Story, as the raid's panel does; a named pattern; the owner: "predictable where
  your troops are moving"): `YOUR TROOPS` / `10 head for the line` — how many, those standing as the round starts and
  those its buildings' waves will bring, then the place by the level's name for it. Where, never the way. On the map
  its four corners are marked, dim in the player's colour (`+` in ASCII), on open ground only, under the raid's trail.
  Not during a battle, not on committed build actions. (was RULE — the retired raid-view and intent tests, retired with Story)
- ***Spectating*** (a named pattern; the owner, 2026-11-12: "Both sides computer-controlled gives a special spectator
  UI: only explore the map and start the next round"): with no player at the screen (`BuildContext.spectating`), the
  cursor only looks — no build menu, no Nexus powers, no credits — and the main actions are `[s] Start Battle` alone. `n` says the scripts pick their own powers. Start begins the round at once: both scripts'
  build actions are revealed and it plays. (RULE — `tests/setup-screen.test.ts`)
- **Start Battle ends the phase**: `s`, or `[s] Start Battle`, the panel's first row, which Enter on the map reaches
  with the arrows. The game menu has no Start row (the owner, round 8: "We no longer need that option in
  there"); Settings there stays `[o]`, so `s` means Start everywhere. It makes the cursor the rally point (*The rally
  point*).
  A Nexus power still waiting holds nothing back — for now the pick is optional (the owner: "it's easier for testing
  if I can just start a round") — so it is never dim. With the Nexus pick Experiment on required, it is refused until
  a power is kept: "Pick a Nexus power first: [n]." (RULE — `tests/build-start.test.ts`, `tests/build-nexus.test.ts`,
  `tests/nexus-draft.test.ts`)
- ***The hand*** (`n`, or Nexus powers in the panel's actions; the owner, 2026-12-20: "the nexus powers now would fit
  naturally on the left-menu, just like selecting a building"): the panel under the main actions reads `PICK ONE`, then the hand
  dealt this round — three powers, each its name, its rarity in a quiet word at the right of the first of its rows
  with room (`common`, `uncommon`, `rare`, `legendary`) — or, for a card another Nexus slipped in, whose it is
  (`Ravel`, Averno's leak) — and its description under it; then War Chest, with no rarity. No digits (the owner, round
  7: "let's just rely on key navigation for selection"): Up, Down and Enter, or a click, keep one, and the pointer
  beside the hand is `>>`, sending the power into the Nexus box. **The hand stays open on the pick**: it reads `ROUND N
  POWER` and the power kept; Enter closes it, and `u`, the context's action `[u] Undo power`, gives the power back to
  pick again (refused while a building it added is planned, or its credits are spent). Opening the hand later shows
  the same. The main actions stay over it, Nexus powers grey once the power is kept. `n` again or Esc go back to the
  map.
- ***The Nexus box***: while the hand is open, a box over the map as tall as the map, against the panel past the
  `>>`, draws the Nexus in ASCII and, under it, what the Pulse did for the Commander (`Vasse restored beside the
  Nexus.`, or `Vasse is out; back for round 3.`), then each earlier round and the power kept in it (`Round 1  War
  Chest`), and at its foot `ROUND N POWER`: the power the hand highlights, quiet, then once kept the power itself,
  "Added". Before the first is kept it says what the hand is for: "Pick a new power at each Nexus Pulse. Each one you
  keep is shown here, by its round." The Nexus's card lists the powers in force as `ACTIVE`. A full design of this
  screen waits for a session of its own. A pick takes effect at once in the Build Phase: the build menu gains the building a permit adds as its last
  row, a card says what changed (a Barracks's `WAVES 4 at 5s, 15s`, her aura "within range 8"), and units called up
  show arriving beside the Nexus. A round after the first opens on the notice's "The Nexus Pulse deals a new hand:
  [n]." (RULE — `tests/build-nexus.test.ts`, `tests/nexus-draft.test.ts`, `tests/commander-moments.test.ts`)
- ***The relic sparks***: while a power waits, a few sparks (`. + * + .`) come and go here and there on and round the
  Nexus, gently, never rising (the owner: "subtle sparkles here and there, like in Diablo when a relic is on the
  ground"); hovering Nexus powers boosts them. Reduced motion has none. (`src/view/nexus-shine.ts`)

### Cards

- **The card says what is under the cursor as it moves**, or, while a building is armed, the building being placed.
  It opens on the panel's first line with its icon; no header row, no credits (the top bar has them).
  (RULE — `tests/build-card.test.ts`)
- **A card is four parts, as data: a title, a subtitle, a description and its numbers.** The icon is the
  thing's own glyphs, or a bare tile's; the title sits beside it with the subtitle under it — one short line
  on what the thing is for; the description is two or three plain sentences with a little more detail, wrapped
  under the icon; then the numbers as label/value rows, one row each — cost where the build menu sells it, health,
  size, attack and range, the wave a building spawns (`WAVE 4 troopers at 5s`, or `WAVES 4 at 5s, 15s, 25s` for
  several), the building's build range (one number, see *A range on a card*; `6 (next round)` for one being
  placed or planned, which gives none until it stands; `cut off` for a standing one cut off from the Nexus), `ON ROOF 6 of yours` on a standing building whose roof survivors stand on, or a bare tile's
  position. A survivor home on its own side's building is drawn on its roof on the Build Phase map; one under a
  planned building or the other side's is not drawn. **No status
  line**: planned, standing or about to be placed is plain from the rest of the screen. The words are written
  with the content (`src/content/cards.ts`), not in the view, and sized to the panel at 80 × 24. **Panel text
  never cuts a word**; if the words are too long, shorten them. One function draws every card
  (`drawCardBody`): that is where a later round would change the look for placing a building, for looking round
  the map in the Build Phase, or for looking during a Battle Round. (RULE for the four
  parts and the fit — `tests/build-card.test.ts`)
- ***A range on a card*** (a named pattern; a row counts two columns in every distance, [`battlefield.md`](battlefield.md)):
  **every range a card states is one number, the range across**, as strategy games say a range — an attack's,
  the build range, a Commander's aura. The rest of the shape is the map's to show: a range of 6 also reaches 3 rows
  up and down, and the map draws it wherever it shows a range. An attack is two rows, its damage and then its range
  (`ATTACK  6`, `RANGE  6`), and a melee attack's range says `melee` (the owner: "Cards should only say horizontal
  reach ... And "touching" should be "melee"."). A healer's first row is what one heal mends (`HEAL  4`, the Aid
  Station's). (RULE — `tests/build-card.test.ts`, `tests/nexus-draft.test.ts`)
- **A Commander's skill is on her card**: its name, bold, opening one plain sentence at the strength the battle
  will run on, its range said as every range is, one number ("By the Book: she and her units within range 4 take
  25% less damage."); nothing while the Experiment has it off. Hers is the tallest card: at 80 × 24 the blank
  lines before her skill and before her numbers close up rather than lose a number. (RULE —
  `tests/commander-screen.test.ts`, `tests/build-card.test.ts`)
- It appears with the **card reveal** (see *Motion and transitions*). A larger ASCII-art card waits for content that has
  one, and live numbers wait for the Battle Round's view.

### An armed building holds the keyboard

While a building is armed it stays armed until placed or cancelled: `b` and Start (`s`,
`p`) are refused, nothing changes, and the notice says to place it or cancel it first, naming the keys. Esc and `x`
cancel it. The hand and the popups (the game menu, Settings, Controls) still open over it and hand it
back, still armed (`refuseWhileArmed` in `src/build/state.ts`). (RULE — `tests/build-holds.test.ts`)

## Where arming puts the cursor

Arming a building — its row in the build menu, a driver's `arm` — moves the cursor, and the ghost with it,
to where it can go (`armingSpot` in `src/build/state.ts`): where it is, if Enter would take it there — a tile of it
inside the build range; else the nearest such spot within range leaving a free tile around it, else the nearest such
spot touching — nearest by the cursor's move, a step up or down costing more than a step sideways, so a run grows to
the right (the range and the cost are tuned values, `armSearchTiles` and `armVerticalCost`). With none in range,
arming steps one right and one down and draws the building as itself rather than as a refusal, until the player moves
or tries, and the notice says whether nothing fits nearby or nothing in the build range does. The cursor glides there;
nothing flies from the panel. (RULE — `tests/build-placement.test.ts`, `tests/build-phase.test.ts`)

## Motion and transitions

- **Motion explains a change, then the screen is still.** Nothing moves unless something changed, and an idle
  screen draws once per input — save for the two ambient animations below, which ask for a frame only when
  they change. Keys never wait: they act on the destination at once, and the animation catches up or stops.
  (RULE — `tests/build-motion.test.ts`)
- **Nothing teleports**: every camera change slides and every cursor move glides from wherever it is
  drawn, so a move mid-way continues smoothly. These are **tweens** (`src/view/tween.ts`): the state
  holds the destination, the tween is how the screen gets there. The cursor glides across the *view*, so
  it rides along when only the map scrolls; clicks hit-test the drawn camera.
  (RULE — `tests/build-motion.test.ts`, `tests/tween.test.ts`)
- **The card reveal**, about 400 ms (a tuned value, the owner's): when a building is armed its card types in — the
  title, subtitle and description in that order — while its icon plays its going-up frames. Arming another building
  plays it again; the cursor moving, or a popup over the card, does not. Going back is instant. The live loop starts it
  by watching the armed building change (`cardRevealAt` in `src/view/build-live.ts`); the reducer never hears of it.
  (RULE — `tests/build-card.test.ts`)
- **An ambient effect moves slowly and draws less often.** Two never settle: a popup's border breath, and the
  raid's intent trail while no popup is open. While the breath is the only thing moving the screen redraws 20
  times a second instead of 60, and stops the moment the last popup closes; while the trail is, the screen
  redraws only when the trail next changes — three times a step where colours blend, twice
  in monochrome — and not at all under reduced motion, under a popup, or with the trail out of view. The
  breath starts at rest on the first frame that shows the popup, and every still frame draws it at rest; the
  trail starts again from the still trail whenever it starts to move. (RULE — `tests/build-breath.test.ts`,
  `tests/build-motion.test.ts`)
- **An opening plays once, then gives way.** An element can open with a short, stronger effect
  that overrides its ambient one: the **popup opening**, today the Battle Round screen's **double
  flash**. It is drawn at the full frame rate, ends at rest, and hands over to the breath from rest, so
  there is no jump. A highlight, not an alarm: brief, twice, toward the title's colour. Reduced motion
  drops it, and so does monochrome, which has no colour to move. (RULE — `tests/build-breath.test.ts`)
- **Reduced motion snaps** — camera, cursor, card — keeping only what is not movement.
  (RULE — `tests/build-motion.test.ts`, `tests/build-card.test.ts`)

## See-through styles

A **see-through style** lays a colour over cells without hiding them. Its **alpha** (0 to 1) mixes the
style's colour, the cell's background and its glyph's colour, **the glyph taken as a fifth of the
cell**, as the owner defined it:

- **the background** becomes alpha of the style's colour plus (1 − alpha) of what was there — itself
  80% background and 20% glyph colour. His example: a white cursor at 80% over a yellow glyph on black is
  80% white, the other 20% split 80% black and 20% yellow;
- **the glyph stays**, drawn alpha of the way toward the colour the real element draws glyphs in (the
  theme's background, for the inverse-video cursor), so it stays readable as the style passes over it;
- **a role and a number, never a colour** (`CellStyle.seeThrough`, `SeeThrough` in `src/view/roles.ts`):
  exact at millions of colours, the nearest at 256, the element's plain look in monochrome;
- **a glyphless write**, so the corruption law holds.

(RULE — `tests/see-through.test.ts`.) Nothing uses it since map-first retired the travelling cursor; any future
see-through element — a travelling highlight, a ghost — uses it rather than a new blend.

## Popups

### One shape

- **Every popup is one shape** (`src/build/popup.ts`): a title and rows as data, options naming the
  command a click, their hotkey and Enter on them all send (a setting's Left/Right and its value's two
  halves send the same decrease and increase), at most one scrolling list, drawn and hit-tested from one placement.
  (RULE — `tests/build-popups.test.ts`)
- **Unmissable**: a solid border in the map edge's weight, the title in it, a one-cell shadow (`:` or
  `░`), centred over the map, drawn last in the chrome band. (RULE — `tests/build-popups.test.ts`)
- **It holds the keyboard and the mouse** until it closes; keys it does not use do nothing. **Nothing
  opens a popup but the player**, except the dialog, which a round with a scene opens itself (*The dialog*). (RULE — `tests/build-popups.test.ts`, `tests/build-holds.test.ts`, `tests/dialog.test.ts`)
- **A choice closes its popup**: a Nexus pick returns the player to where they were; the notice and the card say
  what it did. (RULE — `tests/build-nexus.test.ts`)
- **A confirmation is a screen, not a question**: its title says what is about to happen (`Battle
  Round 1`), its body announces it — data a mission can write per round (`BuildContext.roundText`), one
  sentence to a line — and its one row is the action, highlighted: `[s] Start`. Going back is Esc.
  (RULE — `tests/build-start.test.ts`)
- ***The popup's breath and opening***: while a popup is open its border slowly turns a little lighter
  and a little darker, a smooth breath whose length is the "Popup pulse" Experiment (0 stops the breath only).
  Only the border moves, never the title, text or shadow. A popup can also have an **opening** that plays
  once from the moment it opens, then gives way to the breath from rest (*Motion and transitions*); which
  popup has which is a table in the view (`POPUP_OPENINGS`). Today none has one (the Battle Round screen's
  **double flash** went with the screen, and the rally call's three flashes with map-first, which draws the rally
  point as the cursor is).
  Everything is still under reduced motion and in monochrome. (RULE — `tests/build-breath.test.ts`)
- **A message is a popup with nothing to choose**: a title and wrapped text, closed only by Esc, `x`, a
  right click or a click outside, over whatever was open. For a warning to read once and act on later
  (`BuildState.message`, `messageSpec`). (RULE — `tests/build-popups.test.ts`)

### Scrolling lists and rows

- **The window follows the highlight**, in the middle while it can, derived and never stored
  (`scrollWindow`), so the reducer knows nothing of the popup's height.
  (RULE — `tests/build-popups.test.ts`)
- **The scroll bar is the right border beside the list**, only while rows are hidden: an up symbol, then
  the track — the plain border itself — with a textured **thumb** where the part in view sits (its
  length the share in view), then a down symbol: `^ # v` or `▲ ╬ ▼`, inverse like the border. The
  thumb's texture is its own, never the shadow's: a track in the shadow's texture read as more shadow
  (the bar keeps the regular border's background and differs in texture). A click on its upper half scrolls up, on its lower half down (`PlacedPopup.scrollBar`).
  (RULE — `tests/build-popups.test.ts`)
- **A long list shows where the highlight is beside its title**: `SETTINGS (6/28)`.
  (RULE — `tests/build-popups.test.ts`)
- **Section headings stay in the list**, scroll with it, and are skipped. **A long text is a list too**
  (the export), a line a row. (RULE — `tests/build-all-settings.test.ts`, `tests/build-help.test.ts`)
- **What the highlighted row is for sits under the list**, below a rule, in a fixed number of lines so
  the popup keeps its height (a `rule` row, then a `note` row). (RULE — `tests/build-popups.test.ts`)
- **A setting row** is its name and its value between `<` and `>` at the right. Left and Right change it
  (Enter/Space is Right); a choice comes round, a number stops at its ends, and the notice says
  every change. By mouse the value box's left half is Left and its right half Right, wide enough for a
  finger (`settingColumns`). A popup with long values may widen the box, never so far that a name loses
  its first eight columns. (RULE — `tests/build-popups.test.ts`, `tests/build-settings.test.ts`,
  `tests/build-activity.test.ts`)
- **A list whose length changes fills the room** (`PopupScroll.fill`): blank below its last row, so the
  popup's height and every row above the list stay put when the list grows or shrinks. (RULE —
  `tests/build-activity.test.ts`)
- **A line of a list can be clicked to highlight it**, so a phone can read in the note what the list
  cuts short. A note may hold paragraphs, each on its own line. (RULE — `tests/build-activity.test.ts`)

### Settings, the export, the Controls page and the Activity logs

- **Settings**: the game menu's `[s]`, or `d` straight to the first Experiment. One scrolling list in
  **titled sections with a blank line before each** — Display (the player's own: background, colour
  depth, symbols, reduced motion — applied at once and saved), Keyboard navigation, Effects, the
  mission — and then, apart, **Export settings** (`e` from anywhere in it). A heading names the
  section and what its rows are ("saved", "experiments", or "saved and experiments"); headings and blank
  lines scroll with the list and are never rows, so Up and Down step over them and the title's count
  counts only rows the keyboard can be on. A new setting goes in the section a player would look for it
  in; a new section is one line in the list of sections. A change that needs a restart says so in the
  notice and, once, in a message when Settings closes with it still pending (`pendingRestart` in
  `src/build/settings.ts`). (RULE — `tests/build-all-settings.test.ts`, `tests/build-settings.test.ts`, `tests/build-popups.test.ts`)
- **The export** is text a person pastes and a program reads back: `name = value` lines, changed
  Experiments first with the defaults they replaced, and the build's commit. The adapter, never the
  reducer, copies it out; `--settings "<text>"` and `#settings=` read it back, skipping bad lines.
  (RULE — `tests/build-settings.test.ts`, `tests/build-experiments.test.ts`)
- **The Controls and hotkeys page** (`[c]` in the game menu, or `?`): every key and click grouped by where
  the player is, from one table (`controlsPage` in `src/build/help.ts`), so a new key is one line there.
  One group has no keys: **THE GROUND**, after THE MAP, the page's one passage on how the ground is counted —
  "rows count double: a row up or down is 2 tiles of range or movement, so range 6 reaches 3 rows up and down"
  — in the text's column, wrapped by hand to the 28 columns it has at 80 × 24. (RULE — `tests/build-help.test.ts`)
- **The Activity logs window** (`[a]` in the game menu; `a` closes it again) shows what the game
  recorded, newest first: a Filter row whose value Left and Right step through the filters (it comes
  round), `[e] Export logs`, then the list — one line per entry exactly as an export writes it, detail
  quieter, warnings and errors bold — and under a rule what the highlighted row is for: the filter's
  question, what an export holds, or what the entry's event means and every detail of it. **The list
  holds still while it is read**: a copy taken when the window opens, so new events never shift its rows
  and a full log never drops them; opening it again shows what came since. **Export** sends the filter's
  entries, oldest first, through the same adapter as the settings export (the clipboard and
  `activity-export.txt`; on the playtest page, its own box), and a message says how many went where.
  (RULE — `tests/build-activity.test.ts`)

### The dialog

***The dialog*** (a named pattern: the owner's "perhaps a new type of popup at the bottom that shows
dialogs") is how a mission speaks: a round's scene, one line at a time. (RULE — `tests/dialog.test.ts`)

- **The popup shape, docked at the bottom of the map** rather than centred, so the info panel stays readable
  beside it and the map above it shows what the line is about. It keeps one height for every line of a
  scene (3 to 5 rows). The speaker is its title, inverse in their side's colour, with their glyph when
  they stand on the map (`@ VASSE`); the game's own voice has no title.
- **Opened by the round**: a round whose context carries a scene (`BuildContext.scene`: the mission's
  lines, then a Commander's return) opens on it, the one popup the player does not open. Whether a session
  plays scenes is the session's to say: the game, the browser page and the playtest do; a test that builds
  a session directly does not, unless it asks.
- **Read, not chosen from**: Enter, Space or a click anywhere shows the next line; Esc, `x`, a right
  click or `close [esc]` skip the rest; other keys wait, and `q` opens the game menu over it and comes
  back to the same line. Its last row, muted, names its keys: `Line 1 of 4   [enter] next   [esc] skip`, and on
  the last line `[enter] close` (`dialogHint`). The notice is hidden while it is open.
- **The camera on whoever is talking**: each line slides the view to its focus (a unit, a group or a
  region), with the Battle Round's own look-at, and lights it (`fx.focus.light`, *Effects*); the map cursor is
  hidden while it is open. After the last line, the round is exactly as it opened:
  the cursor where the round put it, the notice the round's own.
- **Recorded**: every line shown and every skip is an Activity Logs event (the **Intro** filter), so a
  playtest export says whether the intro was read.

### A choice that must be made

A popup the player does not open and cannot dismiss, because what is chosen changes the round it opens on, was the
retired runs' draft. None is built now; Story's technology choice between missions may bring the shape back: the
choices as options, a quiet row for one that cannot be taken, Esc and a click outside only saying what to do, and only
the game menu opening over it. Its design is in the runs' history ([`challenge-runs-design.md`](../history/challenge-runs-design.md)).

### A panel over the info panel

A popup may dock over the info panel instead of the map, when what it is about is on the map: the Battle Round panel.
It runs from the rule under the top bar down to the frame's bottom border. Rows that do not fit are left off from the
end, so such a panel puts its actions before anything that can be dropped. Esc goes back one panel at a time.
(GUIDANCE — `tests/rally-point.test.ts`)

### The rally point

The rally point is where the troops head and hold; the banner is the flag drawn there (`!`, `⚑` with Unicode symbols).
Start (`s`, or `[s] Start Battle` in the panel) makes the cursor the rally point, where it stood last or on the
round's default, and the cursor glides there. No panel opens.
- **The default** in a Skirmish is in front of your base: the **Rally point start** Experiment's share of the way from
  your Nexus to the enemy's (30% by default; 100 is the enemy Nexus), on open ground. Placing it back there keeps it.
- **Drawn as the cursor is** (the owner, 2026-12-04: "instead of having ugly arrows like it does now, it would be better
  if it follows the same cursor pattern"): lit while it moves and for a while after, then blinking. Nothing round it.
- **The notice** says `[arrows] Set Rally Point. [enter] Start battle.` and names no place. A refused spot (rock,
  ground with no footing, no way there from your Nexus round the rock) says only why, and Enter does nothing there.
  A click on `[s] Start Battle` places the rally point and starts the round; it is the panel's only action meanwhile.
- **Placing it**: Enter, Space, `s`, a click on Start or a second click places it and starts the round. Esc, `x`,
  Backspace or a right click goes back with nothing changed; the top bar says `back [esc]`. The troops hold it.
- **On a building** its glyphs hide the flag, so the whole building takes the rally point's look, its glyphs kept.
- **One line** runs to it from the player's Nexus, in the player's colour, round rock only and straight through every
  building, the player's and the enemy's, standing or planned (`src/between-rounds/rally.ts`, shared with the Battle Round's
  arrows).
- The rally point carries to the next round until moved. (RULE — `tests/rally-point.test.ts`, `tests/build-start.test.ts`)

### Between rounds

- **Enter begins the Battle Round with its prelude**: the cursor is hidden, both sides' arrows run at once from each
  Nexus to its rally point, each flag showing for a second; the enemy's new buildings and units come in one by one with
  the placement animation, nearest their Nexus first, 200 ms apart (`src/view/prelude.ts`), and a clash (both sides on
  the same ground) plays first, thrown down with the removal sparks. The round's timer starts after it: from Enter to
  the fight's first tick takes at most 2.7 seconds, none with nothing new. **The view goes to them**: the Prelude
  camera Experiment (`enemy` by default) takes the view at Enter to the one that shows the most of what is new (all of
  it when it fits, `lookAtMost`), and back to your Nexus as the fight's first tick comes; `yours` keeps it on your Nexus,
  where the new buildings of a map wider than the view came in off screen. (GUIDANCE — `tests/prelude.test.ts`)
- **Fast forward**: once a round has settled (no hit of either side to its end, and the units close to where they end:
  at least half exactly there, the rest within a tile, no more than two within two tiles; checked once an in-game
  second), it plays at the `fastForwardSpeed` tuned value (8x) until its last seconds, the panel saying `Fast forward`
  beside the speed and the notice why and the way back. Any key or click returns it to normal speed for the rest of
  the round, and the key still does its own work; Replay plays it fast again. Never in the fight's first or last
  seconds, the prelude or the result. Presentation only. (GUIDANCE — `tests/fast-forward.test.ts`)
- **The fight's first seconds** take the same light round the map's border and timer flash as its last.
- **Straight on** (the **Next round** Experiment, `straight` by default): when a round's fight stops and the battle goes
  on, the next Build Phase opens at once, its opening showing the survivors regroup; no result to close. A battle won or
  lost always stops on its result. `manual` shows every round's result until Enter; `auto` for a few seconds. The next
  round opens on what the last one took away: "Lost in the battle: a Barracks, 2 Turret." and, for a clash, one line
  with the refund. (GUIDANCE — `tests/next-round-straight.test.ts`, `tests/round-losses.test.ts`)
- **Watch last battle** (`w` in the game menu) plays the last Battle Round again from its start, prelude included; its
  result says it is a replay and `[enter] Build Phase` comes back to the Build Phase as it stood. Dimmed, saying why,
  until a round has ended.

## The notice

- **What just happened, or why not — and nothing when nothing did.** The last command's answer, typed over the map's
  bottom-left corner (the owner, 2026-12-18: "a better place for notices and messages as you try to do things") — or,
  a one-line answer about the cursor's own tile, beside the cursor: on its right, or above it where the right has no
  room ("if the message is short, the message should probably be right on the cursor") — (`NOTICE_CHAR_MS` a character), held a few seconds (`NOTICE_HOLD_MS`), then gone; the cursor going
  under it hides it. While the cursor is the rally point it says the rally point's two actions and stays; a Battle
  Round's ending and result stay while they stand, over the map's top-left corner, where a Battle Round keeps its
  notice. There is no standing hint: the panel's actions say what can
  be done (`src/view/notice.ts`). (RULE — `tests/build-help.test.ts`, `tests/build-view.test.ts`)
- **An answer lapses at the next command that says nothing** (`lapseStatus`); a move is one, so a
  refusal about a tile goes when the cursor leaves it. (RULE — `tests/build-help.test.ts`)
- **A message is typed** — text, a tone (`neutral`, `success`, `warning`, `danger`, and the quieter `hint`) and
  optionally its tile, never a bare string; tones resolve onto style roles in one place (`src/view/status.ts`), never
  a colour, so monochrome gets the same message by weight alone. **Arming says nothing**: the card speaks for it.
- **Keys are written the way the screen writes them** (`[enter]`, `[esc]`, `[arrows]`), and a notice never names a key
  the keyboard adapter does not bind. (RULE — `tests/build-view.test.ts`)
- **Say the result and the way back**: `Hatchery placed (credits: 70) - [u] undo`. **A refusal names its
  tile**: affordability comes first, then the build range (a region; with no tile of the building inside it,
  its first tile is named), then the tile's own problem. Buildings may touch: one that makes units sets them on its
  roof, so no refusal is about room round it. (RULE — `tests/build-help.test.ts`, `tests/build-view.test.ts`)
- **Looking reads quietly, trying loudly**: a ghost on a tile it cannot use shows a grey block of `x` and
  a plain-toned reason; once the player tries, the same words turn red and bold until the answer lapses.
  **A command's own answer comes first**, a refusal included; the ghost's reason is what the notice says
  when the last command said nothing. (RULE — `tests/build-view.test.ts`, `tests/build-holds.test.ts`)
- **During a Battle Round** it says only the round's turning points: fast forward while it runs, its ending and its
  result. **It fits the map**: at most 40 columns a line, wrapped at whole words. (RULE — `tests/build-help.test.ts`,
  `tests/pulse-screen.test.ts`)

## The map

- **A closed rectangle whose sides say whether there is more**: a thin dim line where the view can
  scroll further, **the map's own edge** where the map ends — the same weight on every side, corners
  included, in every glyph pack. No minimap, no position readout.
  (RULE — `tests/build-edge.test.ts`, `tests/build-view.test.ts`)
- **A map names its own edge style** (`BuildContext.edgeStyle`, `src/view/edge.ts`): the solid bar (the
  default), half block, heavy or double line, shade, or a fence whose posts scroll with the map; ASCII
  falls back to the solid bar (a shade is `:`, the fence `+---+`). The edge is drawn in its own quiet
  grey (`chrome.edge`) so the popups and bars stay the loudest lines. (RULE — `tests/build-edge.test.ts`)
- **The info panel's divider is the map's west side**, and a map shorter than the panel closes directly under
  its own last row. (RULE — `tests/build-view.test.ts`, `tests/build-edge.test.ts`)
- **Moving the cursor: a tap is one tile, a hold keeps the game's pace, and nothing accelerates.** A held
  arrow moves at the game's own steady pace, whatever the keyboard's repeat rate. **Shift is a jump, not a
  speed**, repeating no faster than the eye can see it land; Option+Arrow, PageUp/PageDown and Home/End are
  the same jump, because many terminals send no shifted arrow. The cursor drives the camera at a scroll
  margin, a share of the view. The numbers and the three tiers (floor, timing, releases) are
  [`input.md`](input.md), "Taps, holds and releases". (RULE — `tests/build-motion.test.ts`,
  `tests/build-camera.test.ts`)
- ***Key releases*** (a named pattern: progressive enhancement for input): where the terminal reports key
  events the game knows a tap from a repeat and when a key is let go; where it cannot, a press within the
  hold window counts as holding. Asking for more from a host is always undone on the way out, through the
  one disposer; the reducer sees ordinary moves. (RULE — `tests/key-events.test.ts`,
  `tests/build-motion.test.ts`, `tests/lifecycle-build-phase.test.ts`; how, in [`input.md`](input.md))
- **Clicks**: a click moves the cursor to the tile, the ghost with it. **A second click on the
  same tile places** (by tile, never screen cell), and **a quick double click places where its first
  click pointed**, even if the view moved (`BuildSession`). A click near an edge scrolls further the
  nearer the edge, armed or not, so clicking with the ghost keeps scrolling.
  (RULE — `tests/build-motion.test.ts`, `tests/build-phase.test.ts`)
- **Placing**: a planned building is drawn at full strength; undo and remove keep the build actions revisable until the
  Battle Round — nothing planned gives build range, so no building ever needs another. A refused try flashes the
  footprint in the danger colour as the notice says why. (RULE for the flash —
  `tests/build-motion.test.ts`)
- **What else is on the map**: after a round, every survivor stands where the regroup leaves it — the
  player's own and the enemy's — walking there over the Build Phase's first 10 seconds (reduced motion shows
  them there at once), and the enemy's own buildings stand where its build actions put them, each in its side's
  colour. Placement reads where the troops will stand. A building of the enemy's refuses a placement like the
  player's own; a unit does not, whoever's it is: **a building placed on units pushes them out**, and they walk
  from under it to the nearest free ground as it is placed, pushing those in their way on, so a unit is never
  drawn over a planned building. (RULE — `tests/kept-front.test.ts`) The card reads any of them under the cursor: its words, whose it is, its health now.
  (RULE — `tests/kept-front.test.ts`)
- ***The incoming raid*** (waits with Story, 2026-11-26: only a mission foresaw a raid, so no screen draws it now and
  its tests left with PERIMETER; the view code stays for Story's return. A named pattern: the owner's "explore the map and see what is coming", and
  "the enemy units should be visible without nexus powers"): what the next round's triggers bring is
  **always** drawn where it will arrive, in the see-through style at a low alpha in its side's colour: a
  wash under near-full glyphs where colours blend, full strength in monochrome, so it
  is never faint. "Not here yet" is said in words — the panel's heading and the card's "Incoming", when it
  arrives ("as the round starts", or seconds in), and **its intention**, one plain line the mission writes
  for the group, in place of a description. A Commander arriving is bold and never washed. It yields to
  buildings like any unit, and the cursor sets its wash aside. A forecast: it is placed against the map
  without the build actions, and a building planned where an arrival would stand moves it when the Battle Round starts.
  (was RULE — the retired raid-view test, retired with Story)
- ***The raid's intent*** (waits with Story, as the incoming raid does; a named pattern): in the Build Phase, never during a Battle Round, each coming group has a
  **trail** to what it targets first, and **that target is marked**. The target is the battle engine's own choice on
  the Battle Round's first tick, worked out on the build actions as it stands (`src/match/intent.ts`), so placing, undoing or
  removing a building changes it at once. The trail is the battle engine's own steps, round a ridge, or pressing on it when
  nothing gets through. Its arrows stand four apart along the way by the battlefield's own distance, four columns or two rows
  (the owner's "1 arrow every 3 tiles", made whole rows), in the glyph pack's arrowheads and strokes, dim and faded, on
  open ground only and never over a glyph, and **they move** (the owner: "a slow-moving line of arrows ... leaving a
  transparent arrow behind then moving that fades"): every step (a tuned value about a raider's pace) each arrow goes a
  column's distance on toward the target, a row taking two steps as it does a unit, the one beside the target going in as
  a new one comes out of the group, and leaves a faint copy on each tile it leaves, gone within half a step (in
  monochrome the arrow's own dim look, then gone), so every depth draws the same glyphs. A popup, reduced motion and a
  committed build actions hold it still, as the one beside the target drawn; it moves again from there. The target is underlined
  under a wash of the raid's colour, never red. Later groups are foreseen against the round's opening. (was RULE —
  the retired raid-view test, the retired intent test, retired with Story)
- ***The build range and a reach*** (named patterns; the owner's "a cool and unobstrussive way to show where the
  turrets will reach ... they also can only be built within the build-range of the other buildings"). Two
  different things get two different marks.
  **The build range is an area.** While a building is armed, every open tile inside it shows the ground's own
  dot, dim, so the densely dotted ground is where a building may have a tile, lit by a faint grey wash where colours
  blend; a building may hang over its edge. **A range is an outline.** The last tiles a building reaches, as the
  engine measures range, are drawn round its ghost in strokes: `-` and `|` along the footprint's sides, `/` and `\`
  across the corners (`─ │ ╱ ╲` in Unicode). The outline is dim, in the ghost's own look (the hotkey's colour where
  Enter would place it, grey where it would refuse), moves with the ghost, and with nothing armed is
  drawn round what the cursor rests on, in the hotkey's colour: a placed building, or a unit of either side that shoots
  past the tiles touching it (the owner: "exploring a unit should also show thier range"). A unit that fights hand to
  hand shows none, and that absence is what says "ranged". Never in the raid's own colour: the raid's trail draws its
  diagonal steps with the same strokes, dim in that colour. A range is an attack's range today; another kind joins it in
  one place (`rangeOf`, `unitRangeOf`, `src/view/build-areas.ts`). All are carried by glyphs, so monochrome and 256
  colours show them; all are drawn on open ground only, never over anything standing, planned or arriving, and give
  way along the raid trail's whole way, so nothing flickers as its arrows pass (where a reach crosses a room, the
  reach's strokes are drawn). None shows under a popup, on committed build actions, or during a Battle Round. (RULE —
  `tests/build-areas.test.ts`, `tests/build-territory.test.ts`)
  **Measured as the battle will be.** Both are the rules' own, drawn from the functions the battle counts with
  (`tilesWithin`, [`battlefield.md`](battlefield.md), distance, range and movement). Build range 6 reaches 6 columns across and 3
  rows up and down, and what the dots allow is what Enter takes; a Turret's range of 6 is drawn 13 wide by 7 tall, as
  tall as it is wide on screen. An outline is the last tiles reached — every tile in range with a four-way neighbour out
  of it, never the footprint's own (`outlineWithin`) — so it is two tiles thick on its slants and has no gaps; a blast's
  ring during a Battle Round is the same outline. (RULE — `tests/rows-view.test.ts`, `tests/build-areas.test.ts`)

## Effects

What an effect is, its four families, the corruption law, the three forms every effect owes and the
vocabulary are [`effects.md`](effects.md) and [`presentation.md`](presentation.md) (the bands and the
compositor). What the interface decides:

- **Effects never touch the build actions**: the live loop times them from the frame that first drew their cause;
  undo mid-animation removes the building at once. (RULE — `tests/build-placement.test.ts`)
- **An effect never carries a cue alone**: the settled screen or the notice says it too. (RULE —
  `tests/effects.test.ts`)
- **The intro highlight** (`fx.focus.light`): while a dialog line looks at something, a soft light rings
  it on the ground around it, never on it, breathing at the Popup pulse's pace; steady under reduced
  motion, and in monochrome the focus's own cells invert instead. (RULE — `tests/dialog.test.ts`)
- **A heal is a cross of light beside the unit it heals**, never bold, so it is never mistaken for a hit or
  for the Aid Station that made it. (RULE — `tests/aid-station.test.ts`; its beats are `fx.impact.burst`'s
  heal form in the vocabulary)
- **A placement is felt, then settles**: a few frames going up, a moment lit with sparks, then the still
  picture. A removal throws the same sparks. Reduced motion shows the finished building at once, unlit,
  with a still mark for the sparks. (RULE — `tests/build-placement.test.ts`)
- **A reserved colour means one thing.** Red is kept for the player's own Nexus being hurt — first hit,
  very low health, a lost round — as a faint, brief tint of the border, always said again in words, and
  absent under reduced motion. A new warning goes to the timer or the light, never to more red.
  (RULE — `tests/pulse-screen.test.ts`, `tests/ending.test.ts`)

## The Battle Round on screen

- **The Battle Round plays on the Build Phase's screen**; only the panel changes. It opens on the player's
  Nexus, the arrows look around, and the battle never waits for the player.
  (RULE — `tests/pulse-screen.test.ts`)
- **The panel, in order**: `BATTLE ROUND 1` with the time left until the last shot; what the timer counts and
  its speed; a line per side (units, a health bar, the number), and under them, while the fight is on and the
  player's buildings owe units of a wave, how many: `2 waiting to come out`, or `2 wait: army is full`; the last five events in plain words, each thing
  named as its card names it (`turret > runner`, `swarmer trained`; a Commander by name), coloured by side; under
  them, while she is saying something out of view, her glyph and name and her line; then `[space] Pause` and
  `[r] Replay`. Speed (`[`, `]`) and stepping (`.`, `,`) are keys, on the Controls
  page. (RULE — `tests/pulse-screen.test.ts`)
- **The ending is four beats, in order**: the **last seconds** — only the title's timer flashes, slowly,
  and a soft light sweeps the border like a lighthouse (colour, never a glyph; in monochrome the timer
  reverses and the border goes bold) — then **cease fire** and the
  **result** (`VICTORY`, `DEFEAT`, `DRAW` or `TIME'S UP`, why, and under **Regroup** how many of yours hold the field) — words first, on
  the panel and again in the notice, colour second. Reduced motion holds the timer lit and the light
  steady. (RULE — `tests/ending.test.ts`, `tests/pulse-screen.test.ts`)
- **Nothing the player does changes what the battle did**: it was resolved before the first frame, so
  Replay only restarts the clock; centring on the Nexus is the same named command a key sends.
  (RULE — `tests/pulse-screen.test.ts`)
- ***The loop***: the result says the fight first — `VICTORY`, `DEFEAT`, `DRAW` or
  `TIME'S UP`, and why — then where the battle stands ("Round 1 of 3 is over. The Nexus stands."), and
  the row where Pause was becomes **`[enter] Next round`**: Enter, Space, `n` or a click open the next
  round's Build Phase on what the last one left — the player's buildings standing, the survivors regrouping where they fought,
  the credits not spent, a new Nexus power dealt, the cursor on the Nexus, and the notice saying how
  the last round went. **Nothing moves on before the result stands**: a key must never skip the ending.
  (The Next round Experiment can begin it on its own a moment after the result instead.) When the battle ends, **its
  end leads**, in the mode's own words (a Skirmish's `BATTLE WON`, its reason, `Same battle again`); a mission's
  verdict (`MISSION COMPLETE`, `MISSION FAILED`, `[enter] Play again`) waits with Story. Restart, from the game menu,
  is the battle from round 1. (RULE — `tests/pulse-screen.test.ts`, `tests/skirmish-play.test.ts`)
- ***A Commander's absence is said where the player is looking.*** On the map she is the one `@`, never a
  letter, in her side's colour. The feed names her and says she **falls** (`5.9s Vasse falls`), not that a
  unit dies. The result says it under Regroup: `Vasse fell: back next round.` for a Commander who sits no round
  out, the round she is out for and the round she is back for for one who does (`Vasse fell: out for round 2,
  back for round 3.`), only that she fell once there is no next round. **Her return is the Nexus Pulse's act**:
  the round she comes back, the dialog opens on `The Nexus Pulse restores Vasse beside the Nexus.`, looking at
  her where she stands, the notice says `The Nexus Pulse restores Vasse and deals: [n].`, and the Pulse's
  popup says it first. A round a Commander sits out opens on a line saying so, looking at the Nexus. While she is
  out, a Build Phase she sits out and a Battle Round from the moment she falls show her own glyph, dim, on the
  free tile nearest the Nexus: nothing else, no count. Wherever she stands she is drawn **bold at full strength**,
  arriving included and while a Battle Round plays, so she is never mistaken for the army group around her; a round whose
  scene has her speaking introduces her through the dialog, her ring lit. The Activity Logs record her life
  (`commander.fell`, `commander.out`, `commander.restored`), under the Commander filter. (RULE — `tests/commander-screen.test.ts`, `tests/dialog.test.ts`,
  `tests/voice.test.ts`, `tests/commander-moments.test.ts`)
- ***The Commander's moments*** (a named pattern; the owner: "the commander is just another unit ... So I suggest
  highlighting the commander in different ways"): she has no panel of her own, and stands out by what happens to
  her. **She appears**: as a level begins, and the round the Nexus Pulse restores her, she is not on the map for
  the first half second; then a ring in her side's colour closes on her tile, she flashes in, inverse, and says a
  line of her own beside her (her army's `appears` or `restored` lines), unless the round's scene opens on her
  speaking already. **She falls**: a small window opens beside where she fell, over the battle, like a comic's
  panel — her name in its border, her portrait, her face going through her army's fall frames, then the whole
  window evaporating, glyph by glyph. A window, like a popup, not an effect: it may cover the map, so it is 9 by 5,
  about three seconds, and placed where it covers least of the fight. **She is looked at**: the cursor on her lights
  a ring round her, as the dialog's focus does, and her card's icon is her portrait. Under reduced motion she is
  there from the start with a still ring, and her window shows her last face, still, without evaporating. Still
  frames show each finished. (RULE — `tests/commander-moments.test.ts`)
- **A battle's round is counted on bare ground's card** — `Build Phase, round 2 of 8.` (the owner, 2026-12-19, moving
  it off the top bar) — and the Battle Round screen is that round's number. (RULE —
  `tests/route-open.test.ts`, `tests/build-list.test.ts`)
- ***Her voice in battle*** (a named pattern; the owner: "let's experiment with this to see if it gets into
  the battle or enhances the experience even more", and once played, "it looks cool"): Vasse says a short line
  at the moments of a Battle Round that matter — it starts, the first shot, a group of the raid arriving, one
  of hers falling near her, a building of hers falling, her badly hurt, the Nexus first hit, her own
  fall, and, as the result stands, a round won. Her lines are data in her army, a few a moment. **She does not
  chatter**: the round is resolved before it plays, so its lines are planned at once — each moment once, at
  most three lines a round besides the two that cut in, the moments that matter most chosen first, a quiet gap
  between two lines, and a line that cannot come soon after its moment is not said. **Her fall and a round won
  cut in** on a line being read; after her fall she says nothing more. **Which line** is a hash of the
  moment's identity (the moment and the round), never a stream, and steps to another line each round.
  **Where**: beside her (the owner settled it: "it looks cool when they 'speak' during battle") — the quoted
  line on a row near her `@`, at the place clearest of what stands there for the whole time it is read, held
  still while it is read, never over a unit or a building; and in the panel whenever she or that row is out of
  view, her glyph and name over the quoted line under the feed, never into the controls. A line types in,
  holds, and thins out; reduced motion shows it whole and steady. As she begins, her tile is lit a moment with
  the placement's light (`fx.light.flash`), none for her last words. Monochrome keeps the words, bold, between quotes.
  Every line is in the Activity Logs, with where it showed. Nothing she says can change what resolves. (RULE —
  `tests/voice.test.ts`)
- ***Her aura's range*** (a named pattern; the owner: "Vasse should provide boost to nearby units"): while the
  fight is on, the ground within By the Book's radius — measured as range is, a diamond twice as wide as tall in
  tiles and round on screen — is
  washed in her side's colour, moving with her, the radius read from her content. A see-through style on the
  ground's own band, under everything that stands: a unit she guards stands in the glow with every colour of
  its own (a wash over a glyph would change its hue at 256 colours), and effects draw over it. Gone at cease
  fire and when she falls. It shows where colours blend; in monochrome it does not, and her
  card says what the aura does. (RULE — `tests/voice.test.ts`)
- ***Burning ground*** (a named pattern; the owner: "a large area that is set on fire ... drawn in its own style"):
  while a patch burns, every tile the rule burns — within its radius, measured as range is — takes a faint
  scorch of its own role, most of it showing the ground beneath at any instant, while flames flash across it a beat
  at a time — a low one red (`~`), a tall one yellow on a red glow (`^`, `▴` in the Unicode pack) — and under a unit,
  a building or a corpse the fill alone, so whatever stands in it keeps its glyph and colour and is seen standing in
  the fire. It burns low and dim in its last second and is gone the tick after its end. Reduced motion holds the
  flicker still; monochrome has the flames alone. (RULE — `tests/burning-ground.test.ts`; how it is drawn is in
  `presentation.md`, "Burning ground is drawn on its own ground")

## Feedback loops

**The game is built to be judged by playing it.** Every pull request ends with a build the owner — and,
later, friends he shares a link with — can play on a laptop or a phone, and the game carries the tools
for the answer to come back precise. The procedure (logging his words, rounds, how to ask) is
[`DEVELOPMENT.md`](../../DEVELOPMENT.md), "The feedback loop"; what the game itself carries:

- **Experiments** ask *which feels right?*: a setting he flips, returned by the settings export.
- **Activity Logs** answer *what happened?*: events the game records, filtered and exported from the game menu.
- **The note key** (`!`) saves the moment itself.
- **The claude.ai playtest page** is where they meet: the build is a link, both exports land in text boxes
  under the screen, and a demo button opens the game exactly where the question is.

The determinism underneath — a seeded engine, a Build Phase with no clock, every input a named command, the
build stamped on every export — makes a pasted export reproducible with `--settings` and `--keys`. Keep it
that way.

### The note key

- **`!` on every screen** — the Build Phase (over any popup, the Battle Round included) and every title menu screen —
  opens one line to type: what the player noticed (Enter alone is fine). Every character types into it, Backspace takes
  one off, Enter saves and Esc goes back. Saved, it is a **note file**: the moment itself (the round as its Build Phase
  opened, every named command pressed since with its time, the settings, the screen as text when `!` was pressed, the
  line, the last Activity Logs events), written into the notes folder beside the settings in a terminal and copied to
  the clipboard and the text box under the screen on the browser page. `--note <file>` opens it at that moment, on the
  game and the playtest script ([`skirmish-saves.md`](skirmish-saves.md), notes). The Controls page names it under
  ANYWHERE and the title menu's controls line as `! note`. (RULE — `tests/notes.test.ts`)

### Experiments and tuned values


- **Every setting is declared once, with its tier** (`src/build/all-settings.ts`): **player** —
  shown in Settings and saved; **experiment** — shown for the owner's playtests, never saved, written
  into the export; **tuned** — a constant in code, not shown. A shown setting also names its section,
  label, the question it answers, its values and its default. Moving a setting between tiers or sections
  is a one-word edit plus, at most, its default; code reads a value with `setting(state, name)` and never
  cares which tier it is on. (Promoting one to *player* also needs a field in the saved settings; a type
  check says so.) A tuned constant that no longer needs tuning can later move next to the code that uses
  it. (RULE — `tests/build-all-settings.test.ts`)
- **A choice the owner should feel ships as an Experiment**, defaulting to the recommended answer — a
  timing, a look, a movement rule, or an on/off for a feature whose worth is in doubt. (RULE for the
  settings flag and the export — `tests/build-experiments.test.ts`; how to ask is in the manual.)
- **Once he settles one it moves to the tuned tier**: his value becomes its default, with who chose it
  and when, and it leaves Settings, so a new one stands out; it can come back the same way when a later
  round wants to feel it again. Some stay on purpose: a number that depends on the player's keyboard (the hold
  window), a comparison he asked to make (key releases), a look still being felt (the popup pulse and the Battle
  Round flash), or a feature whose worth is in doubt (the mission's Next round). An Experiment can also be settled
  by his words rather than an export (the one that could hide the incoming raid: "the enemy units should be
  visible without nexus powers"). A renamed setting keeps its old name readable in old exports.
  (RULE for the old names — `tests/build-all-settings.test.ts`)
- **Never copy a tuned number into prose**; point at the setting.

### Activity Logs

- **One structured logger** (`src/log/`): every event is declared before it is logged — its name, its
  default level (error, warn, info, debug), a sentence on what it means, and each property's type and
  meaning — so the schema in `src/log/activity.ts` is the documentation, and `activity.log(event, props)`
  accepts only what it declares. Entries are kept in memory, the oldest dropped past a limit.
  (RULE — `tests/log.test.ts`)
- **A log is a record, never an input**: the battle engine and the rules between rounds never reach it, and nothing the
  rules decide reads one. (RULE — `tests/architecture.test.ts`)
- **The window** is the game menu's `[a]` (*Settings, the export, the Controls page and the Activity logs*), deliberately
  plain; `node scripts/playtest.mjs … --activity [filter]` prints what a scripted run recorded.
- **An agent asking about an interaction** adds the event where it happens (never in the battle engine), and a
  filter for its question at the top of `ACTIVITY_FILTERS` (the window opens on the first); both are removed
  once answered, as an Experiment is.
- **Movement** (`unit.state`, debug): every unit's change of movement state in the Battle Round just ended, read back
  once it ends ([`movement.md`](movement.md), the three states).

### The playtest page

- **The build is a link**: the browser playtest page published as a private claude.ai page, the same
  screen loops as the terminal. Tools *around* the screen are fair game there; the game's own screen
  never changes for it.
- **Exports land beside the screen**: the settings and the activity logs each fill a text box with a Copy
  button, so a phone can paste them; a note (`!`) is copied into the settings box. (RULE — `tests/build-activity.test.ts`, `tests/web.test.ts`)
- **Demo buttons open the game where the question is**: `#at=`, `#keys=` and `#settings=` in the address
  of a local copy, and buttons for the pull request's demos (`bun scripts/build-web.mjs --demos <file>`),
  each of which may name a route to open at, so a demo reaches a later round without a key script; a bad
  route or key script fails the build. Each demo names what to try. A claude.ai link cannot carry an
  address with `=` in it, which is what the demo's route is for.

## Words

The project's words are the [glossary](../../GLOSSARY.md); these are the rules for the screen.

- **Plain words on screen**, no internal ids; each Nexus named for its faction ("Citizen Nexus").
- **The build is named the same way everywhere it appears** — its commit, with `+changes` for a build
  made from uncommitted edits — on About (`Build: <commit>`), at the top of both exports, and in the
  playtest page's header.
- **Keys as the rows write them** — `[enter]`, `[esc]`, `[b]`, `[arrows]` — and up/down and left/right as plain
  words. For a way back, the action first, then the key (`back [esc]`).
- **Names**: a button held down is *pressed* in code (`PRESSED_LOOK`, `BuildSession.held`) and the *press look* on
  screen (*Words for effects*).
- **The battle is the Battle Round, never Pulse, on screen** (the owner, 2026-10-04: "Battle Round is better for the player and
  UI"): the running screen's lines, the popups and the cards; the button that starts one reads `[s] Start Battle`.
  **The Nexus Pulse** is the moment a round opens and the Nexus deals its hand (the owner, 2026-10-07); the main
  action that opens the hand is `[n] Nexus powers`. The code still calls the battle step `pulse`, which a player never reads. A mission's cycles are
  **rounds** to the player. The "Popup pulse" Experiment is a breath of light on a popup's border and has nothing to do
  with the Nexus Pulse.
- **The screen's own words** live here, not in the [glossary](../../GLOSSARY.md), and where the two disagree this page
  wins: the controller actions (*The controller*), the states (*States*), the card (*Cards*), the
  popups (*Popups*), the panel's actions (*The panel's actions*), the notice, the info panel, the map at rest (*The map*), list movement
  (*Moving in lists*) and the effect words (*Words for effects*). Two more: the **resize gate** is the TERMINAL TOO SMALL
  screen shown below the minimum size instead of a cropped battlefield; a **playtest note** is a moment saved with `!`
  (*The note key*), and `--note <file>` opens it.

## Where the rules came from

The owner's words, item by item, with what was done about each, newest first:
[`2026-10-01-feedback-loops`](../history/feedback/2026-10-01-feedback-loops.md),
[`2026-09-30-menu-spike-round-2`](../history/feedback/2026-09-30-menu-spike-round-2.md),
[`2026-09-30-menu-spike`](../history/feedback/2026-09-30-menu-spike.md),
[`2026-09-29-pr48-round-3`](../history/feedback/2026-09-29-pr48-round-3.md),
[`2026-09-29-pr48-pulse`](../history/feedback/2026-09-29-pr48-pulse.md),
[`2026-09-29-pr46-round-4`](../history/feedback/2026-09-29-pr46-round-4.md),
[`2026-09-28-pr46-playtest`](../history/feedback/2026-09-28-pr46-playtest.md) and
[`2026-09-27-build-phase-playtest`](../history/feedback/2026-09-27-build-phase-playtest.md).
