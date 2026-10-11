# Milestone 1 review

Date: 2026-10-11 · Commit reviewed: `f84d6af` (main)

Scope: spec conformance, code clarity, and readiness of the foundation for the web app (milestone 2), the native app and the MCP server.

Baseline: `pnpm typecheck`, `pnpm lint`, `pnpm check:catalog` and all 193 tests pass. Every registered command and query matches `docs/commands/` (ids, titles, flags). Commands use no `Date.now`, `Math.random` or id generation. Core, commands and data use no Node or DOM APIs, and there are no circular imports. `pnpm build` produces `dist` entries that Node imports.

Method: five reviewers, one per area (spec conformance, command bus, storage and sync, domain logic, code quality).

Markers:
- **(run)**: reproduced with a throwaway test or script.
- **(read)**: traced in the code, not run.
- **✔︎**: re-read and confirmed independently while compiling this review.

## Verdict

The architecture holds up for milestones 2–4: the event model, the command bus, rebase-based sync and contract-driven storage need no redesign. What needs work before the web app:

- **Correctness bugs:** one hang, three scheduling errors, and a sync path that loses an explicit user decision.
- **Storage contract:** the contract suite can't yet catch a wrong Dexie or SQLite backend.
- **Adapter surface:** missing APIs for observing state, cancelling and reporting progress, and deriving MCP tools.
- **Read paths:** several are proportional to the collection.

---

## 1. Correctness bugs

### 1.1 Infinite loop when the day start falls in a DST gap — High ✔︎ (run)

**Where:** `packages/core/src/domain/time.ts:58` (`instantOf`), `packages/commands/src/review/load.ts:154` (`studyDayStart`).

**Problem:** `instantOf` resolves a local time that doesn't exist (inside a spring-forward gap) to an instant before the gap. That instant is still inside the current study day. So `nextStudyDayStart(start) === start`, and the `studyDayStart` loop never ends.

**Scenarios:**
- `America/Santiago` with day start `00:00`, from 2026-09-06 03:00 to 04:00 UTC.
- `America/New_York` with day start `02:30`, from 06:30 to 07:00 UTC on 2026-03-08.

`review.start`, `review.grade`, `review.current.get` and `review.queue.get` all hang. Outside the loop, `nextStudyDayStart` returning an instant ≤ now also makes nothing due.

**Fix:**
- In `instantOf`, when the two offsets differ, take the later candidate (the first valid instant after the gap).
- In `studyDayStart`, require `next > start` and cap the iterations.

### 1.2 "Mine" on a remote deletion is lost if the next push is rejected — High ✔︎ (run)

**Where:** `packages/data/src/sync/engine.ts:554`, `:564-575`, `:600-602`; `packages/commands/src/bus.ts` (`replayRun`).

**Problem:** the restore events are kept only in the kept entry's `events`. A later rebase re-executes the command from its params and never re-appends the restore.

**Scenario:**
1. Mac deletes card X. Phone edits X.
2. Phone syncs, gets a `remoteDeleted` conflict and picks Mine. The rebase commits [restore, edit].
3. Mac pushes before Phone's push lands, so Phone's push is rejected as behind.
4. Phone rebases again. X is deleted in the new base, so `card.update` fails and becomes an `invalid` conflict.
5. Any decision on an `invalid` conflict drops the change (line 554). The user's explicit Mine is lost.

**Spec:** sync.md §4 ("restore with my change") and §5 ("Keep mine → the local command is applied, rebased on top of the remote changes").

**Fix:**
- Persist the restores with the pending command (a field on the outbox entry), and have replay append them before re-executing.
- Separately, make Mine on an `invalid` conflict mean "ask again" rather than drop, or don't offer Mine for that kind.

### 1.3 FSRS counts elapsed days by UTC calendar date, not study day — High ✔︎ (run)

**Where:** `packages/core/src/scheduling/fsrs.ts:31-57, 87`.

**Problem:** ts-fsrs 5.4.2 computes `elapsed_days` as the difference in UTC calendar dates. A learning step that crosses 00:00 UTC is treated as a long-term review.

**Scenario:** a new card graded Good, then Good again 10 minutes later, both in the same Paris study day:

| Reviews at (UTC) | Stability | Interval |
|---|---|---|
| 22:00 → 22:10 | 2.31 | 2 days |
| 23:55 → 00:05 | 7.32 | 7 days |

