# Logic quirks audit — 2026-10-21

A read-only sweep of the whole repo for logic that isn't straightforward: one fact computed in several places, state computed when it should be stored (or the reverse), special cases, shape juggling, text and HTML hacks, workarounds, magic values, and hidden coupling to the interface. It was prompted by the "bury related cards" bug (the queue worked burial out on the fly while search, counts and Browse read the stored `buriedUntil`); that fix is on branch `sibling-burying` and isn't repeated here.

Findings are ranked worst first. Line numbers are from the audit's reads on `sibling-burying` at `2158d0be`; they will drift, so search for the named symbol if a line doesn't match.

## How to work on this file (coding agents)

1. **Claim** a finding before starting: tick `Claimed` in its mitigation log and fill in *Agent* and *Branch*. One finding (or one root-cause group, below) per branch and PR, per `CLAUDE.md`.
2. **Re-verify first.** Read the code at the listed places and confirm the finding still holds. If it doesn't, tick `Won't fix / not a bug`, say why under *Notes*, and stop.
3. **Owner decisions.** Findings marked **⚑ Needs owner decision** must not be implemented until the owner has chosen; write the options you see under *Notes* and ask. Anything that changes `docs/architecture/` needs the owner's approval too (`CLAUDE.md`).
4. **Follow `CLAUDE.md`:** state changes through commands on the bus; new commands registered in `registry.ts` and listed in `docs/commands/`; command ids are a public API (don't rename without asking); tests through the bus (`createTestApp()`), at most 3 new tests per task without asking first; data changes need migrations (released 2026-10-18, nothing may be lost); update `docs/progress.md` (Status, Decisions, Next) and the screen inventories in the same change.
5. **Tick the checklist** as you go, and fill in the mitigation log: what you changed, what you decided and why, what you left out. Keep entries short; the PR has the detail.
6. **Don't delete findings.** Mark them done or won't-fix so the history stays readable.

Status legend for the index: `[ ]` open · `[~]` claimed or in progress · `[x]` done · `[-]` won't fix / not a bug.

## Index

| | ID | Finding | Categories | Confidence | Decision |
|---|---|---|---|---|---|
| [x] | F01 | Older app strips newer fields from rows, then erases them everywhere | 2, 6 | confirmed | ⚑ |
| [x] | F02 | No way to unbury a card | 2 | confirmed | |
| [x] | F03 | AI reads (then rewrites) templates and fields with their HTML stripped | 4, 5 | confirmed (live) | |
| [x] | F04 | An abandoned review session stalls live after-write sync | 1, 8 | confirmed | |
| [x] | F05 | Proposals guess whether a change reschedules; Apply skips the ≥500 ask | 1, 3 | confirmed | |
| [x] | F06 | Deck proposals hide AI items the user can't read or reject | 3, 8 | confirmed | |
| [x] | F07 | "Due" and "buried" decided by different code in many places | 1 | confirmed | ⚑ |
| [x] | F08 | Deck figures mix own/subtree, all/today, tags/topics | 1, 4 | confirmed | ⚑ |
| [x] | F09 | `compactForAi` drops false/null/zero, absence is ambiguous | 4 | confirmed | |
| [x] | F10 | Withdrawing a proposal's last item leaves the AI answer stuck | 3 | confirmed | |
| [x] | F11 | Stored proposal previews go stale; dependencies found by text search | 2, 5 | confirmed | |
| [x] | F12 | Search terms built by string concatenation; a second tokenizer in the web | 1, 5 | confirmed | |
| [x] | F13 | Deck names may contain `::`: ambiguous paths | 5 | confirmed | ⚑ |
| [x] | F14 | Undo refused because derive rewrote a card's copy of note tags | 2 | confirmed (read) | ⚑ |
| [x] | F15 | New-card position computed about five ways | 1, 2, 7 | confirmed | |
| [x] | F16 | Answer, plain text and media references recovered from HTML several ways | 1, 5 | confirmed | |
| [x] | F17 | A deck's preset resolved three ways | 1 | confirmed | |
| [x] | F18 | "Today" computed in the UI, by calendar days, in several components | 1, 8 | confirmed | |
| [x] | F19 | A review's kind frozen at grading time on a synced row | 2 | confirmed (traced) | ⚑ |
| [x] | F20 | Stats terms with several definitions under one label | 1, 4 | confirmed | ⚑ |
| [x] | F21 | The card editor's Save runs three commands | 8 | confirmed | |
| [x] | F22 | Side effects and UI behaviour keyed on command-id lists | 3, 5 | confirmed | |
| [x] | F23 | Rules copied into the UI as literals (shortcut hints, settings, defaults) | 7, 8 | confirmed | |
| [~] | F24 | Smaller items (a–t) | various | mostly confirmed | |

Categories: 1 one fact, several computations · 2 computed vs stored · 3 special cases · 4 shape juggling · 5 text/HTML hacks · 6 workarounds · 7 magic values · 8 coupling to interface or device.

---

## F01 — Older app strips newer fields from rows, then erases them everywhere

**⚑ Needs owner decision** (strict vs loose row schemas; touches the promise in `docs/architecture/data.md` §6).

- **Where:** `packages/core/src/rows.ts:36-96` (`rowSchemas`: plain `z.object`, which strips unknown keys in zod 4); `packages/store-sqlite/src/store.ts:97-103` (`checked` stores the parsed, stripped row) and `:386-394`; `packages/data/src/sync/service.ts:95-108` (`refusal` only validates) and `:76-81` (`keepNewer` stores the original row); the only test covers an unknown *table* (`packages/commands/test/sync/suite.ts:292`).
- **What:** a device on an older app version drops fields it doesn't know from every row it pulls. Its next write of that row pushes it whole, without them, under a newer HLC.
- **Why it's a quirk:** a newer version adds an optional card field; an old phone flags the card; the field is gone on every device. `data.md` §6 says such a row "stops sync", which only holds for new tables and new enum values. The app is released, so this is data loss.
- **Alternative:** `z.strictObject` (an unknown key raises `RowError`, sync stops as *blocked*, the user updates) or `z.looseObject` (unknown keys round-trip untouched). Either touches only `rows.ts` and `schemas/content.ts`.
- **Confidence:** confirmed.

**Checklist**
- [x] Owner chose strict (block) or loose (round-trip)
- [x] Row schemas changed accordingly (all synced tables, nested objects included)
- [x] Sync test: a row with an unknown field from a "newer" device either blocks or survives a local write and push
- [x] `docs/architecture/data.md` §6 matches the behaviour (owner approved the wording)
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Loose (owner): unknown keys round-trip at any depth.
- Notes: Loosened only where rows are checked (`rowSchemas`); shared shapes reused as params stay strict. Rows recreated by a create over a deleted row start fresh. data.md §6 reworded (approved).

---

## F02 — No way to unbury a card

- **Where:** writes of `buriedUntil`: `packages/commands/src/content/cards.ts:116-127` (`card.bury`), `packages/commands/src/review/commands.ts:257-270` (siblings), the import (`import/commands.ts:660`). No command clears it; `card.unsuspend` (`cards.ts:84-91`) only touches `suspended`. The claims: `docs/commands/review.md:26` ("one unburied by hand comes back"), `docs/progress.md:198` ("undo and unburying work"), `packages/core/src/scheduling/study.ts:386`.
- **What:** Browse and `is:buried` show the burial; nothing can lift it except undo within 10 minutes or the next day start.
- **Why it's a quirk:** state the user expects to change. Anki has Toggle Bury (Browse) and Unbury (deck overview). The burial fix on this branch made the missing action visible.
- **Alternative:** `card.unbury` (selection-based like `card.bury`, `ai: 'propose'`, writes `buriedUntil: null`), a Browse menu item, a catalog entry; optionally Unbury on the deck panel.
- **Confidence:** confirmed.

**Checklist**
- [x] `card.unbury` defined, registered, idempotent (unburied card unchanged)
- [x] Listed in `docs/commands/` (`pnpm check:catalog` passes)
- [x] Browse action (and keyboard binding if any) calls it
- [x] Deck-level unbury considered (decision noted)
- [x] One happy-path test through the bus
- [x] Browse inventory (`docs/screens/`) and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: `card.unbury` (by ids or query, ai: propose); Browse More → Bury / Unbury toggle. No deck-level command (decided).
- Notes: A deck's buried cards: `did:<id> is:buried`.

---

## F03 — AI reads (then rewrites) templates and fields with their HTML stripped

- **Where:** `packages/commands/src/ai/views.ts:10,33` (`looksLikeHtml` → `readable` = `plainText` on any string matching `<[a-z]…>`); `packages/commands/src/ai/tools.ts:96`; `packages/commands/src/content/noteTypes.ts:459-479` (`noteType.get` has no `forAi`); `packages/commands/src/content/queries.ts:305` (`card.get` runs `readable` on every field, cut at 4,000 characters with "… [N more characters]"); `packages/core/src/domain/text.ts:23-45`; compare `packages/commands/src/ai/details.ts:67-69` (raw fields, cut at 1,500).
- **What:** every string that looks like HTML is turned into plain text before the AI or MCP sees it, including source the AI then edits.
- **Why it's a quirk:** confirmed live on keiko-dev: `noteType_get basic` returns the back as `{{FrontSide}}\n{{Back}}` — the `<hr id=answer>` is gone, so a `noteType.update` proposed from it writes the stripped template back. `$0<x$ and $y>1$` becomes `$01$`; `&amp;` becomes `&`. Fix/Edit with AI rewrite from the mangled text and can write the cut marker into the note. The same note arrives raw through `details.ts`, so the model sees two versions.
- **Alternative:** remove HTML sniffing from `compactForAi`; each `forAi` converts only what it knows is rendered HTML (faces) and keeps source (fields, templates, CSS) verbatim. Give `noteType.get` a `forAi`.
- **Confidence:** confirmed (code and live MCP call).

**Checklist**
- [x] `compactForAi` no longer converts strings by sniffing
- [x] `card.get`, `noteType.get` and other source-returning queries give verbatim source to the AI
- [x] Rendered faces converted explicitly in their `forAi`
- [x] Long-text cut can't be written back as content (marker outside the value, or a separate `truncated` field)
- [x] Test: `noteType.get` for the AI keeps `<hr id=answer>`; a field with `$a<b$` round-trips
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: compactForAi no longer sniffs HTML; source verbatim; faces converted in each view; `noteType.get` has a forAi.
- Notes: Cut fields carry their length beside the value (`cut`), never a marker inside it. ai.md reworded.

---

## F04 — An abandoned review session stalls live after-write sync

- **Where:** `apps/web/src/features/sync/controller.ts:404-415` (`afterWrite` skips when `review.session.state.get` returns any un-ended session, no study-day bound); `packages/commands/src/review/queries.ts:448-455` and `packages/commands/src/review/load.ts:347-351` (`activeSession`); `load.ts:334-345` (`reviewInProgress`, same study day; gates `sync.run` in `packages/commands/src/sync/commands.ts:28-38`); `apps/web/src/features/home/Home.tsx:148-161` (re-implements the rule); `controller.ts:112-115` (`unavailable` → silent idle); `controller.ts:445-447` (no timer while the live channel is open). Sessions end only from the UI: `features/review/SessionComplete.tsx:119-125`, `Review.tsx:224-228`, `features/review/start.ts:24-25`.
- **What:** "a review is in progress" is decided three ways; the web's is unbounded.
- **Why it's a quirk:** close the tab mid-review; from then on edits aren't pushed after writes — for days — until a tab-visibility return after 10 minutes, going online, or Sync now. Home and sync disagree about the same session.
- **Alternative:** one query (or a field on `review.session.state.get`) applying `reviewInProgress`, used by the controller and Home; optionally end stale sessions at `review.start` or day rollover.
- **Confidence:** confirmed.

**Checklist**
- [x] One "in progress" rule exposed by a query; controller and Home use it
- [x] Stale sessions handled (ended, or ignored) — decision noted
- [x] `unavailable` from `sync.run` no longer swallowed silently, or the reason is surfaced
- [x] Test: a session from a previous study day doesn't count as in progress
- [x] Sync/Home inventories and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: One rule (`sessionInProgress`, same study day) on `review.session.state.get` (`inProgress`); a stale session is ignored, not ended.
- Notes: Sync now during a review toasts instead of failing silently.

---

## F05 — Proposals guess whether a change reschedules; Apply skips the ≥500 ask

- **Where:** `packages/commands/src/proposal/impact.ts:295-324` (`reschedules()` by command id; `cardsRescheduled` by deck-path prefix, decks naming the preset directly, or every card); `packages/commands/src/review/queries.ts:421-440` (`review.reschedule.count`, the commands' own `reschedules` hook + `decksRescheduled`); two lists of rescheduling settings: `packages/commands/src/settings/catalog.ts:29-30,344-348` and `packages/core/src/scheduling/reschedule.ts:11-20`; no `reschedules` hook on `proposal.apply` (`proposal/commands.ts:227`) or `preset.delete` (`content/presets.ts:105-119`); Apply called directly in `apps/web/src/features/ai/ProposalReview.tsx:723` and `DeckProposal.tsx:341`; count shown only for `kind === 'setting'` (`ProposalReview.tsx:121`).
- **What:** two independent answers to "how many cards does this reschedule".
- **Why it's a quirk:** an AI proposal setting only `newPerDay` says "reschedules 12,000 cards" (none are). A `preset.update` of retention, `deck.preset.set` and `deck.move` show no count. `deck.settings.reset` gets a count but is classed `change`, so it's hidden. A global change counts cards whose deck shadows it. Applying recalculates thousands of cards without the "ask first, then progress with Cancel" the ≥500 decision requires; `preset.delete` skips it too.
- **Alternative:** impact calls each item's `def.reschedules` + `decksRescheduled` over the library as earlier items leave it; `proposal.apply` and `preset.delete` get a `reschedules` hook; Apply goes through LongChange; the catalog flag derives from the core list.
- **Confidence:** confirmed.

**Checklist**
- [x] One rescheduling rule (the commands' hook) used by impact and `review.reschedule.count`
- [x] One list of rescheduling settings
- [x] `proposal.apply` and `preset.delete` report what they reschedule
- [x] Web Apply goes through the long-change ask/progress path
- [x] Test: a limits-only deck settings proposal reschedules 0; a retention preset change counts its decks' cards
- [x] Proposal review inventory and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Rescheduled counts from each command's `reschedules`, dry-run in order; `proposal.apply` and `preset.delete` have hooks; Apply asks first from 500.
- Notes: One list of rescheduling settings: core's `schedulerSettings` (the catalog's flags and `reschedulingSettings` removed).

---

## F06 — Deck proposals hide AI items the user can't read or reject

- **Where:** `apps/web/src/features/ai/DeckProposal.tsx:24-30` (`deckItems`: `deck.create`, `topic.create`, `topic.summary.update`, `topic.material.add`, `note.create`), `:278` (`others` excludes them), `:115-169` (topics as one-line hints), `:222-260` (toggles for `note.create` only), `:38-46` (`useDeckSummary` counts notes as "cards"); `packages/commands/src/proposal/impact.ts:386-411` (`deckOf` skips an item whose `topicId` isn't in `pathOf`, `:397,402`).
- **What:** a hard-coded set of command ids is taken out of the item list and shown only as hints.
- **Why it's a quirk:** an AI-written summary or material note is applied without its text being shown and without a checkbox. An item `deckOf` skips appears nowhere but `proposal.apply` still runs it. Breaks "AI changes are proposals the user accepts". Reversed or cloze notes make several cards but count as one.
- **Alternative:** render every item through `ItemView` (toggle and `TextChange` already exist), grouped by topic; impact reports card counts from the dry run's `cards` rows.
- **Confidence:** confirmed.

**Checklist**
- [x] Every proposal item is visible with its content and can be excluded
- [x] No item can be applied without appearing on screen (test or assertion in impact)
- [x] Card counts are cards, not notes
- [x] `deckItems` id list removed or replaced by impact data
- [x] AI proposal inventory and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Every item listed through ItemView, grouped by topic, with its checkbox; card counts from the dry run's cards.
- Notes: `deckItems` removed.

---

## F07 — "Due" and "buried" decided by different code in many places

**⚑ Needs owner decision** for interday learning (treat as due from the day start, as Anki does?) and for `prop:due` semantics (Anki excludes suspended/buried).

- **Where and how they differ:**
  - `packages/commands/src/content/search.ts:163-164` — `prop:due` uses `state.due`; never checks suspended, buried or the cram hold. The AI is told `prop:due<=0` means "due or overdue" (`search.ts:58`); `packages/ai/src/preamble.ts:29` says overdue excludes suspended; MCP instructions say nothing.
  - `search.ts:34-43` — `is:due` via `dueKind` (`packages/core/src/scheduling/study.ts:307-313`).
  - `packages/commands/src/review/queries.ts:91-99` — forecast reads the schedules `due` index, not `availableAt`: buried cards count as due today. Shown beside the queue in `apps/web/src/features/stats/Stats.tsx:493-512` ("Nothing left today" when only new cards remain).
  - `packages/commands/src/content/queries.ts:127-135` — `topicFigures` infers burial as `availableAt > due && availableAt > now`; everywhere else `buriedUntil > now`: `search.ts:40`, `queries.ts:207,551`, `proposal/impact.ts:117,511`, `export/commands.ts:204`, `review/load.ts:142`, `study.ts:308,445`. `topic.get` uses `dueKind` (`queries.ts:828`).
  - `packages/commands/src/review/commands.ts:47-122` — `nextDueAfter`/`firstDueAfter`/`nextDueAt` report a review card's exact due time; `dueKind` makes it due from its study day's start. Shown at `features/review/CaughtUp.tsx:24,40-43`.
  - Interday learning: counted as due from the day start (`study.ts:307-313,375`, `load.ts:152-156`, `queries.ts:585`, `search.ts:38`, `queries.ts:135`) but shown only at its exact time (`study.ts:542-551,600-606`); SM-2 steps ≥ 1 day stay learning (`scheduling/sm2.ts:82-87`); the export already treats them as Anki's queue 3 (`export/commands.ts:195-201`).
- **What:** one concept, several predicates.
- **Why it's a quirk:** same class as the burial bug. Via MCP, `card.dueDate.set query:"prop:due<-30"` reschedules suspended leeches and buried cards. A crammed card held till tomorrow has `prop:due=0` but isn't `is:due`. At 17:00, Caught up says "next in 22 h" for a card in tomorrow's 04:00 queue. Home says "1 learning due", Start review is empty. Topics grid and topic page can disagree after a time zone or day-start change.
- **Alternative:** one core `availability(card, schedule, view)` returning `{ dueKind, availableAt, buried }` (and `isBuried`), used by search (incl. `prop:due`), forecast, topic figures, next-due and export.
- **Confidence:** confirmed.

**Checklist**
- [x] Owner decided `prop:due` and interday-learning semantics
- [x] One core helper for buried / due kind / available-at; every listed site uses it
- [x] `prop:due` matches the decision and its AI description is accurate (search.ts, preamble, MCP instructions)
- [x] Forecast excludes buried cards (counts them on the day the burial ends)
- [x] `topicFigures` uses the same burial test
- [x] Next-due helpers report when the card enters the queue
- [x] Property or targeted tests: `is:due`, deck counts, queue and forecast agree for suspended, buried, held and interday-learning cards (≤ 3 tests, or ask)
- [x] `docs/commands/`, screen inventories and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Anki semantics (owner): `prop:due` leaves out suspended and buried; interday learning due and shown from its day's start.
- Notes: Core `availability`/`isBuried` used by search, queue, forecast, topics, next due, export. Schedule rows keep `buriedUntil`; derived version 5.

---

## F08 — Deck figures mix own/subtree, all/today, tags/topics

**⚑ Needs owner decision**: one meaning per deck figure (subtree, as Anki, or explicit own/withSubdecks pairs).

- **Where:**
  - `packages/commands/src/content/queries.ts:544-591` — `deck.list`: subtree; `new` from `deckCounts.new` (counts suspended, no limit: `packages/core/src/derive/schedules.ts:249-256`); `due`/`learning` ignore limits; `topics` = number of raw tags (`schedules.ts:255`). Its `forAi` (`:603-613`) renames `total` to `cards`.
  - `queries.ts:624,657-662` — `deck.get`: own cards only, raw tags for `byTopic`/`topTopics`.
  - `packages/commands/src/stats/queries.ts:452-487` — `stats.byDeck`: own only; vs `:176-183` and `review/load.ts:302-306` (summary, forecast, queue: subtree).
  - `queries.ts:113-124,737-739` — `topic.list` deck filter: exact tags of own cards.
  - Consumers: `apps/web/src/features/home/Home.tsx:48-50,130-133` (greeting, `Math.max(1, decks)`), `:402-407` (due sort), `:485,521-523,573,589-591` (cells from the queue); `features/decks/Decks.tsx:49,258,307,311-313`; `features/decks/DeckDetail.tsx:97,181-197,228-239`; `apps/mcp/src/endpoint.ts:50` (deck notes from `deck_get` "or" `card_count notes:true`).
- **What:** three meanings of a deck's figures shown side by side.
- **Why it's a quirk:** a parent deck with all cards in subdecks shows "Due 30 · New 20 · Total 0" in its panel and "120 cards · 14 topics" in its row. A deck of only suspended new cards sorts first under "due" and counts in "N decks today" while its row shows 0/0/0. "All 14 topics" opens 12 (status tags like `leech` count; parent topics don't). MCP `deck_list` says `new: 5000` while `review_queue_get` says `new: 20` with no explanation.
- **Alternative:** one meaning per figure; `deckCounts` keeps topic paths (`topicPathsOf`) and active-new counts; Home sorts and counts from the queue figures it shows.
- **Confidence:** confirmed.

**Checklist**
- [x] Owner decided own vs subtree (and naming of all-vs-today fields)
- [x] `deck.list`, `deck.get`, `stats.byDeck`, `topic.list` deck filter follow it
- [x] Deck topics count topic paths, not raw tags
- [x] `new` excludes suspended (or a separate available-new field) — `DERIVED_VERSION` bumped if `countOf` changes
- [x] Home greeting and sort use the same numbers as the rows; `Math.max(1, …)` gone
- [x] MCP instructions and `forAi` descriptions match
- [x] Decks/Home inventories and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Subtree everywhere (owner); new leaves out suspended; topics are paths; Home uses the queue counts.
- Notes: `deck.list` keeps `due` for review cards due today (documented).

---

## F09 — `compactForAi` drops false/null/zero, absence is ambiguous

- **Where:** `packages/commands/src/ai/views.ts:32-52` (drops `null`, `false`, `''`, `[]`, `{}`, and all-zero number objects), applied at `packages/commands/src/ai/tools.ts:96` (`?? null`); patches it forced: `packages/commands/src/content/queries.ts:244` (`untagged: true`), `:388` (tags `'none'`), `:498` (`none: true`); `withoutZeros` (`views.ts`); `packages/commands/src/settings/queries.ts:14-21`; `packages/commands/src/proposal/commands.ts:475-503`.
- **What:** generic cleanup decides what the AI sees.
- **Why it's a quirk:** `review_queue_get` with nothing due returns `null` (reads as a failure); `stats.answers.get` with no answers too. `settings_get` has no `review.buryRelated` key when off. Proposal item params lose `{value:false}`, `flag: null`, `presetId: null`; `deck.settings.update {settings:{newPerDay:0}}` loses its whole `settings`. `card.get` loses empty fields ("empty" vs "no such field"). "No tags" has three spellings.
- **Alternative:** generic cleanup removes only `undefined`; each `forAi` decides what to omit. Removes the three patches and `withoutZeros`.
- **Confidence:** confirmed.

**Checklist**
- [x] `compactForAi` keeps `false`, `0`, `null` and empty containers (or only drops `undefined`)
- [x] Views that relied on dropping decide explicitly in their `forAi`
- [x] `untagged` / `'none'` / `none: true` patches unified or removed
- [x] Test: an all-zero queue and a `false` setting reach the AI as values
- [x] Do together with F03 if convenient (same file)
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: compactForAi drops only `undefined`; the three "no tags" patches and `withoutZeros` removed.
- Notes: Done with F03 (root cause C).

---

## F10 — Withdrawing a proposal's last item leaves the AI answer stuck

- **Where:** `packages/commands/src/ai/tools.ts:164-166` (`if (entry.id === 'proposal.withdraw' && withdrawn === proposalId) proposalId = null`); `packages/commands/src/proposal/commands.ts:361-373` (`proposal.item.withdraw` on the last item discards the proposal, returns `proposalWithdrawn: true`); `:86-90` (refusal "No pending proposal …"); `packages/commands/src/ai/chat.ts:100,251-259` (the chat profile offers every tool); related: `registry.ts:321-324` (`AI_OWN_PROPOSALS`), actor checks at `proposal/commands.ts:308,337`.
- **What:** the adapter resets its proposal id by command id, and only for one of the two withdraw commands.
- **Why it's a quirk:** after the last item is withdrawn, every later change in that answer is refused; the in-app model can't override the injected id.
- **Alternative:** reset from the outcome: withdraw commands (or `bus.call`) report that the proposal closed, or the propose step starts a fresh proposal when the given one isn't pending.
- **Confidence:** confirmed.

**Checklist**
- [x] Adapter no longer branches on `proposal.withdraw`
- [x] Closing a proposal by any route lets the next change start a new one
- [x] Test: withdraw the last item, then propose another change in the same answer
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Adapter passes `startIfClosed`; a closed proposal (any route) starts a new one.
- Notes: MCP still refuses a closed proposalId.

---

## F11 — Stored proposal previews go stale; dependencies found by text search

- **Where:** `packages/commands/src/bus.ts:744-788` (preview computed once at propose time); `packages/commands/src/proposal/commands.ts:222-223` (`proposal.item.update` sets `preview: []`; its comment says interfaces re-render with `bus.preview` — none does); `:351-360` (`JSON.stringify(later.params).includes(JSON.stringify(id))`); `:141-152` (`item.reject` has no dependency check); readers: `proposal/impact.ts:465-599`, `proposal/commands.ts:485-486` (`writes` in `forAi`).
- **What:** derived impact stored in a synced row and never refreshed; dependencies inferred from serialised JSON.
- **Why it's a quirk:** editing the deck name in DeckProposal empties `deck.create`'s preview; the AI can then withdraw it although `note.create` items name its id, and Apply fails. Excluding the deck item in the checklist does the same. After an edit the review screen shows no rows; the AI sees `writes: {}`. Toggling an earlier item never refreshes later previews. False positive when a note's text contains the id; miss when a dependency goes through a redirect (`bus.ts:747-760`).
- **Alternative:** compute impact and dependencies at read time by dry-running the included items in order; or recompute stored previews whenever the item list changes. Record dependency ids explicitly (the redirect walk knows them).
- **Confidence:** confirmed.

**Checklist**
- [x] Previews are current after edit, toggle, withdraw and reject (computed at read time or recomputed)
- [x] Dependencies recorded as ids, checked on withdraw, reject and exclude
- [x] `JSON.stringify(...).includes` removed
- [x] Test: edit a created deck's name, then withdraw it while notes depend on it → refused
- [x] Do together with F05/F06 if convenient (root cause D)
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Pending proposals dry-run when read; items record `makes`; withdraw/reject/accept follow dependencies by id.
- Notes: Closed proposals keep their stored previews (an edited item there still shows empty).

---

## F12 — Search terms built by string concatenation; a second tokenizer in the web

- **Where:** built without escaping: `apps/web/src/lib/cards.ts:36,39` (`deckTerm`, `noteTypeTerm` quote only on whitespace), `apps/web/src/features/browse/Browse.tsx:457,467,479`, `features/topics/TopicPage.tsx:612,949`, `features/decks/DeckDetail.tsx:211`; wildcards in core: `packages/core/src/domain/search.ts:227-237` (`_` one char, `*` any), `:139` (unquoted word breaks at parentheses). Pills: `apps/web/src/lib/cards.ts:8-33` (`queryTerms`, `withTerm`, `withoutTerm`) vs core's tokenizer `search.ts:98-212`; callers `Browse.tsx:176-177,239,289-296,839-860`.
- **What:** the UI builds and edits queries as strings, with its own regex tokenizer.
- **Why it's a quirk:** `tag:jlpt_n5` also matches `jlpt-n5`, so a topic page's count (exact) and its card list (glob) disagree. Deck `*Fav` matches all decks ending in Fav; `Kanji(N5)` splits into a group; a `"` leaves an unclosed quote. Adding a pill to `deck:a or deck:b` applies only to `deck:b`; removing one from `(deck:a or deck:b)` leaves `(deck:a or`; removing `tag:a` from `tag:a or tag:b` leaves `or tag:b`; `-tag:a` shows as positive; `is:learn` never shows as a pill.
- **Alternative:** core exports `term(key, value)` (escapes `\ * _ " ( ) :`, always quotes) and its tokenizer with source spans; the UI shows pills only for top-level AND terms, removes by span, wraps `(${query}) ${term}` when needed. Or screens pass ids (`did:`, a topic id term).
- **Confidence:** confirmed.

