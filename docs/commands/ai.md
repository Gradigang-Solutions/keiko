# ai

AI commands generate explanations, analyses and **proposals**. A proposal is a stored list of domain commands (`card.update`, `card.create`, `topic.create`, …) shown for review; applying it runs them through the bus (see [proposal.md](proposal.md)).

All `ai.*` commands require `settings.ai.enabled` (via `isEnabled`).

## Explanations (Review, documents)

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ai.card.explain` | Explain with AI | L A | E | 02 |
| `ai.explanation.followUp` | Ask a follow-up | L A | | 02 |
| `ai.selection.explain` | Explain selection | L A | | 04b |
| `ai.card.propose` | Propose a card | S H A | | 02 |

## Chats

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ai.chat.new` | New chat | S H | | 09, E4, 11 (⌘↵) |
| `ai.chat.send` | Send message | S H A | ⌘↵ | 09 |
| `ai.chat.stop` | Stop generating | L | Esc | 09 |
| `ai.chat.rename` | Rename chat | S U H | | 09 |
| `ai.chat.delete` | Delete chat | S D | | 09 |
| `ai.context.add` | Add context | S H | | 09 (+ Context), 06 bulk |
| `ai.context.remove` | Remove context | S H | | 09 |

Chat context can be cards, a deck, a topic, a file or a review session.

## Generators (return proposals)

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ai.card.edit` | Edit with AI | S H A | | 06 bulk, M08 |
| `ai.card.draftFromHighlights` | Draft cards from highlights | S H A | | 04b |
| `ai.deck.draft` | Build a deck with AI | S H A | | 09b, 10c, E1, O2 |
| `ai.topic.material.draft` | Draft material with AI | S H A | | 03 |
| `ai.topic.analyze` | Ask AI why | S H A | | 04 weak spots |
| `ai.session.analyze` | Analyze session | S H A | | 02e, E4, M02e |
| `ai.stats.explain` | Explain a trend | S H A | | 07 |
| `ai.tags.cleanup` | Clean up my tags | S H A | | E4 |

## Proposals

Reviewing and applying proposals are user commands in [proposal.md](proposal.md). The AI never calls them: it calls regular commands, and **P** ones become proposals.

## Providers & usage

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ai.provider.connect` | Connect provider | L H A | | 08b, O3 |
| `ai.provider.disconnect` | Disconnect provider | L H D | | 08b |
| `ai.log.export` | Export request log | L H A | | 08c |

Notes:
- Provider keys are device-local (**L**) and never synced.
- Generators (`ai.deck.draft`, `ai.session.analyze`…) are what the AI exposes to itself as tools only indirectly: when the AI is the caller, it uses domain commands, which the actor middleware turns into proposals (flag **P**).
- Every request made through these commands is written to the request log (feature, model, tokens, cost, status).
