# The info panel's actions, 2026-12-20 (the build menu's sixth pass)

Mario's notes after the fifth pass of the build menu, on the same pull request. The idea in his words:

> The general idea I think is that keeping the main actions on the left-side menu works well, as long as the cursor
> moves to the right spot with the right animation.

### F395 — Build, Nexus powers and Start round always at the bottom of the panel

> The main actions during a build phase are "[B]uild", "[N]exus powers", and "[S]tart round N". I think those actions
> should be always available. We should try this hotkey style: "[S]tart round 2", instead of "[s] Start round 2". The
> left-menu should always show those options at the bottom. It may look a bit odd at first to have the main actions at
> the bottom, but it is logical since the start battle round action is usually the last one, and the others stack on top
> naturally, and that way we keep the top side of the menu as a display of information.

**Built.** The info panel ends in three **main actions**, always there: `[B]uild`, `[N]exus powers` and
`[S]tart round 2`, the hotkey bracketed inside the word when the word has its letter. The top of the panel stays the
card.

### F396 — two parts, a line between them

> The left menu should split in two parts: the bottom actions are the main actions: build, nexus, start, with extra
> actions if hovering or selecting a building [...] And when selecting the "build" action, the top part becomes the
> building actions.
>
> Certain buildings have special actions, which requires the player to click/enter the building on the map first. Those
> could appear on top of the main phase actions. I would try a separator, a line that divides sections on the left
> menu to clarify. The building actions should also have a hotkey, and NOT collide with the main actions.

**Built.** A line divides the card from the actions. A building of the player's under the cursor puts its building
actions over the main actions, with a line between them. Their keys (`c`, `v`, `f`, `t`, `z`, `u`) never collide with
`b`, `n` and `s`. Build puts the build menu in the top part, in place of the card.

### F397 — Enter on the map goes to the panel; no more building popup

> When pressing enter anywhere on the map, the cursor moves to the main actions on the left, and it always moves to top
> action by default, so if the cursor is on the ground, it will point at "build", but if it was selecting a building,
> it will point at the top building action. This means buildings no longer use popups, and we keep all interaction
> consistent on the left-menu.

**Built.** Enter on the map gives the panel's actions the keyboard, on the top row: Build on open ground, a building's
first action on one of the player's buildings. The building popup is gone. On the player's own Nexus it lands on
Nexus powers, the Nexus's own action.

### F398 — the build flow, and Undo building

> cursor on map [enter] focus on "[B]uild" action [enter] show build options on the top [up/down] select right option
> [enter] cursor back to original position [move] select right stop [enter] place building (then [u] would undo).
> Clicking on a building that was just created, would show the option "[U]ndo building" (instead of "delete") so just
> doing "u" would undo the last building, but hovering over another building and doing "u" would undo that building
> specifically.

**Built.** Enter, Enter, Up/Down, Enter arms, Enter places. A planned building's actions end in `[U]ndo building`; `u`
undoes the planned building under the cursor, or else the last one placed. Delete is gone from the building's rows.

### F399 — the cursor stays on the map, pointing `<` at the panel

> When the cursor moves from the map into the left menu, it could stay right outside of the menu and turn into a "<"
> character. [...] So the cursor always stays on the map, but this time it is "hovering" and pointing to the right
> option on the left. When the cursor moves up and down, it can also have a "send" animation, and have the same "blink"
> effect when pressing enter, etc.

**Built.** While the panel has the keyboard the cursor is a `<` in the map's first column, level with the row it points
at. It glides there from its tile, glides from row to row on Up and Down, blinks on Enter, and glides back to its tile
on Esc.

### F400 — Up and Down stay in their part; Esc and Delete go back to the map

> When the focus is on the building part of the left-menu, going up and down should cycle through the build options,
> but not go into the main menu actions at the bottom. Pressing [delete/esc] goes back to the map, where the user can
> press [enter] again to go to the main menu actions.

**Built.** Up and Down come round within the build menu, and within the actions. Esc, Backspace, Delete and `x` go back
to the map from either part, the cursor where it was.

### F401 — Build away from the base

> The [B]uild action is greyed out when the cursor is outside of the build area, but pressing enter still goes to that
> option for consistency. When the build option is selected, the map highlights the buildable area, if the player
> insists on building, then the cursor would move to the closest buildable area. [...] The in-line red message "Can't
> build here" should show when trying to place the ghost building (xxx) outside of bounds; right now it shows a
> different message at the bottom left of the map, but this will work better inline right next to the cursor.

**Built.** Build is grey outside the build range and still opens the build menu. Choosing a building there moves the
cursor to the nearest spot in the base that takes it. Placing outside the build range says `Can't build here.` beside
the cursor, in red.

### F402 — each main action lights its part of the map

> Hovering the build action displays the buildable area. [...] if the player goes up/down to pick a different action,
> the highlight should go away.
>
> Hovering the nexus powers action, should highlight the nexus (highlight with sparkles and showing the halo circle
> around it).
>
> Hovering the Start round action should highlight the rally point.

**Built.** With Build highlighted the map shows the build range; with Nexus powers, the Nexus sparkles more and shows
the ring round it; with Start round, the rally point's banner and its marks.

### F403 — the Nexus's sparkle, gentler

> The current animation to show that the nexus has powers to pick should change as well, the current sparkles look like
> they are shooting up, instead it should have a light sparkle here and there, just like an available "relic" or item
> on other games like diablo, a few gentle sparkles that hint something is in there, but don't distract too much. When
> hovering the action on the menu, this effect can be boosted.

**Built.** While a Nexus power waits, a spark now and then on and round the Nexus, each lighting and going out where it
is. Boosted, more of them and more often.

### F404 — fast ways later

> Perhaps if the user already placed a building and presses enter again we could fast-select the same building ... but
> let's wait for that.

**Scheduled**, not built: the basic flow first.

### F405 — the Nexus powers in the panel, the kept ones beside it

> I feel like the nexus powers now would fit naturally on the left-menu, just like selecting a building. There should
> be enough space for the 3 options on the top of the left-menu. The popup should change to an additional screen on the
> top left of the map (instead of in the center), aligned as an amendment to the left-menu, that shows only the
> previously selected powers. This should be a nice ascii art representation of the nexus, a change to showcase cool
> art. During the first pick, there are no other powers selected, so the space can be used to explain "Pick a new power
> on each nexus round"

**Built.** Nexus powers puts the hand in the top of the panel, like the build menu: each power its key (`[1]`), its
name, its rarity and its description; Up, Down and Enter, the digit or a click keep one. A box at the map's top left,
against the panel, holds the Nexus's art, what the Pulse did for the Commander, and the powers kept so far, or, before
the first, "Pick a new power at each Nexus Pulse. Each one you keep is shown here."