Evening study in the Americas straddles UTC midnight, and longer intervals shift by ±1 day.

**Fix:**
- Before calling ts-fsrs, shift every timestamp by the study-day origin (the zone offset plus the day start), so its UTC days line up with study days.
- The projection needs each review's time zone, which the run already records.
- Bump the schedules projection version.

### 1.4 Burying related cards starves the queue — High ✔︎ (run)

**Where:** `packages/commands/src/review/load.ts:176-207` (`readUpTo`), `packages/core/src/scheduling/study.ts:264-278`.

**Problem:** `readUpTo` stops after `wanted + 10` usable rows. It discounts buried cards but not siblings, which `buildDailyQueue` then drops. Its own comment claims to leave a margin for "related ones the queue skips".

**Scenarios:**
- 30 `basicReverse` notes with `newPerDay` 20: the queue shows 15 new cards.
- One 30-cloze note plus 25 basic notes: the queue shows 1.
- The same happens for review cards whose siblings fall due together.

**Fix:** when `buryRelated` is on, count a row as usable only if its note hasn't been seen yet, including notes already studied today.

### 1.5 A throwing `onRun` listener makes a committed run fail — High ✔︎ (run)

**Where:** `packages/commands/src/bus.ts:374` (`emitRecord`), `:870`, `:873-891`, `:418`.

**Problem:** listeners are called inside `runTop`'s `try` with no isolation.

**Scenario:** `settings.appearance.theme.set {value:'dark'}` with a listener that throws.
- The promise rejects, but the theme is saved.
- A second record with `status: 'failed'` is emitted for the same run.
- `app.undo` has the same flaw: the entry has already moved to the redo stack when it rejects.

**Contradicts:** the 2026-10-11 decision "listener errors don't fail commits", which only `Store.subscribe` implements.

**Fix:** isolate each listener (as `memoryStore.notify` does), and emit after the `try`/`catch`.

### 1.6 `topic.create` with a caller-chosen `topicId` can't be redone after undo — Medium ✔︎ (run)

**Where:** `packages/commands/src/content/topics.ts:117-121`.

**Problem:** a deleted requested id throws `Topic … was deleted`. So `topic.create {topicId}` → ⌘Z → ⌘⇧Z fails, and so does a retry. A proposal that creates a topic with a chosen id likely can't be redone either.

**Contradicts:** progress.md 2026-10-10: "a deleted one is created again, so redo works". `deck.create`, `card.create`, `topic.material.add` and `doc.highlight.create` all comply.

**Fix:**
- Mirror `deck.create`: re-create the deleted id.
- Add `topic.create` with a `topicId` to the redo idempotency property.

### 1.7 Force push after a restart mid-conflict overwrites unseen remote changes — Medium (run)

**Where:** `packages/data/src/sync/engine.ts:387` (`head` saved before the rebase), `:802-805` (`head: meta.head ?? meta.base`).

**Scenario:**
1. Mac renames a deck twice and syncs.
2. Phone has a conflicting rename, syncs and gets conflicts.
3. The app restarts. The conflict screen and summary lived only in memory.
4. Overwrite succeeds, because the saved head matches the server. Mac's renames are gone, and Mac gets no review list.

**Spec:** sync.md §5.1: "if another device pushed since this one last fetched, the server refuses".

**Fix:** send `head` only while the pull it came from is still being shown to the user; otherwise send `meta.base`. Or save `head` only when the rebase commits.

### 1.8 The sync lock is checked before the awaits, not at commit — Medium ✔︎ (read)

**Where:** `packages/commands/src/bus.ts:801`, then `:803-807` and `:823-829`. Also `history.undo` at `:391`.

**Problem:** `assertUnlocked` runs before `await isEnabled`, `await blobs.has` and `await options.confirm(…)`, and a confirmation dialog can stay open for minutes. A local `review.start` that passed the check can commit mid-rebase. The engine's late-command detection only sees synced outbox entries.

**Spec:** sync.md §2.1.

**Fix:** re-check the lock as the first statement inside the `transact` callback, for undo as well.

### 1.9 Changing note type carries review history to a different question — Medium (run)

**Where:** `packages/commands/src/content/cards.ts:41-72`.

**Problem:** ordinals overlap between note types. Reverse is ord 1, and cloze c1 is also ord 1. So `card.update` from `basicReverse` to cloze keeps the reverse card, with its reviews and schedule, as the c1 card. The same happens in the other direction.

