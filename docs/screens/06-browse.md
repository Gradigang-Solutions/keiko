# 06 · Browse

The card browser: search, filter and edit cards in bulk. A dense **table + editor** layout for power use.

Mockups — desktop: [Card browser](../design/mockups/06-browse/desktop/06-browse.html) · [No results](../design/mockups/06-browse/desktop/E3-browse-no-results.html). Mobile: [Browse — selecting](../design/mockups/06-browse/mobile/M08-browse-selecting.html) · [Edit card](../design/mockups/06-browse/mobile/M09-edit-card.html).

---

## 1. Layout

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar 232 px | Standard. |
| Table area | Fills remaining width | Query field, filter row, table card. 88 px bottom padding for the bulk bar. |
| Card editor | 440 px default, white, hairline left border | Docked (this is a management screen, so it may take width). **Resizable** via the left-edge grip (suggested min 360 px, max ~60% of window), **closable** (`Esc`), can open **full screen**. Closed → table uses full width. |

While the editor is open the table drops the Deck and Interval columns; they return when it's closed.

## 2. Top bar

None since 2026-10-20: search is `⌘K` and New card `⌘N`, both also in the `⌘P` palette; the screen's content starts at the top.

## 3. Query & filters

| Element | Behaviour |
|---|---|
| Query field | Mono, full width: `tag:biology::krebs-cycle* deck:"Molecular Biology"`; `/` to focus. Filters the table (unlike `⌘K`, which navigates). A note field by its name, as Anki's field search: `Level:N5` (the whole field, case-insensitive), `Level:*N5*` (holding it); a name no note type has is text. |
| Filter pills | Deck · Tag · Status · Due; × to remove, ▾ to change. |
| Add filter | Dashed button. |
| Count | "38 cards". |
| Columns | Gear button to choose columns. |

## 4. Table

Columns (editor open): ☐ · Front · Tags · Status · Due ▾ · Lapses. Editor closed adds Deck and Interval. Position (a card's place in the new-card order, an import's order; studied cards keep theirs) is one of the columns to show, off by default, and sorts like the others; it's the first to go when the table is too narrow.

| Element | Behaviour |
|---|---|
| Header checkbox | Select all / mixed state. |
| Sort | Click a header; "Due" currently sorted. |
| Row | 44 px. Checkbox, front (truncated), first tag + "+1", status coloured (New accent, Learning amber, Suspended muted), due, lapses (amber ≥ 3). |
| Selected rows | Accent tint. |
| Active row | Bold front + 2 px accent bar; shown in the editor. |

## 5. Bulk action bar

Floating light bar centred at the bottom of the table area, shown when ≥ 1 card is selected.

| Element | Behaviour |
|---|---|
| Count | Accent badge "3" + "selected". |
| Retag · Move · Suspend | Quiet buttons. |
| More ▾ | A menu of the rest: **Reset to new**, **Set due date…**, **Study next…** (the new cards among them to the front of the new-card queue, in the order shown or shuffled; studied ones keep their place; `card.reposition`), **Change note type** (when the selected cards' notes share a note type: the new type, then which old field fills each new one and which old card each new one keeps, with its history; `note.type.set`, as the editor's; off for a mix of note types, the reason under it). On a phone too, after Delete. |
| Delete | Red. Asks for confirmation. |
| ✦ Edit with AI | Accent tint. Opens Ask AI with the selection as context. |
| × | Clear selection (`Esc`). |

## 6. Card editor

| Element | Behaviour |
|---|---|
| Header | "Card · 2 of 38", previous / next, a toggle between "As in review" (the preview, eye icon) and "Edit" (back to the fields, pencil icon), full screen, close (`Esc`). Resize grip on the left edge. |
| Note type | The card's note type; changing it opens a mapping of fields and card templates (`note.type.set`). |
| Fields | One per field of the note type, in order. Edits change the **note**: every card of the note shows them. **Markdown source fields** (Markdown, KaTeX, HTML), mono with light syntax colouring, line numbers on multi-line fields; HTML fields (imported) edit as HTML. Write / Split / Preview per field; Split shows a serif preview below. |
| Footer note | "Markdown · KaTeX · HTML", "Toggle preview" shortcut, "Syntax help". |
| Tags · Topics | The note's: chip input; typing a non-existent topic creates it on save. "Inherits material from N topics". |
| Deck | Dropdown. |
| Card info | Reviews, lapses, interval, difficulty, stability, created. |
| History | Coloured squares per review (grade colours), in time order. An answer that didn't reschedule (preview, Anki cramming) is hollow; a reset or a set due date is a marker between squares; hovering a square gives its grade and date, and "From Anki" for one imported. |
| Footer | "Unsaved changes", Discard, Save. |

