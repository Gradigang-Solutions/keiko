# review

The study session. Each grade is **a review row of its own**, never edited: reviews from every device all count, and a card's schedule is computed by replaying its reviews in order.

| Command | Title | Properties | Keys |
|---|---|---|---|
| `review.start` | Start review | writes, no undo, ai: never | Space (Home) |
| `review.reveal` | Show answer | writes, no undo, ai: never | Space · tap (shown: Space grades Good) |
| `review.answer.hide` | Hide answer | writes, no undo, ai: never | |
| `review.grade` | Grade card | writes, ai: never | 1 · 2 · 3 · 4 |
| `review.end` | End session | writes, no undo, ai: never | Esc |
| `review.event.record` | Record review interaction | writes, no undo, ai: never | - |

Notes:
- `review.grade` is `ai: never`: the AI can analyse sessions but never grades cards.
- `review.grade` writes a review with rating, reveal time, total time, position in session and the panels opened; this is the data behind session analysis.
- Every review command names the session (and card) it acts on; none reads "the current card" from the device. The order on screen (reveal, then grade) is the interface's rule, using `review.current.get`.
- Revealing an answer already shown, or ending a session already ended, changes nothing.
- **Every grade carries a review id the review screen makes each time it shows a card.** A double press or a retry then records one review, while a learning card shown again gets a new id and counts again.
- A review id that already belongs to a review of another card is refused.
- Grades and interactions are synced facts: the session id only groups them, and nothing in them depends on this device's session, so they count on every device. A grade of a card deleted on another device still counts (deleting keeps review history).
- An open session only holds back sync on the study day it started; one abandoned when the app closed doesn't block sync after that.
- A grade can be recorded without rescheduling (as Anki's filtered decks that don't reschedule): it counts in history and in review counts and time, and the card's schedule ignores it. It uses none of the daily limits, buries no related cards, and doesn't count as learned or in retention (Anki's filtered-deck entries). A learning card answered that way once its step was due is held back until the next study day, as Anki's preview cards leave once answered: it's still due, and would otherwise come back at once. One answered before its step (learning ahead) comes back at its step, not sooner. The hold comes from the reviews, so a grade stays a fact that never conflicts.
- The "next interval" shown on grade buttons comes from the query `review.intervals.get`.
- Today's queue: due reviews (oldest first) and new cards (oldest first) within each deck's daily limits (`newPerDay`, `maxReviewsPerDay`, defaults 20 / 200), minus what was already studied today. A deck's limits apply to its own cards. Its limits count what was studied today in each deck, a card deleted since included (as Anki's counters). What a grade used (a new card, a review) is what the card was before it as its history replays, on every device the same: one new card graded offline on two devices uses one new card, and its second grade counts as a learning step, in limits, session figures and stats alike. Deck `order` sets reviews first (default), new first or mixed.
- **Bury related cards** (on by default): answering a card that reschedules buries its siblings (its note's other new and review cards; learning ones go on) until the next study day, as Anki does: `review.grade` writes it, so every screen and device sees them buried, undoing the answer unburies them, and one unburied (`card.unbury`) comes back. A day's queue also takes one card per note. A preview's answers bury nothing.
- Learning cards come back in the session when their step is due, or early when nothing else is left and they're due within the learn-ahead limit (`review.learnAhead`, 20 minutes by default, as in Anki). When only learning cards due later today are left, beyond that limit, the session is **done for now**, as in Anki: complete, with `nextDueAt` saying when the first is due. Each comes back once it's due: in this session if it's still open, otherwise in the next one.
- **When a card is due**, one rule for the queue, the counts, `is:due` and `prop:due`, the forecast, topics, export and when the next card comes: a review card is due from the start of its due study day; a learning card whose step ends on a later study day than it was answered (Anki's interday learning) is due, and shown, from the start of that day; any other learning card at its step. Suspended and buried cards are never due (a buried one counts again, in the forecast too, on the day its burial ends), and a card held back after a cram comes when its hold ends. When nothing is left, `nextDueAt` says when the next card enters the queue by that rule.
- **Custom sessions** (Anki's Custom Study, as a session rather than a filtered deck): `review.start` takes a preset over a scope (all decks, a deck, a topic with the topics nested under it, or a Browse search) and whether answers count toward the schedule. Presets: due today (reviews and learning cards, no daily limits), forgotten (answered Again) in the last N study days, reviews due in the next N study days (review ahead), new cards added in the last N study days, cards with a flag. Suspended and buried cards stay out; at most 1,000 cards. Topic and search scopes are for custom sessions only.
- A custom session keeps to its own cards: each comes once, and again only when its last answer in the session brings it back. A rescheduling answer does when it leaves the card learning and due today. A preview answer (Count toward my schedule off; the screen grades with reschedule off) brings it back after a short delay, as in Anki: Again after 1 minute, Hard after 10, early within the learn-ahead limit when nothing else is left; Good and Easy end it.
- The session (queue, revealed state) is device-local; reviews sync, and session summaries are computed from them. Starting a session doesn't end another one: the interface ends it.
- Grade shortcuts (1–4) are bound by the interface to `review.grade` with a rating: a shortcut alone can't carry params yet.
- A card's scheduling is recomputed from its reviews with its deck's scheduler, so changing scheduler or retention applies to past reviews too.
