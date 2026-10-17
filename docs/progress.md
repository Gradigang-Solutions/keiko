# Progress

What has been built, at a surface level, and the decisions still in force. Update it at the end of every task: Status, any new Decisions (with the reason), and Next. Decisions that no longer hold are removed, not struck through: git history keeps them.

## Status

| Milestone | State | What it built |
|---|---|---|
| 1 · Shared core | done | The command bus (registry, typed command map, validation, availability, actor checks, confirmation, undo, preview) and every domain command and query: settings and shortcuts, decks, presets, note types, notes and cards, topics with material and highlights, scheduling (FSRS and SM-2, per-deck settings, schedule changes) and review sessions, AI/MCP proposals, the Anki package reader (every generation) and the Anki import. |
| 2 · Server | done | `apps/server` (Hono): accounts with Better Auth (providers, passkey-only accounts with a recovery key), devices, the sync API, content-addressed files in Garage, library backups; self-hosted on Coolify (`deploy/`). |
| 3 · Web app | done (PRs #35–#44) | Every screen of the inventories but Ask AI, each with its phone layout: Home, Review, Decks, Browse and the card editor, the create modals, Topics, the topic page and document viewer, Settings, Stats, the import, ⌘K search, the ⌘P palette, onboarding; ten interface languages, right to left; libraries per account on the device; offline start. |
| 3b · Fixes and polish | done (PRs #46–#51) | Review and undo fixes, scheduling correctness, export (Anki package, CSV, stats), Review's Material panel, media pasted into fields, small files in batches, per-deck counts and buckets, phone and visual fixes, the web app's folder layout. |
| 4 · AI assistant (`architecture/ai.md`) | A1–A2 done (PRs #54, #55); paused | Providers (Anthropic, OpenAI) with keys and a request log on the device; the agent loop on the device, its tools generated from the registry, proposals checked before the user sees them. A3–A6 below. |
| 5 · Live sync | planned | See below. |
| 6 · Performance and UI feedback (`architecture/storage.md`) | done (PR #60) | Long changes ask first and show progress with Cancel; only decks whose scheduler changed are recalculated; SQLite on every platform (the web's device in a worker, on OPFS; a file per user on the server); screens read through queries only; topic stats from buckets; the library file (`.keiko`). |
| Row sync | done (PR #65) | Sync the Anki way (`architecture/sync.md`): the library is its rows, one database per library; each synced row carries the HLC of its last write and the newest wins everywhere; derived tables (schedules, counts, buckets) computed from the rows; undo writes back before-images; Upload and Download replace the whole event log, rebase and conflict machinery; command properties (`writes`, `undo`, `confirm`, `ai`, `long`) replace the flag letters. |
| Bounded reads | done (branch `bounded-reads`) | Measured on the owner's real collection (5,972 cards, 28,054 reviews, today's queue 704 cards): Topics 92,000 rows to 13,000 (118 to 20 ms in Node), Home 57,000 to 12,000 (77 to 28 ms), Decks 42,000 to 8,000; a grade on the Review screen reads about 2,200 rows, not 4,200. Topic figures come from the schedules, content queries read no reviews, the forecast reads its window's due dates, a grade no longer builds the next card, the page shares identical queries under way; `pnpm bench` has a Topics screen. Then the store keeps the rows it reads decoded in memory (`storage.md` §2): in Node, Home 28 to 5 ms, Topics 20 to 3 ms, the topic page 93 to 20 ms, a grade with the next card 10 to 2.5 ms. |

### Milestone 4 — what's left

| # | Step | Status |
|---|---|---|
| A3 | Ask AI | planned: the chat store on the server (`keiko_chats` and its API) and its copy on the device; `ai.chat.*` and `ai.context.*`; the Ask AI page (09): chats, streaming answers, Thinking, tool rows, Stop and Continue, the Search toggle, context chips and attachments; Ask AI in the sidebar and the tab bar. |
| A4 | Notifications and proposal review | planned: notifications on the device, every toast landing there too, proposals as the important ones; the bell and the list (16, after their mockups); the review modal from 09's proposal views. |
| A5 | AI in Review and documents | planned: Explain with AI and its follow-ups (02), Propose a card, Explain selection (04b), fixing a flagged card. |
| A6 | Generators | planned: material the AI writes is marked as drafted by AI ("Drafted with AI" on the topic page); Build a deck (a guided chat, then a proposal), Draft material, Edit with AI (Browse), Draft cards from highlights, Analyze session, Ask AI why (weak spots), Explain a trend (Stats), Clean up my tags; the onboarding tutor (O3); "Ask AI about …" and ⌘↵ from search and the palette. May split in two. |

### Milestone 5 — Live sync

Planned (owner's request, 2026-10-15); steps to plan when it starts.

- A WebSocket connection between each signed-in device and the server, which tells every open device when another device synced, so they stay in step without waiting for a sync trigger.
- "Sync automatically" (`sync.auto`, on or off) becomes a choice of three: **Off**, **Sync** (automatic sync on its triggers) and **Live** (connected, kept in step as changes land).
- `architecture/server.md` plans a server-sent "head moved" channel after the first release (§4, D9); the WebSocket design replaces it there and in `sync.md` when the milestone is planned.

## Decisions

### Process

| Decision | Why |
|---|---|
| All work lands through PR branches; `main` is never pushed to directly. | Reviewable history, CI on every change. |
| CI runs `pnpm test` and `pnpm test:server` only; lint, typecheck, the catalog check, the builds and the Docker images aren't checked there (owner's call, 2026-10-16). | The full run was more than the project needs. |
| No backward compatibility before release: data shapes, formats, command ids and store layouts change freely, without migrations or legacy readers. A device or server meeting an older layout starts a new database. | Nothing ships yet; compatibility code would freeze unsettled designs. |
| The command catalog lists ids, titles, properties, keys and screens only: no param or return shapes, no code examples. | They aren't contractual and misled the implementation; the zod schemas are the contract. |
| Undo is tested by one property test over the content commands (random sequences, then undo all), not one test per command. | Stronger than many near-identical tests, as CLAUDE.md asks. |
| Interactive operations are measured in rows read, not milliseconds: they read what today's queue can take, never in proportion to the collection. `pnpm bench` (10k cards, 100k reviews) checks it before each milestone. | Row counts are stable across machines; time follows from them. |
| The web app's code is precached whatever its size (Workbox's limit raised to 16 MiB). | Keiko opens offline; size limits aren't a reason to restructure code. |

### Toolchain and packages

| Decision | Why |
|---|---|
| TypeScript strict with project references, Vitest + fast-check, oxlint + prettier (no semicolons, single quotes, trailing commas, 100 columns; `docs/` excluded), tsdown for package builds, Node 24, pnpm 12, the latest majors (TypeScript 7). | Fast, framework-free, works for browser, Node and React Native. |
| Workspace packages export their `src` under the `@keiko/source` condition, and `dist` otherwise; Vitest resolves it through both `resolve.conditions` and `ssr.resolve.conditions`. | Typecheck and tests run on source with no prebuild; without the SSR conditions, tests silently used stale builds. |
| `core` stays on the plain ES library (no DOM or Node types); Web Crypto through `globalThis`. Ids are plain strings, not branded types. | The same code runs in browsers, Node and React Native; branded ids would mean casts everywhere. |
| `packages/data` is storage-neutral (the sync engine, the server's sync rules, a test server); `store-sqlite` is the one store, over a synchronous driver per platform (`node:sqlite`, `opfs-sahpool` in the web's worker, `expo-sqlite` later). `@keiko/commands` depends on `data` for `createDevice`. | One store and one SQL everywhere, tests included; users of `commands` don't install a database they don't use. |
| Web UI components are shadcn/ui in `packages/ui-web`, themed with the design tokens; the `shadcn` MCP server finds and adds them. | Accessible, owned source restyled to the design system. |

### Commands and the bus

| Decision | Why |
|---|---|
| Commands are described by named properties: `writes` (runs in a store transaction), `undo` (on by default for writing runs; `false` opts out), `confirm`, `ai` (`run`, `propose`, `never`), `long`. The registry refuses a `confirm` command open to the AI, and a writing command the AI may run directly, settings apart. | Each property says what it means; the AI's changes to data are always proposals. |
| The typed command and query maps are derived from the registry (settings commands from the settings catalog). | They can't drift from what's registered. |
| A command names everything it acts on and only checks facts about those entities; screen-flow rules (reveal before grading) are the interface's. | A command means the same thing from any caller, on any device. |
| Commands are idempotent, and create commands take an optional caller-chosen UUID, returning the live item when repeated (a deleted one is created again). | Safe retries from MCP and the AI; proposals can refer to what earlier items create. |
| Decks (by name within their parent), topics (by path), presets and note types (by name) take ids derived from their names. A preset created again with other settings is refused. | The same one made on two devices is one row after sync; a "new preset" never edits a shared one by surprise. |
| No `Date.now()`, `Math.random()` or id generation in `execute`: `ctx.clock` (one HLC and wall-clock time per run, `order()` for position within it) and `ctx.ids`. | Previews and tests are predictable; every row a run writes carries the run's HLC. |
| Refusals: `invalidParams` for what the schema rejects (unknown keys too, at any depth), `notFound` for a missing entity named in the params, `unknownCommand` for an id the bus doesn't have, `failed` for refusals by the current state. | Callers, the AI included, can tell a malformed call from a missing card from a state that doesn't fit. |
| No `toggle` commands: `ui.*.set` with a value; a toggling shortcut sends the opposite of the current state. | A toggle isn't idempotent: a retry undoes it. |
| Nested commands (`ctx.execute`) skip `isEnabled`; `onRun` listeners are isolated (their errors are logged) and run after the run settles. | A nested command belongs to a run that already passed its checks; a listener must never fail a committed run. |
| A command's network calls go in its `prepare` step, before the transaction; inside a transaction the network services throw. A command with a prepare step can't be nested, previewed or proposed. | A transaction holds the whole library, reviews included. |
| The AI and MCP call regular commands through `bus.call`; an `ai: propose` command is validated, dry-run and stored as a proposal item instead of running. Proposed notes are checked first (cloze closed, a card made, short answers, no lists, the question not giving the answer, no near-duplicate). `proposal.apply` is all or nothing, one undo step; items preview on top of earlier included items, and a create that returns another id redirects later items. A request id makes a retried call return the item already proposed. | No AI-specific write commands; the user only sees cards that passed; a half-applied proposal is hard to reason about. |
| Settings that reschedule every card (scheduler, retention, learning steps, maximum interval, day start) are `ai: propose`; the AI's own switches are `ai: never`. | One assistant call shouldn't silently move every due date. |
| Blob references are declared by commands (`blobs(params)`) and checked before a top-level call's transaction. | The check never awaits a service inside a transaction. |
| `nav.*` and `ui.*` are commands like any other, handing their action to a `ui` service the app supplies; they write nothing and are `ai: never`. Sign-in ceremonies run in the interface, the commands recording their outcome. | Shortcuts and the palette reach everything through the bus; a passkey dialog can wait on the user for minutes. |
| A change that recalculates the schedules of 500 cards or more asks first (`review.reschedule.count`), then shows progress with Cancel, which rolls it back whole; any run past 300 ms shows a thin activity cue. | The owner's thresholds; a long change is never a silent freeze. |
| `review.grade` returns the card's new interval only; the next card, the session's progress and when it's done for now are `review.current.get`'s (owner's decision, 2026-10-17). | No interface read the grade's next card, and building it built today's queue a second time per grade, inside the transaction. |

### Data and sync

| Decision | Why |
|---|---|
| Row sync (2026-10-16, owner's decision): the library is its rows; each synced row carries the HLC of its last write, and the newest version wins everywhere, removals included (graves). No event log, no replay, no conflicts, no sync lock. When the account's library was replaced while a device has changes, it asks once: Upload or Download. | The rebase design kept growing with every bug found and failed at real library sizes; a row merge is order-independent by construction, and a sync costs what changed. Accepted losses: of two edits to one row on two devices, the earlier one, whole; an edit after a delete elsewhere brings the row back (a note comes back without the cards the delete removed). |
| One database per library: synced, device and derived tables together; device settings in `deviceSettings`, by each setting's scope. Whether a write syncs follows from the table, never the command. | One transaction for a command that writes both. |
| What only concerns one device stays on it: Appearance, the interface language, keyboard shortcuts, the AI model, review sessions and their interactions (a grade carries the panels opened). | Devices differ; traces of one device's use are no other device's business. |
| Derived data is a function of the current rows, never of their order or of history that's gone: a topic's `updatedAt` is its own last change; a card's reviews count in buckets once the card has a schedule row, whichever arrives first. A command writes only the rows it means to change. | Two devices holding the same rows hold the same derived tables; a written row syncs whole and wins over older edits to its other fields. |
| A topic's figures (cards, due today, mastery, decks, last studied) come from the schedule rows alone: each names its deck, its state, its last review and every topic path its tags reach. Content queries read cards and schedules, never reviews. | `topic.list` read every review for "last studied" and ran on Home, Decks, Browse and Topics: 40,000 rows on the owner's library, 6,000 now. |
| The store keeps the rows it reads decoded and frozen, kept current by its own writes (a rollback lets go of the tables it wrote, a bulk write of its table), except the history tables and media; the web worker lets go of them when the page is hidden (owner's go-ahead for storage changes, 2026-10-17). | Reading and decoding rows was about 80% of a screen's time: on the owner's library the topic page took 93 ms in Node, 20 ms with rows kept. The history is left out: the owner's 28,000 reviews took 33 MB decoded, cards, notes and schedules 25 MB. |
| Undo writes the rows back as they were before the run, redo as the run left them, each with a new HLC; the history (100 steps) is kept in the library's meta and cleared only when the library is replaced. A run that changed nothing leaves no undo step. | Undo is an ordinary edit that syncs and outlives a reload; ⌘Z always undoes something visible. An undo after a sync overwrites another device's edit to the same rows. |
| Deleted notes and cards are tombstones keeping their content, deck and tags, so their reviews keep counting in every stat. | Stats stay correct after a delete, and the delete syncs as an edit. |
| Each run records the device's wall-clock time and time zone; the HLC only orders. Reviews carry the device's UTC offset. A device doesn't follow a remote HLC more than a day ahead, and the server refuses such rows. | The HLC follows the fastest clock among devices; day boundaries depend on the time zone; one bad clock mustn't drag others. |
| Text from Anki packages is cleaned: NUL dropped, an unpaired surrogate becomes U+FFFD. | Every store and JSON path accepts the same text. |
| A sync's progress follows its work: a pull merges 1,000 rows per transaction and counts them as they merge; the files a push refers to go up four requests at once, counted as they finish (`media` step), before the rows. | The count sat at 0 while 4,000 media uploaded one request at a time, and moved once per 4 MB page on a phone, where merging is the slow part. |
| Deleting a deck can take its history with it (owner's decision): a checkbox, off by default. Off (`deck.delete`), deleted cards keep their reviews (stats count them; a reimport restores the cards with them), and undo brings the deck back. On (`deck.purge`), the decks, cards, reviews, schedule changes and notes left without cards are removed for good, in bulk (`Transaction.removeAll`, graves still syncing the removal, the derived tables computed again from the rows): stats drop them, a reimport starts fresh, the space is freed. It can't be undone and empties the undo history; a repeat finds no deck, the one exception to idempotency. A note whose last card a deck's deletion takes is deleted with it. | Some want their history kept, others want the deck gone as Anki does, often to save space; an undo that keeps every row means nothing was deleted. Row by row, a 166,000-review deck took 15 s in Node with a 100 MB undo entry and froze the app on the web; in bulk, 1.5 s. |
| Large downloads merge the rows only: with 5,000 rows or more to come, the derived tables are marked stale (`derivedVersion` 0), each page merges in one transaction without `derive` or screen notifications, and they're computed once at the end (or at the next start). A device holding nothing asks for no graves; the server says how many rows are left. While a long run goes on, the worker tells the page of changes at most every two seconds. | A phone took 5–10 s per 1,000 rows, slower as it went: each chunk replayed cards whose reviews arrive in random order, more as more arrived, each commit on OPFS cost more as the library grew, and the screens read again after each. Measured: a second device's download in Node 12.5 s to 4.3 s, flat; in Chromium 39,000 rows 7.5 s (15 s in 1,000-row commits). |
| Libraries: one per account that signs in on a device, and one made without an account, attached at the first account's first sync (an empty account takes it; one with data asks: merge or use the account's). No migration from the event-sourced layout: libraries come back by import or another device's upload. | A second account never has to be refused; nothing worth reading survives the layout change. |

### Scheduling

| Decision | Why |
|---|---|
| Scheduling wraps `ts-fsrs` (pinned to an exact version, no fuzz, old weights converted to FSRS-6 when saved) behind a `Scheduler` interface; SM-2 is our own, following Anki (its settings in presets, Good a day past Hard and Easy past Good, Hard repeating a later learning step). | Proven FSRS without maintaining it; the same reviews always give the same schedule. |
| A card's schedule is derived: its reviews and schedule changes replayed in HLC order, then position in the run, counting only what came after the card's creation; time never moves backwards between reviews. Improving the scheduler bumps `DERIVED_VERSION`. | No imported or edited state to trust; scheduler upgrades need no migration; skewed clocks can't give negative intervals. |
| SM-2 follows Anki's `review.rs` for reviews before their due day too: counted in whole study days (each review's offset and the day start, as FSRS), a review before its due day takes Anki's early intervals (from the days that passed, never below the interval for Good and Easy, the easy bonus halved). `DERIVED_VERSION` 2. | Anki fuzzes every interval and a replay doesn't, so an imported history keeps reviewing "early" by Keiko's dates; treated as on time, the difference compounded (a stress deck: half the cards more than 5% off Anki's due date, the worst 6,300 days). With Anki's rule, 97% are within 10%, what's left being Anki's fuzz. |
| Forget and set due date are schedule-change rows, facts like grades, with an optional caller id for retries. Set due date works as Anki's (any card becomes a review card due that day; a new card gets a memory state from the starting ease); a retry matches by day and interval. Reviews that don't reschedule count as cram. | A reset made while another device reviewed the card still holds after sync; Anki's history imports as it happened. |
| A deck's setting resolves to its own override; else its preset's value, then the global one; else, when inheriting, its parent's; else the global one. Relearning steps nobody set are the deck's last learning step. Each live deck's scheduler key is recorded, and a change recalculates only decks whose key changed. | Anki's options groups; limits, order or a preset with the same values recalculate nothing. |
| Daily limits apply to each deck's own cards; learn-ahead is a setting (default 20 minutes); burying related cards counts a card toward a limit only if its note is still free. A day start in a daylight-saving gap begins at the gap's end. | Matches the screens and Anki; the queue never starves; study days stay consistent. |
| Mastery is the mean probability of recall now (new cards count 0). | One measure for topics, decks and stats, matching the 70 / 50 colour bands. |
| Review counts are kept in 15-minute UTC buckets (`reviewBuckets`), per deck (`deckBuckets`, moved with the card), per topic path (`topicBuckets`, a card once per topic its tags reach), with per-deck card counts (`deckCounts`). | The deck list, stats and topic pages read sums, not every review. |
| A session keeps the revealed card current until it's graded; only a session started in the current study day holds back sync. | A tap mustn't skip to another card; an abandoned session mustn't block sync forever. |

### Content and import

| Decision | Why |
|---|---|
| Note types are data (fields with stable ids and a format, templates in Anki's template language, styling); Basic, Basic and reversed card and Cloze are built into code. Tags live on notes, stored sorted; cards keep a derived copy. A card's id is `<noteId>.<slot>`. Changing a note's type keeps a card only when it asks the same question. | Matches Anki's model, which imports keep; renames never touch notes. |
| Rendering is two steps in `packages/markdown`: fields to HTML as written, templates combined, then one sanitising pass for the whole face (KaTeX after). The template engine is in core. | Nothing shows unsanitised, imported HTML included. |
| The Anki import runs as steps (`import.run`: setup, media and notes in batches, finish) under one import id, with ids derived from Anki's, so repeats and resumes change nothing. One import at a time; only chosen decks bring cards; taken names get "(Anki)"; a note deleted since an earlier import is restored. Until it finishes, `import.abort` removes what it brought; a finished import is ordinary data. The import reports how far replayed due dates are from Anki's. | Interrupted imports resume; schedules stay a replay of the reviews. |
| The Anki reader takes its platform pieces as interfaces; on Node, a collection opens from a private copy with Anki's `unicase` collation swapped for `NOCASE`. Reader tests use generated packages of every generation plus the owner's real exports without media. | It runs on web, mobile and Node; `node:sqlite` can't register collations. |
| Anki's status tags (`leech`, `marked`) stay on notes but are never topics. | They say how a card went, not what it's about: a `leech` topic topped every weakest-topics list, mixed unrelated decks, and was the only topic of untagged decks. |
| A card leaves out a plain white background and black text (neutral, near the ends), wherever its note type's CSS or its fields set them, for the theme's paper and ink; its other colours keep their hue with a lightness that reads on the theme (CSS relative colours), and on the dark theme drawings on white turn light on dark. A note type chooses each of the three apart (background and text, coloured text, drawings; all on by default), in its page under Settings → Note types. | Many Anki decks force black on white, a white box on the dark theme; a design whose white is meant can opt out of one without the others (pictures kept as they are, the text still on the theme's paper). |
| Deleted items keep their history until the user deletes them for good, all at once (`library.deleted.purge`, Settings → Import & export) or one deck with its history (`deck.purge`); the device then lets go of the files nothing refers to. | Stats keep counting what was deleted unless asked otherwise; a library can still free the space. |
| The device's clean-up of unused files goes 200 files at a time and gives the space back by incremental vacuum, a few pages at a time, the worker answering other work between steps; a files database made before takes incremental vacuuming with one VACUUM, the once (2026-10-17). | After each deck deleted for good, a VACUUM rewrote the whole files database (160 MB of media on the owner's phone) in one synchronous step: the worker answered nothing, a sync tapped meanwhile included, for minutes. |
| A note type is edited on its own page (Settings → Note types): card templates beside a preview of any of its cards, drawn from the edits before they're saved (sample words and media when it has no notes), on a theme of its own. Templates and styling wait for Save, which first says what it does from a dry run (cards that change, are added, are removed); fields and colours apply at once, each undoable. Built-in types have no page: they're duplicated. | Typed template code can't apply half-written, and one save reaches every card of the type; a field or a switch is one clear change, as other settings are. |
| No backups on the server: each device's earlier versions (the copies it keeps before the library is replaced, the last three, restorable from Import & export's Danger zone) and the exports. | A copy per point on the server duplicated what exports and the devices' copies give, at the cost of server storage and code; a wrong Upload leaves the library as it was on the other devices, which restore it. |
| An import's package stays on the device only while the import runs; once it finishes or is aborted, the device deletes it (unless media or material are made of the same file). | Everything came out of it, and only resuming reads it again: a finished import's package took as much space as the file. |
| The import's report lists what came in (decks made, notes, cards, reviews, media files); it doesn't compare replayed due dates with Anki's. | The comparison read every review card's schedule after each batch, and its figures, off by Anki's fuzz on long intervals, read as a fault where there was none. |
| Export: `.apkg` in Anki 2.1's schema (Markdown fields as HTML, MathJax math), CSV, and the stats review log. | Every Anki imports it without zstd. |

### Server

| Decision | Why |
|---|---|
| Open source (AGPL-3.0-or-later), self-hosted on Coolify or plain Docker Compose; AI features switch off globally; disaster recovery is the host's daily backup. | Anyone can run Keiko; no hosted service holds user data. |
| Better Auth inside the server: providers, and passkey-only accounts with a recovery key shown once. New sign-in ceremonies reach Better Auth without the current session. At most twenty accounts signed in per browser. The device names the open library's account in each request (`X-Keiko-Account`); the server refuses another account's session. | Don't build identity; passkey ceremonies otherwise bind to the session's user; requests never act on the wrong library. |
| Each user's library is a SQLite file on the server's volume (their rows and generation); Postgres keeps accounts, sessions and devices. One server process; a deleted user's file is refused while and after the deletion; every file is copied hourly into `SNAPSHOT_DIR`. Few users: no machinery for many concurrent heavy operations. | Isolation by file; the host backs up consistent copies. |
| Files are content-addressed by SHA-256, uploaded straight to Garage through URLs the server signs with size and checksum; files of 1 MB or less go in batches through the server. No quota and no file records; 200 MB per file. | Garage deduplicates and the rows hold the references, as Anki's media folder. |
| Once a day, the server deletes each account's stored files that nothing refers to (its rows, an unfinished upload, its picture) and that were stored more than a day before (a device uploads files before the rows that use them). | Deleting for good frees the account's storage too, without file records. |
| The API sends no CORS headers (the app reaches it on its own origin); Garage can sit at `/files` on the app's domain. The server image runs its TypeScript sources with Node's type stripping. Tests needing Postgres and Garage run in `pnpm test:server`. | One way the server runs, tested and deployed alike. |

### Web app

| Decision | Why |
|---|---|
| An undo or a redo, wherever it's asked for (a shortcut, the palette, a menu), shows a toast naming what it took back or did again ("Undone: New deck"), with Redo (or Undo); one at a time, the next replacing it. `app.undo` and `app.redo` return the command they acted on. | Undo was silent: nothing said what it had taken back, or how to have it again. |
| Deleting the account asks whether to keep the library on the device (checked by default). Kept, it leaves its account (`library.detach`): every row this device's to push again, the registry's entry without an account, under the account's name. Unchecked, it's removed from the browser (its databases and files deleted at the next start, when nothing has them open), after a warning offering a .keiko export. A browser holds several libraries without an account, each named: made with "Use offline" (the first screen, or Add an account, which numbers them), renamed in Settings, removed from its Danger zone, listed in the account menu under "On this device". | A library tied to a deleted account was a dead end; deleting it with no copy can't be undone, so keeping is the default and the export is offered right there. Local libraries are made, named and removed directly, so a second one doesn't need an account deleted. |
| Card content is centred by default (as Anki), with no weight, so a note type's own alignment wins. Topics sort by their table's headers, each column's first click giving its natural order (best known first for mastery, the default); a deck's "All" topics opens Topics limited to it. A deck's study settings are a form with Save, like the preset dialog; a value that doesn't parse stays marked instead of going back. | The owner's notes: "ascending" meant opposite things on different columns, the deck's "All" showed every topic, and settings saved field by field, an invalid one silently undone. |
| One tab at a time runs Keiko (a Web Lock); the device (bus, store, sync, AI, Anki reader, files) runs in a module worker reached by messages; screens read through queries only, re-run when the tables they read change. | `opfs-sahpool` needs a worker and exclusive files; mobile reads through the same queries. |
| `apps/web/src` is `lib`, `theme`, `components`, `features`, `app`, each importing only from those before it; a feature is reached only through its `index.ts`. Checked by oxlint. | Editing one screen can't break others. |
| Every screen ships with its phone layout. | Building for both widths at once costs less than retrofitting. |
| On a phone, a screen's way back and a passing state's actions (a selection's) sit in the top bar, at its start and in place of search, New card and the account (`PhoneBar`), never in a row of the screen's (owner's note, 2026-10-17). | A row of its own pushed the content down on a screen with little height to spare. |
| Key hints (`Kbd`, and `Shortcut` drawn with it) aren't shown at phone width (owner's note, 2026-10-17). | A phone has no keyboard: an Esc beside Cancel was noise. Hidden in the shared component, so no hint can be missed. |
| A sync the user asks for (Sync now) shows its dialog (Y1) at once, "Getting ready…" until its first step, with Hide; the avatar's dot pulses from the moment it's asked for (owner's report, 2026-10-17). | A sync waiting on the device or the network showed nothing: Sync now looked broken. |
| Ten launch languages (FormatJS, English complete, others falling back per message); the interface language follows the device by default and stays on it. French says "deck". | A learner can keep one device in the language they study. |
| The app asks for persistent storage once past onboarding; Home keeps its last numbers while it reads again; the palette lives in the app shell and reads only while open. | The library isn't evicted; no flashing zeros; a mounted palette cost half a grade's reads. |
| Identical queries under way on the page (same id and params) share one answer; a change from the worker clears them, so a read after a commit never gets an answer from before it. Pickers that only need names read `topic.paths.list`. | Home asked for today's queue three times as it opened (greeting, Due today, the tab badge), one after the other in the worker. |
| Sign out is only in Settings → Sync & account, saying the library stays on the device. A sync says how it went: "Synced" when asked for, a failure once until a sync works again. | Signing out from the account menu seemed to do nothing; automatic syncs mustn't toast every time. |
| The card editor saves a card's changes when another card is shown or it closes, as Anki does; Browse's filters are views of the query. The Markdown field is CodeMirror 6. | One source of truth for the query; no lost edits. |
| Charts are shadcn Chart (Recharts), themed with the design tokens; the heatmap stays our own grid with its own instant tooltip. | Hand-drawn SVG charts kept needing fixes (axes, tooltips, outliers) that a library handles. |
| Toasts show at the bottom right on a wide window, at the top on a phone. | On a phone the bars along the bottom (review's grades, Browse's selection bar) covered them. |

### AI

| Decision | Why |
|---|---|
| Providers: Anthropic (Messages API) and OpenAI (Responses API), each task on the provider's cheapest model by default; mappings checked against streams recorded once. Keys and the request log (12 months) stay on the device. | The user's own key, on their device; tests without network. |
| The agent loop runs on the device: tools are every query and every command the AI may call, from their zod schemas; 25 requests then a pause for Continue; Stop keeps what was written. Versioned task instructions after one preamble, recorded in the request log. | No server in the loop; behaviour changes are traceable to instruction versions. |

## Later (not scheduled)

- **Row sync follow-ups:** field-level merge if concurrent edits to different fields of one note turn out to matter; an import aborted on one device while another runs it offline ends partial.
- **Mobile milestone:** the `expo-sqlite` driver for `store-sqlite`.
- **Documented, not built yet, no milestone set:** `home.insight.get` (with `packages/ai`).
- **Re-import updates:** a re-import of a changed Anki file updates the notes and note types changed in Anki since, with a rule for notes edited in Keiko meanwhile.
- **Available-from time per deck or preset (idea):** before that time of day, a deck's due cards stay out of Home and the queue; a queue filter, not a second day start.
- **FSRS parameter optimization** from a deck's own reviews (a long-running command with progress).
- **Strays from an account's deletion:** a request under way, or an upload URL signed before, can leave a file for a deleted user; garbage collection of unreferenced files would remove it.
- **Search and palette:** PDF text in ⌘K (an index on the device); "Ask AI about …" and ⌘↵ (`packages/ai`); recent searches.
- **Note types (08i):** needs its mockups first.
- **Settings left out of W7:** reminders, the retention slider's workload estimate, Stats' "Explain a trend".
- **Topic page extras:** the due count's time estimate (needs a per-card answer time); PDFs needing pdf.js's character maps or standard fonts (many CJK documents) have no selectable text until those files ship.
- **Terms and Privacy:** the sign-in footer's links wait for those pages.
- **Sign-in edge cases, accepted:** reading the session can fail in the second after a passkey is saved (trying "Create an account" again then makes a second one); a recovery key is lost if its screen is reloaded (a new one comes from Settings); provider sign-in can't be tried locally yet.
- **Native review of translations:** every catalog but English is machine-drafted.
- **Several tabs on one library:** would need the device in a SharedWorker, each tab a view.
- **Preview deployments:** a Coolify environment per pull request, once production runs.

## Next

Bounded reads, the rest: the phone timing was never taken, and it's what's left to know: the owner's Pixel looked about 15 times slower than Node before these changes, where `storage.md` assumes 4.5. Today's queue (Home's count, `deck.list`, each grade) still reads in proportion to what's due today (2,000 rows for 704 due), now from kept rows. Then A3 (Ask AI) resumes.
