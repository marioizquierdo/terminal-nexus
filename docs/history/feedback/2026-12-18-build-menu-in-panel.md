# The build menu moves into the info panel, 2026-12-18

_Mario's notes on the Build Phase after the popups round, then his answers to a grill in chat: "instead of building
from a pop-up, the build menu should be on the main menu on the left sidebar ... That will make building more central
to the UI."_

### F363 — the build menu is the info panel on open ground

> instead of building from a pop-up, the build menu should be on the main menu on the left sidebar. [...] when you're
> moving in the ground, you should see the different buildings you can place. When you press enter, the focus goes to
> the left side, and you can see the building, one of the buildings is highlighted already, and you can press down,
> down, down, pick the building you want, and when you press enter, it goes back into the map where you had the cursor
> before. Now you can keep moving around with this building and press again, enter again to place it.

**Built.** With the cursor on open ground the info panel lists every building in the build menu. Enter (or `b`
from anywhere, a unit included) moves the keyboard into the list; Up and Down choose; Enter arms the highlighted
building and hands the keyboard back to the map where the cursor was. The tile popup and the build popup are gone.
A building of the player's and the Nexus open their popups as before.

### F364 — a picture for each building, no digits

> instead of having the buildings only as a title with a number, I think they really need to have the thumbnail, the
> icon of the building [...] perhaps it's better to not have numeric hotkeys and just pick the building that needs to
> be placed with the arrows up and down.

His answers: "no digits [...] The hotkeys are enhancements for people who already know. So maybe later we add certain
hotkeys for certain buildings, but the numbers didn't really work anyway for me." On the pictures: "there should be a
fixed size [...] as long as the building fits within the space, then just use the full size. And if we make buildings
that are bigger, then just cut them up and put the part that represents the building the better [...] the small
pictures should be as close as possible to the real representation and with enough space."

**Built.** Each row is the building drawn as it stands on the map, in a box three columns by two rows (every building
so far fits whole; a bigger one is cut to its middle), its name and cost beside it. The digits are gone. The Turret's
subtitle became "Shoots what comes near" to fit the row.

### F365 — a short line in the list, the full card while placing

> I think C, the short line in the list and the full car we're placing. [...] we already have an animation that goes
> from one to the other, so we just enhance that. The icon will move up, the title will stay, and the details will
> expand. The short description expands into a larger one. [...] we can think of barracks, train soldiers, supply
> depot, add more supply. So that short description is always very useful.

**Built.** Each row carries the building's subtitle as its short line. Once armed, the panel shows its full card,
typed in by the card reveal as before. The richer motion he described (the icon moving up, the line growing into the
description) is not built yet.

### F366 — the list and the map each remember where they were

> it should be in the one you build last. [...] when going back to the map, it should go back to the same position you
> were before. And when you go back to the menu, it should go back to the same position you were before.

**Built.** The list opens with the last building armed highlighted (the first, the first time).

### F367 — everything going back goes back to the map

> if you press ESC, it should go back to the map. [...] the map is the center of interaction. So everything going back
> should go back to the map. And if you're in the map and you press ESC, you go to the settings. And if you press ESC
> again, you go back to the map.

**Built.** Back in the list returns the keyboard to the map; Back while a building is armed cancels it, on the map.
Esc on the map with nothing armed opens the game menu, as before.

### F368 — after a placement

> As soon as I place it, I should go back to what it was doing before. [...] perhaps we can simplify it and leave the
> cursor on top of the building you just placed, in which case, if you press enter again, you will open the pop-up menu
> for that building. [...] I think that we will iterate a little more on this as we go, because I really need to be
> playing to see if I want to place 3 or 4 buildings in a row.

**Built.** After a placement nothing stays armed and the cursor stays on the building just placed, its card
showing. Open to change once he has placed a few in a row.

### F369 — building outside the build range

> when you are outside of the build range, and if you press enter, you should see a pop-up that says you cannot build
> here. [...] you should be able to see very clearly what is the range where you need to place the building. [...] if
> the message is short, the message should probably be right on the cursor. Instead of doing a full pop-up, maybe just
> a message right there that says, can build here. Needs to be close to another building.

**Built.** Enter on open ground outside the build range opens no list: "Too far from your base to build." appears
beside the cursor (above it where the right has no room) and the map shows the build range. The list's heading says
`outside your base` and its rows are quiet while the cursor is out there.

### F370 — the notice moves to the lower left

> maybe the text that we saw on the top left of the screen, maybe it would be better to be on the lower left, because
> that seems like a better place for notices and messages as you try to do things.

**Built.** The notice is typed over the map's bottom-left corner.

### F371 — inspecting units, in the Build Phase and in battle

> hovering over the units or clicking on them with the mouse should show the units stats. And I don't think we're
> doing this now, but this will also work during battle. [...] During battle, you should be able to pass the battle and
> hover the units and see their stats, what they're doing. And when you select a unit, then that unit should stay
> selected even though you move around until you click again on a ground thing.

**Open.** In the Build Phase a unit's card already shows under the cursor. Pausing a Battle Round to inspect units,
and a selection that stays, wait for a step of their own.

### F372 — the mouse in the list

> I think the first click should be equivalent of hovering with the cursor.

**Built.** A first click on a row highlights it; a click on the highlighted row arms it, as everywhere else.

### F373 — no Experiment for it

> No switch, we are developing on a worktree branch, that is enough.

**Built.** The change replaces the popups outright.
