# Queries

Read-only, registered like commands (id, title, zod schema, serializable result) so the AI agent and the MCP server can ask for data. The UI reads the store directly and doesn't need them, but may use them. Queries never change state and are never undone or synced. Those marked `ai: never` aren't exposed to AI/MCP.

## Review & scheduling

| Query | Title | Properties |
|---|---|---|
| `review.queue.get` | Due today | ai: run |
| `review.forecast.get` | Upcoming reviews | ai: run |
| `review.intervals.get` | Next intervals for a card | ai: never |
| `review.session.get` | Review session | ai: run |
| `review.session.list` | Recent sessions | ai: run |
| `review.streak.get` | Streak | ai: run |
| `review.current.get` | Current review | ai: never |
| `review.reschedule.count` | Cards a change recalculates (the cards of the decks whose scheduler a command would change; the dialog before a long change reads it) | ai: never |

## Presets

| Query | Title | Properties |
|---|---|---|
| `preset.list` | Presets | ai: run |
| `preset.get` | Preset | ai: run |

## Note types

| Query | Title | Properties |
|---|---|---|
| `noteType.list` | Note types | ai: run |
| `noteType.get` | Note type | ai: run |
| `noteType.card.list` | Cards of a note type | ai: never |

## Cards

`card.get` and `card.search` return each card's question and answer rendered from its note type's templates, and `card.get` its note's fields by name (for the editor). `card.search` sorts by one key or several, each breaking the ties of the one before: Browse's orders or a note field (`field:Level`, as `card.reposition` sorts, card.md); with `idsOnly` it gives the cards' ids alone, and with `fields` each card's id and those note fields (plain text, cut at 200 characters), up to 5,000 a page. `card.groups.count` counts the cards a query finds by deck, state, flag, tag or a note field's value, the 100 largest groups listed and the rest counted together: what the AI reads instead of paging through cards to count them. `review.session.get` gives the AI a long session's cards 50 at a time, the most telling first, with a cursor to the next.

| Query | Title | Properties |
|---|---|---|
| `card.get` | Card | ai: run |
| `card.search` | Search cards | ai: run |
| `card.count` | Count cards | ai: run |
| `card.groups.count` | Count cards by group | ai: run |
| `card.history.get` | Card review history | ai: run |
| `card.timeline.get` | Card history (reviews and schedule changes, in replay order: the editor) | ai: never |
| `card.face.get` | What a card's faces are rendered from: the card, its note, its note type, its deck's path | ai: never |
| `card.list` | Cards by id: what a selection acts on | ai: never |

**Mastery** (topics, decks, stats): 0–100, the mean probability of recalling each card right now; never-reviewed cards count as 0.

## Decks

| Query | Title | Properties |
|---|---|---|
| `deck.list` | Decks | ai: run |
| `deck.get` | Deck | ai: run |

## Topics & material

| Query | Title | Properties |
|---|---|---|
| `topic.tree.get` | Topic tree | ai: run |
| `topic.paths.list` | Every topic's id, path, title and pin, without counts | ai: never |
| `topic.unused.list` | Unused topics | ai: run |
| `topic.list` | Topics | ai: run |
| `topic.get` | Topic | ai: run |
| `topic.weakSpots.get` | Weak spots | ai: run |
| `topic.material.list` | Topic material | ai: run |
| `topic.material.get` | Material content | ai: run |
| `doc.highlight.list` | Highlights | ai: run |

## Stats

| Query | Title | Properties |
|---|---|---|
| `stats.summary.get` | Stats summary | ai: run |
| `stats.heatmap.get` | Review history | ai: run |
| `stats.retention.get` | Retention trend | ai: run |
| `stats.answers.get` | Answer buttons | ai: run |
| `stats.time.get` | Time studied | ai: run |
| `stats.byDeck.get` | Stats by deck | ai: run |
| `stats.byTopic.get` | Stats by topic | ai: run |
| `home.insight.get` | Today's insight (computed from review data, no AI) | ai: run |

## AI

| Query | Title | Properties |
|---|---|---|
| `ai.chat.list` | Chats | ai: run |
| `ai.chat.get` | Chat | ai: run |
| `ai.chat.answer.get` | Answer being written | ai: never |
| `ai.provider.list` | AI providers | ai: never |
| `ai.model.list` | AI models | ai: never |
| `ai.usage.get` | AI usage | ai: never |
| `ai.request.list` | Request log | ai: never |
| `ai.request.group.list` | Request log by chat | ai: never |

## Proposals

| Query | Title | Properties |
|---|---|---|
| `proposal.get` | Proposal | ai: run |
| `proposal.list` | Pending proposals | ai: run |
| `proposal.impact.get` | What a proposal changes | ai: never |

## Import

| Query | Title | Properties |
|---|---|---|
| `import.inspect` | What an Anki package holds | ai: never |
| `import.get` | Import | ai: never |
| `import.list` | Imports | ai: never |

Notes:
- `import.inspect` reads an uploaded package before the user chooses: its decks (with their cards), note types, totals, media size, scheduler, the notes already here, and what Keiko doesn't keep.
- `import.list` lists imports newest first: one running is offered to resume, one aborted with notes left to finish removing.

## App

| Query | Title | Properties |
|---|---|---|
| `search.results.get` | Global search | ai: run |
| `command.list` | Commands | ai: run |
| `settings.get` | Settings | ai: run |
| `app.history.list` | Undo history: the steps Undo and Redo reach, with when each was made and what it changed | ai: never |
| `device.list` | Devices | ai: never |
| `connection.list` | Connected apps, and the address an app connects to | ai: never |
| `library.version.list` | Earlier versions on this device | ai: never |
| `sync.status.get` | Sync status | ai: never |
| `account.get` | This library's account: who it belongs to (the AI and MCP clients read it to say which account they're connected to) | ai: run |
| `review.session.state.get` | A review session's record on this device, or the active one | ai: never |
| `entity.names.get` | What cards, notes, decks, topics and material are called on screen | ai: never |

Screens read only through queries (storage.md §4): the interface asks them through `useQueries` / `useQuery`, which ask again when a table one of them read changes. The `ai: never` queries above serve screens and aren't offered to AI or MCP.
