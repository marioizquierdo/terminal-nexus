# Feedback: the panel's actions, third pass (2026-12-20)

Mario played the second pass (pull request #122: "Wow, I'm very impressed. This version looks really good") and sent
these by voice. Item numbers go on from [the second pass](2026-12-20-panel-actions-second-pass.md).

### F414 — Start leaves the game menu

> In the main menu, in the settings menu, when you press ESC, we have an option to start the next round. We no longer
> need that option in there. That way we can keep the ESC settings menu for things that are related to outside of the
> game, leaving the things inside the game. Now, since our pressing enter on a tile immediately brings to the main left
> menu actions, that already includes starting the round.

**Built.** The game menu opens on Settings and lists only what is outside the battle. Start round is `s`, or its row in
the panel, which Enter on the map reaches.

### F415 — the main actions at the top of the panel

> one thing I would like to try with now is moving the left bottom actions, build Nexus powers and start round 6, all
> the way to the top of the left menu. I think it will actually make more sense if they are on the top. And everything
> else will be the same. Pressing enter will immediately go to build, which is the first option on there. Or you can
> press the other options. If you choose to build, it will show the build options below, which also makes more sense.
> ... So basically, the top side of the left menu will be the main actions, and below it, it'll be the contextual
> actions, or whatever was selected on that moment. If you pick a building, the building that has other actions to do,
> like production line in the barracks or whole production, those will appear below, of course

**Built.** The panel reads top to bottom: the main actions, a line, the card (or the build menu, or the hand), and at
its foot, a line over them, the context's actions — a building's, Place, Undo power — where they were. Up and Down walk
the main actions first.

### F416 — a building's default action, and back to the map

> for the main action on a building, in the case of a barracks, if you click on a barracks and then go to, that should
> bring you directly to the special action on that building, which is production line. ... And when pressing that
> option, it should actually go back, the cursor go back to the map. So you hover a barracks, press enter. The default
> action should be production line, which is the default upgrade. You press enter, and it goes back to the barracks,
> which is still showing the barracks information. So you will see the updated value.

**Built.** Enter on a building of the player's lands on its first upgrade still to buy (on a Barracks, Production line),
grey or not; with none left, on Build. A building action taken from the panel sends the keyboard back to the map, and
the card shows the new value (`WAVES 5 at 5s, 15s`). A refused one keeps the keyboard on its row.

### F417 — review the UX documents before merge

> at the end of this round, before merging, please remember to do an extra round of reviewing the UX documents and
> specs, because we significantly have changed them.

**Built** (2026-12-21, after the fourth pass). `ui-patterns.md`, `input.md`, `presentation.md`, `architecture.md` and the
glossary were read against the game as built. Two words changed: **quick action** is retired (a card has no buttons;
what can be done is the panel's actions), and a building's own first upgrade is its **main building action**, so
"main actions" keeps meaning the panel's three. Two principles were added from what the rounds taught: what is
highlighted is previewed, and after an action the cursor is where the next one starts.
