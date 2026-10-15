# Import (Anki)

> **Draft for approval.** Nothing here is built. Section 9 records the decisions taken on it; section 8 lists the changes it implies to `data.md`, `sync.md` and the command catalog.

Most people arrive with an Anki collection. Importing it must keep their **progress**, their **notes as they wrote them** (any note type, with media) and their **study settings**, at any size: 100k cards and 2M reviews is a heavy but real collection.

Facts about the Anki format below were checked against Anki's source (`ankitects/anki`, October 2026). Keiko's reader is its own implementation of the file format; no Anki code is copied (Anki is AGPL).

---

## 1. What an Anki file holds

| File | Contents |
|---|---|
| `.apkg` | Some decks: their notes, cards, review history, note types, presets, media. |
| `.colpkg` | A whole collection (same contents, every deck). |

Both are zip archives. Three generations exist, all of which Keiko reads:

| Generation | Collection file | Compression | Media list | Note types, decks, presets |
|---|---|---|---|---|
| Legacy 1 (Anki 2.0) | `collection.anki2` | none | JSON map | JSON in the `col` row |
| Legacy 2 (2.1, "support older versions") | `collection.anki21` | none | JSON map | JSON in the `col` row |
| Latest (23.10+, the default) | `collection.anki21b` | zstd (database and media) | protobuf list | own tables, protobuf blobs |

A `meta` entry (protobuf) gives the generation; without it, the file present decides. A latest package also carries a placeholder `collection.anki2` that asks the user to update Anki: it must be ignored, not imported.

The collection is an SQLite database:

- **Notes**: a stable `guid`, a note type, fields (one string, fields separated by U+001F), space-separated tags, a modification time.
- **Cards**: note, deck, template ordinal, `type` (new, learning, review, relearning), `queue` (also suspended and buried), `due`, interval, ease, reps, lapses, flags (colours 1–7), the original deck when in a filtered deck, and `data` (JSON: FSRS stability, difficulty and desired retention, original position).
- **Review log**: one row per answer, id = time in ms, card, button (1–4; 0 for non-answers), interval before and after, ease or FSRS difficulty, time taken (ms), and a kind: learning, review, relearning, filtered, manual, rescheduled.
- **Note types**: normal or cloze; ordered fields; ordered card templates (front and back templates); CSS.
- **Decks**: `::`-separated names; normal decks point at a preset; filtered decks hold cards borrowed from others.
- **Presets** (deck options): new and review limits, learning and relearning steps (minutes), maximum interval, desired retention, FSRS parameters (FSRS-4.5, 5 and 6 sets), SM-2 settings (starting ease, multipliers, graduating intervals), burying, new-card order.
- **Collection settings**: whether FSRS is on, the day rollover hour, the user's UTC offset.

## 2. Keiko's model grows to hold it

Anki's model being wider than Keiko's is a reason to widen Keiko's, not to flatten Anki's (section 8):

