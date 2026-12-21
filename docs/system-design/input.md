# Terminal Nexus — input

_The command vocabulary, the three adapters (keyboard, mouse, driver), displayed hotkeys, the bindings and what the terminals actually send._

## 1. Commands, adapters and hotkeys — RULE

Written before any interactive screen existed, so that every screen builds against one model instead of
two. The owner's direction: when a player is proficient they should be able to move fast by typing; the
menu should also work with the mouse; keyboard, mouse and agent interfaces are all supported.

**One command vocabulary — RULE** (`tests/build-phase.test.ts`, `tests/build-placement.test.ts`,
`tests/build-nexus.test.ts`: the same build actions by hotkeys, by clicks and from a driver script is the same
state and the same frame). Everything a player can do on an interactive screen — pick a row, move
the cursor, arm a building for placement, place it, open a tile's popup, remove a building,
pick a Nexus power, go back one level, commit the Build Phase, start the Battle Round, advance a cutscene, ask
to leave, quit — is a **named command**. Commands are the only way input reaches the application shell,
and a command's effect never depends on which adapter produced it. **Keyboard, mouse and a driver are
three adapters onto that one vocabulary**, and all three are first-class:

| Adapter | Produces commands from | Exists for |
| --- | --- | --- |
| **Keyboard** | key events, through one displayed keymap | the primary way to play; keyboard-complete stays the accessibility floor (see [`presentation.md`](presentation.md)) |
| **Mouse** | click, wheel, and, where the terminal reports it, motion — converted from terminal cells to tiles, quick actions and popup rows by the adapter alone | direct manipulation: every row and quick action is clickable, and a click on it does exactly what its hotkey does. On the map and in a list **the first click points** (Move) and a second click on what is pointed at is Select (*The controller* in [`ui-patterns.md`](ui-patterns.md)) |
| **Driver** | a scripted list of commands, or of raw key and mouse events, from a file or a test | agents and tests: playtesting the game without a terminal, and every input assertion the project makes |

The driver is not a test-only afterthought. It is the practical test in
[`architecture.md`](architecture.md) (resolve an entire battle with the renderer deleted) applied to the
shell: the whole game, menus and Build Phase included, must be playable from a command stream, and its
output read back as the engine-owned cell frame (see [`presentation.md`](presentation.md)) and structured
snapshots rather than as pixels or ANSI. Two things follow:

- **The driver injects raw key and mouse events into the real adapters, not only commands**
  (RULE — `tests/playtest.test.ts`, `tests/build-phase.test.ts`, `src/playtest/keys.ts`). A test that
  only sends commands proves the command works; it does not prove that `[2]` on screen means what
  pressing `2` does, or that a click on that row means the same. The mapping is the thing most likely to
  drift, so it is the thing under test. `controlForKey` and `keysFromChunk` in `src/terminal/playback.ts`,
  and the fake stdin `tests/lifecycle-backend.test.ts` drives `watch` with, are the seed of this: one key map
  that both the view and a test agree on. The scripted playtest (`scripts/playtest.mjs`) generalises it
  to the mouse and to every screen.
- **Mouse geometry lives only in the mouse adapter** (RULE — `tests/playtest.test.ts`,
  `tests/build-edge.test.ts`, `src/build/mouse.ts`, `src/title-menu/mouse.ts`). A click arrives as a terminal
  cell; a tile is one cell ([`presentation.md`](presentation.md)), so the adapter converts it through the
  camera and the composition's layout alone (`tileAtCell`, `src/build/layout.ts`), and emits a command that
  names a tile or a menu item. Nothing downstream ever learns a cell coordinate, so a change of panel layout
  changes one adapter and no command.