## 7. Empty state (E3)

Query and pills stay; the table card shows "No cards match", context ("No cards tagged `rust::lifetimes` are due. 41 cards have this tag in total.") and **Clear filters** / **Remove "Due"**. Editor hidden.

## 8. Shortcuts

`/` query · `↑/↓` move · `Space` toggle selection · `⌘A` select all · `Esc` close editor / clear selection · `⌘S` save · preview toggle (see Settings → Keyboard shortcuts).

## 9. Mobile

- **M08:** selection mode — nav bar "3 selected" with Select all / Done; mono query field; filter chips; card list (serif front, tag, status, lapses) with round checkboxes; the tab bar is replaced by a light action bar: Retag · Move · Suspend · Delete · Edit with AI.
- **M09:** full-screen editor — Cancel / Edit card / Save; deck row; Front and Back Markdown fields with Write / Preview (no Split); a Markdown key bar above the keyboard (`** * $ $$ […] </> #`).

## 10. Actions

| Action | Candidate command |
|---|---|
| Search / filter cards | `ui.browse.query.set`, `ui.browse.filter.add`, `ui.browse.filter.remove` |
| Sort / choose columns | `ui.browse.sort.set`, `ui.browse.columns.set` |
| Select cards | `ui.browse.selection.set` |
| Edit card fields | `note.update` |
| Retag cards | `note.tags.update` |
| Move cards | `card.move` |
| Suspend / unsuspend | `card.suspend` |
| Delete cards | `card.delete` |
| Reset to new | `card.forget` |
| Set due date | `card.dueDate.set` |
| Edit with AI | `ai.card.edit` |
| Toggle / resize / maximise editor | `ui.browse.editor.set`, `ui.browse.editor.resize`, `ui.browse.editor.maximize` |
| Toggle field preview | `ui.editor.preview.set` |

## 11. Open questions