**Checklist**
- [x] Core term builder with escaping; every generated term uses it
- [x] Pills derived from core's tokenizer; add/remove keep the query valid
- [x] Web regex tokenizer removed
- [x] Topic page count and card list agree for a path with `_`
- [x] Browse inventory and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Core `queryTerm` (escaped, quoted) and `tokenizeSearch` with spans; pills from top-level AND terms.
- Notes: Named `queryTerm`, not `term`. Web regex tokenizer removed.

---

## F13 — Deck names may contain `::`: ambiguous paths

**⚑ Needs owner decision**: refuse `::` in names, or treat it as a path and create the parents (Anki).

- **Where:** `packages/commands/src/content/decks.ts:29` (`deckName` = trimmed 1–100 chars), used by `deck.create` (`:112-165`) and `deck.rename` (`:168-178`); path builders: `packages/commands/src/content/lookup.ts:262-272` (`deckPath`) and a copy at `packages/commands/src/content/queries.ts:1012-1018` (`card.face.get`); split on `::`: `packages/commands/src/export/commands.ts:300`, `packages/core/src/domain/notes.ts:232` (`Subdeck`), `apps/web/src/features/review/Review.tsx:495`, `features/search/Search.tsx:156,254`, `features/stats/Stats.tsx:643`; prefix-matched: `packages/core/src/domain/search.ts:243,316,463`, `packages/commands/src/proposal/impact.ts:309-311`. Side note: deck names compared with `toLowerCase()` but no NFC; topics are NFC-normalised.
- **What:** a path is names joined with `::`, and consumers split it back.
- **Why it's a quirk:** `deck_create {name: "Japanese::Grammar"}` (natural for MCP) makes a top-level deck that `deck:Japanese` treats as a subdeck while `parentId` counts don't; a real Japanese → Grammar can coexist with the same path and merges in `card.groups.count groupBy:deck`; export re-nests it; `{{Subdeck}}` shows "Grammar".
- **Alternative:** refuse `::` (or create parents); one path builder; a migration for existing names containing `::`.
- **Confidence:** confirmed.