**Menus — RULE** (`tests/build-help.test.ts`, `tests/build-view.test.ts`, `tests/build-start.test.ts`).
Every row and quick action displays its hotkey before its label — `[1] Barracks`, `[s] Start Battle` — and pressing
that key activates it. **A hotkey that is not displayed does not exist**: the notice never
names a key the keyboard adapter does not bind, and the Controls page names only keys the adapters bind
and lists every command key they bind. Arrow keys and Enter also work on every list, and Esc backs out of
it: the hotkey is the fast path, never the only one (a menu can always be walked with Up, Down and Enter
alone). Hotkeys are stable — the same item keeps the same key across screens, sessions and terminal
sizes — so muscle memory transfers. The bracketed key is the carrier that survives monochrome; a style
role (`chrome.hotkey`) colours it where colour exists, and colour never carries it alone.

## 2. The battlefield cursor and the four controller actions

**The battlefield cursor — RULE for what it is** (`tests/build-motion.test.ts`, `tests/build-camera.test.ts`);
the numbers are GUIDANCE. There is one cursor, on the battlefield, moved by the arrow keys one tile at a time,
with a modifier for a longer jump; it drives scrolling as [`battlefield.md`](battlefield.md) states. Clicking a battlefield
tile moves the cursor to it. In the Build Phase a building is *armed* by its digit, by its row in the build popup,
or by a click on that row, and placed at the cursor with Enter or Space, or by a second click on the same tile
(below). The camera and the cursor ease toward their targets over a few frames while the state is already at the
destination; that is presentation only, and keys never wait for it.

**Every input is Move, Select, Back or a shortcut — RULE** (`tests/build-cancel.test.ts`, `tests/build-start.test.ts`,
`tests/build-holds.test.ts`). The map is the screen's one place: there is no keyboard focus to move between a menu and
the map, and the card beside it is what the cursor is on. What each action does, the states a button is in, the
context popups, where the cursor lands when a building is armed (`armingSpot`, `src/build/state.ts`, tuned by
`armSearchTiles` and `armVerticalCost` in `src/build/tuning.ts`) and why pressing a building's key twice cancels it are
[`ui-patterns.md`](ui-patterns.md), *The controller*, *States*, *The context popup* and *Where arming puts the cursor*.

## 3. Bindings

**Bindings are GUIDANCE**, the starting keymap, retuned on playtests. The sequence families the
terminals send and the fallbacks they need are RULE, marked where they appear.