**Fix:** when the type changes, delete and recreate all cards, or give each type its own ordinal space.

### 1.10 Stats by deck and by topic ignore deleted cards' reviews — Medium ✔︎ (run)

**Where:** `packages/commands/src/stats/queries.ts:273`, `:298`.

**Problem:** both select reviews through `view.cards`, which holds live cards only.

**Scenario:** one card, two reviews, then delete it. `stats.summary.get` gives 2 reviews; `stats.byDeck.get` and `stats.byTopic.get` give 0.

**Contradicts:** progress step 14: "deleted cards' reviews count in all stats".

**Fix:** select reviewed cards from all card rows, as `scoped()` does.

### 1.11 A subdeck's relearning steps default to the parent's — Medium (run)

**Where:** `packages/core/src/scheduling/study.ts:77`.

**Problem:** the parent's resolved `relearningSteps` is never null, so an inheriting child never falls back to its own `learningSteps.slice(-1)`.

**Scenario:** global steps `[1m,10m]`; the child overrides learning steps to `[5m,1h]`. Its relearning steps become `[10m]` instead of `[1h]`.

**Fix:** inherit the parent's raw override (null when unset), then fall back to the child's last learning step.

### 1.12 `proposal.item.update` skips the bus's validation — Medium (run)

**Where:** `packages/commands/src/proposal/commands.ts:128-136`; `bus.ts:590-610`.

**Problem:** an edit only runs `schema.safeParse`: no unknown-key check, no blob check. When the proposal is applied, the nested run checks unknown keys but never blobs.

**Scenarios:**
- An edit to `blobId: 'never-uploaded'` is accepted, and `proposal.apply` then succeeds with a missing blob.
- A misspelt key is accepted at edit time, and `apply` then fails with no clear reason.

**Fix:**
- Share one `validateParams(def, params)` (unknown keys plus schema).
- Let `proposal.apply` declare its accepted items' blobs so they're checked before the transaction.

### 1.13 The unknown-key check is bypassed inside unions — Medium ✔︎ (run)

**Where:** `packages/commands/src/bus.ts:266-273`.

**Problem:** the check passes as soon as any union option has no stray keys. Zod then parses the value as another option and strips the key silently.

**Scenarios:**
- `review.start {scope:{kind:'all', deckId:X}}` starts an all-decks session.
- `settings.appearance.accent.set {value:{custom:'#123456', junk:1}}` is accepted.

**Fix:**
- Discriminated unions: choose the option by its discriminator.
- Other unions: check keys only against the options `safeParse` accepts.

### 1.14 `revert()` has no exhaustiveness guard — Low ✔︎ (read)

**Where:** `packages/commands/src/undo.ts:17-129`.

**Problem:** a new event type would make undo silently partial. The undo property test only covers the events today's commands emit.

**Fix:** add a `default` branch that assigns the event to `never` and throws.

### 1.15 Smaller bugs

- **Topic paths** (`core/domain/topics.ts:7-16`) reject combining marks and aren't NFC-normalised. `İstanbul`, Hindi and a decomposed `café` (common from macOS input) are refused, while a precomposed `café` is valid. (run) Fix: normalise to NFC before lower-casing, and allow `\p{M}` after the first character.
- **Search parser** (`core/domain/search.ts:32-49`): (run)
  - `ratio 3:1` and URLs throw "Unknown search field".
  - An unclosed `deck:"Molecular Bio` silently splits into two terms.
  - `OR` is searched as text.
  - Fix: treat an unknown `key:` as text, report unclosed quotes, and decide on OR.
- **Cloze parsing** (`core/domain/cards.ts:17`) is case-sensitive: `{{C1::x}}` isn't recognised (Anki is case-insensitive). (read)
- **SM-2** (`core/scheduling/sm2.ts:110-130`): (read)
  - Good can equal Hard (interval 1, ease 1.3 gives 2 and 2); Anki requires Good ≥ Hard + 1 and Easy ≥ Good + 1.
  - Hard on a later learning step averages it with 1.5× the step, instead of repeating it.
