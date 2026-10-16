# Storage

> **Built in milestone 6** (section 15, steps 0–11, 2026-10-15 to 16), except mobile's driver, which waits for its milestone; where the build departed from the first draft, the section says so (sections 6 and 8: the scratch store kept, projections in bulk rather than SQL). It sets how Keiko stores its data on every platform (web, mobile, server), what goes in the event log, and the order of work that made every screen faster. Section 3 records what the owner has decided; section 14 lists what's left to decide; section 13 the changes it implies to the other architecture docs.

The event log stays the truth, the bus stays the only way to change anything, and sync stays a rebase. What changes is how much work each change costs, which engine holds the data (SQLite everywhere, the server included), what goes in the log (less), and how screens read.

Related: [data.md](data.md) · [sync.md](sync.md) · [import.md](import.md) · [server.md](server.md) · [i18n.md](i18n.md).

---

## 1. Why

Measured on production builds with a library like the owner's (2,000 cards, 10,000 reviews, 117 MB of media), and with 8,000 cards for the review screen. Times on a Mac at full speed; the owner's Android phone is about 4.5× slower.

| What | Time (Mac) | IndexedDB transactions |
|---|---|---|
| Import (2,000 cards, 4,500 media) | 11.4 s | 55,234 |
| New cards/day on a deck | 1.0 s | ~8,000 |
| New preset, assigned to a deck | 1.0 s | ~8,000 |
| Open a topic | 1.0 s | ~14,000 |
| Grade a card (after #58) | 23 ms, ~100 ms on the phone | 43 |

Anki imports the same package in about 1 s on the same phone.

**The cause is the amount of work, not the cost of each operation.** 55,234 transactions in 11.9 s is about 4.6 per millisecond: IndexedDB is slow, but an import that did a few dozen operations would be fast on it. The volume comes from how the log and its projections are used:

1. **One event per row, projected one at a time.** An import writes 18,564 events. Each is validated, copied, logged, queued for sync, then projected: for one imported review, the import checks it doesn't exist, the `review` projection writes it, `buckets` reads and writes a 15-minute bucket, `schedules` reads the card, reads and writes a deck bucket, then reads the card again, its deck and preset, its schedule and its reviews, writes the schedule and reads and writes the deck's counts. About ten round trips for what Anki does with one bulk insert per table.
2. **Totals are kept per event.** Buckets and deck counts are read, changed and written for every event, where a batch could compute them once.
3. **Rescheduling does more than it must.** A preset change reschedules every card it reaches before the command returns, even when no scheduling setting changed: new cards/day reschedules 2,000 cards for nothing.
4. **Reads mirror entities, not screens.** The topic page reads each of the topic's 2,000 cards, then their reviews, one at a time. This one has nothing to do with the log: a CRUD app on the same tables would read the same way.
5. **The engine multiplies all of it.** IndexedDB has no joins, aggregates or bulk statements, every read the code doesn't batch is a transaction of its own, and everything runs on the page's thread with React. During the import the CPU sat idle for 7 of 11.9 s, waiting.

So the plan cuts the work first (section 4), whatever the engine, then moves to SQLite (sections 6–8) for its own reasons: one store shared by web, mobile and server, and SQL where projections and screens need it.

## 2. Goals

Budgets on a mid-range Android phone (the owner's), production build:

| Interaction | Budget |
|---|---|
| A tap in review (reveal, grade) to the next frame | 50 ms |
| Opening a screen (Home, a topic, a deck, Stats) to its content | 150 ms |
| A settings change, shown | 100 ms |
| Importing 2,000 cards and 117 MB of media | 10 s, the library usable meanwhile |
| App start to Home | 1 s |

And the constraints that don't move:

- Offline first: everything works without a connection, an import included.
- The event log is the source of truth; projections are derived and rebuildable (data.md).
- Sync by rebase (sync.md); live sync (milestone 5) builds on it.
- The server validates every push against its own projections, with the same code as devices.
- Command and query ids don't change; interfaces call the bus as today.

## 3. Decided

By the owner, 2026-10-15:

1. **SQLite on every platform.** The web app (WebAssembly, in a worker), mobile (native) and the server share one store package, `store-sqlite`, with one schema and one SQL. The reason is sharing with the planned mobile app, which needs SQLite anyway; the speed it brings on the web is a bonus. Dexie and `store-postgres` go.
2. **On the server, what is one user's goes in their SQLite file; what's shared stays in Postgres** (accounts, sessions, devices: section 7).
3. **Cut the work before changing the engine** (section 4): those fixes live in `packages/core` and serve every engine.
4. **What only concerns one device stays out of the log.** The theme is the example: a browser in dark mode and a phone in light mode must never need reconciling. Section 10 is the inventory. The interface language is one of them: not synced, even when chosen rather than left to the system.
5. **No storage quota, for now.** No quota, no upload grants, no record of each user's files: a device uploads media to Garage by signed URL, Garage deduplicates, and the events hold the references, as Anki's media folder. A better way to moderate what people upload comes later (section 7).
6. **No migration of existing data** (no backward compatibility before release): a device's library is fetched again from the server, or imported again when it has no account; the server's users start again on the new store.

## 4. Doing less work

All of this is in `core` and the commands, on today's store, before any engine changes.

**Reschedule only what changes.** A deck or preset change reschedules only the decks whose scheduling parameters differ before and after: the projection reads the deck's or preset's current row in the command's transaction before applying the change and compares. Same result on replay, and nothing added to events. New cards/day, limits, order and burying reschedule nothing; neither does a new preset whose values a deck already had. A whole collection's rescheduling (a global scheduler setting, a new FSRS version) is a rebuild, with its progress screen.

**One event per batch, not per row.** An import step (import.md §6) emits one event holding its notes, cards, reviews and schedule changes, instead of one per row: an import of 2,000 notes becomes a few dozen events instead of 18,564, and sync pushes and pulls those. Its limits:

- **Size**: a batch is bounded in bytes (about 1 MB of event data), not in rows, so a push page, a stored row and the very large log's accounting keep their bounds whatever the notes hold.
- **Validation**: the server validates a batch as one event and rejects it whole. The device runs the same validation before emitting it, so a rejection is a bug, not a user-facing case.
- **Undo**: an import is undone as today, by aborting it (`import.abort`), which removes everything carrying its import id. A batch is not a unit of undo.
- **One path, tested**: every projection that handles a batch event has a contract test that projecting the batch reaches the same state as projecting its rows one by one.

**Projections apply batches in bulk.** A projection given a batch writes its rows in bulk (`putMany`), replays each card's history in memory, and updates buckets and deck counts once per batch, not per row. Rebuilds and rebases go through the same code.

**Screens read what they show.** A screen is one query, or very few, and a query never reads per entity in a loop. Lint can't check this; review and the bench do (`pnpm bench` gains the screens' queries, on the phone-sized library). Where a query can't meet its budget, a **read model** (a table shaped for the screen, kept by a projection) takes over: likely candidates are a topic's summary (counts by state, due today, retention) and the deck list's rows, which `deckCounts` started.

## 5. Long actions, shown

Some changes stay long however fast the store gets: switching the scheduler (FSRS to SM-2) or changing retention, learning steps or the maximum interval replays every affected card's history, and a whole collection takes seconds on a phone (about 4–5 s for the owner's library today, still seconds for 20,000 cards after the work in section 4). Such a change must never look like a frozen app, nor start without the user knowing what it costs.