| Key | Command | Note |
| --- | --- | --- |
| `1`–`9`, `0` | arm building *n* of the build popup, or pick item *n* of the open popup's list (the Nexus Pulse's hand, a menu screen's options). While a building is armed its own digit cancels it and every other building's digit is refused (*An armed building holds the keyboard*) | digits always address the list; they never mean anything else. The buildings are one list; if groups come back, **they share one digit sequence**: a hotkey addresses the whole list, never a position within a group |
| Arrows | on the map: move the cursor one tile (the tuned `tapStep`). In every list: Up and Down move the highlight one row, a hold at the map cursor's pace; a tap at a list of choices' end comes round, a hold and a page that scrolls stop there | the cursor drives the camera at the scroll margin (see [`battlefield.md`](battlefield.md)); **an arrow always moves the same distance**: a tap, and each move of a held arrow at the game's own pace, whatever the keyboard's repeat rate. **No acceleration — RULE** (`tests/build-motion.test.ts`): only Shift changes the speed, as in every roguelike surveyed; the counted taps and the long hold that went further were removed on the owner's word ("that was a bad idea"). Where the terminal reports key events, a quick tap is never taken for a hold and a release stops the cursor at once |
| Shift+Arrow | the fast move: a **jump of 9 tiles left or right and 6 up or down** (the tuned `jumpStep` and `jumpStepDown`; the owner's numbers of 2026-10-09, since a row is about twice as tall on screen as a column is wide), the view following by the ordinary margin; held, it jumps again at most every 100 ms (`jumpRepeatMs`). Set below the arrow step, Shift would be the slow, exact move instead. **In a list, the fast move goes to the first or last row** | fast pan across a scrolling battlefield. **Two sequence families, both bound — RULE** (`tests/playback.test.ts`, `tests/build-phase.test.ts`): xterm's `CSI 1;<modifier>` and rxvt's `CSI a/b/c/d`. Any modifier counts, not Shift alone — nothing else on these screens binds a modified arrow, so a terminal that eats Shift but passes Alt or Ctrl still gives its player the fast pan. **Option+Arrow as a Mac sends it is the same move**: macOS terminals send Option+Left/Right as `ESC b`/`ESC f`, and one set to treat Option as Meta sends `ESC` before an ordinary arrow; the input splitter keeps both whole rather than breaking them into a bare Escape plus a stray key (a bare Escape with nothing armed leaves the screen). Bound from the terminals' documented defaults; **not yet measured on the owner's own iTerm2** — `node scripts/lib/key-echo.mjs`, run in that terminal, prints exactly what each key sends |
| PageUp / PageDown, Home / End | the fast move — the modifier-free fallback | **Required, not optional — RULE** (`tests/build-phase.test.ts`, `tests/playback.test.ts`): four surveyed terminal families send no shifted arrow at all, so without this they would have no fast pan. Decoded from a table, because Home and End have three live spellings between xterm, screen/tmux/linux and rxvt |
| `h` `j` `k` `l`, and with Shift `H` `J` `K` `L` | the arrows — Left, Down, Up, Right — and with Shift the fast move, everywhere the arrows work: the map, every popup's list and setting, the title screen, a Battle Round | vim's keys, which a terminal audience expects. **RULE: the right hand's keys may be navigation; the left hand's are hotkeys** (`tests/build-phase.test.ts`, `tests/title-menu-list.test.ts`) — the owner: "keys that are usually on the right side of the keyboard can be used as aliases, while keys on the left side should be reserved for hotkeys (just like Starcraft or Diablo)". So none of the four may ever be a row's hotkey. Caps Lock turns them into the fast move, as Shift does |
| Enter, Space | **Select**: on the map, the card's first quick action — place the armed building, open the tile's context popup, which holds exactly the card's quick actions (the tile popup on open ground, its one row `[b] Build`, dim and refused outside the base; the building popup on a building of the player's), the Nexus Pulse on the Nexus; nothing on a unit, which has no actions yet; in a popup, the highlighted row | Space is an alias of Enter everywhere on this screen, never a second meaning of its own |
| Esc, Backspace, Delete, `x` | **Back**: one level back — Esc is the `cancel` command, the rest the `back` command. On the map with nothing open Esc opens the game menu and the others do nothing; the levels are *The controller* in [`ui-patterns.md`](ui-patterns.md). No popup has a Close row: every one has `[x]` in its title bar, and a click on it, or anywhere outside the popup, is Back | **RULE: Esc never leaves the game by itself — leaving always asks** (`tests/build-settings.test.ts`, `tests/lifecycle-build-phase.test.ts`). A right click is `x`. The Mac key labelled "delete" sends Backspace, so it is Back like Esc and never removes; a planned building is removed by its popup's `[d] Delete`. A lone Esc at the end of a read waits a short timeout (50 ms, a tuned value) for the rest of a sequence, and the rest is read before the timeout's flush, so a busy frame never splits an arrow into Esc; Esc then a letter or digit in one read is two keys; Esc then an arrow in one read is Option+Arrow, so anything scripting keys pauses after Esc (`tests/build-motion.test.ts`) |
| `u` | undo the last planned placement | plans are revisable until commit |
| `s`, `p` | Start Battle — the button at the foot of the info panel, always there, and the game menu's first row (so Esc, Enter starts a round); it works with a context popup or the Nexus Pulse open too; `p`, its first key, still works | makes the cursor the rally point ([`ui-patterns.md`](ui-patterns.md), the rally point): the arrows, Shift+arrows and the mouse move it; Enter, Space, `s`, the button or a second click on it place it and start the round; Esc, `x`, Backspace or a right click go back with nothing changed. The one action that must not fire by accident, so it is always two keys |
| `w` (game menu) | **Watch last battle** — the last Battle Round again, its result's Enter coming back to the Build Phase | dimmed until a round has ended |
| `n` | the Nexus Pulse popup, from anywhere: the cursor glides to the Nexus and the popup opens when it lands | pressed again inside the popup, closes it |
| `g` | **Back to base**: from outside the base, the cursor goes to the nearest open ground inside it; from inside, onto the Nexus; the view follows | the owner's "jump to nexus" (2026-10-09), on `g` because `n` is the Nexus Pulse. The roguelikes' jump-to-thing keys are the precedent ([the survey](../history/reports/2026-10-09-roguelike-navigation.md)) |
| `e` | **Enemy Nexus**: the cursor goes onto the enemy's Nexus; the view follows. A shortcut only, listed on the Controls page: no popup has a "Go to" row | the owner, 2026-12-14: "go to... does not make any sense when I'm clicking with the mouse" |
| `b` | the build popup, on open ground in the base — the ground card's `[b] Build` | Select on that ground opens it too |
| `q` | open the game menu | never quits outright, so a stray press cannot lose build actions; only the game menu's own `[q]` (or Enter or a click on its Quit row) quits. The top bar's `menu [esc]` is Esc, which at rest opens it |
| Ctrl+C | quit at once | the one immediate way out, from anywhere |
| `?` | the **Controls and hotkeys** page — every key and click, grouped by where the player is; also the game menu's `[c]` row | one scrolling popup, from one table (`src/build/help.ts`); opened from the game menu, Esc goes back to it; opened with `?`, Esc closes it |
| `q`, Space, `.`, `,`, `[`, `]`, `r` | during a Battle Round: quit, pause, step, speed, restart | one playback keymap |
| Mouse: click a quick action or a popup's row | **activate at once**: the row's hotkey | **RULE: a click on a button presses it** (`tests/build-nexus.test.ts`, `tests/build-popups.test.ts`). It acts on the release, and only if the release is still on it (*States* in [`ui-patterns.md`](ui-patterns.md)). The whole row is the target, the width its highlight bar is drawn |
| Mouse: click a tile | **Move**: the cursor to the tile, the armed preview with it; **a click on the tile already pointed at is Select** — it places an armed building, and so does a quick double click on the same spot; with nothing armed it opens the tile's context popup | see "A second click on the same tile" below. A click near an edge scrolls in proportion to how near it is, armed or not (the settled answer, Q62). A `Shift+click` to place in one click is planned |
| Mouse: click outside an open popup | close the popup — and nothing more (`dismiss`) | **RULE: a dismissing click never also places, picks or activates** (`tests/build-nexus.test.ts`, `tests/build-cancel.test.ts`): a player who clicked a button, missed the popup in the middle of the screen and clicked again must not have the second click do anything else. A click on the top bar's `close [esc]` goes back one level, as Esc does, where a click outside closes every popup at once; a click on one of its options chooses it |
| Mouse: click the top bar's right end | Esc — the `cancel` command, one level back | the right end names what Esc does now: `menu [esc]` at rest (or on a committed Build Phase), `back [esc]` while placing, `close [esc]` while a popup is open (`tests/build-popups.test.ts`). It is the one place Esc is named on screen |
| Mouse: wheel | **move the cursor five tiles**; the camera follows it, as it follows every other cursor move | the mouse's Shift+Arrow, literally. An independent camera would be the separate pan mode [`battlefield.md`](battlefield.md) forbids, and would strand the cursor off screen. Inside a popup, the wheel walks its list. Whether the wheel should follow Shift's step instead of five is an open question (Q63) |
| Mouse: right click | `x` — go back one level, never opening the game menu | the RTS convention for "cancel"; it is `x`, not Esc, so a stray right click cannot open a menu (`tests/build-cancel.test.ts`) |

