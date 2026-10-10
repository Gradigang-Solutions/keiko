# deck

Decks hold cards and study settings. Course material lives on topics.

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `deck.create` | New deck | `{ name: string, color: DeckColor, parentId?: string, start?: 'empty' \| 'import' \| 'ai' }` | `{ deckId }` | S U P | | 10c, M15, E1, O2 |
| `deck.rename` | Rename deck | `{ deckId, name: string }` | — | S U P | | 05 ⋯ |
| `deck.color.set` | Change deck colour | `{ deckId, color: DeckColor }` | — | S U P | | 05 ⋯, 10c |
| `deck.move` | Move deck | `{ deckId, parentId: string \| null }` | — | S U P | | 05 ⋯ |
| `deck.delete` | Delete deck | `{ deckId, cards: 'delete' \| 'moveTo', targetDeckId? }` | — | S U D | | 05 ⋯ |
| `deck.settings.update` | Deck study settings | `{ deckId, newPerDay?: number, maxReviewsPerDay?: number, scheduler?: 'fsrs' \| 'sm2', desiredRetention?: number, order?: 'reviewsFirst' \| 'newFirst' \| 'mixed', inheritFromParent?: boolean }` | — | S U P | | 05, M07 |
| `deck.settings.reset` | Reset to defaults | `{ deckId }` | — | S U | | 05 |

`DeckColor` = one of 9 palette keys: `terracotta`, `amber`, `green`, `teal`, `blue`, `violet`, `purple`, `rose`, `grey`.

Notes:
- `deck.create` with `start: 'import'` or `'ai'` creates the deck, then the UI continues with `import.run` or `ai.deck.draft` scoped to it.
- A new subdeck inherits its parent's colour and study settings by default.
- Deck names are unique among siblings (case-insensitive). A deck can't move inside itself.
- `deck.delete` also deletes its subdecks; their cards are deleted or moved to `targetDeckId` along with the deck's own.
- Study settings are overrides: a `null` field inherits from the parent deck (when `inheritFromParent`) or from the Review settings. `deck.settings.reset` clears every override.
