---
'@keiko/web': patch
---

`useMedia` looks up a card's files together, and one that fails is looked up again at a later render instead of leaving it and those after it pending
