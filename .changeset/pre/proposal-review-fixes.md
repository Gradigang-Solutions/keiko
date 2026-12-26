---
'@keiko/commands': patch
'@keiko/web': patch
---

`noteType.update` stores its `edits` as given, so one left out stays out; `proposal.impact.get` gives a note's `fields` with the change each was last written in, counts the cards left, and folds only what the proposal makes; a batch past what a proposal holds stops early, long ones let other work run, and a deck the user left out isn't made again by its path