**Before: the interface says what will happen.** A change known to be long opens a dialog before it runs, saying what it will do and to how much: "Switching to SM-2 recalculates the schedules of 2,140 cards from their review history. This can take a while." Two buttons, **Recalculate** and **Cancel**. It's a screen-flow rule, so the interface owns it, not the command:

- **Which changes**: the scheduling settings (`review.scheduler`, `retention`, `learningSteps`, `maxInterval`), a preset's or deck's scheduling settings, assigning a preset with different ones, moving a deck that inherits them. A setting's spec says whether it reschedules, so the settings screen and the palette know without a list of their own.
- **How much**: a query counts the cards a change would reschedule, so the dialog names the number. Below a threshold (a few hundred cards) the change runs without asking.
- **The preset dialog saves, and warns inline.** Today it applies each field as it changes (one `preset.update`, so one recalculation, per edit). It becomes a form: edits stay in the dialog until **Save**, which sends them in one `preset.update`, so changing retention and learning steps recalculates once. As soon as an edited value is one that reschedules, a warning appears above the buttons: "Saving recalculates the schedules of 2,140 cards in 3 decks. This can take a while." Save is then the confirmation (no second dialog) and goes straight to the progress below; **Cancel** (or Esc) drops the edits. Closing with unsaved edits asks whether to discard them. Changes that don't reschedule (new cards/day, limits, order) save without a warning.
- **Elsewhere**, where a value applies as soon as it's picked (a deck's own study settings, Settings › Review), the dialog above asks first.
- **AI proposals**: accepting one that reschedules shows the same dialog. Undoing such a change asks nothing (the user just made it) but shows the same progress.

