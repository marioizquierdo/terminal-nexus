# Clearing the Experiments out, 2026-12-20

_Mario's words on the pull request that settled the Experiments, after it first kept four for him to feel, then
settled them all at their defaults. The feedback of 2026-12-19 (F394, "We don't need to have experiment flags either")
started it; that log is on the build menu's branch._

### F395 — the build range is 8 tiles, and not a setting

> I will soon have a dedicated session about build range, because I am thinking that it may be better to have a larger
> area on your side of the map, I'll do this when working on workers and resources, at the moment where we are closer
> to a playable preview version of the gameplay. For now, I would prefer to use 8 tiles instead of 6. But also remove
> the experiment, I no longer want to have the ability to change this value in the settings.

**Built.** Every building that projects a build range projects 8 tiles, its own `constructionRadius` in its army; no
setting stands in for it. On the Pocket, the smallest map, 8 tiles from each Nexus reach the middle, so both sides can
build next to each other's base (measured in the pull request). The larger area on your side of the map waits for its
own session, with workers and resources.

### F396 — the code as lean as the design

> I prefer the code to be as clean and lean as possible, matching the abstractions from the glossary, spec and actual
> gameplay. It's easier for us to change the code when we design a new abstraction, than keeping the settings alive.

**Built.** A settled Experiment leaves only its chosen branch; a settled number goes where its rule lives. The manual's
feedback loop, ui-patterns and the glossary say so.

### F397 — Experiments are for playable scenarios, then settled

> The 'settings system' is the valuable part, so when a session prepares a playable scenario for me, it can add
> adjustable settings for faster iteration. After that, the agent should ask me to settle a decision and cleanup, or
> otherwise we come back once in a while like we are doing right now to cleanup later.

**Built.** The manual's feedback loop: an Experiment is scaffolding for a playtest; each one a session adds is also an
ask to settle it, and a cleanup round now and then settles what is left at its defaults. The feedback-round skill checks
it.
