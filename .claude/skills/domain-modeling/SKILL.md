---
name: domain-modeling
description: Settle a word in the project's language and write it into GLOSSARY.md. Use when a feature needs a name the glossary lacks, when a word is doing two jobs or clashes with an _Avoid_ word, when Mario's words or the code's disagree with the glossary, and when asked to trim or review the glossary.
---

# Domain modeling: one word, one thing

[`GLOSSARY.md`](../../../GLOSSARY.md) is the project's language and sits in every agent's context. This skill changes
it. Reading it needs no skill.

## 1. Name the clash

Done when you can say, in one sentence each, the thing that needs a word and every word now used for it.

Look up the thing in the glossary by what it *is*, not by the word you first thought of: it may already have a name.
Then `grep -rn` the candidate words through `docs/`, `src/` and `tests/`. When the code does something other than
what the words say (it cancels the whole group where the doc says one unit), quote the code back: the clash is part
of the question.

## 2. Grill it

Done when the word survives two concrete scenarios from the battlefield or the screen, including one edge case
("does a Nexus count?", "is a flyer in it?", "what is it between rounds?").

Test each candidate against those scenarios. A word that fits two different things in them is two words: split it,
and name both. Prefer a word a strategy player already knows over a coined one.

Ask Mario when the word is his: anything a player reads, a design idea, or a rename of a word he chose. Ask one
multiple-choice question per fork (`AskUserQuestion`), your recommendation first, each option with the scenario it
settles. Keep asking, one round at a time, until every fork is settled. A name only the code reads (a helper, a
field) is yours to choose: say which you chose.

## 3. Write it down now

Done when the entry is in `GLOSSARY.md` before you write the code or doc that uses it.

- The entry: the word in **bold**, then one or two sentences on what the thing *is*, then `_Avoid_:` with the words it
  replaces. How it is built goes on its module's page.
- A word that keeps two jobs goes in "Words that do two jobs". A word retired for good also goes in
  `scripts/check-repository.sh`'s retired terms.
- Where the code keeps an older name, the entry says so ("the code still says `plan`").
- Every document and comment your pull request touches uses the settled word, and drops any definition the glossary
  now holds (a link to the glossary is enough).

## 4. Keep it short

Done when the glossary is no longer than before, or every added line is a word met in more than one place.

Each entry you touch: cut it to two sentences, move module detail to the module's page, and remove entries whose
thing is gone or that only one module uses. Run `./scripts/check-repository.sh`.