**During: progress, and a way out.** Once accepted, the dialog shows the work going on: a progress bar with cards done out of total, and **Cancel**. The change is one transaction, so cancelling rolls it back whole and nothing changed; at the end the dialog closes and a toast confirms. Reviews and other changes wait meanwhile (the transaction holds the store), which the dialog says.

- **Plumbing**: projections that run inside a command's transaction get the run's progress and signal, as rebuilds already get progress (the `Rebuilding` screen): the schedules projection reports cards done and stops when the signal is aborted. The bus's `onProgress` carries it to the interface.
- **Every other slow action** gets a cue too: a command still running after about 300 ms shows a quiet activity indicator (determinate when it reports progress), so nothing long looks frozen even when it wasn't foreseen. Imports, restores and syncs keep their own screens.
- **Design**: a dialog and a progress bar from shadcn/ui, themed by the design system; strings in every launch language; the dialog's buttons bound to commands with keyboard hints, like every other.

This comes first in the order of work (step 0): it serves whatever the store, and steps 1 and after are measured with it in place.

## 6. SQLite everywhere

`packages/store-sqlite` implements `Store` (and `DeviceStore`) once, over a small **driver** interface each platform supplies:

| Platform | Driver | Where it runs |
|---|---|---|
| Web | `@sqlite.org/sqlite-wasm`, on OPFS through `opfs-sahpool` | a dedicated worker (section 9) |
| Mobile | `expo-sqlite` (`withTransactionSync`) | the app's JavaScript thread |
| Server, MCP | Node's `node:sqlite` (`DatabaseSync`) | the server process; `apps/mcp`'s, later |
| Tests | `node:sqlite`, in memory | Vitest |

Checked (2026-10-15):

- **Web**: `opfs-sahpool` works only in a worker, needs no COOP/COEP headers, and runs on every major browser since March 2023 (Safari 16.4). Its `oo1` API is synchronous once the pool is installed (that step is asynchronous). Vite must leave the package out of dependency optimisation (`optimizeDeps.exclude`).
- **Mobile**: `expo-sqlite` has synchronous calls and a synchronous transaction (`withTransactionSync`). `op-sqlite` doesn't fit: its synchronous calls aren't allowed in transactions, and its asynchronous ones run on a thread of their own. On mobile, synchronous SQL runs on the JavaScript thread, so long work (an import batch, a rebuild) goes in short transactions, as on the web.
- **Node**: `node:sqlite` needs no flag on Node 24 and prints no warning (release candidate since 24.15; checked on 24.21). Synchronous transactions, `VACUUM INTO`, user functions and aggregates work. Its `backup()` is asynchronous (it copies in steps), which suits a job. It has no custom collations and no `serialize` before Node 26.1: nothing here needs them, since sort keys are computed in JavaScript.

**The driver is synchronous.** All four answer a statement synchronously, so the store needs none of the overlay, slots and row cache the Dexie store keeps (data.md §2). Store transactions keep their asynchronous API (commands await `ctx.store` as today), and the store runs them **one at a time per database**, in a queue: a transaction is a SQLite transaction, and nothing else touches the database until it commits or rolls back. A transaction must therefore never wait on the network (section 14, decision 2). Reads from outside an open transaction wait for it (they would see its uncommitted writes); inside, the callback reads through the transaction. A long run (a recalculation) gives other work its turn at each progress report, so a cancel reaches it, and a query that arrives meanwhile waits.

**How data maps:**

