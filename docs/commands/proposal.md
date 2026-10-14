# proposal

Changes the AI or MCP want to make to user data. They never call proposal commands: they call the regular commands (`note.create`, `topic.rename`, …), and for every **P** command the bus stores the call as a proposal item instead of running it. The commands below are how the **user** reviews and applies them. Proposals sync, so one made via MCP on one device can be reviewed on another. They don't depend on `settings.ai.enabled`.

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `proposal.item.accept` | Include change | S H | | 09 |
| `proposal.item.reject` | Exclude change | S H | | 09 |
| `proposal.item.update` | Edit proposed change | S H | | 09 |
| `proposal.apply` | Apply changes | S U H | | 09, M12 |
| `proposal.discard` | Reject all | S H | | 09 |

Notes:
- **How a proposal is made.** AI and MCP adapters call commands through `bus.call`. For a **P** command the bus validates the params, dry-runs the command as the user would (an invalid or failing change is refused right away), then records a `ProposalCreated` / `ProposalItemAdded` in that command's own run — same command id, actor `ai` or `mcp`. Changes from one AI turn can be grouped into one proposal. Other commands the AI may call (settings, for instance) run directly.
- **Cards are checked before they're proposed** (architecture/ai.md §10): for `note.create` and `note.update` from AI or MCP, the bus reads the note in the dry run (earlier items included) and refuses the call with the reason when a cloze isn't closed, the note makes no card, an answer is over 15 words, the answer is a list (Markdown or HTML list lines, or three items or more of one or two words separated by commas), the question gives the answer (three words or more of it), or the note nearly repeats another one. Only a kind of problem the change brings refuses it: an edit to a note that already had that kind (a twin from an Anki import) goes through. The caller fixes the call; the user only sees cards that passed.
- Items are included by default; `proposal.item.reject` excludes one.
- Items build on each other: a new item is previewed on top of the proposal's earlier included items, in order. To propose a deck and cards in it, the AI chooses the deck's id when proposing `deck.create` and uses it in the `note.create` items. If a deck with that name already exists, `deck.create` returns it, and later items (in the preview and when applied) follow the id it returned.
- `proposal.apply` is **H**: only a person applies a proposal. Applying an applied proposal or discarding a discarded one changes nothing. It runs every included item through `ctx.execute` as a single undo step; events carry `meta.proposalId`. All or nothing: if an item fails, nothing is applied.
- After `proposal.item.update` the stored preview is cleared; interfaces render it again with `bus.preview`.
- A retried call that carries the same request id returns the item it proposed the first time, instead of proposing the change twice.
