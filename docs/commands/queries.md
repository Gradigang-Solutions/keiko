# Queries

Read-only, registered like commands (id, title, zod schema, serializable result) so the AI agent and the MCP server can ask for data. The UI reads the store directly and doesn't need them, but may use them. Queries never change state and are never undone or synced. Those marked **H** aren't exposed to AI/MCP.

## Review & scheduling

| Query | Title |
|---|---|
| `review.queue.get` | Due today |
| `review.forecast.get` | Upcoming reviews |
| `review.intervals.get` | Next intervals for a card |
| `review.session.get` | Review session |
| `review.session.list` | Recent sessions |
| `review.streak.get` | Streak |
| `review.current.get` | Current review **H** |
| `review.reschedule.count` | Cards a change recalculates (the cards of the decks whose scheduler a command would change; the dialog before a long change reads it) |

## Presets

| Query | Title |
|---|---|
| `preset.list` | Presets |
| `preset.get` | Preset |

## Note types

| Query | Title |
|---|---|
| `noteType.list` | Note types |
| `noteType.get` | Note type |

## Cards

`card.get` and `card.search` return each card's question and answer rendered from its note type's templates, and `card.get` its note's fields by name (for the editor).

| Query | Title |
|---|---|
| `card.get` | Card |
| `card.search` | Search cards |
| `card.count` | Count cards |
| `card.history.get` | Card review history |

**Mastery** (topics, decks, stats): 0–100, the mean probability of recalling each card right now; never-reviewed cards count as 0.

## Decks

| Query | Title |
|---|---|
| `deck.list` | Decks |
| `deck.get` | Deck |

## Topics & material

| Query | Title |
|---|---|
| `topic.tree.get` | Topic tree |
| `topic.list` | Topics |
| `topic.get` | Topic |
| `topic.weakSpots.get` | Weak spots |
| `topic.material.list` | Topic material |
| `topic.material.get` | Material content |
| `doc.highlight.list` | Highlights |

## Stats

| Query | Title |
|---|---|
| `stats.summary.get` | Stats summary |
| `stats.heatmap.get` | Review history |
| `stats.retention.get` | Retention trend |
| `stats.answers.get` | Answer buttons |
| `stats.time.get` | Time studied |
| `stats.byDeck.get` | Stats by deck |
| `stats.byTopic.get` | Stats by topic |
| `home.insight.get` | Today's insight (computed from review data, no AI) |

## AI

| Query | Title |
|---|---|
| `ai.chat.list` | Chats |
| `ai.chat.get` | Chat |
| `ai.provider.list` | AI providers |
| `ai.model.list` | AI models |
| `ai.usage.get` | AI usage |
| `ai.request.list` | Request log |

## Proposals

| Query | Title |
|---|---|
| `proposal.get` | Proposal |
| `proposal.list` | Pending proposals |

## Import

| Query | Title |
|---|---|
| `import.inspect` | What an Anki package holds **H** |
| `import.get` | Import |
| `import.list` | Imports |

Notes:
- `import.inspect` reads an uploaded package before the user chooses: its decks (with their cards), note types, totals, media size, scheduler, the notes already here, and what Keiko doesn't keep.
- `import.list` lists imports newest first: one running is offered to resume, one aborted with notes left to finish removing.

## App

| Query | Title |
|---|---|
| `search.results.get` | Global search |
| `command.list` | Commands |
| `settings.get` | Settings |
| `device.list` | Devices **H** |
| `backup.list` | Backups **H** |
| `storage.usage.get` | Storage used: what the account's files take on the server, and its quota **H** |
| `sync.status.get` | Sync status **H** |
| `sync.incoming.get` | Incoming changes **H** |
| `sync.conflict.list` | Sync conflicts **H** |
