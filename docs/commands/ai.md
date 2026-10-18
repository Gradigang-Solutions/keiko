# ai

AI commands generate explanations, analyses and **proposals**. A proposal is a stored list of domain commands (`note.update`, `note.create`, `topic.create`, …) shown for review; applying it runs them through the bus (see [proposal.md](proposal.md)).

All `ai.*` commands require `settings.ai.enabled` (via `isEnabled`).

## Explanations (Review, documents)

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ai.card.explain` | Explain with AI | long, ai: never | E (Review: opens the panel) | 02 |
| `ai.explanation.followUp` | Ask a follow-up | long, ai: never | | 02, 04b |
| `ai.card.propose` | Propose a card | long, ai: never | | 02, 04b |
| `ai.selection.explain` | Explain selection | long, ai: never | | 04b |
| `ai.card.fix` | Fix with AI | long, ai: never | | 02 (⋯) |
| `ai.chat.keep` | Continue in Ask AI | ai: never | | 02, 04b |

An explanation is a chat of its own, kept in the chat store like Ask AI's but out of its list: one per card, so explaining a card again shows its explanation with no request (one that failed is asked again); one per explained passage. Its answers read (the card, its topics' material), never change anything; `ai.card.propose` asks for one card for the fact the user is missing, a proposal that waits in Pending changes. `ai.card.fix` sends a card marked Wrong, Ambiguous or Too long to the AI in a chat of its own: the same fact, only what fixes it, split into at most three cards, a proposal shown as the card split (Pending changes, 16). `ai.chat.keep` turns an explanation or a fix into an Ask AI chat. None of them writes in the library.

## Chats

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ai.chat.new` | New chat | ai: never | | 09, E4, 11 (⌘↵) |
| `ai.chat.send` | Send message | long, ai: never | ⌘↵ (Ask AI) | 09 |
| `ai.chat.continue` | Continue | long, ai: never | | 09 |
| `ai.chat.stop` | Stop generating | ai: never | Esc (Ask AI) | 09 |
| `ai.chat.rename` | Rename chat | ai: never | | 09 |
| `ai.chat.delete` | Delete chat | confirm, ai: never | | 09 |
| `ai.chat.search.set` | Search the web | ai: never | | 09 |
| `ai.chat.sync` | Refresh chats | ai: never | | 09 |
| `ai.context.add` | Add context | ai: never | | 09 (+ Context, 📎), 06 bulk |
| `ai.context.remove` | Remove context | ai: never | | 09 |

Chat context can be cards, a deck, a topic, material or a review session: it points the AI at them, it doesn't limit what the AI can read (architecture/ai.md §5). Context goes with the next message and leaves the composer then, files and pointers alike: it's in that message, shown above it, and in the AI's conversation from then on.

Chats live in the chat store, outside the library (architecture/ai.md §7): `ai.chat.*` write nothing in the library and aren't undone. A device keeps its chats and sends their changes to the account's chat store as they're made; `ai.chat.sync` sends what waits and reads what other devices changed (Ask AI runs it when it opens). Without an account, chats stay on the device. `ai.chat.send` titles a new chat after its first message, then runs the answer: each piece streams to the screens as it's written, each message is kept as it comes, and an answer that doesn't simply finish ends with how it ended (stopped, paused at the step limit, failed) and is followed by the proposal it made. `ai.chat.continue` is both Continue (an answer paused at the step limit) and Retry (one stopped or failed): the model carries on from where the answer ended. One answer runs at a time per chat. `ai.chat.search.set` turns web search on or off for a chat (off by default).

## Generators (return proposals)

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ai.deck.draft` | Build a deck with AI | long, ai: never | | 09, 09b, 10c, E1 |
| `ai.topic.material.draft` | Draft material with AI | long, ai: never | | 03, 04 |
| `ai.card.draftFromHighlights` | Draft cards from highlights | long, ai: never | | 04b |
| `ai.card.edit` | Edit with AI | ai: never | | 06 bulk, M08 |

Each starts a chat with a task of its own: its instructions, the few tools it needs and the model for generation. What it makes is a proposal, so none of them writes in the library.

- `ai.deck.draft` makes a chat one that builds a deck: a few questions (with quick replies), then the deck a topic at a time, about 15 cards an answer. Its answers add to the chat's pending proposal, so a deck drafted in parts is one proposal, shown as a deck (09b). Given the deck New deck named (its name, parent and colour), it asks its first question at once and the AI proposes that deck; else the user's first message starts it (Ask AI's Build a deck and Create a course, the empty Home).
- `ai.topic.material.draft` drafts a topic's material in an Ask AI chat: its summary when it has none, notes when it needs them, which the user steers there.
- `ai.card.draftFromHighlights` drafts cards from a document's highlights (those without a card, unless named) into a deck (the one holding most of the topic's cards, unless named): each card linked to its highlight, a proposal waiting in Pending changes, its chat out of Ask AI's list.
- `ai.card.edit` starts an Ask AI chat about the cards selected; the user says what to change. The notes of the cards a message points at (100 at most) go with it, for every chat.

Material and summaries written by applying an AI or MCP proposal are marked as drafted with AI until the user edits them.

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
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
- **Tools.** An answer offers the model every query and every command not `ai: never` as a tool named after its id with `_` for `.` (`note_create`), its parameters from the command's schema. Queries answer; commands become items of one proposal per answer (no command the AI may call applies at once). A refusal returns to the model with its reason. An answer makes at most 25 requests before it pauses for Continue.
