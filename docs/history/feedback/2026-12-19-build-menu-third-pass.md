# The build menu, third pass: the ground's card, pictures back, no ghost, 2026-12-19

_Mario, speaking as he played the second pass: "I really appreciate all of the changes that we are making, and I
really like this way of iterating."_

### F381 — open ground's card, built as every card

> On the left menu, when I see build phase, enter build open ground, it seems out of order. I think this will be with
> the same structure as any other building or troop. [...] moving the title to the top to be exactly the same as when
> you're seeing anything else. Then it should show that instead of explaining so much flat and empty, nothing stands in
> the way of building a unit. We could shorten that and say, there's really nothing to say. That is the space where we
> can explain that we are in the build phase of round 4 out of 8, and perhaps a small brief of the mission saying they
> are fighting versus the other player. And below that is where we can add the action, and it probably should be
> build. It does not need to be enter. Now pressing enter will open that as well. So people can press B or try enter.

**Built.** On bare ground the panel is the ground's card as every card is drawn: icon and `Open ground` on top, its
subtitle, then `Build Phase, round 4 of 8. Edda Vasse against Dob Hunter on The Crossing.` where the description was,
its `TILE`, and `[b] Build` (quiet away from the base). Enter does the same. Rock and scrub say the round the same way,
their subtitle saying what the ground is.

### F382 — no "build phase" over the list

> Select building, but we do not need to say build phase at the top again, because that's only necessary during open
> ground.

**Built.** `Select Building` is the panel's first row.

### F383 — no ghost while choosing

> Now I tested the gray building on the placement, and I still think it's not enough. It should go away. So I think
> it's better to not see any cursor during building selection.

**Built.** While a building is chosen the map has no cursor and no ghost.

### F384 — a slower glide that flashes the row, and never holds the keyboard

> The animation that sends the cursor towards the selected building is a little too fast. [...] What about 220? Now
> the actual focus on the keyboard does not need to wait all of that. That's just the animation that sends the cursor
> over there, and then it makes the selected area flash once. But if I start moving up or down, should already select
> the next one, and when the animation arrives, just basically cancel and do nothing.

**Built.** The glide to the list takes 220 ms (`buildGlideListMs`) and the row flashes once as it lands (`buildFlashMs`,
140 ms, a first guess). Up and Down move at once; a glide whose row is no longer highlighted flies on to that row and
lands without the flash. The glide back keeps 160 ms (`buildGlideMapMs`): "this one looks like speed for this
animation looks right".

### F385 — pictures back, the subtitle only on the highlighted building

> Perhaps we can add the thumbnails back as they are before. I want to check one different thing. Keeping the
> thumbnails on the left, but no subtitle. Just leave enough space between titles. [...] the titles on the top row, the
> bottom row will be empty, creating a space between them, and that also allows to visually align with the left icons.
> And when you hover them before selecting, you can read the subtitle.

**Built.** Each building is its picture (three columns by two rows, as before), its name and cost beside the picture's
top row, and a blank row under them; the highlighted building shows its subtitle on that row.

### F386 — Start Battle in the list

> I realize now that I asked before to remove start battle from the building menu, but perhaps will stay there [...]
> Actually, don't do that. Don't worry about it. Let's try this iteration first.

**Open.** Left as it is (no Start Battle while a building is chosen, `s` still works) until he has played this pass.

### Unchanged

The glide back, the armed building's full card, placing, deleting and starting the battle: "all of that is working
well".
