# Feedback: the panel's actions, fourth pass (2026-12-20)

Mario played the third pass (pull request #122) and sent these by voice, with a screenshot of the panel on open ground
with Build highlighted. Item numbers go on from [the third pass](2026-12-20-panel-actions-third-pass.md).

### F418 — Start Battle first, Build last, one shade

> I want to try reversing the main actions. So start round will be at the top, and I want to rename it back to "[s]
> Start Battle". Do not have this start option in a wider color than the others. It's better if all the main actions
> have the same shade. It looks a little odd that start always highlighted because it's not necessary unless the other
> two have been exhausted. So yeah, that option, the first top left will be start, kind of the main action, then Nexus
> powers, and then at the bottom build, which works better as the default enter action.

**Built.** The main actions are `[s] Start Battle`, `[n] Nexus powers`, `[b] Build`, all drawn alike. The glossary's
word for the button is Start Battle again; Start round goes to _Avoid_.

### F419 — Build shows the build menu; one menu, Up and Down

> since doing that is going to have the space on the left sidebar ready for building, having the build selected should
> already show the buildings below. If the player presses down, that will move into the next selection. So that leaves
> the player with two options to pick a building. One is press enter, then press enter again to go to the last
> selected one. Another option is press enter and then press down to move into the top building. When on the building
> selection, if the player keeps pressing up, it will get back to the options. So this basically makes a unique menu on
> the left that can navigate up and down ... when pressing the hotkey B, it will go to the last selected building like
> before.

**Built.** While Build is highlighted and no context's actions stand between, the build menu shows under it, no
building highlighted. Down from Build goes into the list on its first building; Up from the first building goes back
onto Build; Enter on Build, or `b`, opens it on the building armed last. A tap past the last building comes round to
Start Battle. On a building, whose actions sit between, Down from Build walks its actions and the card shows instead.

### F420 — the context's actions under the main actions; a building's main action

> when selecting a barracks, the contextual actions should also be on the top. So basically, the top actions are going
> to be the main actions: start, battle, Nexus powers, build, separator, and then the main building action, which in
> this case will be production line, and then the other actions below, like whole production. When pressing enter on a
> building like barracks that has a main action, then the menu should automatically select that one. ... once the
> production line has been selected, right now it's sending me back to build. But if I am on the barracks, it will keep
> sending me to the barracks action ... for a garrison, for example, that also has a special action, whole production,
> but it does not have a main action, it's okay to go to the build. ... when the building is placed, the place subaction
> should also probably be on the top, just like any other. ... So basically, main actions, contextual actions, and then
> info

**Built.** The panel reads: main actions, a line, the context's actions, a line, then the card (or the build menu, or
the hand). A building's **main action** is its first upgrade, listed first; Enter on the building lands on it whether
bought or not. A building with no upgrade (a Garrison) lands on Build. Place and Undo power sit in the same place.

### F421 — the cursor after a placement: the next tile, toward the enemy

> When placing the building, I noticed that the cursor goes away a couple of spaces. I would prefer if placing a
> building on the map and the cursor will move to the closest thing adjacent to it. It doesn't need to go 2 steps away.
> And that will be basically the same direction where the units walk out. So walking into the direction towards the
> enemy nexus, or I would like to repeat the exact same algorithm

**Built.** After a placement the cursor goes to the open tile touching the building that is nearest the enemy's Nexus,
the way a wave heads with no rally area, then nearest where it stood. The battle engine's own spawn rule draws among
equally good tiles from the gameplay stream, which the Build Phase may not touch, so this is the same heading without
the draw.