**Letters are spoken for before they are built**, so a new binding does not collide with a planned one:
`d` opens Settings at its Experiments, and `m` is kept for a whole-map popup (an open question, Q59);
inside their own popups `o` is Settings (the game menu), `e` is Export (Settings), `c` is Controls and hotkeys and
`a` is Activity logs, and in a building popup `d` is Delete. Actions that are not buildings get **letters**, never
digits — a digit would renumber every building row beneath it, which is exactly what one digit sequence exists to
prevent: `[b] Build`, `[n] Nexus`, `[s] Start Battle`. `b`, `g`, `n`, `p`, `q`, `s`, `u` and `x`
are taken, and `h`, `j`, `k` and `l` are the arrows.

**The left hand's keys are hotkeys; the right hand's may be navigation**, as in StarCraft or Diablo. A new hotkey goes
on the left (`q` to `t`, `a` to `g`, `z` to `b`) unless playtesting says otherwise. Four of today's hotkeys already sit
under the right hand — `u` Undo, `n` Nexus Pulse, `p` Start Battle's second key, and the battle-round popup's
unlisted `y` — and stay where they are until a playtest says they get in the way.

Three conventions behind that table, so a retune keeps them:

1. **No modes.** A key means one thing on a screen. Digits always address the list, letters
   always name commands — except vim's `h`/`j`/`k`/`l`, which are the arrows everywhere, never a mode and
   never a hotkey, because they sit under the right hand (above). A modal cursor is the classic source of
   "why is my key not working", so they are aliases on every screen, not a setting that sometimes holds. An
   open popup holds the arrows and Enter while it is open; closed, they are the map's again.
