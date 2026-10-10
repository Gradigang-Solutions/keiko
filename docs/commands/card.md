# card

Card content is Markdown (with KaTeX and HTML) in plain fields. Every card has one deck and any number of tags (topics). Typing a tag that doesn't exist creates the topic on save.

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `card.create` | New card | `{ deckId, type: 'basic' \| 'basicReverse' \| 'cloze', front: string, back: string, tags: string[], source?: { highlightId } }` | `{ cardIds: string[], createdTopicIds: string[] }` | S U P | ⌘↵ (in form) | 10a, 04b, M13 |
| `card.update` | Edit card | `{ cardId, front?: string, back?: string, type? }` | — | S U P | ⌘S (in editor) | 06, 02, M09 |
| `card.tags.update` | Retag cards | `{ cardIds: string[], add?: string[], remove?: string[], set?: string[] }` | `{ createdTopicIds: string[] }` | S U P | | 06 bulk, 06 editor, 10a |
| `card.move` | Move cards to deck | `{ cardIds: string[], deckId }` | — | S U P | | 06 bulk |
| `card.delete` | Delete cards | `{ cardIds: string[] }` | — | S U D | ⌫ (Browse) | 06 bulk |
| `card.suspend` | Suspend cards | `{ cardIds: string[] }` | — | S U P | | 06 bulk, 02 ⋯ |
| `card.unsuspend` | Unsuspend cards | `{ cardIds: string[] }` | — | S U P | | 06 |
| `card.bury` | Bury until tomorrow | `{ cardIds: string[] }` | — | S U | | 02 ⋯ |
| `card.flag` | Flag cards | `{ cardIds: string[], flagged: boolean }` | — | S U | | 02, 06 |
| `card.deck.set` | Change card deck | `{ cardId, deckId }` | — | S U P | | 06 editor, M09 |

Notes:
- `card.delete` keeps review history in a tombstone so stats stay correct and sync can propagate the delete.
- `card.create` with type `basicReverse` returns two card ids; `cloze` returns one per cloze number.
- AI rewrites that keep history use `card.update`; AI splits use `card.create` + `card.suspend` on the original (see `proposal.apply`).
- Cards made from the same source (the two sides of `basicReverse`, every cloze number) share a `noteId`. `card.update` edits the content of every card of the note, and adds or removes cards when the type or the cloze numbers change. Tags, deck, flag and suspension stay per card.
- Tags are normalized topic paths (`Biology :: Krebs Cycle` → `biology::krebs-cycle`). New tags create their topic and its missing ancestors, in the same undo step.
- `card.bury` hides cards until the next study day starts (`settings.general.dayStart`, in the device's time zone).
- `card.create` with `source.highlightId` ("Make card" in the document viewer) links the new cards to the highlight, which shows the "card made" marker.