**Checklist**
- [x] Owner decided refuse vs create-parents
- [x] Schema / command behaviour changed; AI tool description says so
- [ ] Migration for existing decks whose names contain `::` (released: nothing lost)
- [x] Duplicate `deckPath` copy removed
- [x] NFC normalisation for deck names considered (decision noted)
- [x] `docs/commands/deck.md` and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Create parents (owner); rename takes a path from the top; deck names NFC.
- Notes: No migration (owner: no library holds a deck named with `::`). One `deckPath` builder.

---

## F14 — Undo refused because derive rewrote a card's copy of note tags

**⚑ Needs owner decision** if the fix is to remove `card.tags` from the synced row (data model change).

- **Where:** `packages/core/src/derive/index.ts:30-66` (`copyNoteTags` writes `card.tags` through derived writes, not recorded in the run's changes); `packages/store-sqlite/src/store.ts:224-240`; `packages/commands/src/bus.ts:262-284` (`holds` compares whole synced rows with the step's after-image) and `:520`.
- **What:** a synced row carries a derived copy that changes outside any step.
- **Why it's a quirk:** flag a card; later its note is retagged (through sync, or a step undone out of order from History); undoing the flag reports "changed since" though nothing touched the card's own data.
- **Alternative:** leave derived fields out of `holds`; better, no derived copy on a synced row (the schedule row already has `tags`/`topics`).
- **Confidence:** confirmed by reading; not run.

