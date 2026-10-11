# Data

Keiko's backend is **event-sourced with CQRS**. Events are the source of truth; projections are the current state, for speed. Commands are recorded as metadata on the events they produce, never replayed to rebuild state.

Related: [sync.md](sync.md) (how devices integrate with the log) · [../commands/README.md](../commands/README.md) (command bus).

---

## 1. Write side: events

- A command executes on the bus inside a store transaction and produces **events** — plain facts: `CardCreated`, `CardFieldsUpdated`, `CardTagsChanged`, `CardMoved`, `CardSuspended`, `CardDeleted`, `ReviewRecorded`, `DeckCreated`, `DeckSettingsUpdated`, `TopicCreated`, `TopicRenamed`, `TopicMaterialAdded`, `HighlightCreated`, `ProposalCreated`, `ProposalApplied`, `SettingChanged`, …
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
    commandId: 'card.update',
    commandRunId: string, // groups events from one command run (one undo step)
    actor: 'user' | 'shortcut' | 'palette' | 'ai' | 'mcp',
    deviceId: string,
    hlc: string,          // hybrid logical clock timestamp
    proposalId?: string,  // when applied from an AI proposal
  }
}
```

The `meta` block is the audit trail: who changed what, from where, through which interface.

## 2. Read side: projections

- Projection tables hold current state: `cards`, `reviews`, `decks`, `topics`, `materials`, `highlights`, `settings`, `proposals`, `chats`, `ai_requests`. `schedules` holds each card's scheduling state and due time.
- On the server, projections are updated **in the same transaction** as the event insert, so reads are always consistent. No eventual-consistency layer.
- A transaction's callback may await anything (the device's other store, a service): backends buffer its writes and commit them in one step at the end. A backend whose transactions can't stay open across unrelated awaits (IndexedDB) can't map one store transaction to one database transaction.
- Every indexed field must be findable by `null` too (root decks). A backend that can't index `null` (IndexedDB) stores a sentinel value in the index instead.
- A sync device also keeps **base tables**: the projection of the server-confirmed events alone (sync.md). Accepting a push and rebasing move them forward by the new events only. A rebase replays on a scratch store whose reads fall through to the base tables and which holds only what it writes; committing it rewrites only the rows that differ (those the old pending events changed, and those the scratch store wrote).
- Transactions are serialized within one JavaScript context. Several contexts on one database (browser tabs) must be serialized too, with a lock around every store transaction (Web Locks) or a single leader context; otherwise two of them read, then commit on top of each other, breaking name uniqueness, create-by-natural-key and the outbox order. Each context also runs its own sync engine and undo history, so a leader context is the simpler choice.
- Projection code lives in `packages/core` and is shared: the server builds Postgres tables, the web app builds Dexie (IndexedDB) tables, mobile builds SQLite tables — from the same events.
- **Card scheduling is a projection of its reviews.** The `schedules` projection replays a card's reviews (in HLC order) through its deck's scheduler whenever they, the card's state (suspended, deleted, moved) or its settings change; a deck or global scheduler setting recomputes every card it affects in the same transaction. Its rows carry the card's deck and indexed due times (reviews and learning apart) and new-card order (the creating run's HLC, then the card's position in that run), null while a card is suspended or deleted, so the queue reads per deck: learning cards due today, reviews up to the daily limit, new cards up to theirs. Improving FSRS later means bumping the projection's version: devices recompute schedules from the cards and reviews tables on start, no migration.
- `reviewBuckets` counts reviews per 15-minute UTC bucket (by previous state and rating, plus time), built from events alone so every device builds the same table; stats roll buckets up into the reader's study days, so all-time numbers never read every review.
- Besides `where` (equality on indexed fields), backends answer `range` reads on declared ordered indexes (`tableRanges`): a numeric field, optionally after an equality prefix (compound indexes like (deckId, reviewDue)), returned in order of the field then id, with a `limit` and an `after` (value, id) cursor. Interactive operations (showing, grading, starting a review, Home) read what today's queue can take, never in proportion to the collection; `pnpm bench` checks this (10k cards and 100k reviews by default; it held at 100k cards and 2M reviews too).

## 3. Storage

- **One Postgres** for the server: an `events` table (indexed by user, seq) plus projection tables.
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

- Each projection has a `version` and owns its tables (every table has exactly one owner). When a device starts, it rebuilds only the projections whose version differs from what its tables were built with, and reports progress for a "rebuilding your library" screen. Readers keep the old tables until the new ones are ready; base tables are rebuilt the same way.
- A projection that reads only the event and its own tables is rebuilt by replaying the log through it alone. One that reads other projections' tables (`schedules`) runs after them and defines its own rebuild from those tables, without replaying the log; rebuilding an earlier projection also rebuilds those.
- Rebuild = latest snapshot + events after it, per user (server).