- **`sync.incoming.apply`** (`commands/src/sync/commands.ts:35-41`) has no review-in-progress check, unlike `sync.run`. With automatic rebase off, Apply can rebase mid-session, contradicting 14-sync §1 ("A sync never starts during a review session"). (read)
- **`proposal.item.accept` / `reject`** (`proposal/commands.ts:89`) throw on an applied or discarded proposal, even when the item already has that status. They should return early when nothing changes. (run)
- **`doc.highlight.create`** (`content/material.ts:161`) is bound to `H` in global scope: it fires on every screen and blocks rebinding `H` anywhere. It needs a document-viewer scope. (read)
- **Old FSRS weights** (17 or 19 numbers) make ts-fsrs `console.debug` on every scheduler creation, which happens on every study read and projection event. Migrate them once on save, or cache schedulers. (read)
- **Smaller sync issues:**
  - A refused-run entry left after a discard or overwrite makes every later sync do a full locked rebase (`engine.ts:338,392,658`).
  - The lost-reply path stores upcast copies of events in the log, which data.md §5 forbids (`engine.ts:396`).
  - Outbox events aren't upcast for conflict analysis (`engine.ts:146,209`).
  - `acceptPushed` doesn't check that it accepts the oldest pending events in order (`memoryStore.ts:448`).
  - The force-push backup can miss a run that committed between `backup()` and `contents()` (`engine.ts:796`).
  - Force push sends no command runs, and the fake server's `overwrite` skips the refusal rules of sync.md §9 (`engine.ts:802`, `server.ts:131`).

---

## 2. Foundation gaps before milestone 2

### 2.1 Storage contract (Dexie is the first thing milestone 2 builds)

- **The contract suite isn't reusable:** `storeContract` / `deviceStoreContract` live in `packages/data/test/` and aren't exported. The `restart()` helper in `commands/src/testing/index.ts:129` is hard-wired to the memory store. Fix:
  - Export them as `@keiko/data/contract`.
  - Have `createTestApp` / `restart` take a backend opener.
  - Move the row-counting proxy (duplicated in `scale.test.ts` and `scripts/bench.ts`) into the same kit.
- **The scratch handshake is hidden:** `DeviceStore.rebase` takes `scratch: Store`. The memory store recovers what the scratch store wrote through a module-level `WeakMap` and throws for any other store. Fix:
  - `scratch(): ScratchStore`, which exposes its changes and appended events.
  - `rebase` takes the log from it instead of trusting a caller-supplied `local` (`memoryStore.ts:355-376`).
- **Properties the contract suite doesn't test:**
  - `range`: ordering by value then id, the equality prefix, nulls left out, `limit`, ties under the `after` cursor.
  - Transactions running one at a time (no lost update).
  - Reading your own writes after an indexed field changes, inside a transaction and on a scratch store.
  - `rebase` with `fromScratch` and with `backup`.
  - Rebase atomicity when `build` throws.
  - Notifications: after commit only, none for dry runs or failures.
  - Persistence on reopen of the outbox, meta, backups, projection versions, `lastHlc` and the base tables after `acceptPushed`.
  - Event-id uniqueness.
  - The "readers see old tables during a rebuild" test proves nothing on the memory store.
- **Decide:** how IndexedDB builds tables aside and swaps them (`rebuildProjections`, `rebuild`, `fromScratch`). Object stores can only be created in a versionchange transaction, and one large read-write transaction blocks readers. Options: A/B table generations with a pointer in meta, or a generation key. Document it in data.md §7 and the contract. *(changes `docs/architecture/`)*
- **Paging:** `PullResult` has no paging, and the engine sets `base = head` after a pull, so a paged server would silently skip events. Add `upTo` and `more`, and allow pushing a prefix of the pending runs. *(changes `docs/architecture/sync.md`)*
- **Unspecified rules:** which store methods can't be called inside a transaction (today they deadlock), and that string comparison is by UTF-16 code units.
- **Worth considering:** store base tables as a shadow of the rows pending events changed, rather than a full second copy. On IndexedDB the full copy doubles storage and writes each grade twice.

### 2.2 Command bus, for adapters

**Cancellation and progress do nothing:**
- The bus never checks `signal.aborted`, and there's no `cancelled` error code.
- No command reads `ctx.signal` or `ctx.progress`, and the `SyncService` methods accept neither, so the sync screen's "Applying remote changes (x / N)" can't be built.
- `Signal` has no `addEventListener`.
- `topic.material.add` is flagged A but finishes in one step.

**Typed sync results:**
- `SyncService` in `define.ts:111-135` types `incoming(): unknown` and `conflicts(): unknown[]`, so `sync.incoming.get` and `sync.conflict.list` reach the web app untyped.
- `PendingCommand` / `ReplayOutcome` are defined twice (`bus.ts:123-154`, `data/src/sync/types.ts:7-30`), and the two copies already differ.
- Fix: move the sync types into core and type `SyncService` from them.

