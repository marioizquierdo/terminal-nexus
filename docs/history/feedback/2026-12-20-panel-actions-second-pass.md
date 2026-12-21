# Feedback: the panel's actions, second pass (2026-12-20)

Mario played the panel's actions (pull request #122, round 6: "Excellent") and sent these, with three screenshots: the
Nexus box beside the hand at 80 × 24, an armed Barracks refused outside the build range, and a Warcraft II screen whose
buttons underline their hotkeys. Item numbers go on from [the first pass](2026-12-20-panel-actions.md).

### F406 — the default action

> On your own Nexus: right, this works better. I think we can make a general rule, that the default pre-selected action
> is always "build", unless the selected tile (building, unit, etc) has a defaultAction override. The nexus can override
> the default action with the nexus action.

**Built.** Enter on the map puts the panel's actions on Build, everywhere; the player's own Nexus names Nexus powers as
its default instead. No other tile names one yet.

### F407 — the Nexus panel: bigger, round by round, `>>`, undo

> The Nexus panel looks great. I would make it a bit longer, perhaps a square... This is going to be an important screen
> for the game, the players open on every round... The Nexus panel should show each round, and the power that was
> selected on that round. The current selection should say "Round 2 Power", so the UX explains through composition that
> this is the build selection. The cursor pointer here does not need to be "<", instead it could be ">>" that hints the
> selected power is going to be added to the nexus. And after selecting the right power, the screen show show the power
> added to the nexus, then the user can press "u" to undo, or enter again to close the panel. Selecting the nexus again
> later would go back to this same view with the new power added to the nexus and the ability to do "u" to undo and pick
> the other one (powers don't take effect until the battle round begins anyways). I want to do a full dedicated session
> later to design the nexus powers panel better, so don't worry too much about the details now. Right now we want to
> specify the UX to interact with this, in a way that is consistent with the rest of the game.

**Built.** The Nexus box is as tall as the map and wider. Under the art it lists each earlier round and the power kept in
it, and at its foot ROUND N POWER: the power the hand has highlighted, then once Enter keeps it, that power, "Added".
The pointer beside the hand is `>>`. After a pick the hand stays open and shows the power kept; Enter closes it, and
`u` (the panel's action Undo power) gives it back to pick again. Opening Nexus powers later shows the same view. Undo
power is refused while what the power gave is in use: a building it added still planned, or its credits spent.

### F408 — an armed building's Place, at the panel's foot

> After placing a building, currently the info panel shows the actions "[enter] Place" and "[esc] Cancel"... the [esc]
> Cancel option is not needed here... The "[enter] Place" action ... should be at the bottom of the panel, right on top
> of the main actions... the "Build" main action below should be greyed out (no need to show the current message that
> says "Place the barraks or cancel it first ..."...) ... pressing "b" should still work, it should just go back to the
> selection screen on the same (basically canceling the placement, but stay on the build panel).

**Built.** While a building is armed the panel's actions are Place over the main actions, Build grey. Esc cancels as
everywhere, with no row. `b` cancels the placement and opens the build menu on the same building.

### F409 — Build grey when nothing is left to build

> Currently we grey out the Build main action when the cursor is outside of buildable area. We don't need to do that...
> Instead, the action should be greyed out when there are no more buildings to place, when the user exhausted all the
> credits... Pressing b would still open the build panel, but with no available options. Doing "u" undo should return
> credits and re-enable the action again.

**Built.** Build is grey when no building in the menu is affordable and unlocked, and still opens the menu, every row
grey. Undoing a building gives its credits back and Build lights again.

### F410 — Nexus powers grey once picked

> The same for the Nexus powers: when the power have been selected, the option should be greyed out to indicate that
> there's no action. But the nexus panel can still be opened to inspect or undo.

**Built.**

### F411 — no digit hotkeys; the hotkey policy

> Let's avoid using [1], [2], [3] as hotkeys... Hotkeys only make sense when they do a reliable action that is always
> available at that time. For example "b", "n" or "s". We can also add context-specific hotkeys that could override the
> main actions... But let's not add any hotkey for those yet, let's just rely on key navigation for selection... Not
> every action needs a hotkey, only those that repeat constantly... We should update this on the spec for ui and ux
> design.

**Built.** The hand has no digits; Up, Down and Enter choose. The policy is in `ui-patterns.md`, "UX principles".

### F412 — the hotkey's look: underlined, or `[b]`

> The new design for "[B]uild" looks strange... using an underline character (like in Blizzard games in the screenshot).
> But this is not available in ASCII mode. This is something we could wrap on a object/component in code, so it renders
> different in ascii or ansi modes. In ansi, use underscored for all hotkeys. Let' use underscores for ansii and the
> previous hotkey prefix in ascii "[b] Build". This will be an easy experimental setting for me as well to try both by
> changing from ansii to ascii.

**Built.** One component draws every row's hotkey (`src/view/hotkey-label.ts`). With the Symbols setting on Unicode the
key's letter in the label is underlined (Build, its B); on ASCII the key stands before it, `[b] Build`. A label without
the letter keeps the bracket in both. Symbols is the switch: Settings, then Symbols.

### F413 — the quality pass and the patterns

> And I think this is really it. The UX is a lot more intuitive now! So with this we can prepare the PR. Please take one
> more quality pass: we have finally stablished the UX patterns that really work for this game. Write a summary of the
> ideas that we discovered, and plan to write them on the specs so the new patterns are more clear for upcoming
> sessions. Try to play some of it yourself, or call a subagent to playtest the UX, and let me know if you still have
> some ideas that we could implement now to make the interactions more intuitive and consistent

**Built.** The patterns are the "UX principles" section at the top of `docs/system-design/ui-patterns.md`.
