# Data

Keiko's backend is **event-sourced with CQRS**. Events are the source of truth; projections are the current state, for speed. Commands are recorded as metadata on the events they produce, never replayed to rebuild state.

Related: [sync.md](sync.md) (how devices integrate with the log) · [../commands/README.md](../commands/README.md) (command bus).

---

## 1. Write side: events

- A command executes on the bus inside a store transaction and produces **events** — plain facts: `CardCreated`, `CardFieldsUpdated`, `CardTagsChanged`, `CardMoved`, `CardSuspended`, `CardDeleted`, `ReviewRecorded`, `ScheduleChanged`, `DeckCreated`, `DeckSettingsUpdated`, `TopicCreated`, `TopicRenamed`, `TopicMaterialAdded`, `HighlightCreated`, `ProposalCreated`, `ProposalApplied`, `SettingChanged`, …
- Events are **append-only**. Undo appends a compensating event; nothing is deleted from history.
- One **stream per user**. The server assigns a sequence number (`seq`) per stream; that order is canonical.

### Why events, not commands

Re-running commands to rebuild state is fragile: business logic changes between versions (FSRS updates, bug fixes), some commands depend on external services (AI, file parsing), and validation tightens over time. Replaying **facts** is deterministic: only projections run.

### Event envelope

```ts
{
  id: string,            // event id
  seq: number,           // server-assigned, per user
  epoch: string,         // history generation (see sync.md)
  type: 'CardFieldsUpdated',
  version: 1,            // event schema version
  entity: { kind: 'card', id: string },
  data: { … },           // the fact
  meta: {
    commandId: 'note.update',
    commandRunId: string, // groups events from one command run (one undo step)
    actor: 'user' | 'shortcut' | 'palette' | 'ai' | 'mcp',
    deviceId: string,
    hlc: string,          // hybrid logical clock timestamp
    index: number,        // position in the command run (increasing, nested runs included)
    proposalId?: string,  // when applied from an AI proposal
  }
}
```

The `meta` block is the audit trail: who changed what, from where, through which interface.

## 2. Read side: projections