**What the web app can't observe:**
- Command availability and the undo/redo state have no API, so menus, the palette and the Undo button can't show a disabled state.
- The sync engine has no change event, so the app has to poll.
- Queries don't declare which tables they read.
- Multi-read queries have no snapshot, so a commit between two reads can mix states.
- A rebase notifies every table as changed (`memoryStore.ts:326`).
- Fix:
  - `bus.available(id)` and a history listener.
  - A sync engine subscription.
  - Read sets on `defineQuery`, or a `bus.watch`.
  - A read-snapshot API.
  - Precise change sets from `rebase`.

**MCP:**
- `{}` and `null` are refused by commands that take no params, and `undefined` is refused by all-optional schemas such as `proposal.list` (`bus.ts:284-288`).
- There's no `description` on definitions and no `.describe()` on params, so tool descriptions would be titles like "Include change".
- `isExternal` / `isHiddenFrom` aren't exported, and there's no tool-definition builder. `z.toJSONSchema(schema, {io:'input'})` works for all 120 definitions; the default mode throws on transforms.
- There's no untyped query dispatcher, and no result schemas.
- `createBus` requires a `DeviceStore`, so a server-side MCP on Postgres can't use it as is.

**Public API surface:**
- `core` uses `export *` (214 exports, about 60 internal: `hlcTick`, `previewEvent`, `validateEvent`, …).
- `data` exports engine internals such as `detectConflicts` and `summarizeIncoming`.
- The commands main entry exports `createBus`, `createSyncLock` and `reviewInProgress`, and `Bus` exposes `replay` and `clearHistory` to every adapter.
- Fix: explicit named exports, `createBus` behind `./device`, and separate adapter-facing `Bus` and engine-facing replayer interfaces.

**Smaller bus issues:**
- `isEnabled` runs before the actor check, so MCP can tell whether the user has undo history (`unavailable` vs `forbidden`).
- `app.undo` / `app.redo` produce two run records each, the inner one with the actor hard-coded to `'user'`.
- Previews use up real ids, an HLC tick and an outbox serialization.
- Errors that aren't `CommandError` reach callers raw.
- `RunRecord.params` is parsed on success and raw on failure.
- Queries, including AI and MCP reads, are never logged.
- `emit` takes `tx.appended.at(-1)` after an await, which is wrong under concurrent emits.
- `ctx.history` and `ctx.services.sync` are reachable from synced commands and would deadlock there.
- The default `timeZone()` builds an `Intl.DateTimeFormat` on every run and query. Cache it; this matters on Hermes.

### 2.3 Spec conformance and missing screen data

**Behaviour mismatches:**
- **`deck.list` counts** ignore daily limits (30 new cards shows `new: 30`, while the queue gives 20). Home and Decks show these numbers next to the button that starts the session.
- **`review.start {scope:'all'}`** and `review.queue.get` use `DEFAULT_ORDER`, ignoring each deck's `order` (review.md).
- **Retention and answer-button stats** count any review whose previous state was `review`, while Home and Stats say "mature cards".
- **"Lapse" has three definitions:**
  - `topic.weakSpots.get` counts every `again`.
  - `review.session.get` counts `again` only from review state.
  - `CardSummary.lapses` uses the scheduler's count.
- **`review.forecast.get`'s today bar** doesn't match "Due today": it applies no limits and has no new cards.
- **`deck.create`** carries a screen-flow param, `start: 'empty'|'import'|'ai'`, that is never read but is stored in the outbox.

**Missing query params and fields:**
- `card.search` paginates but has no `sort`, so Browse can't sort by due, interval or lapses.
- `search.results.get` has no totals per group, too few fields for the ⌘K modal, and its card matching ignores tags.
- No query orders topics by last study (Home §4.6, Topics "Continue"); `topic.list sort:'recent'` means recently created.
- Stats scope is missing from several sections:
  - `review.forecast.get` has no `topicId`.
  - `stats.time.get` has no scope or range.
  - `stats.byDeck.get` and `stats.byTopic.get` have no scope.
- Stats tables lack the time and mature columns (by deck) and the lapses column (by topic).

