# 05 · Decks

Where decks are managed. A deck holds cards and study settings; course material lives on topics, so decks stay thin. The screen is a **list + detail** layout.

Mockups — desktop: [Decks](../design/mockups/05-decks/desktop/05-decks.html). Mobile: [Decks](../design/mockups/05-decks/mobile/M06-decks.html) · [Deck detail](../design/mockups/05-decks/mobile/M07-deck-detail.html).

---

## 1. Layout

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar 232 px | Standard. |
| Content | Max 1240 px, 28 px padding | Title, then list + detail side by side. |
| Deck list | Grows 2×, min 560 px | Card with toolbar, header row and deck rows. Scrolls horizontally inside below 600 px. |
| Detail panel | Grows 1×, min 340 px | Always present. **Never appears or disappears**, so the list never changes width. |

On arrival a deck is preselected (last studied, or the one with most due; then the user's last selection is remembered).

## 2. Top bar

None since 2026-10-20: search is `⌘K` and New card `⌘N`, both also in the `⌘P` palette; the screen's content starts at the top.

## 3. Deck list

### 3.1 Toolbar (inside the list card)

| Element | Behaviour |
|---|---|
| Filter | Borderless row: 🔍 "Filter decks…" + `/` hint, full width. |
| Import .apkg | Ghost button after a hairline divider. Opens the import flow (15). Decks the import creates take Anki's preset and limits; decks that already exist keep their settings and just receive the cards. |

### 3.2 Rows

Columns: Name · New · Learn · Due · Maturity · ▶.

| Cell | Behaviour |
|---|---|
| Deck tile | Colour tile with initials. Subdecks indented 28 px with a chevron and a smaller tile. |
| Name + meta | "912 cards · 22 topics". |
| New / Learn / Due | Accent / amber / ink; zero in muted grey. |
| Maturity | Green bar + %. |
| ▶ | Study this deck (and subdecks). |
| Selected row | Accent tint + 2 px accent bar on the left. Shows in the detail panel. |

## 4. Detail panel

| Section | Content |
|---|---|
| Header | 40 px tile, name, "Created March 2026 · 1 subdeck", ⋯ (rename, change colour, move, delete…). Delete asks: delete the cards or move them to another deck; with the cards deleted, **Also delete their review history** (off by default) removes everything the deck held, for good: the dialog says it can't be undone, and stays with its progress until it's done. |
| Counts | due 38 · learning 14 · new 10 · total 912. |
| Actions | **▶ Study deck** (primary), **Browse cards** (opens Browse filtered to this deck). |
| Topics in this deck | Top 5 tags by card count, with mastery bar and count; "All 22" → Topics, limited to this deck's topics: the topic paths its cards reach, subdecks included, parent topics too, status tags (`leech`, `marked`) not; the count is how many it opens. |
| Note types in this deck | The note types its notes use, the most used first, each with its number of notes in the deck: a row opens the type's page (Settings → Note types → it, `nav.noteType.open`); a built-in type says so and opens nothing (it has no page: it's duplicated to change). Hidden when the deck has no notes. |
| Preset | Dropdown: "No preset" (the parent's settings, or Review settings) or a shared preset, with the number of decks using it. Edit preset (opens its settings as a form: edits stay in the dialog until **Save**, which sends them at once and applies them to every deck using it; Cancel or Esc drops them, closing otherwise with edits asks first) · New preset · Rename · Delete. Not in the mockups yet. |
| Study settings | New cards/day 20 · Max reviews/day 300 · Scheduler FSRS · 90% · Order "Reviews first, then new, mixed by topic". Each a dropdown, showing the value the deck gets (its own, its preset's, its parent's or the global one); changing one here overrides it for this deck only once saved: edits stay in the panel until **Save** sends them together (**Cancel** drops them), and a value that doesn't parse stays, marked, until corrected. A change that recalculates the schedules of 500 cards or more (a scheduling value, the preset, moving the deck) asks first, saying how many cards and decks, then shows its progress with Cancel (§9). |
| Advanced scheduling | Collapsed group: Learning steps · Relearning steps · Maximum interval · FSRS parameters · SM-2 settings (starting ease, easy bonus, hard multiplier, interval modifier, lapse multiplier, minimum lapse interval, graduating and easy intervals; shown under SM-2). Each shows the inherited value (from the preset, the parent deck or Review settings) until overridden; "Use inherited" clears one override. Not in the mockups yet. |

## 5. Shortcuts

`/` filter decks · `↑/↓` move selection · `↵` study selected deck · `⌘K` · `⌘P`.

## 6. Mobile

- **Decks (M06):** large title with import and "+" icons; search; column labels New/Lrn/Due; grouped list with tiles, subdeck indented, counts.
- **Deck detail (M07):** back to Decks; centred tile + name + meta; counts card; **Study deck** + **Cards**; Topics in this deck; Note types in this deck; Study settings list.

## 7. Actions

| Action | Candidate command |
|---|---|
| Create deck | `deck.create` |
| Select / open deck | `nav.deck.open` |
| Study deck | `review.start` (scope: deck) |
| Browse deck cards | `nav.browse.open` (filter `deck:`) |
| Rename / recolour / move / delete deck | `deck.rename`, `deck.color.set`, `deck.move`, `deck.delete`, `deck.purge` (with its history) |
| Change study settings | `deck.settings.update` (newPerDay, maxReviews, scheduler, retention, order) |
| Choose / edit presets | `deck.preset.set`, `preset.create`, `preset.update`, `preset.rename`, `preset.delete` |
| Import deck | `import.run` |
| Filter decks | `ui.decks.filter.set` |

## 8. Open questions

1. ~~Contents of the ⋯ menu.~~ Rename, Change colour, Move, Delete (with its cards deleted or moved to another deck).
2. ~~Can study settings be shared presets (Anki-style options groups)?~~ Yes: presets (see Decisions).
3. Drag to reorder / re-parent decks?

## 9. Decisions log

- Subtitle removed.
- Filter and Import moved into the list as a borderless toolbar; New deck moved to the top bar.
- Detail panel is permanent with a preselected deck, never a pop-in.
- Study settings gained an Advanced scheduling group (steps, maximum interval, FSRS parameters per deck); values shown are the effective ones from `deck.get`.
- Shared presets (Anki's options groups, import.md §2): a deck uses one or none; its own overrides win; Anki's SM-2 settings are part of them.
- Import creates decks by Anki path (merging by name with existing ones, which keep their settings) and presets named after Anki's ("(Anki)" when the name is taken by other settings).
- Built (W5, 2026-10-13): the deck tree (subdecks indented, collapsible) with today's counts and a filter (`/`), ↑ ↓ to move the selection and ↵ to study it; the panel shows the deck in the URL, else the last one shown, else the last studied or the most due. Study settings show each value in effect, marked inherited until overridden ("Use inherited" clears an override); a preset is edited in its own dialog, its changes reaching every deck using it. On a phone, the list (M06) and a deck on its own screen (M07), with the same settings. Import .apkg waits for the import screen (W7).
- Built (W7, 2026-10-13): Import .apkg in the list's toolbar (Import on a phone) opens the import flow (15).
- Long changes (milestone 6, step 0, 2026-10-15; `architecture/storage.md` §5): a change that recalculates schedules (scheduler, retention, learning and relearning steps, maximum interval, FSRS and SM-2 settings, on a deck or its preset; the deck's preset; moving a deck that inherits) and reaches 500 cards or more opens a dialog first: "This change recalculates the schedules of 2,140 cards in 3 decks from their review history. This can take a while." with **Recalculate** (↵) and **Cancel** (Esc). Accepted, it shows a progress bar (cards done of total) with Cancel, which rolls the change back whole; a toast says when it's done or cancelled. Fewer cards: it runs at once. The preset dialog is a form: Save sends every edit in one `preset.update` (one recalculation), and when an edit reaches 500 cards or more a warning shows above the buttons ("Saving recalculates the schedules of 2,140 cards in 3 decks…"); Save is then the confirmation and goes straight to the progress. Limits, order and new cards/day never ask.
- Deleting a deck with its review history (2026-10-16, owner's decision): a checkbox in the delete dialog, off by default. Off, the cards are deleted but keep their history: stats go on counting it, and importing the same deck again brings the cards back with it (the day's new-card limit counting what was studied before). On, the deck, its cards, their reviews and the notes left without cards are removed, as Anki deletes a deck: stats stop counting them, a new import starts fresh, and the space is freed. Undo brings either back.
- Deleting with the history is for good (2026-10-16, owner's decision): no undo, and the undo history is emptied, since an undo that keeps the rows means nothing was deleted. It's its own command (`deck.purge`), removing the rows in bulk: a 10,000-card deck with 166,000 reviews went from about 15 s (row by row, with a 100 MB undo entry, no progress shown) to 1.5 s in Node. The dialog stays open with a progress bar until it's done.
- Changed (2026-10-16, owner's notes): study settings save with a Save button (with Cancel), shown once something changed, as the preset dialog does; each field used to save on its own when left, and a value that didn't parse silently went back. "All" topics opens Topics limited to the deck. The preset's links (Edit preset, Rename, Delete, New preset) are centred.
- Changed (2026-10-17, owner's note): on a phone, "← Decks" is in the top bar and the deck's menu at the top end of its header, not a row of their own.
- Added (2026-10-17, owner's request): the deck's panel lists **Note types in this deck**, below its topics, each opening its page in Settings → Note types to edit it.
- Removed (2026-10-20, owner's request): the top bar (breadcrumb, search, New …): search is `⌘K`, New card `⌘N`, everything in the `⌘P` palette; a side panel carries its own toggle.
- Fixed (2026-10-21, owner's report): a deck's due count left in the cards whose sibling was answered today, which the queue held back for tomorrow under bury related; answering now buries them, so the count leaves them out as the queue does.
- Changed (2026-10-21, logic-quirks audit F08, owner's decision): a deck's figures include its subdecks everywhere, as in Anki: its row, its panel's total, notes, topics and note types, Stats by deck and Topics limited to it (a parent whose cards are all in subdecks showed Total 0 in its panel). A deck's new count leaves out suspended cards. A deck's topics are topic paths, so "All N topics" opens N. The preset a deck shows decks for ("N decks using this preset") counts the decks that inherit it too (F17).
- Changed (2026-10-21, logic-quirks audit F13, owner's call: create the parents, as Anki): a deck name with `::` is a path. New deck with `Japanese::Grammar` makes (or finds) Japanese and Grammar inside it; Rename with a path moves the deck under it, from the top. No migration for older names with `::` (owner, 2026-10-21: no library held one).
