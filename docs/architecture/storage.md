# Storage

How Keiko stores its data on every platform (web, mobile, server), what syncs and what stays on a device, the library file, and the budgets the storage is held to.

Related: [data.md](data.md) · [sync.md](sync.md) · [import.md](import.md) · [server.md](server.md) · [i18n.md](i18n.md).

---

## 1. Budgets

On a mid-range Android phone (the owner's), production build:

| Interaction | Budget |
|---|---|
| A tap in review (reveal, grade) to the next frame | 50 ms |
| Opening a screen (Home, a topic, a deck, Stats) to its content | 150 ms |
| A settings change, shown | 100 ms |
| Importing 2,000 cards and 117 MB of media | 10 s, the library usable meanwhile |
| App start to Home | 1 s |

**Screens read what they show.** A screen is one query, or very few, and a query never reads per entity in a loop. Where a query can't meet its budget, a table shaped for the screen (kept by `derive`, [Derived tables](data.md#2-derived-tables)) takes over: deck counts and buckets, topic buckets. `pnpm bench` checks interactive operations and the screens' queries in rows read.

## 2. SQLite everywhere

`packages/store-sqlite` implements `Store` once, over a small **driver** interface each platform supplies:

| Platform | Driver | Where it runs |
|---|---|---|
| Web | `@sqlite.org/sqlite-wasm`, on OPFS through `opfs-sahpool` | a dedicated worker ([The web app's device in a worker](#4-the-web-apps-device-in-a-worker)) |
| Mobile | `expo-sqlite` (`withTransactionSync`), not built yet | the app's JavaScript thread |
| Server, MCP | Node's `node:sqlite` (`DatabaseSync`) | the server process: the users' files, and each user's MCP library (`apps/mcp`, [Sessions and devices](server.md#33-sessions-and-devices)) |
| Tests | `node:sqlite`, in memory | Vitest |

- **Web**: `opfs-sahpool` works only in a worker, needs no COOP/COEP headers, and runs on every major browser since Safari 16.4. Its `oo1` API is synchronous once the pool is installed. Vite leaves the package out of dependency optimisation (`optimizeDeps.exclude`).
- **Mobile**: `expo-sqlite` has synchronous calls and a synchronous transaction. On mobile, synchronous SQL runs on the JavaScript thread, so long work (an import step, a rebuild) goes in short transactions, as on the web.
- **Node**: `node:sqlite` needs no flag on Node 24. Synchronous transactions, `VACUUM INTO`, user functions and aggregates work; its `backup()` is asynchronous, which suits a job. It has no custom collations: sort keys are computed in JavaScript.

**The driver is synchronous.** Store transactions keep an asynchronous API (commands await `ctx.store`), and the store runs them **one at a time per database**, in a queue: a transaction is a SQLite transaction, and nothing else touches the database until it commits or rolls back. A transaction never waits on the network ([Transactions and reads](data.md#3-transactions-and-reads)). Reads from outside an open transaction wait for it; inside, the callback reads through the transaction. A long run (a recalculation) gives other work its turn at each progress report, so a cancel reaches it.

**How data maps:**

- **One database per library**: every table, synced, device and derived ([Rows](data.md#1-rows)), the graves of removed synced rows, and the meta (sync state, undo history). One file, so a command that touches synced and device data commits once.
- **Tables are real tables**, their indexed fields as columns (sort keys in JavaScript's order), the rest of the row as JSON, and for synced tables the row's HLC. This device's changes not pushed yet, rows and graves alike, are listed in a `pending` table of their own (table, id, HLC): marking a push's rows sent deletes there instead of rewriting each row with its content (a 190,000-row push in Node: 2.4 of its 4.8 s marking them, before), and what to push is read from it, by its key. A library of layout 2 (the mark a column of each table) is converted in place as it opens, and a library file of layout 2 still opens. Both stay: layout 3 came the day before release (2026-10-17) and the layouts didn't start over, so a device not opened since, possibly with changes not pushed, and older `.keiko` files can still be layout 2.
- **Rows read are kept decoded.** Reading and decoding rows was most of a query's time, so the store keeps each row it reads or writes, decoded and frozen (readers share them), except the history (reviews, schedule changes, interactions) and the media list, which are read in windows and would take most of the memory. A table read whole stays whole. Every write goes through the same layer, inside a transaction too, so what's kept is what the database holds; a transaction that rolls back lets go of the tables it wrote, and one writing more than 1,000 rows of a table lets go of that table, read again when asked for. Index and range reads take the ids from the index, then the kept rows. On the web, the worker lets go of them all when the page is hidden: a phone reclaims a hidden tab's memory first. On the owner's library (5,972 cards), cards, notes and schedules kept take about 25 MB; in Node, Home went from 28 to 5 ms and a topic page from 93 to 20 ms.
- **Rebuilds** of the derived tables run in one SQLite transaction ([Rebuilds](data.md#7-rebuilds)).
- **One SQLite module per platform.** The Anki reader opens packages through its own SQLite interface (read-only, from bytes, asynchronous, import.md), its openers built on the platform's driver: the web ships one SQLite.
- **Media** are files by their SHA-256, kept apart from the library's database: Garage on the server; on a device, a files database of the library's own lists every file (its id and size) and holds a small one's bytes (up to 1 MB, media as a rule), while a larger one (a PDF) is a file of its own (OPFS on the web, the app's files on mobile), listed once flushed. Only what's listed is on the device: a file an interruption left half written has no row. A row per file, not a file to open, flush and close: storing an import's thousands of media was most of its time on a phone. The library's database holds the `media` rows, never the bytes. A file stored for a transaction that rolls back stays, unreferenced, until the clean-up of unreferenced files. That clean-up (after a deletion for good) goes 200 files at a time, and gives their space back with SQLite's incremental vacuum a few pages at a time, the worker answering other work between steps: one VACUUM of 160 MB of media after each deck deleted held a phone's worker for minutes, a sync tapped meanwhile showing nothing.

**On the web:**

- **One tab at a time.** `opfs-sahpool` opens the database exclusively; Keiko runs in one tab at a time (the `keiko:app` Web Lock), and a second tab shows "Keiko is open in another tab".
- **Safari** 16.4 and later. The larger iOS risk is eviction: the app asks for persistent storage and tells the user when it's refused.
- **The module**: about 870 KB of WebAssembly (400 KB compressed), precached by the service worker under its 16 MB per-file limit. The web build checks the precache, which typechecking doesn't.

## 3. The server on SQLite

**A library file per user** (`libraries/<userId>.sqlite` on the server's volume) holds what is that user's: the newest version of each synced row with the `seq` it was stored with ([Concepts](sync.md#1-concepts)), the generation, and an upload's parts while it arrives. It's not a device's schema: the server keeps rows as JSON by table and id, and computes nothing from them ([Storage: a file per user](server.md#6-storage-a-file-per-user)).

**Postgres** keeps what spans users: Better Auth's tables (users, sessions, accounts, passkeys, verification, and for MCP clients their registrations, consents, tokens and signing keys), devices (`keiko_devices`).

**MCP libraries** ([Sessions and devices](server.md#33-sessions-and-devices)): a device library per user, a SQLite file of the device's layout beside the users' files (`mcp/<userId>.sqlite`), synced with the user's file in process. A copy: made again from the server whenever it can't be used.

**Files with a light record.** The server records each file an account uploads, with its size, and which of them its library uses, for storage limits ([Administration](server.md#36-administration)); the rows still hold the references, and Garage the bytes. A device uploads by a URL the server signs with the file's size and SHA-256 (devices hold no store credentials, and the signature keeps a file's name its hash), and a file is at most 200 MB (`FILES_MAX_SIZE`), a request limit, not an account total. A push doesn't check that the files its rows name are uploaded: a device uploads before it pushes, and one that fetches a file not there yet shows it missing until it arrives, as Anki does. Small-file batch downloads take their sizes from the device's `media` rows.

- **One server process.** Its open files, its rate limits (counted in memory, [Security](server.md#8-security)) and its write queue per file assume it.
- **Locking**: one write per user at a time, each one SQLite transaction; WAL mode, so reads (a pull) never wait on a push.
- **Open files**: the server keeps the most recently used libraries open and closes the rest.
- **Jobs across users** (snapshots, file clean-up) go through the files one by one.
- **Account deletion**: the user's file, their prefix in Garage, then their rows in Postgres.
- **Host backups**: a copy of a live SQLite file can be torn, so a job snapshots each file with `node:sqlite`'s `backup()` into a directory the host backs up ([Deployment](server.md#11-deployment)). Postgres is backed up as is.
- **Deployment**: the server's container has a volume for the files (`libraries/`, the snapshots). `pnpm test:server` needs Postgres (auth, devices) and Garage.
- **Scaling**: one host serves every user. More than one machine later means routing each user to the machine holding their file. Accepted: Keiko is self-hosted, and that's far off.

## 4. The web app's device in a worker

`opfs-sahpool` only works in a worker, so on the web the **device** (the store, the bus, the sync engine, and the services that need no DOM: AI providers, files, the Anki reader) runs there. The page keeps React, the router, the keyboard, and what needs the window: WebAuthn sign-in, file pickers, audio playback, notifications. Mobile has no such split; the store is the shared part, not where it runs.

- **The bus is reached by messages.** `execute` and `query` take and return plain data, so they cross `postMessage` as they are. Files the user picks travel as `File` objects; progress and cancel cross as a call id.
- **Screens read through queries only** (`useQueries`), which ask again when the worker says a table one of them read changed. Mobile's screens read through the same queries.
- **Invalidation is by table**: a grade writes reviews and schedules, so every mounted query reading either asks again.
- **Accounts.** The web app signs in with cookies on its own origin, several accounts' sessions held, one active (Better Auth's multi-session). Ceremonies stay on the page (WebAuthn needs the window), and the worker's same-origin requests carry the same cookies, so sync in the worker is signed in with no token passed. The page tells the worker which account is active, and the worker closes one account's database and opens the other's, only between its own operations.
- **`ui.*` actions** go from the worker's bus back to the page.
- **Startup**: the page renders its shell at once; the worker opens the database and answers the first queries meanwhile.

## 5. Long actions, shown

Some changes stay long however fast the store is: switching the scheduler, or changing retention, learning steps or the maximum interval, replays every affected card's history. Such a change never looks like a frozen app, nor starts without the user knowing what it costs.

- **Before**: a command that can recalculate schedules says which decks, presets and settings it would leave changed (`reschedules`), and `review.reschedule.count` counts the cards of the decks whose scheduler that makes different. From 500 cards, the interface asks first, naming the number: **Recalculate** or **Cancel**. Below that, the change runs without asking. It's a screen-flow rule, so the interface owns it, not the command.
- **The preset dialog is a form**: edits stay in it until **Save**, which sends them in one `preset.update`, so several edits recalculate once. When an edit reaches 500 cards, a warning above the buttons says so, and Save is the confirmation. Cancel or Esc drops the edits; closing with unsaved edits by a click outside asks first.
- **During**: a progress bar with cards done out of total, and **Cancel**. The change is one transaction, so cancelling rolls it back whole; at the end a toast confirms. Reviews and other changes wait meanwhile, which the dialog says. Undoing such a change asks nothing but shows the same progress.
- **Every other slow action** gets a cue: a command still running after 300 ms shows a thin bar at the top of the window, filling when it reports progress. Imports, restores and syncs have their own screens.

## 6. What syncs

**The rule.** A synced table holds the library: what another device needs to reach the same state. A preference about how one device shows the app, or a trace of how this device was used, is the device's: written to a device table, never synced. Whether a write syncs follows from the table, not the command ([Rows](data.md#1-rows)).

**On the device only:**

| What | Why |
|---|---|
| Appearance (theme, accent, card font, text size, density, reduced motion) | How this device looks: dark on a laptop at night, light on a phone outside. Fonts also differ by platform. |
| `general.language` | It defaults to `system`, each device following its own languages ([Languages](i18n.md#1-languages)); a language chosen on one device stays there, so a learner can keep one device in the language they study. |
| Keyboard shortcuts | Keyboards differ by device (a phone has none; AZERTY on one laptop, QWERTY on another). |
| `ai.model`, provider keys | Providers are connected per device; a synced model could name one the other device's provider doesn't have. |
| AI chats and the request log | Keiko's server never sees a prompt or an answer ([Chats](ai.md#7-chats)): a chat stays in the library it was made in, on the device it was made on. |
| Review sessions and their interactions | They feed `ai.session.analyze` on the device that held the session; a grade carries what other devices need (the panels opened). |

**Synced**: content (notes, cards, decks, presets, note types, topics, material, highlights, media), reviews and schedule changes, imports, AI proposals (one made on a laptop can be reviewed on a phone), and the settings that follow the person: the week start, the day start, the review settings and the AI preferences, the time zone connected apps follow, and a topic's pin. Set on two devices, the later change wins, as for every synced row.

**Neither**: commands that act on the server (`account.delete`, `device.remove`) write nothing on the device.

## 7. The library file

A library can leave as a file and come back.

- **Export** writes a copy of the library (`VACUUM INTO`) trimmed to its synced rows, without what's specific to where it was taken (device tables, derived tables, sync state). On the web, the copy is a file in the pool, read out as bytes (`exportFile`).
- **Import never trusts the file.** Importing reads its rows, checks each one as the server checks a push (its table's shape, its id, its time), and computes the derived tables from them: nothing derived is read from the file. Each file it carries must hash to its name.
- On a device, the import replaces the library the device has open, keeping a copy of it on the device as an earlier version ([Earlier versions on each device](server.md#71-earlier-versions-on-each-device)). When that's an account's, the server's is replaced in the same step, through an upload (a new generation); other devices see the new generation at their next sync. Without an account, only the device's.
- The file is a zip: `library.sqlite` (deflated) and `media/<sha256>`, one per file its rows refer to that the device holds (stored as they are). It's written and read as a stream, a file at a time.
