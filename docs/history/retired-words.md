# Words we stopped using

_History: the words retired before the glossary moved to [`GLOSSARY.md`](../../GLOSSARY.md) on 2026-12-04, with what replaced each. The validator rejects the ones it can match (`scripts/check-repository.sh`, retired terminology). A line that quotes one on purpose ends with `<!-- stale-ok -->`._

| Old word | Say instead | Why |
| --- | --- | --- |
| duel, `src/duel/`, `duels.md`, the `duel` command | battle, `src/battle/`, `battles.md`, the `skirmish` command | One word for the battle a Skirmish plays. The measurement keeps *duels* as the name of its part that plays scripted battles over seeds (`measure run --parts duels`) | <!-- stale-ok -->
| `reader` (the script) | `reactive` | It reacts to the battle reading; *reader* sounded like the reading itself |
| front (as a battle reading) | advance | How far each army moved toward the enemy Nexus; the kept front is the regroup's ground |
| turn, `--turn` | round (a player's), tick (the engine's), `--from-tick` | Both slots answer at once; there are no turns | <!-- stale-ok -->
| plan (as the name of a round's answer in a format, a command or a design page) | build actions | The owner's word for what a slot hands in; the code and a few screen lines still say `plan` |
| `--battle`, `--battles`, `--play-until-win`, `--wait`, `--ready` | `--play-to next`, a round, `end` | Either slot hands its build actions in alone, in any order |
| testing save, `skirmish-testing/` | sandbox, `sandboxes/` | It is a scene set by hand, not a saved game | <!-- stale-ok -->
| Nexus draft | Nexus Pulse | The moment is the Pulse; *draft* is choosing from the hand |
| Pulse, Battle step (for a round's battle on screen) | Battle Round | The player's word; the Pulse is the engine's |
| wave (for a round's battle) | Battle Round | A wave is what one building makes |
| Recall | regroup | Survivors form up at the front; nobody walks home |
| campaign, run, Challenge, Challenge runs | Story, Skirmish | One Commander's missions in order; a battle is too long for a run of many |
| unlock (for what a Nexus power does) | adds | *Unlock* is the tech tree's word alone |
| construct menu | build menu | One name for the list of buildings |
| Nexus Proxy | Nexus | One name for the replica on the battlefield |
| Veil, planning phase | Build Phase | The original specification's words | <!-- stale-ok -->
| Grid, Grid Nexus, Grid pane | battlefield (or map), Nexus, the map | Plain strategy-game words; the ground needs no name of its own | <!-- stale-ok -->
| board (what a sandbox sets up) | battlefield | One word for the ground, whoever set it up |
| canon | the design documents | The design is the current shelf, edited in place | <!-- stale-ok -->
| gate, gate report, `GATED` | milestone step, the pull request, `PLANNED` | Milestones and steps replaced gates | <!-- stale-ok -->
| `specs/`, `evidence/` | `docs/game-design/`, `docs/system-design/`; screenshots on the pull request | The folders were dissolved | <!-- stale-ok -->
| `grid` (the command), `bin/grid.ts`, the engine tool, `grid-engine.md` | the `skirmish` command, `architecture.md` | A sandbox is a save the `skirmish` command plays and draws; one command for one game | <!-- stale-ok -->
| engine, `src/engine/pulse/`, `src/engine/state/`, `src/engine/geometry/` | battle engine, `src/engine/` | Named for what it does: plays a Battle Round from a state | <!-- stale-ok -->
| trial, trial file, variant | `skirmish --seeds`, or a copy of the sandbox changed for the question | One way to play a battlefield, not a second tool | <!-- stale-ok -->
| `sandboxes.md` | `skirmish-saves.md` (a battlefield set up by hand), `testing.md` | A sandbox is a save; testing is one page | <!-- stale-ok -->
| `--capability`, `CapabilityMode` | `--colors`, `ColorDepth` | One name for the colour depth everywhere |
| `--tile-width` | nothing | A tile is one column at every size |
