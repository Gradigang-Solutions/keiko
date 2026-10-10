# card

Card content is Markdown (with KaTeX and HTML) in plain fields. Every card has one deck and any number of tags (topics). Typing a tag that doesn't exist creates the topic on save.

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `card.create` | New card | S U P | ⌘↵ (in form) | 10a, 04b, M13 |
| `card.update` | Edit card | S U P | ⌘S (in editor) | 06, 02, M09 |
| `card.tags.update` | Retag cards | S U P | | 06 bulk, 06 editor, 10a |
| `card.move` | Move cards to deck | S U P | | 06 bulk |
| `card.delete` | Delete cards | S U D | ⌫ (Browse) | 06 bulk |
| `card.suspend` | Suspend cards | S U P | | 06 bulk, 02 ⋯ |
| `card.unsuspend` | Unsuspend cards | S U P | | 06 |
| `card.bury` | Bury until tomorrow | S U P | | 02 ⋯ |
| `card.flag` | Flag cards | S U P | | 02, 06 |
| `card.deck.set` | Change card deck | S U P | | 06 editor, M09 |

Notes:
- `card.delete` keeps review history in a tombstone so stats stay correct and sync can propagate the delete.
- `card.create` with type `basicReverse` returns two card ids; `cloze` returns one per cloze number.
- AI rewrites that keep history use `card.update`; AI splits use `card.create` + `card.suspend` on the original (see `proposal.apply`).
- Cards made from the same source (the two sides of `basicReverse`, every cloze number) share a `noteId`. `card.update` edits the content of every card of the note, and adds or removes cards when the type or the cloze numbers change. Tags, deck, flag and suspension stay per card.
- Tags are normalized topic paths (`Biology :: Krebs Cycle` → `biology::krebs-cycle`). New tags create their topic and its missing ancestors, in the same undo step.
- `card.bury` hides cards until the next study day starts (`settings.general.dayStart`, in the device's time zone).
- A card made from a document highlight ("Make card" in the document viewer) is linked to it, which shows the "card made" marker.
- A card's schedule counts the reviews made after it was created. A card made again (a reverse side removed and added back, a note recreated) starts new; a deleted card that's restored (undo, or keeping a change during sync) gets its history back.
