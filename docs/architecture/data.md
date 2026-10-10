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

- Projection tables hold current state: `cards`, `reviews`, `decks`, `topics`, `materials`, `highlights`, `settings`, `proposals`, `chats`, `ai_requests`. Card scheduling has no table: it's computed from `reviews` when read (and can be cached).
- On the server, projections are updated **in the same transaction** as the event insert, so reads are always consistent. No eventual-consistency layer.
- Projection code lives in `packages/core` and is shared: the server builds Postgres tables, the web app builds Dexie (IndexedDB) tables, mobile builds SQLite tables — from the same events.
- **Card scheduling is a projection of its reviews.** Replaying a card's `ReviewRecorded` events through the scheduler gives its state, so improving FSRS later means recomputing, not migrating.

## 3. Storage

- **One Postgres** for the server: an `events` table (indexed by user, seq) plus projection tables.
- **Blobs** (PDFs, images, imports): object storage, **content-addressed** (key = hash). Events reference blobs by hash; blobs upload before the event that references them.
- **Snapshots** per user (and per hot entity) so rebuilds don't start from the first event.

## 4. Ordering & concurrency

- Server order (`seq`) is canonical. Devices integrate through rebase (see sync.md); there are no merge events.
- `meta.hlc` preserves original time for events created offline (a review done last Tuesday keeps last Tuesday's time).
- Projections are designed **per entity**, so rebuilding one card or one topic is cheap.

## 5. Versioning

- Every event type carries a `version`. Old versions are **upcast** when read; history is never rewritten.
- Event types are a storage API, stricter than command ids: add new types or fields; don't change the meaning of existing ones.

## 6. Deletion & privacy

- Account deletion removes the user's stream, projections, snapshots and blobs.
- For finer erasure needs, personal content inside events can be encrypted with a per-user key that can be destroyed (crypto-shredding).
- Deleted entities are tombstones in projections (needed for sync), with content removed.

## 7. Rebuilds

- Any projection can be rebuilt from events in the background (new projection shape, bug fix).
- Rebuild = latest snapshot + events after it, per user.
