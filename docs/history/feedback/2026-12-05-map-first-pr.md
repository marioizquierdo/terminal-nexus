# The map-first pull request, 2026-12-05

_Mario's notes on the map-first pull request (the Build Phase played from the map), after playing it: "great job!
That was a good cleanup. Some notes to address before completing the PR"._

### F351 — Enter on a tile opens a popup, never moves the cursor

> The "g" go back to base as default option is not great. I tend to press enter to inspect an area. When pressing
> enter on a tile, I want to see the modal opening. If I am far from build area, the option should be "go to base"
> and "go to enemy nexus", etc. We can add more options in there, but pressing enter should open the modal, not move
> back.

**Built.** Enter on any tile but open ground in the base, the player's buildings and the Nexus opens the **tile
popup** beside the cursor, titled with the card's title: `[g] Back to base`, `[e] Enemy Nexus`, then Start Battle and
Close. `e` goes onto the enemy's Nexus from the map too. The card there offers `[enter] Go to...` first. A building of
the player's with no action this round opens its popup too (Start Battle, Close) instead of saying there is nothing to
do.

### F352 — Back closes a popup at once

> When the modal is opened, pressing "esc" (or "x" or "back") should close immediately (it's a hotkey, not a move to
> the option).

**Built.** Where the terminal reports key releases, every button waited for its key to come up, and Esc, `x` and
Backspace first drew `[x] Close` pressed. Back by its key now acts on the way down; its release does nothing. A click
on Close still acts on the mouse button's release.

### F353 — the arrows opened the game menu

> I triggered a bug where if I press the arrow keys, the main menu is opened, so I can not move anymore.

**Built.** An arrow is three bytes, the first of them the Esc byte. When a read ended after that byte, the game waited
50 ms for the rest. A busy frame could keep it from reading the rest in time, though the bytes had come at once: the
timer fired first, so the arrow was read as Esc, which on the map opens the game menu. The rest of a sequence is now
read before the timeout counts, whatever the clock says, and the Esc timer waits for the loop's pending reads.

### F354 — Up from the top comes round to Close

> Pressing "up" from the top option on the modal should go to the bottom (cycle), so it is easy to always find the
> "close" option.

**Built.** In a list of choices (the context popups, the Nexus Pulse, the game menu) a tap past either end comes
round. A held key still runs to the end and stays there, as he asked earlier ("if I keep down pressed, it should
quickly move to the bottom and stay there"); a page that scrolls (Settings, the export, the Controls page, the Activity
logs) still stops.

### F355 — the pressed look for keys

> The key-pressed state is missing. Perhaps this is a limitation of coding on the terminal? What I meant with that
> state is that it would be more useful to define a key-down state as a pressed-down state on the button, but the
> action actually happens on key-up. This would prevent multiple keys when the key-press is slow. Is this possible or
> am I trying to implement web-browser-type behavior on the teminal?

**Open, a question of terminals.** It is built: where the terminal reports releases (the kitty keyboard protocol:
kitty, Ghostty, WezTerm, foot, Alacritty; the *Key releases* Experiment, on `auto`), a key draws its button pressed
while it is down and acts on its release, and a held key's repeats are one press. A terminal that does not report
releases (macOS Terminal; iTerm2 unmeasured) sends only presses: there the action happens on the press and the pressed
look is a 140 ms flash, which a popup closing at once hides. The scripted playtest now draws a held key's pressed look
(`2/press`), so a picture can show it. To learn: which terminal he plays in.

### F356 — fast forward when nothing is left to happen

> When units are iddle because the rally point is reached and they have nothing to do, I think on the previous version
> the battle time accelerated to finish the round. What happened to that?

**Open, not reproduced.** Fast forward is still there and still plays: a Battle Round with no hit left and the units
close to where they end plays at eight times speed, labelled "Fast forward - the battle has settled". Rounds 1 and 2 on
the Crossing do it in the scripted playtest. A round does not settle while an enemy wave is still on its way or any
side still hits something (a turret firing at a raid), and any key or click returns it to normal speed. To learn: a
note (`!`) taken in a round where it should have sped up.