- **One database per library**: the event log, the outbox, the stage, metadata, every projection table, and the device's local tables (section 10). One file, so a command that touches synced and local data commits once.
- **Tables are real tables**, their indexed fields as columns (sort keys in JavaScript's order, as today) and the rest of the row as JSON.
- **Base tables** (sync.md §1) are tables next to the live ones. A **rebase** replays on a scratch store held in memory, reading through to the base tables (the staged events, then the pending commands), and commits what it wrote in one SQLite transaction, whole or not at all (owner's decision, step 8: the scratch store stays).
- **Rebuilds** build the new tables in memory and swap them in within one SQLite transaction (data.md §7).
- **One SQLite module per platform.** The Anki reader already opens packages through its own SQLite interface (`SqliteDatabase` and a per-platform opener, import.md), with sql.js on the web. Its web opener moves to the same `@sqlite.org/sqlite-wasm` module and sql.js goes, so the web ships one SQLite. The reader's interface stays its own (read-only, from bytes, asynchronous), but its openers are built on the platform's driver.
- **Media** are files by their SHA-256, kept apart from the library's database: Garage on the server as today; on a device, a files database of the library's own lists every file (its id and size) and holds a small one's bytes (up to 1 MB, media as a rule), while a larger one (a PDF) is a file of its own (OPFS on the web, the app's files on mobile), listed once flushed; only what's listed is on the device (a file an interruption left half written has no row), and files stored before the list were listed once, from the directory. A file a row each, not a file each to open, flush and close: storing an import's thousands of media was most of its time on a phone (2026-10-16, with the owner: the Core 2k/6k deck's 4,693 media, all under 113 KB, stored 3.4 times faster on a Mac). The library's database holds the `media` rows, never the bytes. A file stored for a transaction that rolls back stays, unreferenced; the clean-up of unreferenced files removes it.

**What it costs on the web:**

- **One tab at a time.** `opfs-sahpool` opens the database exclusively (WAL brings nothing there). Keiko already runs in one tab at a time (the `keiko:app` lock), so the cross-tab parts of the store (BroadcastChannel messages, the write counter) go away rather than being ported. A second tab shows "Keiko is open in another tab", as today. The pool can be paused and resumed (`pauseVfs`), which would let a tab hand the database to another later if that's ever wanted.
- **Safari**: 16.4 and later. The larger iOS risk is eviction, IndexedDB's too: the app asks for persistent storage and tells the user when it's refused.
- **The module**: about 870 KB of WebAssembly (400 KB compressed), precached by the service worker, under its 16 MB per-file limit (`vite.config.ts` already precaches `.wasm`, for sql.js). It replaces sql.js's module rather than adding to it. The web build (`pnpm --filter @keiko/web build`) checks the precache, which typechecking doesn't.

**Measured** on the web, in isolation, both engines in a worker, the median of 3 runs (Chromium, Mac). Not the reason for the choice, but what the web gains:

| Scenario | IndexedDB | SQLite | |
|---|---|---|---|
| Insert 10k cards, 50k reviews, 10k schedules in one transaction | 9,576 ms | 456 ms | 21× |
| 2,000 reads, one at a time | 115 ms | 17 ms | 7× |
| 2,000 reads, batched | 23 ms | 13 ms | 1.8× |
| A topic's stats (reviews by rating for a tag) | 52 ms | 5 ms | 10× |
| Reschedule 2,000 cards (read reviews, write schedules) | 153 ms | 73 ms | 2.1× |
| 4,500 media of 26 KB, batches of 500 | 7,134 ms | 1,661 ms | 4.3× |
| Reopen, then the 200 earliest-due cards | 6 ms | 15 ms | |
| Start (load the module, open the storage) | | 15–20 ms | |

## 7. The server on SQLite

The server's store is already bound to one user (server.md §6: `user_id` first in every key, a per-user lock). One file per user is the same model, with the isolation enforced by the file instead of by every query. What's shared between users stays in Postgres, as today.

**A library file per user** (`users/<userId>.sqlite` on the server's volume) holds what is that user's: the event log, its epochs and archived events, the projections, the backups index, and the AI chats the server keeps for the user's devices (`keiko_chats`, ai.md §5). The same schema as a device's library, minus what only devices have (outbox, stage, base tables, local tables), plus what only the server has (archived epochs, backups).

**Postgres** keeps what spans users: Better Auth's tables (users, sessions, accounts, passkeys, verification), devices (`keiko_devices`), MCP clients and their grants. Better Auth and its migrations don't change. Of the server's own tables (`apps/server/src/schema.ts`), only the devices remain: the file records and grants go with the quota.

**Files without bookkeeping.** With no quota (section 3), the server keeps no record of a user's files (`keiko_files`, `keiko_file_grants` and the quota lock go), and Settings no longer shows the storage used (`storage.usage.get` goes). What stays: a device uploads by a URL the server signs with the file's size and SHA-256 (devices hold no store credentials, and the signature keeps a file's name its hash), and a file is at most 200 MB (`FILES_MAX_SIZE`), a request limit, not an account total. A push no longer checks that the files its events name are uploaded: a device uploads before it pushes, and one that fetches a file not there yet shows it missing until it arrives, as Anki does. Small-file batch downloads take their sizes from the device's `media` rows.

- **One server process.** Its open files, its rate limits (counted in memory, server.md §8) and its write queue per file assume it.
- **Locking**: SQLite's write lock replaces the advisory lock. WAL mode, so reads (a pull) never wait on a push; one push per user at a time.
- **Open files**: the server keeps the most recently used libraries open and closes the rest.
- **Upgrades**: a library whose projections are outdated is rebuilt when opened, as today (#57). The schema of the files is versioned the same way.
- **Jobs across users** (snapshots, file clean-up) go through the files one by one.
- **Account deletion**: the user's file, their prefix in Garage, then their rows in Postgres.
- **Host backups**: a copy of a live SQLite file can be torn. A job snapshots each file with `node:sqlite`'s `backup()` (asynchronous, each file in one step, so writes meanwhile don't restart it, while the file stays in use) into a directory the host backs up, rather than the host copying the live files; Litestream is the alternative if snapshots aren't frequent enough. Postgres is backed up as today.
- **Deployment**: the server's container gets a volume for the files (`users/`, the snapshots). Postgres stays in `docker-compose.yml`, the deployment and CI, now for the shared tables only.
- **Server tests**: `apps/server/test` (`syncBackend.ts`, `testServer.ts`) opens a user's store on Postgres today; it opens their SQLite file instead, and the `store-postgres` contract test goes. `pnpm test:server` still needs Postgres (auth, devices) and Garage.
- **Scaling**: one host serves every user. More than one machine later means routing each user to the machine holding their file. Accepted: Keiko is self-hosted, and that's far off.

Library backups (server.md §7) don't change: a backup is still a point in the stream's history, now inside the user's file.

## 8. Projections in bulk

With every store on SQLite and a transaction a SQLite transaction (section 6), projections read their own writes and can work in bulk. They do it through the tables' bulk operations, which the store answers in a few statements: `getMany` and `whereMany` (rows by id, or by an indexed field, for many keys at once) and `putMany` (many rows in multi-row inserts). `core` stays storage-neutral, and the same projections run on the scratch store a rebase replays on, which is in memory: SQL text handed to the store would not run there.

- **Where it pays** (step 8): a recalculation reads its cards' rows a chunk at a time and writes their schedules and deck counts together; an import batch projects its notes, cards, reviews, topics and buckets in bulk, and its notes step reads what's already here in one go; topic stats read their cards' histories together. Measured on WASM SQLite (in Node, 2,000 cards): recalculating every card 85 to 69 ms; an import of 2,000 notes from about 45,000 statements to 2,600.
- **Where it doesn't**: a projection whose per-entity logic is clearer in TypeScript (FSRS's scheduling step) keeps it. What's left in a recalculation or a topic's stats is that logic and parsing the rows, not statements.
- **The in-memory store** is replaced by `store-sqlite` on in-memory `node:sqlite` for `createTestApp`, the storage contract and the bench, so tests run the same SQL as every platform. What stays in memory is what a rebuild or a rebase builds aside.

## 9. The web app's device in a worker

`opfs-sahpool` only works in a worker, so on the web the **device** (stores, bus, sync engine, the services that need no DOM: AI providers, files, the Anki reader) moves there. The page keeps React, the router, the keyboard, and what needs the window: WebAuthn sign-in, file pickers, audio playback, notifications. Mobile has no such split; the store is the shared part, not where it runs.

- **The bus is reached by messages.** `execute` and `query` take and return plain data already, so they cross `postMessage` as they are. Files the user picks travel as `File` objects.
- **Screens read through queries only.** `useRead` lets a component read tables directly; with the store in a worker that would be a message per read. Each of its ~50 uses (34 files) becomes a query, and `useQuery` re-runs a query when the worker says the tables it read changed. This suits mobile too: screens there would read through the same queries.
- **Invalidation by table is coarse.** A grade writes reviews and schedules, so every mounted query reading either re-runs, Home's deck counts included. Measured in the prototype; if it misses the review budget, queries are invalidated by deck as well.
- **The review tap** becomes: a message, the execute, the commit, an invalidation, a re-query, a message back, then the render. The prototype must show it within 50 ms on the phone; the gain is expected from synchronous reads in the worker (no per-read round trip) and React no longer sharing a thread with projections.
- **Accounts.** The web app signs in with cookies on its own origin, several accounts' sessions held, one active (Better Auth's multi-session). Ceremonies stay on the page (WebAuthn needs the window), and the worker's same-origin requests carry the same cookies, so sync in the worker is signed in with no token passed. What crosses is the account: the page tells the worker which account is active, and the worker closes one account's database and opens the other's (storage is per account). A request the worker sends must not race a switch: the worker switches only between its own operations.
- **`ui.*` actions** go from the worker's bus back to the page, as they go to a listener today.
- **Startup**: the page renders its shell at once; the worker opens the database and answers the first queries meanwhile. The 1 s budget covers loading the module, opening OPFS and the first query together.

## 10. What goes in the log

**The rule.** An event records a change to the library: something another device needs to reach the same state, or that the server validates with. A preference about how one device shows the app, or a trace of how this device was used, is local: written to the device's local tables, never synced, never part of a rebase or a conflict.

Inventory of today's synced commands and settings (the code's flags; commands in the catalog not built yet follow the same rule):

**Become local** (per device):

| What | Why |
|---|---|
| `appearance.theme`, `appearance.accent`, `appearance.cardFont` | How this device looks: dark on a laptop at night, light on a phone outside. The whole Appearance section is then local (card text size, density and reduced motion already are). Fonts also differ by platform. |
| `general.language` | How this device shows the app. It defaults to `system`, each device following its own languages (i18n.md §1); a language chosen on one device stays on that device (owner's decision), so a learner can keep one device in the language they study. |
| `shortcut.update`, `shortcut.reset` | Keyboards differ by device (a phone has none, a layout may be AZERTY on one laptop and QWERTY on another). |
| `ai.model` | The model belongs to the provider it runs on, and providers are connected per device (`ai.provider.connect` is local). Synced, it can name a model the other device's provider doesn't have. |
| `review.event.record` | Interactions during a session (reveal times, hesitations) feed `ai.session.analyze`, which runs on the device that held the session. A synced event per interaction multiplies the log for data no other device reads. If another device needs a session's timings later, the grade can carry a summary. |

**Not library changes at all** (today flagged S, but they call the server and write nothing on the device): `account.delete`, `device.remove`, `backup.restore`. They lose the S flag; a flag for commands that call the server (**R**, remote: needs a connection, writes nothing locally) says what they are.

**Stay synced, but never a conflict**: preferences that follow the person and don't depend on each other. When both devices changed one, the later change wins (by HLC), with no conflict screen:

- the remaining synced settings: `general.weekStart`, `general.dayStart`, the review settings (`scheduler`, `retention`, `learningSteps`, `maxInterval`, `buryRelated`, `learnAhead`, `showIntervals`, `openMaterialOnAgain`) and AI preferences (`ai.enabled`, `ai.explanationDepth`, `ai.cardStyle`);
- `topic.pin`, `topic.unpin`.

**Stay as they are**: content (notes, cards, decks, presets, topics, material, highlights, media), reviews and grades, imports, AI proposals and their outcomes (a proposal made on a laptop can be reviewed on a phone).

AI chats (`ai.chat.*`) are local already.

## 11. Export and import of the library file

With one schema everywhere, a library can leave as a file and come back.

- **Export** writes a copy of the library (`VACUUM INTO`) holding its event log and projections, without what's specific to where it was taken (outbox, stage, base tables, local tables, the server's archives and chats). It's a few hundred milliseconds of copying. On the web, the copy is a file in the pool, read out as bytes (`exportFile`); on mobile and the server, a file. With media, the export is an archive of the file and the media folder.
- **Import never trusts the file.** A library file from anywhere is untrusted input, its data and the file itself. Importing reads its events, validates each one as a push is validated (envelope, schemas, ids, files present), and rebuilds the projections from them: the file's own projections are never used. It replaces the library as a restore does (sync.md §8): a new epoch, the history replaced kept as a backup. Fast because it's bulk inserts and a rebuild in SQL, not one command per row.
- On a device, the import replaces the library the device has open. When that's an account's, the server's is replaced in the same step, through the force push's upload (a new epoch replacing whatever the server holds, kept there as a backup); other devices see the epoch change at their next sync. Without an account, only the device's.
- The file is a zip: `library.sqlite` (deflated) and `media/<sha256>`, one per file the log refers to that the device holds (stored as they are). It's written and read as a stream, a file at a time.

## 12. Deferred projections: not now

The first draft proposed **deferred projections** (stats and read models applied after the commit, by a projector following the log). They collide with the rebase: a projector that has used pending local events can't simply forget them when a rebase drops and replays them, and each way out (follow confirmed events only, rewind on rebase, or rebuild them inside the rebase's transaction) costs real complexity.

