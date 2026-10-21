# Data

Keiko's data is **rows**: the current state, nothing else. A command writes rows in one transaction; the tables computed from them (schedules, counts, stats) follow in that same transaction. There is no event log, no history to replay, and no projection of events: what a device holds is what it shows.

Related: [sync.md](sync.md) (how devices exchange rows) · [../commands/README.md](../commands/README.md) (command bus).

---

## 1. Rows

- Every table has a **kind**, declared once in `packages/core`:
  - **synced**: the user's data (`noteTypes`, `notes`, `cards`, `decks`, `presets`, `topics`, `reviews`, `scheduleChanges`, `materials`, `highlights`, `proposals`, `imports`, `media`, `settings`). Each row carries the HLC of its last write and, until it reaches the server, a `pending` mark.
  - **device**: this device's alone (`sessions`, `interactions`, `account`, `shortcuts`, `deviceSettings`, and the undo history in the meta). Never synced, never in a library file.
  - **derived**: computed from the synced rows (§2). Never synced: every device computes its own.
- Whether a write syncs follows from the table it touches, never from the command: a command may write synced and device rows in one run (a grade writes a review and its session).
- A run stamps its one HLC on every synced row it writes. **A command writes only the rows it means to change**: a written row syncs whole and wins over every older version of it, including another device's edit to other fields (sync.md §3).
- **Deleting.** Notes and cards that are deleted stay as tombstones (`deleted`), their content kept as it was, so a deleted card's reviews still count in stats and the delete syncs like any edit. A row removed outright (an undone review or schedule change, a create undone) leaves a **grave**: its table, id and HLC, so the removal syncs and wins over older versions.
- **Ids.** A command creates rows with ids from `ctx.ids`, or the caller's. Decks (by name within their parent), topics (by path), presets and note types (by name) take an id derived from their name: the same one made on two devices is one row after sync.
- Each synced table has a row shape (zod, `rowSchemas`): a row from the server or a library file is checked against it before it's kept.
- **Notes and note types** (import.md §2). A note type is data: fields (with stable ids and a format, Markdown or HTML), card templates in Anki's template language, styling. Built-in note types (Basic, Basic and reversed card, Cloze) are defined in code, the same on every device, never rows. A note holds field values by field id and its tags (topics); its cards are what its note type makes of its values: one per template whose front shows a field, or one per cloze number. A card points at its note and its slot (a template id, or `c1`, `c2`…) and keeps its deck, flag (one of seven colours), suspension and burying. Reads render a card's question and answer from its note's values.
- **Presets** hold study settings several decks share (Anki's options groups), Anki's SM-2 settings included. A deck's setting resolves to its own override; else, if it uses a preset, the preset's value, then the global one; else, if it inherits, its parent's resolved value; else the global one. Relearning steps nobody sets are the deck's last learning step.
- Notes, reviews and schedule changes an import brings carry its import id, so aborting an unfinished import removes exactly those.

## 2. Derived tables

**Derived data is a function of the current rows.** Never of the order rows were written or arrived in, never of history no longer there: two devices holding the same synced rows hold the same derived tables, and a full rebuild gives what step-by-step updates gave. `derive(changes)` runs after each write inside the transaction (a command reads its own derived results: a grade reads the schedule its review made) and after each merge of rows from the server.

- **A card keeps a copy of its note's tags**, so topic reads and stats read cards alone. A live card written, or whose note's tags changed, takes them; a deleted card keeps the tags it had, so its reviews still count where they did. The copy is computed on each device, never trusted from the wire.
- **Card scheduling is computed from its reviews and schedule changes.** `schedules` replays a card's reviews and schedule changes (forget, set due date) in HLC order, then by position in the run (`order`), counting what came after the card was created, through its deck's scheduler, whenever they, the card's state (suspended, deleted, moved) or its settings change. A forget makes the card new again. A due-date change makes the card a review card due then (as Anki's Set due date, new and learning cards included) and keeps its memory state; a new card gets one made from the interval and starting ease. A review recorded without rescheduling counts in history and stats, but the replay skips it.
- A change to decks, presets or the global scheduler settings recomputes, in the same transaction, the cards of the decks whose scheduler it changes: `deckSchedulers` records each live deck's scheduler (a key of its parameters) and compares, so limits, order or a preset with values a deck already had recompute nothing. A long recomputation reports its progress to the command's run and stops, rolling back, when the run is cancelled.
- Schedule rows carry the card's deck and indexed due times (reviews and learning apart) and new-card order (the creating run's HLC, then the card's position in that run; or the place a card's `order` gives it: an import's, kept from its source, or the front of the queue where `card.reposition` put it, as a time-0 HLC so older devices read and order it the same way), null while a card is suspended or deleted, so the queue reads per deck: learning cards due today, reviews up to the daily limit, new cards up to theirs.
- A review that comes after everything its card has takes one scheduling step from the card's stored state (the row records the last entry it replayed and the time it reached); one that arrives out of order replays the card. An import's long histories cost one step per review.
- **A review's kind is the replay's.** How a review counts (new, learning, review, relearning; cram for one that didn't reschedule) is the state the replay of its card found the card in, not the `previousState` its row carries: that is the grading device's view, which a review made offline elsewhere, arriving later, or a change to learning steps makes wrong (two devices grading one new card make one first review, not two). `reviewKinds` holds the kind of each scheduled review given in Keiko since its card's creation, where it differs from its row's; every other review counts as its row says (an imported one, as its source recorded it where it was made; one whose card isn't here; one from before its card was made again). A review whose kind changes moves in every bucket it counts in. Daily limits, session stats, stats and exports read kinds this way.
- `reviewBuckets` counts reviews per 15-minute UTC bucket (by review kind and rating, plus time); stats roll buckets up into the reader's study days, so all-time numbers never read every review. A card's reviews count once the card has a schedule row, whichever arrived first.
- Per-deck aggregates keep the deck list and per-deck stats from reading every card or review: `deckCounts` (a deck's own live cards: how many, new, mature, and how many carry each tag) and `deckBuckets` (`reviewBuckets` per deck, by the deck a card is in now: moving a card moves its history). Each schedule row records what its card adds to the counts, so a change applies the difference, and its card's last review, negated, as an index per deck (a deck's last study time is its first row). `topicBuckets` does the same per topic path: a card's history counts once in each topic its tags reach (`a::b` reaches `a::b` and `a`, and two tags under one topic count once there), and retagging a card moves its history; a deleted card keeps counting under the tags it had. Mastery a week ago replays only the cards whose schedule changed since.
- Improving FSRS, or anything else `derive` computes, means bumping `DERIVED_VERSION`: a device whose tables were built by another version computes them again from the synced rows on start (§7), no migration.

## 3. Transactions and reads

- A store transaction is a SQLite transaction from start to end: commands and `derive` write the tables directly and read their own writes, and a rollback (a failure, a dry run, a cancel) undoes them. Reads from outside it wait for it, so they never see half a change; inside the callback, reads go through the transaction.
- Transactions and merges are serialized: one at a time per database. On the web, Keiko runs in one tab at a time (a Web Lock), and the worker's `opfs-sahpool` opens each database exclusively; each device runs one sync engine and one undo history.
- A transaction never awaits the network (an AI provider, the server): it holds the whole library meanwhile, reviews included. A command's network calls go in its `prepare` step, which the bus runs before opening the transaction and whose result `execute` receives; inside a transaction the network services throw. A long run gives other work its turn at each progress report, so a cancel sent as a message reaches it.
- A transaction collects its row changes (table, id, before, after): the undo history keeps them (§5), `bus.preview` returns them (proposals render them), and subscribers learn which tables changed.
- `removeAll` removes rows in bulk for good (`deck.purge`): no row changes are kept, graves still carry the removal to other devices, and the derived tables are computed again from the rows at the end of the transaction.
- Besides `get` and `where` (equality on indexed fields), the store answers `getMany` and `whereMany` (many keys in one read), takes `putMany` (many rows in one write) and answers `range` reads on declared ordered indexes (`tableRanges`): a numeric field, optionally after an equality prefix (compound indexes like (deckId, reviewDue)), returned in order of the field then id, with a `limit` and an `after` (value, id) cursor. Every indexed field must be findable by `null` too (root decks). Interactive operations (showing, grading, starting a review, Home) read what today's queue can take, never in proportion to the collection; `pnpm bench` checks this (10k cards and 100k reviews by default).

## 4. Storage

- **On a device**, one SQLite database per library holds every table, of every kind, and its meta (sync state, undo history) (storage.md §2): on the web in the worker's origin private file system (`opfs-sahpool`), on mobile in the app's files. Its files (media, documents), by their SHA-256, are listed in a files database of the library's own, which holds the small ones' bytes; a larger file (over 1 MB) is a file of its own beside it.
- **On the server**, a SQLite file per user holds the newest version of each of their synced rows, the order versions arrived in; Postgres holds what spans users (accounts, sessions, devices).
- **A library file** (`.keiko`, storage.md §7) carries a library from one device or account to another: its synced rows and files in a zip.
- **Blobs** (PDFs, images, imports): object storage, **content-addressed** (key = hash). Rows reference blobs by hash; blobs upload before the rows that reference them.

## 5. Undo

- Undo is the bus's, per device. Each undoable run keeps the rows it changed, before and after. **Undo writes the before-images back; redo writes the after-images**, each as a new run with a new HLC, so an undo syncs like any edit.
- An undo (or a redo) first checks that the step's synced rows still hold what it left them as. If one was changed since (an edit another device made, brought by a sync; a run that leaves no step), nothing is written: writing the rows back would overwrite that newer change. The step leaves the history, and the undo says so.
- A run that changed nothing (an idempotent repeat) leaves no undo step. The history (100 steps) is kept in the library's meta, so it outlives a reload; replacing the library (Download, a library file) clears it, and so does `deck.purge`, which nothing may bring back.
- Each step records when it was made. An undo asked for (⌘Z, the palette, a toast) takes back only a step made in the last 10 minutes; an older one is out of mind, so the undo leaves it and says what it is and when it was made. It is undone only when it's named (`app.undo` with its run id); no screen lists the history yet. A screen's own scoped Undo (Review's) only reaches that screen's steps and isn't held back.

## 6. Versioning

- Row shapes are a storage API: add tables and optional fields; don't change the meaning of existing ones. A field this app doesn't know (a newer app's, at any depth of a row) round-trips untouched: it's kept as it came, and a write here changes the fields this app knows and keeps it, so an older device never erases it. A row this app can't read (a newer app's table, a new value of a known field such as an enum, a known field of the wrong shape) stops sync with "Update Keiko to sync", and nothing else.
- The device's database records its layout. A database of an older layout is upgraded in place, never replaced; one of a newer layout is refused. Since release (2026-10-18) every change to stored data comes with a migration or a reader for the old shape, so nothing is lost.

## 7. Rebuilds

- The derived tables are rebuilt from the synced rows when `DERIVED_VERSION` changes (on start, with progress for a "rebuilding your library" screen). The rebuild runs in one transaction: readers keep the old tables until it commits, and a crash leaves them in place for the next start.

## 8. Deletion & privacy

- Account deletion removes the user's rows file and blobs.
- Deleted notes and cards stay as tombstones with their content, so their reviews keep counting and the delete syncs.
