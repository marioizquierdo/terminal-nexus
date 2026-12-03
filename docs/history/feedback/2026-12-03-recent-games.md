# The recent games, 2026-12-03

_Mario's words after a playtest on `main`, when the game had left no record of it to look at. F343 to F349 are left for
the army groups round's notes from the same evening, which another session logs in
[the rally point log](2026-11-25-rally-point.md)._

### F350 — a record of every game, kept on its own

> I though that everytime I play terminal-nexus there is a game log saved somewhere. It would be useful to
> automatically save the last 10 games (rotating when adding more), so that can be accessed as a replay if the game
> finished, or auto-save if the game crashes, but more importantly, always have a record of when I playtest, so the
> coding agent can access it easily

Asked as three questions first, his answers: **a save per round** (one folder a game, each round's save as its Build
Phase opened, with the keys pressed and the Activity Logs, as a note has them), over the latest save only or the full
replay format; **Load game lists them** (pick a game and a round), over files only or a Replays screen; **built in this
session, its own pull request**, beside army groups.

**Built.** Every Skirmish played in a terminal is recorded in `~/.terminal-nexus/recent/`, a folder a game
(`20261203-020240-crossing-vasse-v-dob/`) and a note a round (`round-05.note.json`), written as its Build Phase opens,
as its battle begins, at its result and on quit; the newest ten games are kept. `--note` on a round's file replays it,
battle included. Load game lists the five newest first (`recent 12-03 02:02  round 5  Edda Vasse v Dob Hunter`), and a
Round row steps back to any round the game reached. Found on the way: under the default straight next round, a
battle went on before its result was noted, so `pulse.end` was missing from the Activity Logs; it is noted as the round
moves on now.
