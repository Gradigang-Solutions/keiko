# proposal

Changes the AI or MCP want to make to user data. They never call proposal commands: they call the regular commands (`card.create`, `topic.rename`, …), and for every **P** command the bus stores the call as a proposal item instead of running it. The commands below are how the **user** reviews and applies them. Proposals sync, so one made via MCP on one device can be reviewed on another. They don't depend on `settings.ai.enabled`.

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `proposal.item.accept` | Include change | `{ proposalId, itemId }` | — | S | | 09 |
| `proposal.item.reject` | Exclude change | `{ proposalId, itemId }` | — | S | | 09 |
| `proposal.item.update` | Edit proposed change | `{ proposalId, itemId, patch: Record<string, unknown> }` | — | S | | 09 |
| `proposal.apply` | Apply changes | `{ proposalId }` | `{ applied: number, results: CommandResult[] }` | S U H | | 09, M12 |
| `proposal.discard` | Reject all | `{ proposalId }` | — | S | | 09 |

Notes:
- **How a proposal is made.** AI and MCP adapters call `bus.call(actor, commandId, params, { proposalId?, chatId? })`. For a **P** command the bus validates the params, dry-runs the command as the user would (an invalid or failing change is refused right away), then records a `ProposalCreated` / `ProposalItemAdded` in that command's own run — same command id, actor `ai` or `mcp`. Pass `proposalId` to group the changes of one AI turn. Other commands the AI may call (settings, for instance) run directly.
- Items are included by default; `proposal.item.reject` excludes one.
- `proposal.apply` is **H**: only a person applies a proposal. It runs every included item through `ctx.execute` as a single undo step; events carry `meta.proposalId`. All or nothing: if an item fails, nothing is applied.
- After `proposal.item.update` the stored preview is cleared; interfaces render it again with `bus.preview`.
