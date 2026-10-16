# ai

AI commands generate explanations, analyses and **proposals**. A proposal is a stored list of domain commands (`note.update`, `note.create`, `topic.create`, …) shown for review; applying it runs them through the bus (see [proposal.md](proposal.md)).

All `ai.*` commands require `settings.ai.enabled` (via `isEnabled`).

## Explanations (Review, documents)

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ai.card.explain` | Explain with AI | long, ai: run | E | 02 |
| `ai.explanation.followUp` | Ask a follow-up | long, ai: run | | 02 |
| `ai.selection.explain` | Explain selection | long, ai: run | | 04b |
| `ai.card.propose` | Propose a card | writes, no undo, long, ai: never | | 02 |

## Chats

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ai.chat.new` | New chat | ai: never | | 09, E4, 11 (⌘↵) |
| `ai.chat.send` | Send message | long, ai: never | ⌘↵ | 09 |
| `ai.chat.continue` | Continue | long, ai: never | | 09 |
| `ai.chat.stop` | Stop generating | ai: run | Esc | 09 |
| `ai.chat.rename` | Rename chat | ai: never | | 09 |
| `ai.chat.delete` | Delete chat | confirm, ai: never | | 09 |
| `ai.chat.search.set` | Search the web | ai: never | | 09 |
| `ai.context.add` | Add context | ai: never | | 09 (+ Context), 06 bulk |
| `ai.context.remove` | Remove context | ai: never | | 09 |

Chat context can be cards, a deck, a topic, a file or a review session: it points the AI at them, it doesn't limit what the AI can read (architecture/ai.md §5).

Chats live in the chat store on the server, not in the library (architecture/ai.md §7): `ai.chat.*` write nothing on the device, sync through the chat store, and aren't undone. `ai.chat.continue` resumes an answer paused at the step limit (§4); `ai.chat.search.set` turns web search on or off for a chat (off by default).

## Generators (return proposals)

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ai.card.edit` | Edit with AI | writes, no undo, long, ai: never | | 06 bulk, M08 |
| `ai.card.draftFromHighlights` | Draft cards from highlights | writes, no undo, long, ai: never | | 04b |
| `ai.deck.draft` | Build a deck with AI | writes, no undo, long, ai: never | | 09b, 10c, E1, O2 |
| `ai.topic.material.draft` | Draft material with AI | writes, no undo, long, ai: never | | 03 |
| `ai.topic.analyze` | Ask AI why | writes, no undo, long, ai: never | | 04 weak spots |
| `ai.session.analyze` | Analyze session | writes, no undo, long, ai: never | | 02e, E4, M02e |
| `ai.stats.explain` | Explain a trend | writes, no undo, long, ai: never | | 07 |
| `ai.tags.cleanup` | Clean up my tags | writes, no undo, long, ai: never | | E4 |

## Proposals

Reviewing and applying proposals are user commands in [proposal.md](proposal.md). The AI never calls them: it calls regular commands, and `ai: propose` ones become proposals.

## Providers & usage

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ai.provider.connect` | Connect provider | long, ai: never | | 08b, O3 |
| `ai.provider.disconnect` | Disconnect provider | confirm, ai: never | | 08b |
| `ai.provider.test` | Test connection | long, ai: never | | 08b |
| `ai.log.export` | Export request log | long, ai: never | | 08c |

Notes:
- Provider keys stay on the device and never sync.
- Generators (`ai.deck.draft`, `ai.session.analyze`…) are what the AI exposes to itself as tools only indirectly: when the AI is the caller, it uses domain commands, which the actor middleware turns into proposals (`ai: propose`).
- Every request made through these commands is written to the device's request log (feature, provider, model, the task and its instructions' version, tokens as the provider reports them, duration, status): no cost, which the providers' APIs don't report (architecture/ai.md §8).
- Everything follows [architecture/ai.md](../architecture/ai.md): calls from the device with the user's key, Anthropic and OpenAI (Responses API) only, tools from the command registry.
- **Tools.** An answer offers the model every query and every command not `ai: never` as a tool named after its id with `_` for `.` (`note_create`), its parameters from the command's schema. Queries answer; `ai: propose` commands become items of one proposal per answer; the others run. A refusal returns to the model with its reason. An answer makes at most 25 requests before it pauses for Continue.