2. **The screen documents itself.** The card's quick actions say what can be done where the cursor is, the
   Controls and hotkeys page (`?`, or the game menu's `[c]`) carries every key and click, and every row
   carries its own. Nothing is discoverable only from a manual.
3. **Standards over cleverness.** Enter confirms, Esc cancels, `?` helps, digits pick, wheel scrolls,
   right-click cancels. A player who has used a terminal editor, a roguelike, or an RTS should guess the
   first key right.

## 4. The Nexus power pick

The menu's `[n] Nexus Pulse` opens a popup the player opens, never one forced on them: nothing but the player opens it,
and it closes on the pick (RULE — `tests/build-nexus.test.ts`). For now a dealt power may be left unpicked: nothing is
refused for want of a pick, the commit included (RULE — `tests/build-nexus.test.ts`, `tests/build-start.test.ts`;
[`commander-armies.md`](../game-design/commander-armies.md)). The popup's rows, what a pick changes and what the menu
and the Start Battle button say about it are *The Build Phase menu* in [`ui-patterns.md`](ui-patterns.md).

## 5. Settings and Experiments

How Settings is drawn and what it holds, the tiers (player, experiment, tuned) and the export are
[`ui-patterns.md`](ui-patterns.md), *Settings, the export, the Controls page and the Activity logs* and *Experiments
and tuned values*. Reading an export back is this page's, because it is an input:

- **`--settings "<text>"`** (the terminal game and the scripted playtest) and `#settings=` (the browser
  page) read an export back, skipping an unknown name or a bad value one at a time, so an agent sees
  exactly what the owner saw. Pairs may be separated by spaces, lines or `&`, as a route's query is
  (`keyReleases=off&reducedMotion=true`), and every on/off setting takes on/off, true/false, yes/no and
  1/0 — a yes/no one, and one whose values hold an "off" (Key releases' `true` is `auto`; the popup
  pulse's `false` is 0); a yes word with several "on" values to choose from is skipped, not guessed. An
  old export's names are read by the tier each setting is on now: a settled one is skipped quietly, a
  renamed one is read as its new name (RULE — `tests/build-settings.test.ts`).
- **Experiments are Build Phase state, per session, never saved**, because their defaults change from build to
  build; the reducer reads those that change what a command does, the input path and the live loop the timing ones.
  `[r] Restart` keeps every setting and Experiment.

## 6. What terminals actually send

Verified rather than assumed. The ten emulators below were measured on 2026-09-21; the table and the
terminals that could not be tested are in
[`the scrolling-and-placement report`](../history/reports/2026-09-21-scrolling-and-placement.md).

- **Modified arrows are not universal, and not single-valued.** Measured: xterm, xterm-256color, tmux
  and tmux-256color send `CSI 1;2A` and its siblings; rxvt and rxvt-unicode send a completely different,
  shorter form (`CSI a`/`b`/`c`/`d`); and **screen, screen-256color, the Linux virtual console, vt100,
  vt220 and ansi define no shifted arrow at all** — on those, Shift+Up is simply Up. Both families are
  bound, and the modifier-free fallback is required rather than a courtesy (RULE — `tests/playback.test.ts`,
  `tests/build-phase.test.ts`). PageUp and PageDown exist on every terminal description surveyed except
  vt100 and ansi, which makes them better supported than the binding the table recommends first. Both
  are displayed. **An emulator this project has not measured is not a supported one**: PuTTY, Alacritty,
  kitty, WezTerm, Ghostty, iTerm2, the GNOME/VTE family, Windows Terminal, Konsole and foot are all
  untested, and their own documentation is not a measurement. The owner plays in **iTerm2 on macOS**,
  which makes it the first one worth measuring: `node scripts/lib/key-echo.mjs` run there, with Shift,
  Option and plain arrows pressed in turn, settles what the table only assumes about it.
- **Mouse reporting is opt-in and must be undone.** A terminal reports the mouse only after the program
  asks (SGR extended mode, `1006`, over `1000`/`1002`); the one disposer described in
  [`runtime.md`](runtime.md) switches it off on every exit path. A game that leaves mouse reporting on
  is rejected for the same reason as one that leaves raw mode on (RULE — `tests/lifecycle-build-phase.test.ts`,
  `tests/lifecycle-backend.test.ts`). Where no mouse arrives — a plain SSH session, the driver, a non-TTY —
  nothing is lost, because the keyboard is complete.
- **Key events, where the terminal reports them.** With the Key releases Experiment on `auto`, the
  Build Phase asks the terminal for the kitty keyboard protocol (`CSI ? u`, then Device Attributes, which
  every terminal answers) and, if it answers, switches it on (flags 1 + 2: disambiguate, report event
  types). **The one disposer switches it off again on every exit path**, before leaving the alternate
  screen (RULE — `tests/lifecycle-build-phase.test.ts`, `tests/key-events.test.ts`). With the protocol on, a
  press is a tap, a repeat belongs to a hold and a release ends it at once; Esc arrives whole (no wait);
  Ctrl+C arrives as `CSI 99;5u` and still quits at once; keypad keys are read as the keys they stand for.
  A release sends no command. Where the terminal does not answer, or with the Experiment off, a press
  within the hold window of the one before is a repeat. The browser page behaves the same way from the
  browser's own key-down and key-up events. Only how a repeat is recognised differs, never where the
  cursor goes (RULE — `tests/build-motion.test.ts`, `src/terminal/key-events.ts`).
- **A second click on the same tile places the armed building — RULE**
  (`tests/build-phase.test.ts`, `tests/build-motion.test.ts`). A first click
  on a tile only moves the cursor there and shows the armed preview, as arriving by arrow keys does; a second click
  **on that same tile** commits the placement. A first click within the scroll margin can slide the battlefield under the
  pointer, so a second click at the same *screen position* can land on a different *tile*; this is safe because the
  check is on tile identity, never screen position, so a camera-shifted second click is read as a fresh first click.
  A quick double click (two left clicks on the same screen cell within 400 ms, an Experiment) places where the first
  click pointed. Keyboard placement (Enter, Space) stays a single press, which already asks two deliberate actions
  (arm, then place). A later `Shift+click` is planned as a one-click escape hatch, not built. **What makes any of this
  safe is that build actions are revisable** — undo, remove-under-cursor, and nothing committed until the commit key. If a
  future Build Phase action is genuinely irreversible, confirmation belongs on that one action, never back on every
  click.
- **The tile just built on never reads as a refusal — RULE** (`tests/build-view.test.ts`). The moment
  after a building is placed, the tile under the cursor is occupied by that same building; a preview
  that redrew its normal legality check there would report the tile as taken and show the
  illegal-placement block on top of what the player had just correctly built, reading as a failure. It
  holds by construction: every placement disarms and moves the cursor on, back to the map at rest, so no
  ghost is left on the battlefield to recheck the tile, and the notice reports the success —
  `Barracks placed (credits: 60) - [u] undo`.

## 7. Taps, holds and releases

How a press of an arrow becomes a move. The reducer never sees any of this: it receives ordinary
`move-cursor` and `highlight` commands of the size chosen here (`src/build/motion.ts`), on the map cursor
and in every Build Phase list alike. **Principle: the plain path always works; a host that offers more
makes it better.**

**Three tiers, each a fallback for the one above — RULE for the floor and the parity**
(`tests/build-motion.test.ts`); the numbers are GUIDANCE, each a tuned constant (`src/build/all-settings.ts`), the owner's, but the terminal's
own two, the hold window and key releases, which stay Experiments in Settings' Keyboard navigation section.

- **Tier 1, the floor.** Every move is also one key: a tap moves the arrow's step (`tapStep`, **1 tile by
  default**) and the fast move (Shift or Option with an arrow, PageUp/PageDown, Home/End) moves `jumpStep`
  tiles left or right, **9 by default**, and `jumpStepDown` up or down, **6 by default** (a row is about twice
  as tall on screen as a column is wide; below the arrow step, Shift is the slow move); held, it
  moves again at most every 100 ms (`jumpRepeatMs`). The mouse wheel moves the cursor **5 tiles**
  (`WHEEL_TILES`, `src/build/mouse.ts`; whether it should follow the jump is Q63). No hold is ever
  required.
- **Tier 2, timing (every terminal).** A tap and a hold are different things, but neither ever goes
  further than the arrow's step: **there is no acceleration** (the owner tried a build without it and
  said of it, "that was a bad idea"). **A hold runs at the game's own cadence**, whatever the keyboard's
  repeat rate: at most one move every 60 ms (`holdMoveMs`; on average exactly that when the keyboard repeats
  faster; off, every repeat moves). A list always moves one row for an arrow, whatever the map's step is, and goes to its first
  or last row for Shift. Without key events a press of the same arrow within the **hold window** (`holdWindowMs`, 200 ms) of the
  one before is a repeat; anything slower is a tap. The window must stay above the keyboard's own repeat
  delay, which is why it is live to retune.