**Screen data with no query:**
- Material counts by kind per topic, and due-today counts per topic.
- Topic counts per deck including subdecks (`deck.get.topTopics` stops at 5 and has no mastery).
- Looking up a topic by tag path (the review side panel).
- The session-complete screen: "Slipped today", "still learning", and tomorrow's minutes including new cards.
- The nothing-due screen: whether the new-card limit is used up.
- The topic page:
  - "updated N days ago" (topics have no `updatedAt`).
  - The weekly mastery delta.
  - The Mature/Young/Learning/New split (search has no interval filter).
  - A document's page count without extracting its text.
- Stats KPI deltas against the previous period.
- The settings workload estimate for desired retention.
- Sync progress (see 2.2).

**Docs drift:**
- `docs/commands/README.md` lists `ai` and `scheduler` services that don't exist, and omits `synced`, `local`, `history`, `commands`, `clock.timeZone` and `clock.order`.
- `settings/catalog.ts:45` says settings apply "(no proposal)", but five settings are P.
- progress.md (2026-10-11) still describes `rebuild({ projected })`.
- 01-home contradicts itself on the due-today total.
- `pnpm check:catalog` checks ids only; it should compare flags and titles too.

---

## 3. Performance

These go beyond the known limits listed in progress.md.

| Path | Problem | Fix |
|---|---|---|
| `search.results.get` (every ⌘K keystroke), `card.search`, `card.count`, `deck.get`, `topic.get/list/tree.get` | Load every card, schedule **and review**; none uses reviews (`content/queries.ts:32-45`). | A window with cards and schedules only; `lastStudied` from an aggregate. |
| `review.intervals.get` (labels under the grade buttons) | Loads the whole collection to schedule one card. | `studyView(ctx, { cardIds: [cardId] })`. |
| `review.forecast.get` | Reads all reviews. | Read a `schedules.due` range up to `now + days`. |
| `review.session.get` / `.list` | Read all reviews. | Use `where('reviews', 'sessionId')` and the local sessions table. |
| `topic.tree.get`, `topic.list`, `stats.byTopic.get`, `deck.list` | CPU proportional to topics × cards (10⁸ tag checks at 1k × 100k). | One pass over the cards, credited to each tag's ancestor paths. |
| Schedules projection | `tables.all('decks')` on every card or review event, cloned through the scratch layer during a rebase (`projections/schedules.ts:31`). | `get` the deck and its parents; cache per transaction. |
| Sync summary | `store.all('cards')` on every sync with incoming changes (`engine.ts:367`). Remotely created cards also get `deckId: null`. | `get` the reviewed card ids only. |
| Rebuild / rebase | `rebuildProjections` and `rebuild` replay the log twice; `rebase` projects remote events twice (`memoryStore.ts:358,394,433`). | Build the base first, copy it, then project pending events. |
| Proposals | Each AI call reads every proposal ever made (for its request id), and re-previews all earlier items (50 cards → 1,275 `card.create` runs). | A request-id table; re-preview only the items the new one refers to, or offer a batch call. |
| `deck.delete`, `card.create` / `tags.update` (`ensureTopics`), `topic.merge` | Read the whole cards, topics or materials table. | Indexed `where` / `topicAt` lookups. |
| Discard backup | Copies the whole log inside the rebase. | Back up only the pending part. |
| Unknown-key check | Allocates a path string per array element (10k for a 10k `cardIds` array). | Build paths lazily. |

---

## 4. Readability

The code is consistent and well commented. The problems are concentrated:

