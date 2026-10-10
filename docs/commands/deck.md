# deck

Decks hold cards and study settings. Course material lives on topics.

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `deck.create` | New deck | S U P | | 10c, M15, E1, O2 |
| `deck.rename` | Rename deck | S U P | | 05 ⋯ |
| `deck.color.set` | Change deck colour | S U P | | 05 ⋯, 10c |
| `deck.move` | Move deck | S U P | | 05 ⋯ |
| `deck.delete` | Delete deck | S U D | | 05 ⋯ |
| `deck.settings.update` | Deck study settings | S U P | | 05, M07 |
| `deck.settings.reset` | Reset to defaults | S U P | | 05 |

Deck colours come from the nine-colour deck palette in the design system.

Notes:
- Creating a deck to import into or to draft with AI creates it empty; the interface then continues with `import.run` or `ai.deck.draft` scoped to it.
- A new subdeck inherits its parent's study settings, and its colour unless one is given; a top-level deck needs a colour.
- Deck names are unique among siblings (case-insensitive). A deck can't move inside itself.
- `deck.delete` also deletes its subdecks; their cards are deleted or moved to `targetDeckId` along with the deck's own.
- Study settings are overrides: a `null` field inherits from the parent deck (when `inheritFromParent`) or from the Review settings. `deck.settings.update` can clear one override (back to inheriting); `deck.settings.reset` clears every override.
