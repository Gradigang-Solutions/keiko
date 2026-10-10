# ai

AI commands generate explanations, analyses and **proposals**. A proposal is a stored list of domain commands (`card.update`, `card.create`, `topic.create`, …) shown for review; applying it runs them through the bus. Proposals sync, so a proposal made via MCP on one device can be reviewed on another.

All `ai.*` commands require `settings.ai.enabled` (via `isEnabled`).

## Explanations (Review, documents)

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ai.card.explain` | Explain with AI | `{ cardId, depth?: 'brief' \| 'standard' \| 'deep' }` | `{ explanationId, sources: MaterialRef[] }` | L A | E | 02 |
| `ai.explanation.followUp` | Ask a follow-up | `{ explanationId, text: string, preset?: 'simpler' \| 'analogy' }` | `{ messageId }` | L A | | 02 |
| `ai.selection.explain` | Explain selection | `{ materialId, page: number, text: string }` | `{ explanationId }` | L A | | 04b |
| `ai.card.propose` | Propose a card | `{ explanationId }` | `{ proposalId }` | S A | | 02 |

## Chats

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ai.chat.new` | New chat | `{ prompt?: string, context?: ContextItem[] }` | `{ chatId }` | S | | 09, E4, 11 (⌘↵) |
| `ai.chat.send` | Send message | `{ chatId, text: string }` | `{ messageId }` | S A | ⌘↵ | 09 |
| `ai.chat.stop` | Stop generating | `{ chatId }` | — | L | Esc | 09 |
| `ai.chat.rename` | Rename chat | `{ chatId, title: string }` | — | S U | | 09 |
| `ai.chat.delete` | Delete chat | `{ chatId }` | — | S D | | 09 |
| `ai.context.add` | Add context | `{ chatId, item: ContextItem }` | — | S | | 09 (+ Context), 06 bulk |
| `ai.context.remove` | Remove context | `{ chatId, itemId }` | — | S | | 09 |

`ContextItem` = `{ kind: 'card', ids: string[] } | { kind: 'deck', id } | { kind: 'topic', id } | { kind: 'file', blobId, name } | { kind: 'session', sessionId }`.

## Generators (return proposals)

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ai.card.edit` | Edit with AI | `{ cardIds: string[], instruction?: string }` | `{ chatId }` | S A | | 06 bulk, M08 |
| `ai.card.draftFromHighlights` | Draft cards from highlights | `{ materialId, highlightIds?: string[] }` | `{ proposalId }` | S A | | 04b |
| `ai.deck.draft` | Build a deck with AI | `{ source: { blobId } \| { subject: string }, parentDeckId?: string, focusOnWeakAreas?: boolean }` | `{ proposalId }` | S A | | 09b, 10c, E1, O2 |
| `ai.topic.material.draft` | Draft material with AI | `{ topicId }` | `{ proposalId }` | S A | | 03 |
| `ai.topic.analyze` | Ask AI why | `{ topicId }` | `{ chatId }` | S A | | 04 weak spots |
| `ai.session.analyze` | Analyze session | `{ sessionId: string \| 'latest' }` | `{ chatId }` | S A | | 02e, E4, M02e |
| `ai.stats.explain` | Explain a trend | `{ metric: 'retention' \| 'reviews' \| 'lapses', range }` | `{ chatId }` | S A | | 07 |
| `ai.tags.cleanup` | Clean up my tags | — | `{ proposalId }` | S A | | E4 |

## Proposals

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ai.proposal.item.accept` | Include change | `{ proposalId, itemId }` | — | S | | 09 |
| `ai.proposal.item.reject` | Exclude change | `{ proposalId, itemId }` | — | S | | 09 |
| `ai.proposal.item.update` | Edit proposed change | `{ proposalId, itemId, patch: Record<string, unknown> }` | — | S | | 09 |
| `ai.proposal.apply` | Apply changes | `{ proposalId }` | `{ applied: number, results: CommandResult[] }` | S U H | | 09, M12 |
| `ai.proposal.discard` | Reject all | `{ proposalId }` | — | S | | 09 |

`ai.proposal.apply` is **H**: only a person can apply a proposal. It runs every accepted item through `ctx.execute` as a single undo step.

## Providers & usage

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ai.provider.connect` | Connect provider | `{ provider: 'anthropic' \| 'openai' \| 'ollama', apiKey?: string, endpoint?: string }` | `{ models: string[] }` | L H A | | 08b, O3 |
| `ai.provider.disconnect` | Disconnect provider | `{ provider }` | — | L H D | | 08b |
| `ai.log.export` | Export request log | `{ range, feature?: string, model?: string }` | `{ blobId, filename }` | L H A | | 08c |

Notes:
- Provider keys are device-local (**L**) and never synced.
- Generators (`ai.deck.draft`, `ai.session.analyze`…) are what the AI exposes to itself as tools only indirectly: when the AI is the caller, it uses domain commands, which the actor middleware turns into proposals (flag **P**).
- Every request made through these commands is written to the request log (feature, model, tokens, cost, status).