- **`bus.ts` (944 lines):**
  - The "middleware" the docs describe is inline code in a 125-line `runTop` inside a 606-line closure.
  - A `mode` bag encodes four entry points.
  - `propose()` takes 9 positional params, including a `track` callback.
  - The `Run` literal is built twice (`newRun`, `replayRun`).
  - `history.undo` repeats the transaction, outbox and record logic.
  - Split into `validate.ts`, `run.ts`, `checks.ts` (an ordered guard list matching the README's middleware order), `history.ts`, `propose.ts` and `replay.ts`.
- **`engine.ts` (928 lines):**
  - Seven closure variables (`phase`, `waiting`, `blocked`, `refused`, `droppedRuns`, `summaries`, `epoch`) are changed from about ten places.
  - Control recurses (`cycle → rebase → finish → push → cycle`, `finish → startOver`).
  - Make the state one object with explicit transitions, and turn the recursion into a loop.
  - Extract `outboxFormat.ts` and `replayPending.ts` (the `finish` loop).
  - Name the "any decision on `invalid` drops" rule (line 554), and use `parseHlc` instead of slicing the string (line 629).
- **`memoryStore.ts`:**
  - One closure plays device store, scratch store and persistence simulation.
  - `tables` holds rows on a device but `DELETED` markers on a scratch store.
  - Export the overlay layer (`layered` / `direct`) so Dexie and SQLite can reuse it, give the scratch store its own module, and extract the delta computation.
- **Repeated helpers:**
  - "Find a live entity" is written seven ways (`requireCard/Deck/Topic`, `requireMaterial`, `requireHighlight`, `requireKnownCard`, `requireSession`, `requireProposal`).
  - Before/after diffs are hand-rolled six times.
  - Snapshot stripping is done five ways; the engine's generic copy already misses `createdHlc`.
  - Add `requireLive`, `diffFields`, and `snapshotOf` in core.
- **Layout:**
  - `content/` holds four namespaces.
  - `topic.weakSpots.get` is in `stats/`, `card.history.get` in `review/`, and the sync queries in `sync/commands.ts`.
  - Export names drift (`materialAdd`, `positionSet`).
  - Use one folder per namespace with `commands.ts` and `queries.ts`, and shared read helpers in `read/`.
- **`ctx.execute` is untyped** (`(id: string, params?: unknown) => Promise<unknown>`), so nested calls cast their results and a misspelt id fails only at runtime.
- **`ctx.store` vs `ctx.synced`:** two names for the same transaction in S commands. Document the rule, or remove reads from one.
- **The storage-neutral data package knows command ids:** `topic.rename` / `topic.merge` and `sync.conflict.resolve` (`engine.ts:583,496`). Carry a flag on the replay record instead.
- **Duplicated enums:**
  - The `settings.get` section enum and the `command.list` actor enum copy core.
  - `settings.get` returns `Record<string, JsonValue>`.
- **Idioms:**
  - `deckDelete` uses `targetDeckId!` (a `z.discriminatedUnion` would narrow it).
  - Settings and shortcut commands inline `undoByRevert`.
  - `proposal/commands.ts:166` re-implements `isHiddenFrom`.
  - `StudyWindow` is a bag of six flags where `allCards` silently ignores the others.
- **Stale or misplaced comments:**
  - `engine.ts:502-506` has two stacked JSDoc blocks.
  - `store.ts:105-110` is orphaned.
  - `store.ts:191` runs two sentences together.
- **`ts-fsrs`:**
  - After import, `for…in` over any `Date` lists four added methods.
  - The `^5.4.2` range lets a minor update change schedules without a projection version bump.
  - Pin it exactly, redefine the methods as non-enumerable, and note "bump with ts-fsrs" on the schedules projection version.

### Tests

The tests follow the CLAUDE.md rules: they go through the bus, use no mocks or snapshots, and the suite takes about 1.4 s. Gaps:
- No sync test uses `bus.call`. The proposal branch of `bus.replay` never runs, and the convergence property never generates material, highlight, proposal or grade commands. Extend the existing arbitrary rather than adding tests.
- `topic.create` with a `topicId` isn't in the redo idempotency property (see 1.6).
- React Native: core relies on `Intl` `formatToParts` with time zones and on ES2023 array methods. Run the core suite on Hermes early in the mobile milestone.
- CI never imports the built `dist`. Add a smoke import after `pnpm build`.

---

## 5. Suggested PRs

1. **Scheduling and time fixes:** 1.1, 1.3, 1.4, 1.9, 1.11, plus cloze, SM-2, topic paths and the search parser. 1.3 bumps the schedules projection version.
2. **Sync and bus fixes:** 1.2, 1.5–1.8, 1.10, 1.12–1.14, and the smaller sync issues.
3. **Storage contract v3:** the exported contract kit and backend factory, a typed `ScratchStore`, the missing contract tests, paged pulls, and the rebuild-and-swap strategy. *(Touches `docs/architecture/`: needs approval.)*
4. **Adapter surface:** cancel and progress, typed sync results, availability and history observation, query read sets, MCP descriptions and a tool-definition builder, explicit package exports. Could land alongside the app shell.
5. **Read paths:** section 3, plus the missing screen-data queries from 2.3.
6. **Refactors:** splitting `bus.ts`, `engine.ts` and `memoryStore.ts`, the shared helpers, one folder per namespace.

PRs 1–3 should land before milestone 2 starts. Several fixes need new tests; per CLAUDE.md, list them before writing more than three in one task.