After section 4's cuts and SQL aggregates, no screen is known to need them. They wait until a measured screen misses its budget with a read model kept in the command's transaction; the rebase question is settled then.

## 13. What changes elsewhere

- **data.md**: storage (SQLite on every platform; Dexie removed, Postgres only for the server's shared tables); the projections section loses the overlay, the scratch store and the row cache, and states the synchronous driver and the transaction queue; base tables as tables, a rebase as one transaction; projections may use SQL; batch events; media as files; §3 the server's files per user, Postgres for what's shared.
- **sync.md**: a push no longer checks the files its events name; a rebase is one SQLite transaction; import batches are single events; the conflict table (§4) gains "a synced preference set on both sides: the later wins, no conflict".
- **server.md**: the store (§1–2), storage (§6) and isolation on per-user files, Postgres for shared tables; locks; one process; host backups through SQLite snapshots; account deletion; files (§5) without quota, grants or records, and pushes no longer checking files; the library file's import as a restore.
- **import.md** §6: events per batch; media as files.
- **i18n.md** §1: `general.language` is local: a chosen language no longer follows the user to other devices.
- **ai.md**: §5's server-kept chats live in the user's file; the agent loop's provider calls leave the store transaction (section 14, decision 2); providers and keys move with the device into the web worker.
- **Screens**: 05 Decks and 08 Settings (the dialog before a change that reschedules, and its progress), 08 Settings (which preferences follow the user to other devices; no storage used shown), 13 Onboarding (the language chosen there stays on the device), 14 Sync (the blocking phase is one transaction; preferences never conflict), 15 Import (progress by batch).
- **Command catalog**: no ids change. Settings and shortcut commands change flags from S to L, `review.event.record` too (settings.md, review.md); `account.delete`, `device.remove` and `backup.restore` get R (data.md, and the README's flag table and its "every S is P, H or D" rule, which R commands leave). Queries are added where `useRead` read tables directly, one counts the cards a change would reschedule, and `storage.usage.get` goes (queries.md). A command for importing a library file is catalogued when it's built.
- **Code**: `packages/store-sqlite` becomes every platform's store; `store-dexie`, `store-postgres` and the in-memory store are removed; `apps/server` keeps `pg` for its shared tables, and its tests open users' files; the storage contract's harness (`packages/data`), `createTestApp` and the bench (`scripts/bench.ts`, which wraps the in-memory store to count reads) move to `store-sqlite`; the web app's device moves to a worker; `useRead` goes; the Anki reader's web opener moves off sql.js.
- **Deployment**: a volume for the server's files; `FILES_QUOTA` leaves the configuration (`deploy/README.md`).

## 14. Decisions to take

1. **The budgets** of section 2, and the owner's phone as the reference device.
2. ~~**No network inside a store transaction.**~~ Taken (2026-10-15): a `prepare` step, built in step 5 (data.md §2). With transactions queued one at a time, a command that awaits an AI provider or the server inside its transaction holds the whole database, reviews included, for seconds. Today data.md §2 allows a transaction to await anything, and the AI's agent loop (ai.md §4) streams from the provider, runs its tools and stores proposals inside commands. Proposed: a command does its network calls before the bus opens its transaction (a `prepare` step whose result `execute` receives), or the bus opens the transaction only for the command's writes. To settle before step 5 of section 15.
3. ~~**The inventory of section 10**, and the new R flag.~~ Taken (2026-10-15): as written, R on every command that only acts on the server (`device.register`, `backup.create` and `backup.delete` too); the reading position is gone altogether, not kept.
4. ~~**Synced preferences never conflict** (section 10): a change to sync.md §4.~~ Taken (2026-10-15).
5. ~~**Batch events** as section 4 bounds them.~~ Taken (2026-10-15), built in step 4.
6. **Screens read through queries only** (`useRead` removed).
7. ~~**The library file** (section 11): export and import, import as a restore.~~ Taken (2026-10-16), built in step 10: the SQLite file in a zip with the files it refers to (included by default); signed in, the import replaces the account's library on the server in the same step.
8. **Long actions** (section 5): the number of cards below which a change runs without asking, and the 300 ms before the activity cue.

## 15. Order of work

Each step is a PR, measured on the phone-sized library before and after.

0. **Long actions, shown** (section 5): a dialog before a long change saying what it will do and to how many cards, with Recalculate and Cancel; progress while it runs, cancellable; an activity cue for any command running past about 300 ms.
1. **Reschedule only what changes** (section 4), on today's store.
2. **What goes in the log** (section 10): settings, shortcuts and interactions become local; the R flag; synced preferences resolve by the later change.
3. **Files without bookkeeping** (section 7): the quota, grants and file records removed, pushes no longer checking files, the storage used gone from Settings. On today's Postgres.
4. **Batch events and bulk projections** for imports (section 4), on today's store.
5. **`store-sqlite`** on the driver interface, passing the storage contract on `node:sqlite`, then a prototype in a worker timed on the owner's phone: the review tap, a topic, a preset change, the import. The bench gains a `store-sqlite` run next to the in-memory one, so later steps compare both.
6. **The web on SQLite**: the device in a worker, queries in place of `useRead`, Dexie removed.
7. **The server on SQLite**: a file per user, Postgres for shared tables only, `store-postgres` removed, the server tests on users' files, host backups through snapshots.
8. **Projections in SQL** where they pay, and the in-memory store replaced (section 8): `createTestApp`, the contract harness and the bench move to `store-sqlite` in the same step, so the whole suite and every measurement keep running. The server's stream goes through the store: a store operation starts a new epoch (clearing the events and the projection) and appends events as they came, in place of the server writing the store's tables and nesting its commits in a transaction it holds open (section 7). Screens as queries and read models where a screen still misses its budget.
9. **A read model for topic stats** (section 12): the topic page is the first screen to miss its budget after the cuts (about 220 ms for a 2,000-card topic on WASM in Node, roughly 1 s on the phone). Its stats come from review buckets per topic kept by the schedules projection in the command's transaction (data.md §2), last week's mastery replays only the cards reviewed since, and weak spots read the period's reviews, instead of every review of the topic's cards.
10. **The library file**: export and import (section 11).
11. **The docs** of section 13, each with the step that makes it true; the bench gains the screens' queries.

Mobile, when its milestone comes, supplies a driver and reuses the rest.

## 16. What each step reads

The documents and references each step works from. Earlier steps' lists carry over.

| Step | Repository | References |
|---|---|---|
| 0. Long actions, shown | screens 05 Decks (deck and preset options) and 08 Settings, 16 Notifications (toasts), `docs/design/design-system.md`, commands/README.md (flags, progress), the bus's progress and signal, `apps/web/src/app/Rebuilding.tsx` | shadcn/ui Dialog and Progress |
| 1. Reschedule only what changes | data.md §2 (schedules, presets), screens on decks and presets, commands/deck.md, `scripts/bench.ts` | |
| 2. What goes in the log | data.md, sync.md §3–4, i18n.md §1, ai.md (providers, models, keys), screens 08 Settings, 13 Onboarding, 14 Sync, commands/README.md, settings.md, review.md, data.md, proposal.md, ai.md | |
| 3. Files without bookkeeping | server.md §5, sync.md (push validation), screen 08 Settings, commands/queries.md, `apps/server/src/files/`, `schema.ts`, `deploy/README.md` | |
| 4. Batch events | import.md (§2–3 the Anki model, §6 the steps), sync.md §3, server.md §4 (push limits, validation), screen 15 Import, `docs/reviews/milestone-1-review.md` (earlier decisions to keep or overturn) | |
| 5. `store-sqlite` | data.md in full, sync.md in full, ai.md §4 (decision 2), the storage contract, `packages/anki`'s `SqliteDatabase` and openers | [`node:sqlite`](https://nodejs.org/api/sqlite.html), [SQLite WASM persistence (`opfs-sahpool`)](https://sqlite.org/wasm/doc/trunk/persistence.md), [`expo-sqlite`](https://docs.expo.dev/versions/latest/sdk/sqlite/), SQLite's documentation on transactions, WAL, `VACUUM INTO` and `ALTER TABLE` |
| 6. The web on SQLite | commands/queries.md, app.md, the screens behind each `useRead`, `apps/web/src/lib/auth.ts`, `vite.config.ts` | SQLite WASM persistence, Vite's worker and dependency-optimisation docs, WebKit's notes on OPFS, the Storage API (`navigator.storage.persist`) |
| 7. The server on SQLite | server.md in full, ai.md §5, `apps/server/src/schema.ts`, the `sync`, `devices`, `backups` and `files` routes, `apps/server/test` (`syncBackend.ts`, `testServer.ts`), `docker-compose.yml`, `.github/workflows/ci.yml` | `node:sqlite`'s `backup()`, Litestream |
| 8. Projections in SQL | data.md §2 and §7, the bench | SQLite's query planner and JSON functions |
| 9. A read model for topic stats | data.md §2 (deck counts and buckets, how they follow tags and moves), screens 04 Topic and 07 Stats, the stats and topic queries | |
| 10. The library file | sync.md §5.1 and §8 (force push, restore), server.md §7 | SQLite's `VACUUM INTO`, `opfs-sahpool`'s `exportFile` and `importDb` |
