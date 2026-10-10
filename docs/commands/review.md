# review

The study session. Grades are **append-only review events**: they never conflict when syncing, and a card's scheduling state can be recomputed by replaying its events.

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `review.start` | Start review | `{ scope: { kind: 'all' } \| { kind: 'deck', deckId, includeSubdecks?: boolean } }` | `{ sessionId, total: number }` — or `{ empty: true, nextDueAt }` | L H | Space (Home) | 01, 05, 02f |
| `review.reveal` | Show answer | — | `{ cardId }` | L H | Space · tap | 02 |
| `review.grade` | Grade card | `{ rating: 'again' \| 'hard' \| 'good' \| 'easy', durationMs: number, revealMs: number }` | `{ nextCardId?, intervalDays: number, sessionComplete: boolean }` | S U H | 1 · 2 · 3 · 4 | 02 |
| `review.end` | End session | — | `{ sessionId, reviewed: number }` | L H | Esc | 02 |
| `review.event.record` | Record review interaction | `{ sessionId, cardId, type: 'panelOpened' \| 'explainAsked' \| 'materialOpened' \| 'edited', at? }` | — | S H | — | 02 (feeds `ai.session.analyze`) |

Notes:
- `review.grade` is **H**: the AI can analyse sessions but never grades cards.
- `review.grade` writes a review event with rating, reveal time, total time, position in session and the panels opened; this is the data behind session analysis.
- `isEnabled`: `review.reveal` only on the question side; `review.grade` only on the answer side; `review.end` only during a session.
- The "next interval" shown on grade buttons comes from the query `review.intervals.get`.