**Checklist**
- [x] Reproduced with a bus test (or noted why not reproducible)
- [x] Fix chosen (exclude derived fields from `holds` vs remove the copy) — owner consulted for the latter
- [x] Undo test: flag, sync-retag the note, undo flag → succeeds
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Exclude derived fields from `holds` (owner); `card.tags` stays on the row.
- Notes: Reproduced with a two-device bus test first.

---

## F15 — New-card position computed about five ways

- **Where:**
  - `packages/commands/src/content/search.ts:235-251` (`newPositions`: library-wide, siblings made in one run share a rank, suspended included) → Browse Position, `prop:pos`, `first`, sort by position/due, MCP `position`.
  - `search.ts:306-309` (`queueKey`: per card) → reposition tie-break and no-op check (`content/cards.ts:261,319-320`), impact's `queueRanks`.
  - `packages/core/src/derive/schedules.ts:230-236` (`newOrder`, null when suspended/deleted) → queue and export via `newOrderOf` with `'￿'` (`packages/core/src/scheduling/study.ts:272`) and a `${newOrderOf}|${id}` key (`:396-397`); export comparator never returns 0 (`packages/commands/src/export/commands.ts:171-174,189`).
  - `packages/commands/src/proposal/impact.ts:191-227` (`queuePlaces`: rank within deck, suspended counted).
  - `search.ts:345` (`1e15 + position`); `content/cards.ts:254` (`FRONT_POSITIONS = 1e11`, must fit `newOrderKey`'s 12-digit pad, `packages/core/src/tables.ts:479`).
  - Reposition random: `search.ts:337-338` hashes `seed:card.id`, splitting a note's cards, against `content/cards.ts:291` ("a note's cards stay together") and `:294`.
  - Import: `packages/commands/src/import/commands.ts:665-671` gives only new Anki cards an `order`; `packages/anki/src/collection.ts:372` parses `originalPosition`, unused; export writes `originalPosition: null` (`export/commands.ts:226`).
- **What:** one concept, several formulas.
- **Why it's a quirk:** suspended new cards export last in arbitrary order with an Anki `due` unlike Browse's position. Proposal review's "place 3 in its deck" counts cards the queue skips. Random reposition scatters siblings. On an Anki import, studied cards rank after all new ones, undermining `prop:pos<=2000` / `first:{count:2000}` (progress.md:197).
- **Alternative:** one core position function over the card row (order, else created HLC + position, one sibling rule) for search, export, reposition and impact; shuffle by note; import and export `originalPosition`.
- **Confidence:** confirmed.

**Checklist**
- [x] One position function; all listed consumers use it
- [x] Export keeps suspended new cards' positions, ties stable
- [x] Random reposition keeps a note's cards together
- [x] Anki import maps `originalPosition` to `order` for studied cards; export writes it back
- [x] Magic offsets (`1e15`, `1e11`) replaced or documented with the constraint they encode
- [x] Test: positions agree between Browse (`prop:pos`) and an export round trip
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: One core position function (`newCardOrder`, `newPositions`); sibling rule per run and note.
- Notes: Export writes positions, import reads `originalPosition`; shuffle by note; offsets named. import.md updated.

---

## F16 — Answer, plain text and media references recovered from HTML several ways

- **Where:**
  - Answer split: `apps/web/src/components/CardFace.tsx:131-143,174` (DOM, top-level `hr#user-content-answer`, depends on the sanitiser's id prefix); `packages/commands/src/content/queries.ts:228-232` (regex on the raw back, any depth, needs `id` first); `packages/commands/src/content/checks.ts:41-77,103-111,146-151` (back minus front prefix; cloze answers by counting `<span class="cloze">`, fields' spans renamed to `x-span`; `/\{\{c\d+::/`); `packages/commands/src/ai/explain.ts:13-22,79,216` (whole back).
  - Plain text: `packages/core/src/domain/templates.ts:198-208` (`stripHtml`, keeps `<script>`/`<style>` bodies, 6 entities) used by `content/render.ts:47,61`, `ai/explain.ts:13`, `ai/generators.ts:167`, `content/checks.ts:9`, `content/noteTypes.ts:483-487`, `content/selection.ts:76`, `export/commands.ts:457`; `packages/core/src/domain/text.ts:23-45` (`plainText`) used by `ai/digests.ts:78,281`, `content/queries.ts:225-226,305`; web `apps/web/src/lib/cards.ts:43-51` (`stripHtml(markdownToHtml(stripHtml(x)))`, reads HTML-format fields as Markdown); `features/ai/ContextPicker.tsx:117-120` (raw `card.front`).
  - Media: `packages/markdown/src/index.ts:259-280,323-340`; `CardFace.tsx:78-100` (fonts); `packages/commands/src/import/commands.ts:407-419,511,235-246` (quoted `src` only, fields only, note types written before renames are known); `packages/commands/src/library/deleted.ts:4-30,80-89`; `packages/commands/src/export/commands.ts:327-331` (`text.includes(file.name)` over fields only); duplicated name regex `content/media.ts:56` / `NAME_END` in `library/deleted.ts:5`.
  - Sort: `content/search.ts:349-350` (Front sorts by all fields joined, raw).
- **What:** meaning recovered from HTML strings by different code per consumer.
- **Why it's a quirk:** a template with the answer line inside a `<div>`: Review shows the whole back, the AI gets the part after it. Browse's Front shows template JS; "What does <div> do?" becomes "What does  do?". Ruby searches as `漢字かんじ`, reads as `漢字(かんじ)`. Export leaves out fonts referenced by CSS/templates; an imported `_font.ttf` rename isn't applied to templates; "a.png" matches "data.png". Reversed cards sort by the other side.
- **Alternative:** core's renderer returns `{ question, aboveLine, answer, clozes, media }` as data; one `plainText`/`fieldText(value, format)`; one `mediaReferences(noteType, fields)` for import rename, purge and export.
- **Confidence:** confirmed.

**Checklist**
- [x] Renderer returns structured parts; Review, AI views and checks read them
- [x] One plain-text function; `stripHtml` kept only inside the `text:` template filter (or removed)
- [x] One media-reference function; import renames templates and CSS too; export includes template/CSS media
- [x] Browse Front sort uses the displayed text (or is renamed "sort field")
- [x] Tests: nested answer line, template-referenced font in export (≤ 3 or ask)
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Renderer returns parts; `plainText`/`fieldText`; `mediaReferences` for import, purge, export.
- Notes: Purge keeps `_` media (Anki). `stripHtml` stays exported for an existing test.

---

## F17 — A deck's preset resolved three ways

- **Where:** `packages/commands/src/content/search.ts:83-93` (`preset:` walks every parent regardless of `inheritFromParent`, stops at a deleted preset); `packages/core/src/scheduling/study.ts:112-151` (`presetOf`/`inheritedFrom`: follows parents only with `inheritFromParent`, skips deleted presets); `packages/commands/src/proposal/impact.ts:315-316` and `packages/commands/src/content/presets.ts:125-143` (direct decks only); `packages/commands/src/ai/digests.ts:376-378` (prints the preset id, deleted ones included).
- **What:** "which preset does this deck use" has three answers.
- **Why it's a quirk:** subdeck B (`inheritFromParent: false`, no preset) under A (preset P): `preset:P` finds B's cards, yet B studies with global settings; bulk commands by `preset:` act on it. A deck whose preset was deleted matches nothing though it inherits.
- **Alternative:** core exports "effective preset of a deck"; search, impact, preset counts and digests use it.
- **Confidence:** confirmed.

**Checklist**
- [x] One core function for the effective preset
- [x] `preset:` search, impact, `preset.list`/`get` counts and digests use it
- [x] Test: non-inheriting subdeck not matched by `preset:` of its parent
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Core `effectivePresetOf`; search, preset counts, impact, digests and export use it.
- Notes: `deck.list`/`deck.get` `presetId` stays the deck's own (what the picker edits).

---

## F18 — "Today" computed in the UI, by calendar days, in several components

- **Where:** `apps/web/src/lib/format.ts:6-10,76-80` (`daysAgo` from local midnights) used by `features/browse/Browse.tsx:622,806-807`, `features/search/Search.tsx:216-217`, `features/topics/TopicPage.tsx:652`, `features/ai/ProposalReview.tsx:149`; `features/editor/DueDateDialog.tsx:20-24,41-44,70` (calendar default and minimum; `card.dueDate.set` reads a study day, `packages/commands/src/content/cards.ts:224-228`); `features/home/Home.tsx:33,98,115,154-157,310-311,347-362` (raw `Intl` zone without the device's `knownTimeZone` fallback, `packages/commands/src/device.ts:81`; session-is-today; 30-day retention re-derived); `features/stats/Stats.tsx:384-386` (`review.forecast.get {days:1}` only to learn today); `features/topics/TopicPage.tsx:774-781` (local calendar, "near enough"); weekday maps copied in `Home.tsx:310`, `Stats.tsx:30`, `packages/commands/src/stats/queries.ts:367`, `packages/commands/src/review/queries.ts:329`; `packages/commands/src/export/commands.ts:107,147` (own `daysBetween`; `todayStart = dayEnd - DAY_MS`, wrong on DST days); `packages/core/src/derive/buckets.ts:4-8` (15-minute buckets) vs `packages/commands/src/settings/catalog.ts:46,70-77` (any HH:MM); other boundaries: `packages/core/src/scheduling/index.ts:125` (cram hold uses the review's UTC offset — documented), `packages/commands/src/import/mapping.ts:155` (`ankiDueOf` = creation + days × 24 h).
- **What:** study-day logic in components and in ad-hoc arithmetic.
- **Why it's a quirk:** with day start 04:00, at 01:30 Browse says "today" for a card that isn't due; the due-date dialog won't offer the current study day and its "tomorrow" is two study days away. Topic bars put a zero bar for a day that hasn't started. `dayStart` 04:10 puts 04:10–04:15 reviews on the previous day in stats and streak but today in the queue. On an unknown time zone, Home throws while commands fall back to UTC.
- **Alternative:** queries return `today`, due study day / days-from-today, and zero-filled day series; the UI only formats. Restrict `dayStart` to quarter hours. Use `studyDayStart` instead of `dayEnd - DAY_MS`.
- **Confidence:** confirmed.

**Checklist**
- [x] Queries expose today's study day (and a card's due study day) — UI stops computing them
- [x] Browse/Search/Topic/Proposal due labels use query-provided days
- [x] Due-date dialog default and minimum in study days
- [x] Home and Stats stop deriving today, session-is-today and retention themselves
- [x] `dayStart` schema restricted to quarter hours (migration for odd stored values)
- [x] Export uses `studyDayStart`; Anki due mapping respects day start (decision noted)
- [x] `docs/progress.md` and affected inventories updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: `review.today.get`, `dueInDays`, zero-filled heatmap, `stats.retention.recent.get`; day start a quarter hour, older values read rounded.
- Notes: Rounding in core's setting schema, rows untouched. Anki due maps by study day. Past-event labels still use calendar days.

