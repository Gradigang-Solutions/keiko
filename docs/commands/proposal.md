# proposal

Changes the AI or MCP want to make to user data. They never call proposal commands: they call the regular commands (`note.create`, `topic.rename`, …), and for every `ai: propose` command the bus stores the call as a proposal item instead of running it. The commands below are how the **user** reviews and applies them. Proposals sync, so one made via MCP on one device can be reviewed on another. They don't depend on `settings.ai.enabled`.

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `proposal.item.accept` | Include change | writes, no undo, ai: never | | 09 |
| `proposal.item.reject` | Exclude change | writes, no undo, ai: never | | 09 |
| `proposal.item.update` | Edit proposed change | writes, no undo, ai: never | | 09 |
| `proposal.apply` | Apply changes | writes, ai: never | | 09, M12 |
| `proposal.discard` | Reject all | writes, no undo, ai: never | | 09 |

Notes:
- **How a proposal is made.** AI and MCP adapters call commands through `bus.call`. For an `ai: propose` command the bus validates the params, dry-runs the command as the user would (an invalid or failing change is refused right away), then writes the proposal row (a new one, or the item added to it) in that command's own run — same command id, actor `ai` or `mcp`. Changes from one AI turn can be grouped into one proposal. No command the AI or MCP may call applies at once: every one that writes is `ai: propose`.
- **Cards are checked before they're proposed** (architecture/ai.md §10): for `note.create` and `note.update` from AI or MCP, the bus reads the note in the dry run (earlier items included) and refuses the call with the reason when a cloze isn't closed, the note makes no card, an answer is over 15 words, the answer is formatted as a list (three Markdown or HTML list items or more), the question gives the answer (three words or more of it), or the note nearly repeats another one. Only a kind of problem the change brings refuses it: an edit to a note that already had that kind (a twin from an Anki import) goes through. The caller fixes the call; the user only sees cards that passed.
- **An MCP client groups its own changes.** It has no answers to group by: each proposing tool takes an optional proposal id, the one an earlier change's reply named, and the change joins that proposal (building on its items); without it, the change starts a new one. A proposal the user applied or rejected meanwhile refuses the call, and the client starts another. Its proposals carry the client's name (`source.client`, as it registered: "From Claude").
- Items are included by default; `proposal.item.reject` excludes one.
- Items build on each other: a new item is previewed on top of the proposal's earlier included items, in order. To propose a deck and cards in it, the AI chooses the deck's id when proposing `deck.create` and uses it in the `note.create` items. If a deck with that name already exists, `deck.create` returns it, and later items (in the preview and when applied) follow the id it returned.
- `proposal.apply` is `ai: never`: only a person applies a proposal. Applying an applied proposal or discarding a discarded one changes nothing. It runs every included item through `ctx.execute` as a single undo step. All or nothing: if an item fails, nothing is applied.
- After `proposal.item.update` the stored preview is cleared; interfaces render it again with `bus.preview`.
- A retried call that carries the same request id returns the item it proposed the first time, instead of proposing the change twice.
- **What a proposal changes** (`proposal.impact.get`): each item in the user's terms, read from its dry run (the rows it would write) against the library as it is: the cards it changes as they are now and as they'd be (those that lose the most first: the furthest due for a reset, the biggest move for a due date), the notes it retags with the tags gained and lost, a renamed thing's old and new name, a setting's old and new value with the cards it reschedules, and otherwise its rows counted. Cards the call names but leaves as they are (a reset of a card already new) are counted apart. The AI writes none of it.
- A proposed change's reply to the AI names its proposal and its item, so the AI can look the proposal up.
