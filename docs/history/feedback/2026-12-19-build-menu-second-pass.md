# The build menu, second pass: a default view, a ghost and a glide, 2026-12-19

_Mario's notes after playing the build menu in the info panel, the day after it was built._

### F374 — "can't build away from base"

> "Too far from your base to build" rename to just "can't build away from base". Showing the buildable area on the
> ground around the base already gives a good clue, nice.

**Built.** Enter on open ground outside the build range says `Can't build away from base.` beside the cursor; the map
shows the build range while it is said, as before.

### F375 — away from the base, the panel shows the ground

> when going outside of base, instead of grey out the base options, they should just go away, showing the ground
> tiles or whatever the player is exploring away form the base. However, pressing enter should still show the "can't
> build away from base" message.

**Built.** The buildings are never listed while the cursor walks; out of the build range the panel is the default view
(F380) with `[enter] Build` quiet, and Enter says why it cannot.

### F376 — "[enter] Build" as the panel's title

> The title on the left menu that says "BUILD" should show the keyword "[enter] Build"

**Built.** On bare ground the panel's action row reads `[enter] Build`; a click on it opens the build menu too.

### F377 — the glide and the ghost

> When pressing enter, the focus goes to the build menu, the map cursor should go away, with an animation that quickly
> moves the cursor towards the middle of the selected build option (so it draws the player's eyes towards the menu),
> and then, a greyed-out "ghost" version of the selected building shows up where the cursor was before, as a
> placeholder that also changes when a different building is selected. During selection, the title changes from
> "[enter] Build" to "Select Building" when pressing enter again to select the building, the cursor animation should
> send the player-s eye back to the ghost, that recovers the color and the cursor (as it looks right now). The player
> picks the final position of the building and press enter again to place it. This will make the process more
> intuitive to the user.

**Built.** Enter on open ground hides the map's cursor; a short streak in the cursor's look runs from its tile to the
middle of the highlighted row (160 ms, the tuned `buildGlideMs`, a first guess), and when it lands the highlighted
building's grey ghost stands where arming it would put it, changing as Up and Down walk the list. `[enter] Build`
becomes the heading `Select Building`. Enter runs the streak back to the ghost, which takes its colour and the cursor
when it lands; Enter again places it. Reduced motion has no streak. Esc from the list has none either: the cursor is
simply back.

### F378 — no pictures; the subtitle indented

> For the buildings menu, I think it is better to remove the thumbnails, because they have letters like "b" which
> sometimes are not the hotkey and that can get a bit confusing. But I like having the quick 1-liner subtitle. I think
> they should be intented, so it doesn't get too noisy (even with white and gray, the title should be more visible).

**Built.** Each building is its name, bold and bright, with its cost at the right; the subtitle under it, grey and
indented two columns. The pictures are gone.

### F379 — no Start Battle while choosing

> During building selection, we can remove the bottom "Start Battle" button, even if the hotkey would still work, it's
> not needed during his interaction.

**Built.** While the build menu holds the keyboard the panel is the list alone; Up from the first building comes round
to the last building. `s` still starts the battle from there.

### F380 — the ground is the default view, and the round moves into it

> I think that, when navigating the ground, we should not show all the buildings, otherwise it is hard to know where
> the focus is. Navigating the ground should be the "Default" side view, that shows the main info about the wave.
> Perhaps it is better to add that in the side-menu, instead of on the top bar (build phase, round 4 of 8), that could
> be on the side menu. With a clear action "[enter] Build", that would be greyed out (but still visible) when moving
> away from the base.

**Built.** On bare ground the panel's first row is `BUILD PHASE` with `round 4 of 8` at its right; then `[enter] Build`
(quiet away from the base and off open ground); then the ground's card; Start Battle at the bottom. The top bar no
longer says the phase or the round in the Build Phase. **Open:** "the main info about the [round]" is the phase and the
round for now; what else belongs there (the score, the Nexus power kept, the credits the round brings) is for a later
pass. With the cursor on a building or a unit the round is not on screen.

### Found while building it

- After a placement the cursor stays on the new building (F368). On a Turret, `b` is then the Turret's own Units first,
  not Build; Enter opens the Turret's popup. A test's key script tripped on it. Whether `b` should always mean Build, or
  a building keep its own `b`, is for Mario.