---

## F19 — A review's kind frozen at grading time on a synced row

**⚑ Needs owner decision** (Anki stores the revlog type; deriving it changes `data.md`'s derived-data story).

- **Where:** `packages/commands/src/review/commands.ts:318,331` (`previousState` from the grading device's local schedule); `packages/core/src/schemas/review.ts:87-89` (`reviewKind`); readers: `packages/core/src/derive/buckets.ts:19`, `packages/core/src/scheduling/study.ts:338-350` (daily limits), `packages/commands/src/review/queries.ts:164-215` (session stats).
- **What:** a derived fact stored on a synced row.
- **Why it's a quirk:** two offline devices grade the same new card; after sync the replay treats the second as a learning step, but both rows say `new`: "learned 2", and both count against the new-card limit. A late older review or a learning-steps change gives the same disagreement.
- **Alternative:** compute the kind during the replay (into buckets / schedule rows); keep the stored value only as a fallback for imported reviews.
- **Confidence:** confirmed by tracing.

**Checklist**
- [x] Owner decided stored vs derived
- [x] If derived: replay computes the kind; buckets, limits and session stats use it; `DERIVED_VERSION` bumped
- [x] Property test: concurrent offline grading of one card gives the same counts in any arrival order
- [x] `docs/architecture/data.md` (approved) and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Derived (owner): the replay writes `reviewKinds`; imported reviews keep their kind.
- Notes: Stats terms (F20) read the replay's kind too. data.md updated (approved).

---

## F20 — Stats terms with several definitions under one label

**⚑ Needs owner decision** on canonical definitions and names (renaming result fields affects MCP clients).

- **Where:**
  - `lapses`: scheduler count on a card (`packages/commands/src/content/queries.ts:214`); review-kind Again in a session (`packages/commands/src/review/queries.ts:164,288,304`); any non-cram Again in `stats.byTopic`/`topic.weakSpots` (`packages/commands/src/stats/queries.ts:511,563-571`) and the AI trend digest (`packages/commands/src/ai/digests.ts:402-410`).
  - "Learned": every first answer incl. Again (`stats/queries.ts:309,354`) vs new and not Again (`review/queries.ts:207`).
  - "Mature": a count (`stats/queries.ts:310`, `topic.get` states), a 0–1 share (`stats/queries.ts:475`), 0–100 as `maturity` (`content/queries.ts:587`); `ai/digests.ts:371,393` converts.
  - `due`: review only in `deck_list` (`content/queries.ts:585-586`), review + learning in topics (`:757,828`), a timestamp on a card.
  - `notes` in `search.results.get` topics (`content/queries.ts:940`) counts material notes.
  - Retention "mature-state" (`stats/queries.ts:72-79`, `review/queries.ts:168`, `Home.tsx:338`) counts every review-state card; `retentionOf` duplicated (`review/queries.ts:169`, `stats/queries.ts:81`); the session's retention has no `graded`.
  - Weak spots twice: `stats/queries.ts:525-577` (top 10, ties by last lapse) vs `ai/digests.ts:232-260` (top 15, ties by answers); 30 days written three times (`stats/queries.ts:528`, `digests.ts:200` `WEAK_DAYS`, `ai/analyses.ts:117`); `deckSubtreeIds` (`digests.ts:422`) duplicates `deckSubtree`.
- **What:** one label, several computations.
- **Why it's a quirk:** Stats, the session summary, the topic page and the AI digest disagree on the same answers; the AI is told to "use these numbers rather than counting". `mature: 0.4` reads as 0.4 cards. The topic page and "Ask AI why" list different weak cards.
- **Alternative:** one definition per term in core (next to `reviewKind`), or distinct names (`again` vs `lapses`, `matureShare`).
- **Confidence:** confirmed.

**Checklist**
- [x] Owner agreed definitions and names
- [x] Core helpers for lapses/again, learned, mature share, retention, weak spots
- [x] All listed queries and digests use them; duplicates removed
- [x] AI-visible field names consistent; MCP descriptions updated
- [x] `docs/progress.md` and Stats inventory updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Distinct names (owner): `again` vs `lapses`, `matureShare`, one learned rule, one retention, one weak-spots ranking.
- Notes: MCP fields renamed; deck sort value `maturity` kept (stored view state).

---

## F21 — The card editor's Save runs three commands

- **Where:** `apps/web/src/features/editor/CardEditor.tsx:98-111` (`note.update`, then `note.tags.update`, then `card.deck.set`), `:150-158` (⌘S), `:38-43` (`sameDraft` by `JSON.stringify`, key-order sensitive).
- **What:** the UI works out what changed and calls up to three commands.
- **Why it's a quirk:** three undo steps (⌘Z after Save takes back only the deck move); a failure part-way leaves the card half saved with the draft still dirty; a key the draft added counts as a change.
- **Alternative:** one command for the edit (or one calling the three through `ctx.execute` in one run, one undo step); the diff stays in the command.
- **Confidence:** confirmed.

**Checklist**
- [x] One bus call per Save, one undo step
- [x] Command added or extended (registered, catalogued, idempotent)
- [x] Undo test: one undo reverts fields, tags and deck together
- [x] Editor inventory and `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: `card.update` runs the three through `ctx.execute` in one run; ⌘S moved to it.
- Notes: ai: never (the AI keeps the three commands).

---

## F22 — Side effects and UI behaviour keyed on command-id lists

- **Where:**
  - `apps/web/src/app/host.ts:79-84` (long commands except `ai.chat.*`), `:242-264` (prune files after `library.deleted.purge`/`deck.purge`; drop package after `import.run` with `params.step.kind === 'finish'` or `import.abort`), `:290-295` (sources a query read, by id).
  - `apps/web/src/app/device.ts:225-237` (undo toasts only when the page called `app.undo`/`app.redo`).
  - `apps/web/src/features/sync/controller.ts:66-82,184-191,218,246-249,450-457` (`AFTER_PROPOSAL`, `LIVE_SETTINGS`, `'review.end'`, `sync.` prefix; attach/merge rule; `device.setMeta` outside the bus; any `TypeError` read as offline; `settings['sync.media'] !== false`).
  - `apps/web/src/features/palette/Palette.tsx:38-63,91,103-113,140-169,215-250,357,601-611` (lists, `id.slice(9,-4)`, groups, pickers, retention percent guess).
  - `packages/commands/src/proposal/impact.ts:122-179` (kinds by id prefix/suffix, JSON comparison of `fields`: `preset.rename` reads as a setting, a retagging `topic.rename` as a retag, `deck.settings.reset` as `change`), `:441-453` (split = source chat's `task === 'fix'`, read from this device's chats).
  - `apps/web/src/features/ai/ProposalReview.tsx:30-47,311,338,354,446,555`; `DeckProposal.tsx:39,226,314`.
  - `apps/web/src/features/ai/Messages.tsx:26` ("Memory hook:" English), `:100,220` (`startsWith('Proposed to the user')`, must match `packages/commands/src/ai/tools.ts:175,324`), `:103` (array ⇒ "N results"), `:221` (`/_(list|get|search|count)$/`); `features/ai/Explain.tsx:13-35` (`JSON.parse` of results cut at 20,000 chars, `tools.ts:14,85-89`).
  - `apps/mcp/src/endpoint.ts:74` (hides two `ai: 'run'` queries); `packages/commands/src/ai/chat.ts:102-261` (unchecked id lists per task).
  - `packages/store-sqlite/node/server.ts:477-483` (`tbl IN ('media','materials')` vs `packages/core/src/files.ts:12-20` `filesOf`); `apps/server/src/files/collect.ts:42` (picture hash parsed from a URL built in `apps/web/src/app/host.ts:203`, checked by `endsWith` in `apps/server/src/files/routes.ts:80`).
  - `packages/commands/src/ai/tools.ts:210-227` (`changeCount` keeps its own table list).
- **What:** behaviour hangs off id strings, param shapes and message text instead of declared properties.
- **Why it's a quirk:** renaming a command or nesting it under `ctx.execute` silently drops the behaviour; a new create or edit command gets the wrong tag or loses Edit; long explanation sources are never listed; a translated label breaks the memory-hook callout; a new table with files would have its blobs collected.
- **Alternative:** declarative command properties returned by `command.list` (`frees: 'files'`, `syncAfter`, group, picker kind, setting key, unit); structured tool-result parts (`kind`, `proposalId`, `materialId`); a per-command `describe` hook for impact and a split marker on the proposal row; core exports the tables holding files; the picture hash as its own field.
- **Confidence:** confirmed.

**Checklist**
- [x] Command metadata added (list which properties) and consumers switched: host, device, sync controller, palette
- [x] Impact classification from a per-command hook, not id strings
- [x] Chat tool results carry structured kind/proposal/material info; Messages and Explain stop parsing text
- [x] Server file GC uses core's list of file tables
- [x] MCP/task exposure lists checked against the registry (or derived)
- [x] Split into several PRs if large; note which parts are done here
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: Declared `effects`, `palette`, `setting`, `sources`, `impact`; structured tool-result `info`; core `fileTables`, `picturePath`.
- Notes: Left: the "Memory hook:" text match (model output, not a tool result); the sync controller's attach/merge rule and TypeError-as-offline.

---

## F23 — Rules copied into the UI as literals (shortcut hints, settings, defaults)

- **Where:**
  - Shortcut hints typed by hand though every key can be rebound (`Palette.tsx:358-360,622-660`): `apps/web/src/features/review/Review.tsx:290,302,311,438,784`, `SessionComplete.tsx:79`, `browse/Browse.tsx:286`, `editor/CardEditor.tsx:284`, `create/NewCard.tsx:238`, `search/Search.tsx:267,278,420,536`, `palette/Palette.tsx:753,886`.
  - Settings ranges copied: `apps/web/src/features/settings/StudySettings.tsx:87-95,103,112,136,192,209`, `Preferences.tsx:172-173,238,255` vs `packages/core/src/schemas/content.ts:75-107`, `packages/commands/src/settings/catalog.ts:130,147,163`.
  - Loading fallbacks contradict defaults: `bury ?? false` (`Preferences.tsx:249`, `Settings.tsx:179`), `showIntervals ?? false` (`Preferences.tsx:273`, `Settings.tsx:188`), `resume ?? false` (`Preferences.tsx:149`) — catalog defaults are true.
  - `features/decks/PresetDialog.tsx:51-58,74-115` (hand-picked scheduler keys vs `packages/core/src/scheduling/reschedule.ts:11-30`; fake deck row `as never`; re-implemented ask threshold).
  - `features/create/NewDeck.tsx:123-143` (`newPerDay: 20` vs `DEFAULT_NEW_PER_DAY`, "From its parent" preset the deck won't have, parent-colour default).
  - `features/ai/DeckProposal.tsx:96-100` (copies `deck.create`'s colour rule, `'blue'`, `packages/commands/src/content/decks.ts:127`); `features/settings/rows.tsx:22-23` (`` `settings.${key}.set` `` bypasses the typed map).
  - `features/review/Review.tsx:574-587` (preview intervals from `PREVIEW_DELAYS`; `review.intervals.get` doesn't take a session).
  - Literals: `lapses >= 3` (`TopicPage.tsx:657`, `Browse.tsx:637,814`, `Search.tsx:215`); mastery thresholds (`home/Home.tsx:668-673` vs `components/Topic.tsx:17-23`); `EDIT_LIMIT 500` (`browse/BulkBar.tsx:45` vs `packages/commands/src/ai/generators.ts:173`, `conversation.ts:24`); media-name regex and 200 chars (`editor/MarkdownField.tsx:121-124` vs `packages/commands/src/content/media.ts:53-56`); created-sort default (`Browse.tsx:347,685` vs `search.ts:378`); built-in note type ids (`lib/noteTypes.ts:11`); provider cache 5 min (`ai/AskAi.tsx:41`).
- **What:** package rules re-typed in components.
- **Why it's a quirk:** a rebound key shows the old hint; switches flash Off then On; a new scheduler setting is read by core but not shown in the preset dialog; a changed limit in one place silently diverges.
- **Alternative:** `<CommandKeys id scope>` reading effective keys from `command.list`; validate with `settingSpecs[key].schema` / `presetSettings.shape[key]` and take defaults from `settingSpecs[key].default`; `preset.get` returns `effective`; `review.intervals.get` takes `sessionId`; shared constants exported from packages.
- **Confidence:** confirmed.

**Checklist**
- [x] Shortcut hints rendered from effective bindings
- [x] Settings ranges and defaults read from the specs; loading fallbacks use catalog defaults
- [x] `preset.get` returns effective settings; PresetDialog stops rebuilding them
- [x] New-deck preview from a query (or core defaults)
- [x] Preview intervals from the query
- [x] Shared literals exported from packages and imported by the UI
- [x] `docs/progress.md` updated

**Mitigation log**
- [x] Claimed · [x] In progress · [x] Done · [ ] Won't fix / not a bug
- Agent: Claude (audit fleet)
- Branch / PR: audit/logic-quirks
- Decision: `CommandKeys` from effective bindings; settings validated by their schemas with catalog defaults; `preset.get` effective; `review.intervals.get` takes a session; shared constants exported.
- Notes: Left: `RECALCULATE_ASK` in LongChange, the settings rows' id template, New deck's "From its parent" label.

---

## F24 — Smaller items

Each sub-item has its own status box and comment line. Promote one to its own section if it grows.

- [x] **a. `proposal.get` depends on the caller** — `packages/commands/src/proposal/commands.ts:427` (`if (!isExternal(ctx.actor)) return {...proposal, cards: [], only: null}`), `:492` (`accepted` → `included`/`excluded`). Cat 8. Alternative: an explicit param (`withCards`) and `forAi` choosing what to show. *Confirmed.*
  - Notes: Done: `proposal.get` is the same for every caller; `forAi` decides.
- [x] **b. "Browse these cards" opens at most 200** — `packages/commands/src/proposal/impact.ts:24-25,541,578` (`LISTED = 200`); `apps/web/src/features/ai/ProposalReview.tsx:235,770`, `PendingChanges.tsx:166-167`, `AskAi.tsx:304` (`cid:${ids.join(',')}`). Alternative: impact returns a Browse query or the full id list. *Confirmed.*
  - Notes: Partial: each item gives a Browse query of all its cards, capped near 540 by the URL limit; beyond that is in progress.md Later.
  - Notes: Follow-up (proposal-followups): Browse opens on `proposal:<id>/<itemId>`, a search term for the cards a change changes, so no URL limit.
- [x] **c. "Sign in again" detected by English error text** — `packages/data/src/sync/http.ts:139-143` (`/re-?authenticate|session expired/i`), `apps/web/src/features/account/fresh.tsx:25-26` (`/sign in again/i`), `apps/server/src/auth/routes.ts:74`, `auth.ts:310`. Alternative: an error code. *Confirmed.*
  - Notes: Done: error code `freshSignInRequired` (server reason `freshSignIn`).
- [x] **d. `highlight.cardIds` back-reference never maintained** — `packages/commands/src/content/notes.ts:170,177-186`; read at `apps/web/src/features/material/DocumentViewer.tsx:306,308,828`. Not pruned on card/note/deck delete or purge, not updated for cards added later; `note.create` rewrites the whole highlight row. Alternative: store the highlight id on the note's `source`, derive at read time. *Confirmed.*
  - Notes: Done: note source `highlight:<id>`, cards derived at read time; old `cardIds` read as a fallback, never written.
- [x] **e. Daily limits computed twice** — `packages/commands/src/review/load.ts:129-147,158-166` (deleted cards counted, notes claimed in deck order) vs `packages/core/src/scheduling/study.ts:362-403` (live only, due order); `load.ts:261` (10-row margin). Leftovers from the burial change: `studiedToday.notes` unused (`study.ts:337-351`), stale comment at `load.ts:126-128`. Alternative: compute limits and claims once in the loader and pass them in. *Confirmed (deleted-card divergence); sibling under-fill suspected.*
  - Notes: Done: studied-today counted once in the loader, deleted cards included (as Anki).
- [x] **f. Browse Select all loads every card** — `apps/web/src/features/browse/Browse.tsx:131,165-172,183-187`, `features/browse/cards.ts:48-64`, `BulkBar.tsx:68-78,94-99` (stale snapshot; second note-type change uses the old type); `ui.browse.selection.set` drops unloaded ids. Alternative: selection as ids or a query; bulk commands take `{ query }`. *Confirmed.*
  - Notes: Done: selection as ids; bulk bar reads cards live through `card.list`.
- [x] **g. Topics re-does `topic.list` on the client** — `apps/web/src/features/topics/Topics.tsx:62-70,82-83,544-553,688-694` (sort, filter, search; phone counts "with material" by descendants, tabs by own); node types redeclared with `as` casts (`TopicTree.tsx:15-25,71`, `lib/decks.ts:8-21`, `Decks.tsx:62`, `Stats.tsx:100`, `CustomSession.tsx:32-36`, `ImportDialog.tsx:396`). Alternative: per-filter counts and direction from the query; exported node types. *Confirmed.*
  - Notes: Done: `topic.list` descending, `topic.count`; node types exported.
- [x] **h. Onboarding decided in a UI hook that runs a command from an effect** — `apps/web/src/features/onboarding/HowToStart.tsx:25-89`. Alternative: `onboarding.state.get` query, auto-complete as a command. *Confirmed.*
  - Notes: Done: `onboarding.state.get`; "set up" derived from the rows, no command from an effect.
- [x] **i. Invalid stored setting reads as default and can't be overwritten with it** — `packages/commands/src/settings/read.ts:12-16`, `settings/commands.ts:41-43,52-53`; `schedulerDefaults` uses the raw value (`packages/core/src/scheduling/reschedule.ts:27`). *Suspected edge.*
  - Notes: Done: setters compare with the stored row; scheduler schemas in core.
- [x] **j. Command properties that don't match behaviour** — `export.run` and `stats.export` are `writes: true` but write nothing (`packages/commands/src/export/commands.ts:390,426`); `deck.create` accepts an ignored `start` (`content/decks.ts:124-125`); `card.dueDate.set` without `changeId` isn't idempotent (`content/cards.ts:152-158`); `checkProposal` compares problems by code only (`bus.ts:783`); `changedSince` uses `JSON.stringify` while `holds` uses `sameJson` (`bus.ts:389` vs `280`); `writeProposal` dedupe scans closed proposals, so a reused MCP `retryId` returns an old item (`proposal/commands.ts:79-84`). *Confirmed.*
  - Notes: Done: exports `writes: false`, `deck.create` drops `start`, `card.dueDate.set` repeats safely, problems by subject, `changedSince` uses `sameJson`, retries join only pending proposals; reposition no-op via F15.
- [x] **k. Magic values and duplicated sentinels** — `@passkey.invalid` ×3 (`apps/server/src/auth/auth.ts:328`, `apps/server/src/mcp/routes.ts:105`, `apps/web/src/lib/auth.ts:62`); 24 h clock-ahead ×3 (`packages/core/src/hlc.ts:37`, `packages/data/src/sync/service.ts:66`, `packages/data/src/chats/service.ts:60`); fixed 200 MB `MAX_FILE` and own `mediaId` regex in `packages/store-sqlite/src/libraryFile.ts:16,118` vs configurable `FILES_MAX_SIZE` and `isFileHash`; two `FIELD_CHARS` (1500 in `ai/details.ts:37`, 160 in `ai/digests.ts:54`); `LIST_TEXT 300` vs `FACE_TEXT 150` (`content/queries.ts:222`); MCP retry key `mcp:${client}:${retryId}` (`ai/tools.ts:314`); dead `syncLocked` error code (`errors.ts:15`). *Confirmed.*
  - Notes: Done, except the MCP retry key (built once, commented).
- [x] **l. AI output size: only one list paged; cut advice can be impossible** — `firstRows` used only by `topic.list` (`content/queries.ts:784`); `stats.byTopic.get`, `stats.byDeck.get`, `deck.list`, `topic.tree.get`, `settings.get` uncapped, cut mid-JSON at 20k/100k (`ai/tools.ts:85-89`) with advice to use a filter or limit they don't have; Explain-a-trend loads `stats.byTopic.get` up front (`ai/chat.ts:229-230`). *Confirmed.*
  - Notes: Done by a generic cut by shape (first rows, then excerpts); per-query paging left (Later).
- [x] **m. AI card view drops which card of the note it is** — `cardForAi` (`content/queries.ts:235-256`) omits `slot`; `card.get` gives fields but no faces; `position` always missing (null, then dropped). *Confirmed.*
  - Notes: Done: cards say which card of the note (`card`); `position` omitted where not computed.
- [x] **n. Reschedule-count threshold on a different count** — `review.reschedule.count` (`review/queries.ts:421-440`) counts live cards from `deckCounts`; the reschedule (`derive/schedules.ts:555-556`) recomputes every card in the deck, deleted ones included. Time estimate is library-wide over 30×24 h (`review/queries.ts:56-60`). *Confirmed, low impact.*
  - Notes: Done: counts every card row of the affected decks, deleted ones included.
- [x] **o. MCP `openStore` wipes the library on any open error** — `apps/mcp/src/libraries.ts:67-78`, not just a layout mismatch. *Confirmed.*
  - Notes: Done: MCP remakes its library only on `LayoutError`.
- [-] **p. "Temporary till release" layout-2 upgrade paths still present** — `packages/store-sqlite/src/rows.ts:92-120`, `libraryFile.ts:57-61`. *Confirmed.*
  - Notes: Won't fix: layout-2 paths stay (layout 3 landed the day before release); storage.md says why.
- [x] **q. Scheduler-input cache never hits** — keyed on the `tables` object (`packages/core/src/derive/schedules.ts:45-56`), but `derivedWrites` builds a new one per write (`packages/store-sqlite/src/store.ts:224`); comment "once per batch" is false. *Confirmed.*
  - Notes: Done: one `derivedWrites` per transaction, so the cache hits.
- [~] **r. Failed reads look like loading; other read workarounds** — `apps/web/src/lib/read.ts:136-139` (logs only; a `notFound` card leaves `CardEditor.tsx:211` blank); `features/review/Review.tsx:535-539` (swallowed `card.get` error shows "New"); several keep-last-answer mechanisms (`read.ts` `keep`/`KEPT_ANSWERS`, `useLastAnswer` `read.ts:236-240`, `Search.tsx:101-110`, `Review.tsx:543-545`; documented, but keeps stale data after an error); `useMinute` polling (`read.ts:223-230`) though `nextDueAt` is known; media URL cache never cleared (`lib/media.ts:6-8,23-25`, suspected). *Confirmed except the media cache.*
  - Notes: Partial: editor says a card is gone; Review no longer shows "New" on a failed read. Keep-last-answer mechanisms kept (deliberate); media cache not a bug.
- [~] **s. Small one-offs** — `liveTopics` filters status-tag topics on every read instead of migrating (`content/lookup.ts:58-61`); `ai.chat.list` treats `title !== ''` as "has a message" (`ai/chat.ts:682`); `review.session.get` echoes `cursor` as `cardsFrom` for `forAi` only (`review/queries.ts:224,232`); `useItemTitle` strips HTML from Markdown with `/<[^>]*>/g` (`ProposalReview.tsx:354`); `CommandCall` detects a missing translation by `t(key) === key` (`:446`); `Topics.tsx:270-273` strips Markdown with a regex; `ExportForm.tsx:24-31` encodes scopes as `deck:<id>` strings; `NoteTypePreview.tsx:77-78` puts the sample cloze in `fields[0]`, not the template's cloze field; `ImportDialog.tsx:395-413` predicts merges by lower-cased untrimmed path, unlike the import's naming (`import/commands.ts:264`); `export/commands.ts:314` parses the guid out of `note.source` `'anki:…'`; `export/commands.ts:452-458` names a card by its note's first field. *Confirmed.*
  - Notes: Partial: NoteTypePreview cloze field, ImportDialog naming, Topics/title stripping via the renderer; won't fix: liveTopics filter, chat-list title rule, ExportForm scope strings, guid parse.
- [x] **t. Suspected, need a reproduction first** — deck parent cycles from concurrent offline `deck.move`s would hang `deckPath` (`content/lookup.ts:262-272`, `queries.ts:1013-1017`) and overflow `deckSubtree` (`lookup.ts:248-259`); `deck.move` checks only the local subtree (`content/decks.ts:199-209`). Topic rows and tags drift through sync (`content/topics.ts:31-53,291-308`; documented for `untagNotes: false`). Anki multi-number clozes `{{c1,2::…}}` unsupported (`core/domain/templates.ts:226`). Chats merge by device wall-clock ms, last arrival wins ties (`packages/data/src/chats/service.ts:150-160`; separate chat sync is documented). *Suspected.*
  - Notes: Deck cycles and `{{c1,2::}}` reproduced and fixed; topic/tag drift fixed on branch `topics-from-tags` (owner: topics derived from tags); chat ties not a bug.

---

## Root causes

Fixing a root cause may resolve several findings at once. Tick a group when its shared fix is in; the findings still need their own boxes ticked.

- [x] **A. No single core definition of a card's availability** (buried, due kind, available-at, next due). → F02, F07, F08 (new/due part), F24e. *Shared fix:* `availability(card, schedule, view)` in core, used by search, counts, queue, forecast, topics, export.
  - Notes: Core `availability`/`isBuried` (F02, F07, F24e).
- [x] **B. Queries don't return "today"** — the UI computes calendar and study days itself. → F04, F18, F20 (Home retention). *Shared fix:* queries return today's study day, due study days, "session in progress".
  - Notes: `review.today.get`, `dueInDays`, `inProgress` (F04, F18).
- [x] **C. Generic AI cleanup instead of per-view decisions** — `compactForAi` sniffs HTML and drops empties. → F03, F09, F22 (chat text parsing), F24l, F24m. *Shared fix:* `compactForAi` only drops `undefined`; each `forAi` decides; structured tool-result parts.
  - Notes: compactForAi drops only undefined; per-view decisions; tool-result `info` (F03, F09, F22, F24l, F24m).
- [x] **D. Proposal impact stored, or guessed from command ids** — instead of computed by the commands themselves. → F05, F06, F10, F11, F22 (impact classification), F24a, F24b. *Shared fix:* per-command `describe`/`reschedules` hooks; impact and dependencies computed at read time from a dry run.
  - Notes: Dry run at read time, `makes`, `reschedules` and `impact` per command (F05, F06, F10, F11, F24a; F24b partial).
- [x] **E. The renderer returns HTML strings, not parts.** → F03 (partly), F16, F24s (preview, title stripping). *Shared fix:* core renderer returns `{ question, answer, clozes, media }`; one `plainText`; one `mediaReferences`.
  - Notes: Renderer parts, `plainText`/`fieldText`, `mediaReferences` (F16).
- [x] **F. Search and paths built and taken apart as strings.** → F12, F13, F05 (path-prefix scope). *Shared fix:* core term builder and tokenizer with spans; `::` refused in names; ids instead of paths.
  - Notes: `queryTerm` and core tokenizer; `::` as a path; deck reach by id (F12, F13, F05).
- [x] **G. Deck and topic figures have no agreed meaning** (own vs subtree, tags vs topic paths, all vs available today). → F08, F17, F20. *Shared fix:* one rule per figure in core.
  - Notes: Subtree figures, `effectivePresetOf`, stats terms in core (F08, F17, F20).
- [x] **H. Command definitions carry too little metadata** — so adapters keep id lists. → F22, F23, F10. *Shared fix:* declarative properties (`frees`, `syncAfter`, group, picker, setting key, effective keys) exposed by `command.list`.
  - Notes: Declared command properties via `command.list { meta: true }` (F22, F23, F10).
- [x] **I. Derived state kept on synced rows.** → F14 (`card.tags`), F19 (`previousState`), F24d (`highlight.cardIds`); F11 (stored previews) is the same pattern on proposals. *Shared fix:* derive from current rows at read or derive time.
  - Notes: Derived fields left out of `holds`, `reviewKinds`, highlight cards derived (F14, F19, F24d; F11 previews now dry-run).
- [x] **J. New-card position has no single function.** → F15, F24j (reposition no-op). *Shared fix:* one core position function.
  - Notes: One core position function (F15, F24j).

F01 (row schemas strip unknown fields) stands alone and is the most urgent.