- **Tier 3, releases (a host that reports them).** The terminal's keyboard protocol (*What terminals actually send*) and the
  page's `keydown` and `keyup` say which presses are taps, which are a hold's repeats and when it ends:
  a quick tap is never taken for a hold and a release stops the cursor at once. Only how a repeat is
  *recognised* changes, never where the cursor goes: the same intent as timed presses and as
  press/repeat/release events lands on the same positions (RULE, `tests/build-motion.test.ts`). Scripts
  and the playtest send `Right/repeat` and `Right/release`; the playtest summary prints each move (`tap 2`,
  `hold 0`). The Key releases Experiment (`auto` | `off`) lets the owner compare. How a host is detected,
  and what each host can offer, is in [`portability.md`](portability.md).

**IDEA: a learned hold window.** Replace the fixed 200 ms with one measured from the first held run: keep
the median gap between repeats and set the window to about twice it, so a slow repeat delay stops turning
a hold's first repeat into a tap; the Experiment stays as an override, and "nothing for the window" counts
as the release. Not built; the number is the owner's own guess ("I would try 200").

**What is not done**, for the session that polishes navigation:

- The hold cadence is a first guess, and its numbers could be Experiments for that session; no export has come back for it yet.
- With key events a hold still waits for the operating system's first repeat before it moves on the
  cadence. A timer of the game's own in the live loop could start it sooner and stop at the release, with
  a safety stop for a release that never comes.
- Without the protocol a lone Esc still waits a moment (`escTimeoutMs`, 50 ms); Windows Terminal's
  win32-input-mode is not read; the title screen's menu has no timing at all (it stops at its ends and
  jumps); the browser page's hidden typing field sends no releases.
- A terminal that answers the keyboard query after a very quick quit would print its answer into the
  shell. Not seen, not guarded.
- Unmeasured on the owner's machine: `node scripts/probe-key-release.mjs` in his iTerm2 says whether it
  answers the query and whether held keys report `repeat` then `release`; his keyboard's repeat delay and
  interval (the `+N ms` column while holding) set what the hold window should be.
