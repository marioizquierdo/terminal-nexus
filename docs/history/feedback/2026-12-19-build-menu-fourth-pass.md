# The build menu, fourth pass: resources over the list, a quieter refusal, Enter always answers, 2026-12-19

_Mario, playing the third pass: "this is looking much better. I think we're slowly getting there."_

### F387 — the glide and the flash

> The flash lasts 140 milliseconds. Yes? That feels very good. [...] I feel at first a little confused, like why is
> going up? Because normally I try to build in the middle and it's going to the first option on top. But I think
> that's just good. [...] I can get used to this. It works well.

**Settled.** `buildFlashMs` 140 and `buildGlideListMs` 220 stay.

### F388 — units and credits over the list

> The only thing I'm missing is the units and amount of credits or resources. Should definitely be on top of the
> building area instead of being over there. So I think during the building instead of saying select building, on the
> title, I don't think we need the title in there. [...] in this game adding more buildings means there's going to be
> more units as well. So it's important to know all of the resources right there closer to the building area.

**Built.** While the build menu holds the keyboard, its first row is `units 24/28` at the left and the credits at the
right, in place of "Select Building"; they leave the top bar meanwhile.

### F389 — too far from base, and nothing on the enemy's ground

> When going away from the base [...] it says can't build away from base. I think we can make it even shorter. We can
> just say too far from base. And if the cursor is on the enemy build area, we should just not say anything. [...]
> When showing the text that says too far from base, pressing enter again should remove it.

**Built.** `Too far from base.`; Enter again takes it away, and once more brings it back. On the enemy's build range
(worked out from its buildings as the player's own is) Enter says nothing.

### F390 — Enter blinks the cursor

> We can show the feedback in the cursor by letting the cursor also respond to the click. Going by disappearing for a
> second and coming back. And that, by the way, should always be the case when pressing enter on the cursor. [...]
> I'm also trying to press enter when I'm in the units, and nothing happens. That's good. I think it should, again,
> give a little feedback.

**Built.** The cursor is out while Enter is down and back as it is let go; a terminal that reports no key release
shows it out for a button's flash (140 ms). Everywhere Enter is pressed on the map.

### F391 — `b` is always Build; the Turret's target is one `t` toggle

> B should always be built and it doesn't even make sense to call B for units first. [...] the rule is to try to use
> the left of the keyboard only [...] instead of that, we can implement a toggle which is with a T of target, and then
> we just toggle target nearest or units by pressing T. [...] that's not the focus of this iteration, but that would be
> a nice thing to try.

**Built.** `b` is Build on every tile. A set of modes is one row, its set's name and the mode in force — `[t] Target
Nearest first` — and `t` steps it to the next. Upgrades keep `c`, `v`, `f`. One set per building for now: `g`, the
next free left-hand letter, is Back to base.

## The fifth pass, 2026-12-20

### F392 — the cursor beside the building just placed

> After building, the cursor should move to the closest open area around, at least to the best possibility. So if as a
> player I press enter, then that will send me to the build menu again. Otherwise, if I place a building like the
> barracks and then press enter to build again, but I am on top of the barracks, so that sends me to the options that
> say hold production.

**Built.** After a placement the cursor goes to the nearest open ground where another of the same building would fit
(its price aside), else the nearest open ground in the base. Enter, Enter, Enter places one after another.

### F393 — "Can't build here."

> The far away from home message. Could be simply can't build here. [...] No need to explain more.

**Built.** `Can't build here.`

### F394 — clean up before merge

> Before we clean this up, is there anything that you see on your side that could be cleaned up? [...] check if there
> are too many intermediate artifacts [...] We don't need to have experiment flags either.

**Built.** The pull request's diff against `main` was read for what earlier passes left: comments still describing the
choosing ghost, "Select Building" and `[enter] Build` were brought up to date. It adds no Experiment: the glide and
flash lengths are tuned values. The fourteen older Experiments are untouched here.
