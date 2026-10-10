# Queries

Read-only, registered like commands (id, title, zod schema, serializable result) so the AI agent and the MCP server can ask for data. The UI reads the store directly and doesn't need them, but may use them. Queries never change state and are never undone or synced. Those marked **H** aren't exposed to AI/MCP.

## Review & scheduling

| Query | Title | Params | Returns |
|---|---|---|---|
| `review.queue.get` | Due today | `{ scope?: { deckId? } }` | `{ review, learning, new, total, estimatedMinutes }` |
| `review.forecast.get` | Upcoming reviews | `{ days: number, scope? }` | `{ date, count }[]` |
| `review.intervals.get` | Next intervals for a card | `{ cardId }` | `{ again, hard, good, easy }` (days) |
| `review.session.get` | Review session | `{ sessionId: string \| 'latest' }` | session summary + events (`cardId, rating, revealMs, durationMs, position, panelsOpened`) |
| `review.session.list` | Recent sessions | `{ limit?: number }` | sessions with date, cards, duration, lapses |
| `review.streak.get` | Streak | — | `{ current, best, week: boolean[] }` |
| `review.current.get` | Current review | — | `{ sessionId, scope, cardId, revealed, done, total } \| null` (this device's session in progress) — **H** |

## Cards

| Query | Title | Params | Returns |
|---|---|---|---|
| `card.get` | Card | `{ cardId }` | fields, deck, tags, state, due, interval, difficulty, stability |
| `card.search` | Search cards | `{ query: string, limit?, cursor? }` (Browse syntax: `tag:`, `deck:`, `is:due`…) | cards + `nextCursor` |
| `card.count` | Count cards | `{ query: string }` | `number` |
| `card.history.get` | Card review history | `{ cardId }` | review events |

**Mastery** (topics, decks, stats): 0–100, the mean probability of recalling each card right now; never-reviewed cards count as 0.

## Decks

| Query | Title | Params | Returns |
|---|---|---|---|
| `deck.list` | Decks | — | tree with counts (new, learning, due, total, maturity, lastStudied) |
| `deck.get` | Deck | `{ deckId }` | details, settings, top topics |

## Topics & material

| Query | Title | Params | Returns |
|---|---|---|---|
| `topic.tree.get` | Topic tree | `{ rootId? }` | nested topics with card counts, material flag, mastery |
| `topic.list` | Topics | `{ filter?: 'all' \| 'with' \| 'without', sort?, query? }` | topics with title, summary, material counts, mastery, cards, decks, due |
| `topic.get` | Topic | `{ topicId }` | title, description, summary, stats, subtopics, decks |
| `topic.weakSpots.get` | Weak spots | `{ topicId, days?: number }` | most-lapsed cards and patterns |
| `topic.material.list` | Topic material | `{ topicId }` | documents, notes, links, images |
| `topic.material.get` | Material content | `{ materialId, pages?: [number, number] }` | text (extracted for PDFs) or note Markdown |
| `doc.highlight.list` | Highlights | `{ materialId }` | highlights with page, text, note, cardIds |

## Stats

| Query | Title | Params | Returns |
|---|---|---|---|
| `stats.summary.get` | Stats summary | `{ range, scope? }` | reviews, retention, time, learned, mature, streak |
| `stats.heatmap.get` | Review history | `{ range, scope? }` | `{ date, count }[]` |
| `stats.retention.get` | Retention trend | `{ range, scope?, bucket: 'week' \| 'month' }` | series |
| `stats.answers.get` | Answer buttons | `{ range, scope? }` | share per grade |
| `stats.time.get` | Time studied | `{ days: number }` | minutes per day |
| `stats.byDeck.get` | Stats by deck | `{ range }` | rows |
| `stats.byTopic.get` | Stats by topic | `{ range, sort: 'weakest' \| 'name' }` | rows |
| `home.insight.get` | Today's insight | — | `{ text, topicId? } \| null` (AI-off: stats-only or null) |

## AI

| Query | Title | Params | Returns |
|---|---|---|---|
| `ai.chat.list` | Chats | `{ query? }` | chats grouped by date |
| `ai.chat.get` | Chat | `{ chatId }` | messages, tool calls, context, proposals |
| `ai.usage.get` | AI usage | `{ range }` | cost, tokens, requests, by feature, limit — **H** |
| `ai.request.list` | Request log | `{ range, feature?, model?, query?, cursor? }` | requests — **H** |

## Proposals

| Query | Title | Params | Returns |
|---|---|---|---|
| `proposal.get` | Proposal | `{ proposalId }` | items (command id + params + preview), status |
| `proposal.list` | Pending proposals | `{ status?: 'pending' \| 'applied' \| 'discarded' }` | proposals (for the cross-device inbox) |

## App

| Query | Title | Params | Returns |
|---|---|---|---|
| `search.results.get` | Global search | `{ query: string, filter?: 'all' \| 'cards' \| 'topics' \| 'decks' }` | grouped results (⌘K) |
| `command.list` | Commands | `{ query?: string, actor?: string }` | available commands with title, location, current value, options, shortcut (⌘P; tool discovery) |
| `settings.get` | Settings | `{ section? }` | current values |
| `sync.status.get` | Sync status | — | `{ state: 'idle' \| 'fetching' \| 'rebasing' \| 'conflicts' \| 'pushing' \| 'offline', base, head?, pending: number, lastSyncedAt }` — **H** |
| `sync.incoming.get` | Incoming changes | `{ syncId? }` | changes grouped by source then type (Y2) — **H** |
| `sync.conflict.list` | Sync conflicts | — | conflicts with mine / theirs values, sources, dependent commands — **H** |
