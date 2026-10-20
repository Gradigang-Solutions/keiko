# card

A card is one question its note asks (see [note.md](note.md)): it has its deck, its schedule (the replay of its reviews), a flag and its suspension. Its content and topics are its note's.

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `card.move` | Move cards to deck | writes, ai: propose | | 06 bulk |
| `card.delete` | Delete cards | writes, confirm, ai: never | ⌫ (Browse) | 06 bulk |
| `card.suspend` | Suspend cards | writes, ai: propose | | 06 bulk, 02 ⋯ |
| `card.unsuspend` | Unsuspend cards | writes, ai: propose | | 06 |
| `card.bury` | Bury until tomorrow | writes, ai: propose | | 02 ⋯ |
| `card.flag` | Flag cards | writes, ai: propose | | 02, 06 |
| `card.deck.set` | Change card deck | writes, ai: propose | | 06 editor, M09 |
| `card.forget` | Reset cards to new | writes, ai: propose | | 06 bulk |
| `card.dueDate.set` | Set due date | writes, ai: propose | | 06 bulk |
| `card.reposition` | Reposition new cards | writes, ai: propose | | 06 bulk |

Notes:
- **Cards by id or by search.** `card.move`, `card.suspend`, `card.unsuspend`, `card.bury`, `card.flag`, `card.forget`, `card.dueDate.set` and `card.reposition` name their cards, or take a search query instead (Browse's syntax, as `card.search` reads it) and act on the cards it finds. Proposed by the AI or an MCP client, the query is resolved when the change is proposed, on the library as the proposal's earlier changes leave it, and the proposal keeps the cards it found: the user accepts exactly those, and a card that matches later isn't in it. The reply says how many it found; a query that finds none is refused, and one that would make the proposal pass 24 MB (about 37,000 cards: each goes into the proposal with its change, and the proposal syncs whole) asks for a narrower one or a split.
- **The first N of a search.** With `query`, `first: { count, sort }` takes only the first `count` cards it finds, in `sort`'s order (position by default: the new-card order, an import's order); `note.tags.update` counts notes, each at its first card's place. Resolved when proposed, as the query is. Positions run over the whole library, so a deck's first 2,000 is `first: { count: 2000 }`, not `prop:pos<=2000`.
- **Reading by note.** `card.search` with `notes` gives each note's first card in the order, its total counting notes; `card.count` with `notes` counts notes; `deck.get` gives its `notes`.
- `card.reposition` puts new cards at the front of the new-card queue (as Anki's Reposition at the start), so they're studied next within each deck's daily limit, in the order its sort keys give: a search order, a note field (`field:Level`; numbers inside compare by value, so L2 comes before L10; cards without the field come last either way; an explicit order of values, for values that don't sort by themselves), or a shuffle; each key breaks the ties of the one before, then the cards' place in the queue now, so a note's cards and an import's same-position cards stay together. Without keys, named cards keep the order listed and found ones their current order. Cards already studied keep their place, and are counted apart. Each call puts its cards before those of every earlier one, in one run (a proposal's items) as across runs: a whole order belongs in one call's sort. Cards already first, in that order, are left as they are. A deck's limits count its own cards only, so cards put first in one deck never take another deck's new cards.
- `card.delete` keeps review history in a tombstone so stats stay correct and sync can propagate the delete. Deleting a note's last card deletes the note.
- `card.flag` sets one of seven colours (red, orange, green, blue, pink, turquoise, purple), as in Anki, or clears it.
- `card.bury` hides cards until the next study day starts (`settings.general.dayStart`, in the device's time zone).
- A card's schedule counts the reviews made after it was created. A card made again (a template removed and added back, a cloze number removed and added back) starts new; a deleted card that's restored (undo, or keeping a change during sync) gets its history back.
- `card.forget` makes studied cards new again, back at their place among the new cards. Their reviews stay in history and stats but no longer count for the schedule; review and lapse counts start over. A card that's new on this device is left alone (nothing to reset, nothing for other devices to count); one this device has seen studied gets the change, which holds after sync even if another device reviewed it meanwhile.
- `card.dueDate.set` makes cards review cards due on a chosen study day, today or later, as Anki's Set due date: new and learning cards too. A proposal accepted, or a call retried, on a later day still lands on the chosen day; a retry is the same change when it asks for the same day and interval, though the time zone or day start moved since. A review card keeps its interval and memory state unless an interval is chosen (Anki's `!`); a new, learning or relearning card without a day-long interval takes the days until then (at least one), and a new card gets a memory state for it (SM-2: the starting ease; FSRS: as Anki derives one from an SM-2 card). The next answer still counts the days since the last review.
- Both are schedule changes replayed with the card's reviews in order, so they sync like reviews and recompute when settings change (data.md §2). Like grades, they are facts: every card named gets one, whatever this device sees of its schedule, so a change still holds after sync when another device reviewed the card meanwhile; one made on a card deleted elsewhere still applies, and they never conflict. A retry is safe when the caller names the change.
