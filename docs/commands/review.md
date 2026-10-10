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
- Today's queue: due reviews (oldest first) and new cards (oldest first) within each deck's daily limits (`newPerDay`, `maxReviewsPerDay`, defaults 20 / 200), minus what was already studied today. A deck's limits apply to its own cards. Deck `order` sets reviews first (default), new first or mixed.
- **Bury related cards** (on by default): at most one card per note per study day.
- Learning cards come back in the session when their step is due, or early when due within 20 minutes (learn-ahead).
- `review.start` ends a session still open on this device. The session (queue, revealed state) is device-local; reviews sync, and session summaries are computed from them.
- Grade shortcuts (1–4) are bound by the interface to `review.grade` with a rating: a shortcut alone can't carry params yet.
- A card's scheduling is recomputed from its reviews with its deck's scheduler, so changing scheduler or retention applies to past reviews too.