1. ~~Final shortcut for preview toggle~~: `⌘⇧P` (a field's next mode: Write, Split, Preview).
2. Saved searches were removed — needed later?
3. Flag colours exist: a filter per colour?
4. A notes view (one row per note) next to the cards view?

## 12. Decisions log

- Rich text replaced by Markdown source fields.
- "Why GTP?" `<details>` example removed.
- Editor: docked, resizable, closable, 440 px default.
- Bulk bar redesigned in the light theme; ⌘J hint removed from Edit with AI.
- Saved searches button removed.
- The editor edits the card's note (fields by note type, tags on the note); changing note type maps fields and templates (import.md §2).
- Bulk "Reset to new" and "Set due date" actions (as Anki's Forget and Set due date), resolving the reschedule / reset question.
- History shows previews (hollow), resets and due-date changes (markers), and imported entries.
- Built (W5, 2026-10-13): the query is the one state; filter pills are its `deck:`, `tag:` and `is:` terms, removed with × (changing one is removing it and adding another), Add filter adds a term. The table is virtualised and reads more as it scrolls; Select all selects every card the query finds. Esc clears a selection first, then closes the editor. The editor saves a card's changes when another card is shown or it closes (as Anki does); Discard and Save act at once. Edit with AI waits for `packages/ai`. On a phone: the list with Select (selection mode, Select all / Done, the action bar: Retag · Move · Suspend · Delete), and a card opens in the full-screen editor (M09: Cancel discards, Save keeps; fields in Write or Preview, the Markdown key bar while writing).
- Built (M3b · F5, 2026-10-14): the card editor's fields take pictures, sounds and videos pasted or dropped in, as New card's do (10 §8).
- Changed (2026-10-16, owner's note): the preview button says where it leads: "As in review" while editing, "Edit" while previewing, each with its icon, instead of one label that only changed its shade.
- Changed (2026-10-17, owner's note): an imported answer no longer carries a grey dot (unclear, and rarely what matters on a card); its hover says "From Anki". The hover shows at once, in a box of the app's own kept inside the panel, as the stats heatmap's does (the browser's tooltip came late or not at all).
- Changed (2026-10-17, owner's note): the bulk bar changes the selected cards' note type, as the editor does for one card; the field and card mapping is the type's, so it takes cards of one note type.
- Changed (2026-10-17, owner's note): the bulk bar keeps Retag, Move, Suspend and Delete, and puts Reset to new, Set due date and Change note type under **More**: with every action as a button it no longer fit beside the editor. A phone reaches them through More too.
- Changed (2026-10-17, owner's note): on a phone, selecting puts Select all · n selected · Done in the top bar, in place of search, New card and the account, instead of a row above the query field: it's a passing state, and the list keeps the row.
- Added (2026-10-17, owner's request): `note:` terms (Anki's) find the cards of a note type by its name (`note:Basic`, `note:"MIA Kanji"`, `*` as anywhere); Add filter has **Note type**, listing the library's note types, and the pill reads "Note type MIA Kanji".
- Fixed (2026-10-17, owner's note): the table keeps Front at least 200 px wide: when it's too narrow for every column shown (the editor open, a small window), columns go in this order until Front fits: Interval, Deck, Lapses, Tags, Due (Status stays), and come back when there's room. Front was squeezed to nothing beside the editor on a 1280 px window.
- Added (A3, 2026-10-17): `cid:` terms (Anki's) find cards by their ids, `cid:a,b,c`: what a proposal's Open in Browse opens; the pill reads "Cards 44 chosen".
- Built (A6a, 2026-10-18): ✦ Edit with AI in the bulk bar (accent tint, while AI is on; 500 cards at most) opens Ask AI on a chat about the selection: the user says what to change, the notes go with the message, the changes are a proposal.
- Field search (2026-10-20): `name:value` searches the note field of that name, as in Anki, when a note type of the library has one; a client reading through MCP found `Level:N5` returned nothing (it was searched as text).
- Added (2026-10-20, owner's request): **Study next…** under More, as Anki's Reposition at the start: the selected new cards go to the front of the new-card queue, in the order the table shows (its sort, then their current order) or shuffled.
- Removed (2026-10-20, owner's request): the top bar (breadcrumb, search, New …): search is `⌘K`, New card `⌘N`, everything in the `⌘P` palette; a side panel carries its own toggle.
- Added (2026-10-20, owner's request, after an MCP client tried them): Anki's numbers and dates in the query: `prop:pos` (a new card's place in the new-card order, as Anki's position: counted over every card, so studying one doesn't renumber the rest; a studied card has none), `prop:ivl`, `prop:due` (days from today), `prop:reps`, `prop:lapses` (with `< <= > >= = !=`), `added:N`, `rated:N` and `rated:N:grade`, and `nid:` (cards of those notes). They stay in the query field, not pills, as field terms do. A term written wrong says how it's written.
- Changed (2026-10-20, owner's request): the query is Anki's search language, all of it Keiko can answer: `or` and parentheses, `-` before a group, `_` and `*`, `\` escapes, `w:`, `re:`, `nc:`, any `name:` a field by its name (none of that name finds nothing, as in Anki: a colon in text is escaped, `3\:1`), `tag:none`, `preset:`, `card:`, `flag:`, `is:learn` (relearning cards are learn and review both), `prop:ease`, `s`, `d`, `r`, `introduced:`, `resched:`, `mid:`, `did:`. What it can't is refused with why, never an empty result: `edited:`, `dupe:`, `deck:filtered`, `deck:current`, `is:buried-manually`, `is:buried-sibling`.
- Changed (2026-10-20, owner's request): positions are Anki's: 1, 2, 3… over the library in the new-card order, a note's cards made together sharing theirs (an imported card keeps its Anki position's order), only a new card having one. `card.search` shows each card's and sorts by it (`position`); sorting by due puts new cards after studied ones in that order.
- Changed (2026-10-21, owner's request): a studied card keeps its position, the place it had while new: it shows, sorts and matches `prop:pos` there, unlike Anki's, where only new cards have one.
- Added (2026-10-21, owner's request): a Position column, shown from Columns and sorted by its header, as `card.search`'s `position`.
- Fixed (2026-10-21, owner's report): a card whose sibling was answered today counted as due (`is:due`) while the queue held it back for tomorrow (bury related, on by default). Answering now buries the siblings, as Anki does: Status says Buried, `is:buried` finds them, `is:due` doesn't; `prop:due` still reads the scheduled day.
