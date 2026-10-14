# ai

AI commands generate explanations, analyses and **proposals**. A proposal is a stored list of domain commands (`note.update`, `note.create`, `topic.create`, …) shown for review; applying it runs them through the bus (see [proposal.md](proposal.md)).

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
| `ai.chat.new` | New chat | L H | | 09, E4, 11 (⌘↵) |
| `ai.chat.send` | Send message | L H A | ⌘↵ | 09 |
| `ai.chat.continue` | Continue | L H A | | 09 |
| `ai.chat.stop` | Stop generating | L | Esc | 09 |
| `ai.chat.rename` | Rename chat | L H | | 09 |
| `ai.chat.delete` | Delete chat | L D | | 09 |
| `ai.chat.search.set` | Search the web | L H | | 09 |
| `ai.context.add` | Add context | L H | | 09 (+ Context), 06 bulk |
| `ai.context.remove` | Remove context | L H | | 09 |

Chat context can be cards, a deck, a topic, a file or a review session: it points the AI at them, it doesn't limit what the AI can read (architecture/ai.md §5).

Chats live in the chat store on the server, not in the event log (architecture/ai.md §7): `ai.chat.*` write no events (hence **L**), sync through the chat store, and aren't undone. `ai.chat.continue` resumes an answer paused at the step limit (§4); `ai.chat.search.set` turns web search on or off for a chat (off by default).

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
| `ai.provider.test` | Test connection | L H A | | 08b |
| `ai.log.export` | Export request log | L H A | | 08c |

Notes:
- Provider keys are device-local (**L**) and never synced.
- Generators (`ai.deck.draft`, `ai.session.analyze`…) are what the AI exposes to itself as tools only indirectly: when the AI is the caller, it uses domain commands, which the actor middleware turns into proposals (flag **P**).
- Every request made through these commands is written to the device's request log (feature, provider, model, the task and its instructions' version, tokens as the provider reports them, duration, status): no cost, which the providers' APIs don't report (architecture/ai.md §8).
- Everything follows [architecture/ai.md](../architecture/ai.md): calls from the device with the user's key, Anthropic and OpenAI (Responses API) only, tools from the command registry.
- **Tools.** An answer offers the model every query and every command not hidden (**H**) or destructive (**D**) as a tool named after its id with `_` for `.` (`note_create`), its parameters from the command's schema. Queries answer; **P** commands become items of one proposal per answer; the others run. A refusal returns to the model with its reason. An answer makes at most 25 requests before it pauses for Continue.
