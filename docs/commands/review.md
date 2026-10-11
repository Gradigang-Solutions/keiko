# review

The study session. Grades are **append-only review events**: they never conflict when syncing, and a card's scheduling state can be recomputed by replaying its events.

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `review.start` | Start review | L H | Space (Home) | 01, 05, 02f |
| `review.reveal` | Show answer | L H | Space · tap | 02 |
| `review.grade` | Grade card | S U H | 1 · 2 · 3 · 4 | 02 |
| `review.end` | End session | L H | Esc | 02 |
| `review.event.record` | Record review interaction | S H | — | 02 (feeds `ai.session.analyze`) |

Notes:
- `review.grade` is **H**: the AI can analyse sessions but never grades cards.
- `review.grade` writes a review event with rating, reveal time, total time, position in session and the panels opened; this is the data behind session analysis.
- Every review command names the session (and card) it acts on; none reads "the current card" from the device. The order on screen (reveal, then grade) is the interface's rule, using `review.current.get`.
- Revealing an answer already shown, or ending a session already ended, changes nothing.
- **Every grade carries a review id the review screen makes each time it shows a card.** A double press or a retry then records one review, while a learning card shown again gets a new id and counts again.
- A review id that already belongs to a review of another card is refused.
- Grades and interactions are synced facts: the session id only groups them, and nothing in them depends on this device's session, so they replay anywhere. A grade of a card deleted on another device still counts (deleting keeps review history).
- An open session only holds back sync on the study day it started; one abandoned when the app closed doesn't block sync after that.
- A grade can be recorded without rescheduling (as Anki's filtered decks that don't reschedule): it counts in history and in review counts and time, and the card's schedule ignores it. It uses none of the daily limits, buries no related cards, and doesn't count as learned or in retention (Anki's filtered-deck entries). A learning card answered that way once its step was due is held back until the next study day, as Anki's preview cards leave once answered: it's still due, and would otherwise come back at once. One answered before its step (learning ahead) comes back at its step, not sooner. The hold comes from the reviews, so a grade stays a fact that never conflicts.
- The "next interval" shown on grade buttons comes from the query `review.intervals.get`.
- Today's queue: due reviews (oldest first) and new cards (oldest first) within each deck's daily limits (`newPerDay`, `maxReviewsPerDay`, defaults 20 / 200), minus what was already studied today. A deck's limits apply to its own cards. Deck `order` sets reviews first (default), new first or mixed.
- **Bury related cards** (on by default): at most one card per note per study day.
- Learning cards come back in the session when their step is due, or early when nothing else is left and they're due within the learn-ahead limit (`review.learnAhead`, 20 minutes by default, as in Anki). When only learning cards due later today are left, beyond that limit, the session is **done for now**, as in Anki: complete, with `nextDueAt` saying when the first is due. Each comes back once it's due: in this session if it's still open, otherwise in the next one.
- The session (queue, revealed state) is device-local; reviews sync, and session summaries are computed from them. Starting a session doesn't end another one: the interface ends it.
- Grade shortcuts (1–4) are bound by the interface to `review.grade` with a rating: a shortcut alone can't carry params yet.
- A card's scheduling is recomputed from its reviews with its deck's scheduler, so changing scheduler or retention applies to past reviews too.