- Projection tables hold current state: `noteTypes`, `notes`, `cards`, `reviews`, `decks`, `presets`, `topics`, `materials`, `highlights`, `settings`, `proposals`, `chats`, `ai_requests`, `imports` (each import's progress and what it created), `media` (media files by name: name → blob). `schedules` holds each card's scheduling state and due time.
- Notes, reviews and schedule changes an import brings carry its import id, so aborting an unfinished import removes exactly those: one `ImportedHistoryRemoved` per card, carrying the removed reviews so stats take them back out.
- **Notes and note types** (import.md §2). A note type is data: fields (with stable ids and a format, Markdown or HTML), card templates in Anki's template language, styling. Built-in note types (Basic, Basic and reversed card, Cloze) are defined in code, the same on every device, never events. A note holds field values by field id and its tags (topics); its cards are what its note type makes of its values: one per template whose front shows a field, or one per cloze number. A card points at its note and its slot (a template id, or `c1`, `c2`…) and keeps its deck, flag (one of seven colours), suspension and burying; one projection owns notes and cards and keeps a copy of the note's tags on each live card, so topic reads and stats read cards alone. Reads render a card's question and answer from its note's values.
- Projections are updated **in the same transaction** as the event insert, on every store, so reads are always consistent. No eventual-consistency layer.
- A transaction's callback may await the device's other store and local services, never the network (an AI provider, the server): a transaction holds the whole library meanwhile, reviews included. A command's network calls go in its `prepare` step, which the bus runs before opening the transaction and whose result `execute` receives (kept with a synced command's outbox entry, so a replay never calls it again); inside a transaction the network services throw.
- Every indexed field must be findable by `null` too (root decks); the SQLite store keeps it as a value of its index columns.
- A sync device also keeps **base tables**: the projection of the server-confirmed events alone (sync.md). Accepting a push and rebasing move them forward by the new events only. How a backend stores them is its own choice (a full second copy, or only the rows pending events changed, reading the rest through to the tables): the store exposes them as one read-only view, and nothing reads them any other way.
- A rebase replays on a **scratch store**: it starts from the server state after the stage (the base tables, or nothing on a new epoch, with every staged event projected), which the store builds in memory when the stage is short and aside, by pages, when it's long, and it holds only what the replay writes and the events it appended. Committing takes the stage into the log by pages. Committing the rebase takes both from the scratch store, so the pending events it commits are exactly the ones whose effects are in the rows. It rewrites only the rows that differ: those the old pending events changed, and those the scratch store wrote.
- Transactions are serialized: one store transaction at a time per database (the store's queue). On the web, Keiko runs in one tab at a time (a Web Lock), and the worker's `opfs-sahpool` opens each database exclusively; each device runs one sync engine and one undo history.
- Projection code lives in `packages/core` and is shared: the server (a file per user), the web app (in a worker, on OPFS) and mobile build SQLite tables with the same store (`store-sqlite`) — from the same events.
- **Presets** hold study settings several decks share (Anki's options groups), Anki's SM-2 settings included. A deck's setting resolves to its own override; else, if it uses a preset, the preset's value, then the global one; else, if it inherits, its parent's resolved value; else the global one. Relearning steps nobody sets are the deck's last learning step.
- **Card scheduling is a projection of its reviews and schedule changes.** The `schedules` projection replays a card's reviews and schedule changes (`ScheduleChanged`: forget, set due date) in HLC order, then by position in the run (`meta.index`), counting what the card's creating run did after creating it through its deck's scheduler whenever they, the card's state (suspended, deleted, moved) or its settings change. A forget makes the card new again. A due-date change makes the card a review card due then (as Anki's Set due date, new and learning cards included) and keeps its memory state; a new card gets one made from the interval and starting ease. A review recorded without rescheduling counts in history and stats, but the replay skips it; a change to decks, presets or the global scheduler settings recomputes, in the same transaction, the cards of the decks whose scheduler it changes: the projection records each live deck's scheduler (`deckSchedulers`, a key of its parameters) and compares, so limits, order or a preset with values a deck already had recompute nothing, and a replay on any state recomputes exactly what differs. A long recomputation reports its progress to the command's run and stops, rolling back, when the run is cancelled. Its rows carry the card's deck and indexed due times (reviews and learning apart) and new-card order (the creating run's HLC, then the card's position in that run), null while a card is suspended or deleted, so the queue reads per deck: learning cards due today, reviews up to the daily limit, new cards up to theirs. Improving FSRS later means bumping the projection's version: devices recompute schedules from the cards and reviews tables on start, no migration.
- `reviewBuckets` counts reviews per 15-minute UTC bucket (by review kind, which is the card's previous state or cram for a review that didn't reschedule, and rating, plus time), built from events alone so every device builds the same table; stats roll buckets up into the reader's study days, so all-time numbers never read every review.
- The `schedules` projection also keeps per-deck aggregates, so the deck list and per-deck stats never read every card or review: `deckCounts` (a deck's own live cards: how many, new, mature, and how many carry each tag) and `deckBuckets` (`reviewBuckets` per deck, by the deck a card is in now: moving a card moves its history). Each schedule row records what its card adds to the counts, so a change applies the difference, and its card's last review, negated, as an index per deck (a deck's last study time is its first row). Both are sums of the current state, the same however the events arrived, so a rebuild and step-by-step builds agree. `topicBuckets` does the same per topic path: a card's history counts once in each topic its tags reach (`a::b` reaches `a::b` and `a`, and two tags under one topic count once there), the schedule row records which (`topics`), and retagging a card moves its history; a deleted card keeps counting under the tags it had. Mastery a week ago replays only the cards whose schedule changed since: a card with no scheduled review or schedule change after then had the state it has now.
- A review that comes after everything its card has takes one scheduling step from the card's stored state (the row records the last entry it replayed and the time it reached); one that arrives out of order replays the card. An import's long histories cost one step per review.
- Besides `get` and `where` (equality on indexed fields), backends answer `getMany` and `whereMany` (rows by id, or by an indexed field, for many keys in one read: reading a queue's cards one `get` at a time cost hundreds of reads per tap), take `putMany` (many rows in one write; projections working in bulk use them, storage.md §8) and answer `range` reads on declared ordered indexes (`tableRanges`): a numeric field, optionally after an equality prefix (compound indexes like (deckId, reviewDue)), returned in order of the field then id, with a `limit` and an `after` (value, id) cursor. Interactive operations (showing, grading, starting a review, Home) read what today's queue can take, never in proportion to the collection; `pnpm bench` checks this (10k cards and 100k reviews by default; it held at 100k cards and 2M reviews too).
- A SQLite store transaction is a SQLite transaction from start to end: projections write the tables directly and read their own writes, and a rollback (a failure, a dry run, a cancel) undoes them. Reads from outside it wait for it, so they never see half a change; inside the callback, reads go through the transaction (a read of the store itself would wait for the transaction it's in). A long run gives other work its turn at each progress report (`ProjectionRun.progress`), so a cancel sent as a message reaches it.

## 3. Storage

- **On a device**, a SQLite database per library holds its log, outbox, stage, sync data, projections and base tables, and another the device's local tables (storage.md §6): on the web in the worker's origin private file system (`opfs-sahpool`), on mobile in the app's files. Its files (media, documents), by their SHA-256, are listed in a files database of the library's own, which holds the small ones' bytes; a larger file (over 1 MB) is a file of its own beside it (storage.md §6).
- **On the server**, a SQLite file per user holds their event stream, projections and backups (server.md §6); Postgres holds what spans users (accounts, sessions, devices).
- **A library file** (`.keiko`, storage.md §11) carries a library from one device or account to another: its database and files in a zip.
- **Blobs** (PDFs, images, imports): object storage, **content-addressed** (key = hash). Events reference blobs by hash; blobs upload before the event that references them.
- **Snapshots** per user (and per hot entity) so rebuilds don't start from the first event. On a device, the base tables are that snapshot: syncing never replays the whole log.

## 4. Ordering & concurrency

- Server order (`seq`) is canonical. Devices integrate through rebase (see sync.md); there are no merge events.
- `meta.hlc` preserves original time for events created offline (a review done last Tuesday keeps last Tuesday's time).
- Projections are designed **per entity**, so rebuilding one card or one topic is cheap.

## 5. Versioning

- Every event type carries a `version`. Old versions are **upcast** when read; history is never rewritten: an event is stored exactly as written, unknown fields included.
- Event types are a storage API, stricter than command ids: add new types or fields; don't change the meaning of existing ones.

## 6. Deletion & privacy

- Account deletion removes the user's stream, projections, snapshots and blobs.
- For finer erasure needs, personal content inside events can be encrypted with a per-user key that can be destroyed (crypto-shredding).
- Deleted entities are tombstones in projections (needed for sync), with content removed.

## 7. Rebuilds

- Each projection has a `version` and owns its tables (every table has exactly one owner). When a device starts, it rebuilds only the projections whose version differs from what its tables were built with, and reports progress for a "rebuilding your library" screen. Base tables are rebuilt the same way.
- **Built aside, then switched.** A rebuild writes new tables next to the old ones, which readers keep using, in as many small writes as the backend needs: never one long transaction. Switching to the new tables is one atomic step that also records the versions they were built with. Readers never see a half-built table; a crash mid-build leaves the old tables in use, and the next start builds again. No transaction commits during a rebuild (they wait for it), so the new tables are complete when switched. Every operation that rebuilds tables from the log works this way: a projection upgrade, a force push, a rebase onto a new epoch.
- How a backend builds aside is its own choice. The SQLite store builds what it replaces in memory, then swaps it in within one SQLite transaction.
- A projection that reads only the event and its own tables is rebuilt by replaying the log through it alone. One that reads other projections' tables (`schedules`) runs after them and defines its own rebuild from those tables, without replaying the log; rebuilding an earlier projection also rebuilds those.
- Rebuild = latest snapshot + events after it, per user (server).