- **Note types** become data: fields, card templates (front and back, with Anki's template language), styling. Basic, Basic and reverse, and Cloze become built-in note types instead of hard-coded card types.
- **Notes** hold field values and tags (topics), as in Anki; each template a note type defines produces a card. A card keeps its deck, schedule and per-card state (suspended, buried, flag); its topics are its note's.
- **Fields know their format**: imported fields are HTML and render as HTML; fields written in Keiko are Markdown. Reading Anki's HTML as Markdown would mangle it (`*`, `_`, indentation).
- **Templates** support what Anki's do: field replacements, conditional sections, `FrontSide`, the special fields (Tags, Deck, Subdeck, Card, CardFlag, Type), and the filters `text`, `cloze`, `cloze-only`, `hint`, `type` (type-in answers), `furigana`, `kana`, `kanji`, `tts`. Rendering lives in `packages/markdown`.
- **Image occlusion** is a cloze note type whose deletions are shapes over an image: it imports as a note type like any other; the reviewer draws the masks.
- **Media** (images, audio) are blobs, content-addressed like documents. Audio plays in review.
- **Flags** have Anki's seven colours.
- **Reschedules are events**: "forget" (back to new) and "set due date" are card commands in Keiko too, recorded as events the schedule replays.
- **Shared presets**: study settings live in presets that several decks can use (Anki's options groups); a deck uses a preset and may still override single values.
- **SM-2 settings**: presets carry Anki's SM-2 settings (starting ease, easy and hard multipliers, interval modifier, lapse multiplier, minimum lapse interval, graduating intervals), and Keiko's SM-2 uses them.

## 3. Progress: replay, with the drift measured

A card's schedule stays the replay of its reviews (`data.md` §2): no imported state, no exception. Anki does the same to compute FSRS memory states from its review log, so the two agree closely. What can still differ is the **due date**: Anki fuzzes intervals, and earlier answers may have been scheduled with other parameters or SM-2.

How reviews replay:

- Answers (button 1–4) are reviews; their time is the log id, their duration the time taken.
- **Forget** (manual entry with no ease) becomes a forget event: the replay starts over from new after it. **Set due date** (manual entry with an ease) becomes a due-date event: it moves the due date, not the memory state. **Rescheduled** entries (Anki recomputing after a parameter change) are dropped: Keiko recomputes on its own.
- **Cramming** (filtered-deck answers that don't reschedule) is imported as a review that doesn't count for scheduling; it still counts in stats. Reviews gain that marker.
- An answer's study day uses the importing device's time zone at the time of the review (the log has no time zone; Anki's own setting is one fixed offset).
- Reviews of one card within one run replay in the order the run wrote them (`meta.index`): the import writes them in time order.
- Each deck gets its preset's settings (section 5), so the replay uses the parameters Anki used last.

The import measures the drift: after replaying, it compares each card's Keiko due date with Anki's and reports it ("98% of cards due within a day of Anki's date"), with the cards furthest off. The import screen warns beforehand that due dates can move a little.

## 4. Mapping

| Anki | Keiko |
|---|---|
| Note type | Note type (matched on re-import by its Anki id) |
| Note, `guid` | Note, with its source (Anki, guid) |
| Card (note, ordinal) | Card |
| Deck `A::B` | Deck B under deck A |
| Filtered deck | Not imported: its cards go to their original deck |
| Preset | Preset, used by the same decks |
| Tag `a::b` | Topic `a::b` (tags become topics; characters a topic path refuses are replaced, the original kept as the title) |
| Suspended / buried | Suspended / buried until the next study day |
| Flag 1–7 | Flag of the same colour |
| New card order (`due` of a new card) | New-card order |
| Review log | Reviews, forget and due-date events (section 3) |
| Media file | Blob; references in fields point to it |
| FSRS on | The scheduler of each preset the import makes (FSRS or SM-2) |

Anki's day rollover isn't imported: Keiko keeps one day start, the user's.

Preset settings: new and review limits, steps (minutes become `1m`, `6h`, `1d` steps), maximum interval, desired retention, FSRS parameters (FSRS-6, else FSRS-5, else FSRS-4.5, converted), the SM-2 settings, and the scheduler. A deck's own limits (Anki's per-deck overrides) become the deck's overrides.

## 5. Identity and re-import

- Keiko ids are **derived** from Anki's: a note's from its guid, a card's from its note and ordinal, a review's from its card and log id. Importing the same file twice, two devices importing the same collection, and a resumed import all land on the same ids: nothing is duplicated, and sync merges them like anything created on both devices.
- Each note keeps its source (Anki, guid). A later import adds the notes, cards and reviews that aren't here yet and changes nothing that is; updating notes changed in Anki (fields, tags, note type) is a later step. Export to `.apkg` gives the guids back, so Anki recognises its notes.
- Decks and topics already merge by name and path.

## 6. Running an import

- The interface uploads the file as a blob, then asks the import service to **inspect** it: what it holds (decks, note types, counts, media size), what already exists (re-import), and what Keiko can't keep. The user picks decks and confirms.
- The import runs as **steps**, each its own `import.run` run: a setup (note types, decks, presets), then media and notes in batches of a few hundred (with their cards and history), then the finish. A driver runs them in turn, reporting progress and stopping between steps when cancelled. All share one import id.
- **Abort, not undo.** A finished import is ordinary data. Until it finishes, `import.abort` removes what it brought: notes, cards and the history it added (notes, reviews and schedule changes carry its import id), and the note types, decks, presets, topics and media it created that nothing else uses. Removing a card's imported history is one event per card, not per review.
- **Resuming**: an interrupted or cancelled import runs again over the same file; derived ids make the batches already done change nothing.
- **One event per batch**: a notes step brings its notes, cards, reviews and schedule changes as `ImportBatchAdded` events of about a megabyte each (storage.md §4), not an event per row: an import of 2,000 notes is a few dozen events instead of thousands. A batch stands for the row events it holds, in order, each with its position in the run; projecting it reaches what projecting them would (a test compares the two), and the schedules projection takes it in bulk, recomputing each card once and writing each bucket once. Sync's conflict checks and summary read it as its rows.
- **Sync**: each batch is an ordinary run, so pushes go batch by batch (sync.md §2). A rebase while batches are pending replays them from the file, which stays on the device until they're pushed. Media blobs upload before the batches that refer to them. After an abort, steps still pending on another device no longer apply and are dropped.
- **Memory**: the reader works by batches (notes by id range, with their cards and log rows); nothing holds the whole collection's rows at once. On the web the database file itself is held by SQLite in WebAssembly.

## 7. Where the code lives

- **`packages/anki`** (new, framework-free): reads packages (zip, zstd, protobuf, the three generations), maps them to Keiko's model, and renders nothing. It reads SQLite through an interface each platform provides: SQLite in WebAssembly on the web, native SQLite on mobile, Node's on the server and in MCP.
- **The import service** (`ctx.services`) opens an uploaded package and serves batches to the command; the command stays deterministic for a given file and reader version.
- **`packages/markdown`** renders templates, HTML fields and Markdown fields, and plays audio.
- Export to `.apkg` uses the same package code in reverse (later).

## 8. Changes this implies

- **data.md** §2: projections for note types, notes and presets; cards point at their note and template; tags on notes; field formats; flags with colours; reviews that don't count for scheduling; forget and due-date events in the schedule replay; reviews of one card in one run replay in time order; a deck's settings resolve to its override, then its preset or (without one) its parent, then the global settings. §5: the card events change (versioned, upcast).
- **sync.md**: import steps are ordinary runs; after an abort, the import's later steps no longer apply; a rebase replays pending import batches from the file.
- **Command catalog**: note-type commands; `note.create` and `note.update` replace `card.create` and `card.update`, and `note.tags.update` replaces `card.tags.update` (tags are on notes); preset commands (create, rename, update, delete, assign to a deck); `card.forget`, `card.dueDate.set`; `card.flag` with a colour; `import.inspect` (query), `import.run` by steps, `import.abort` while unfinished, `import.get` and `import.list`.
- **Screens**: the import flow (inspect, choose decks, progress, drift report); the card editor edits notes by note type; Browse shows notes or cards; a note-type editor (Settings or Decks); deck options choose and edit a preset (`05-decks.md` open question 2 answered).

## 9. Decisions

Taken 2026-10-11:

1. **Tags are on notes**, as in Anki: a card's topics are its note's. Replaces the 2026-10-10 decision that tags stay per card.
2. **`card.create` / `card.update` / `card.tags.update` become `note.create` / `note.update` / `note.tags.update`**, now, before any interface uses them.
3. **Shared presets** are added: decks use a preset and may override single values.
4. **Anki's SM-2 settings** are added to presets, and Keiko's SM-2 uses them.
5. **Order**: the note-type model (with presets and SM-2 settings) lands before the web screens; the import (reader, service, flow) comes right after.
