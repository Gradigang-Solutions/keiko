---
'@keiko/core': patch
'@keiko/commands': patch
---

Daily limits hold a deck and its subdecks together (`dailyAllowance`), and new cards come in deck list order within a top-level deck; `deck.get` gives the inherited settings, the lowest parent limits and how many subdecks an edit reaches
