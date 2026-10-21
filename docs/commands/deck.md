# deck · preset

Decks hold cards and study settings. Course material lives on topics.

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `deck.create` | New deck | writes, ai: propose | | 10c, M15, E1, O2 |
| `deck.rename` | Rename deck | writes, ai: propose | | 05 ⋯ |
| `deck.color.set` | Change deck colour | writes, ai: propose | | 05 ⋯, 10c |
| `deck.move` | Move deck | writes, ai: propose | | 05 ⋯ |
| `deck.delete` | Delete deck | writes, confirm, ai: never | | 05 ⋯ |
| `deck.purge` | Delete deck and its history | writes, no undo, confirm, long, ai: never | | 05 ⋯ |
| `deck.settings.update` | Deck study settings | writes, ai: propose | | 05, M07 |
| `deck.settings.reset` | Reset to defaults | writes, ai: propose | | 05 |
| `deck.preset.set` | Use preset | writes, ai: propose | | 05 |
| `preset.create` | New preset | writes, ai: propose | | 05 |
| `preset.rename` | Rename preset | writes, ai: propose | | 05 |
| `preset.update` | Edit preset | writes, ai: propose | | 05 |
| `preset.delete` | Delete preset | writes, confirm, ai: never | | 05 |

Deck colours come from the nine-colour deck palette in the design system.

Notes:
- Creating a deck to import into creates it empty; the interface then continues with `import.run` scoped to it. Building one with AI creates nothing: `ai.deck.draft` takes the name, parent and colour, and the AI proposes the deck with its cards, so discarding the proposal leaves nothing behind. `parentId: null` is a top-level deck, as leaving it out is (an edit to a proposed deck moves it there).
- `deck.move` refuses to move a deck inside itself. Two devices offline can still each move a deck under the other; once both sync, the loop reads as one tree on every device: of the decks in it, the one with the smallest id is a top-level deck and the others hang under it, until a move puts them elsewhere.
- A new subdeck inherits its parent's study settings, and its colour unless one is given; a top-level deck needs a colour.
- A deck is identified by its name within its parent (any case; names are kept in Unicode's composed form, NFC, so an accent typed either way is one name): creating one that exists returns it, and renaming or moving onto an existing name is refused. A deck can't move inside itself.
- A deck's own name never holds `::`: a name with `::` is a path, as in Anki. `deck.create` finds or makes each deck along it, from `parentId` or the top, and returns the last; the colour given (or the parent's) goes to each deck it makes. `deck.rename` with a path takes it from the top, as Anki's: the deck moves under the decks along it, found or made (a name without `::` renames it where it is). Empty names along a path are left out.
- Decks named with `::` from before a name could be a path stay as they are (no migration: no library held one when this changed, 2026-10-21); renaming one splits it.
- `deck.delete` also deletes its subdecks; their cards are deleted or moved to `targetDeckId` along with the deck's own, and a note whose last card goes is deleted with it. Deleted cards keep their review history: stats count it, and an import of the same cards brings them back with it. The topics their tags reached that nothing holds any more go too (`topic.md`). Undo brings the deck back.
- `deck.purge` deletes a deck for good, as Anki does: the deck and its subdecks, every card in them (deleted ones included), those cards' reviews and schedule changes, and the notes left without cards are removed in bulk, nothing kept; the topics left holding nothing are deleted; stats stop counting them, an import of the same deck starts fresh, and the space is freed. It can't be undone and empties the undo history (undoing an earlier change could otherwise bring some of it back). It's the one command that isn't repeatable: a repeat finds no deck.
- Study settings are overrides (daily limits, order, scheduler, retention, learning and relearning steps, maximum interval, FSRS parameters, Anki's SM-2 settings): a `null` field inherits. `deck.settings.update` can clear one override (back to inheriting); `deck.settings.reset` clears every override.
- A **preset** holds study settings several decks share (Anki's options groups); `deck.preset.set` chooses one (or none). A deck's setting resolves to its own override; else, with a preset, the preset's value, then the Review settings; else, when inheriting, its parent's resolved value; else the Review settings. Changing a preset recomputes the schedules of the decks using it whose scheduler it changes: limits, order, or a preset with the values a deck already had, recompute nothing. Deleting a preset makes its decks fall back as if they had none; undo gives it back (and so does creating a preset again under its id). A preset is identified by its name: creating one that exists with the same settings returns it (a retry, the same preset made on two devices); with other settings it's refused, never an edit. Made on two devices with other settings, it's one preset after sync (its id comes from its name), with the settings written last.
- Relearning steps default to the deck's last learning step. FSRS parameters come as 21 numbers (FSRS-6); 17 or 19 (older FSRS versions) are migrated. Changing any of them recomputes the deck's schedules from its reviews.
