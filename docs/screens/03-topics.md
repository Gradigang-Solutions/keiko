# 03 · Topics

The library of every tag. A tag is a topic; a topic can hold reference material (PDFs, notes, links, images) shared by every card that uses it. This screen answers *what topics do I have, which have material, and how well do I know them*.

Mockups — desktop: [Topics library](../design/mockups/03-topics/desktop/03-topics.html) · [Topics — none yet](../design/mockups/03-topics/desktop/E2-topics-empty.html). Mobile: [Topics](../design/mockups/03-topics/mobile/M04-topics.html).

---

## 1. Layout

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar 232 px | Same as every app screen. |
| Content | Max 1240 px, 28 px padding | Header, filter row, then two columns. |
| Tree column | 220–260 px | Library tree with its filter. |
| Grid | Fills the rest | Cards in an auto-fill grid, min 280 px per card; 3 columns at 1440 px. The first 50 topics in the order chosen; under them "Showing 50 of 1,284" and Show more for the next 50 (the list too). |

The tree and grid wrap when the window can't fit both (tree on top).

---

## 2. Top bar

None since 2026-10-20: search is `⌘K` and New card `⌘N`, both also in the `⌘P` palette; the screen's content starts at the top. New topic is in the `⌘P` palette, the empty state, and the tree's header beside a topic (04).

## 3. Header

| Element | Content |
|---|---|
| Title | "Topics" (Newsreader 34 px) |
| Subtitle | "Every tag is a topic. Reference material lives here, so any deck using the tag shares it." |
| Counts | 142 topics · 61 with material |

## 4. Filter row

| Element | Behaviour |
|---|---|
| Segmented filter | All (142) · With material (61) · No material (81). |
| Sort | In the list, the column headers: a header sorts by its column (names A to Z, the rest largest first, mastery best known first), again reverses it, and the sorted one shows an arrow. In the grid, which has no headers, a "Sort" menu. By default, best known first. |
| View toggle | Grid / list. |

## 5. Tree

| Element | Behaviour |
|---|---|
| Filter | "Filter topics…" + `/` hint. Filters the tree. |
| Root tags | biology, spanish, japanese, law, rust, art — bold, chevron to expand, count of topics. |
| Children | Indented 16 px per level, mono, mastery % coloured by threshold (a dash without cards), 📄 icon if the topic has material. Siblings best known first at every level, topics without cards last, then by name. |
| Row click | Opens the topic page (04). |

## 6. Topic cards

| Element | Behaviour |
|---|---|
| Colour dot + tag path | Mono, muted. Colour from the root tag. |
| Title | Display title in Newsreader 20 px. |
| Summary | One line from the topic's summary note (only if it has material). |
| Material counts | PDF / note / link / image counts with icons. |
| No-material state | Dashed box "No material yet". ✦ Draft with AI is on the topic's page (04). |
| Mastery | Bar + %; green ≥ 70, grey 50–69, amber < 50. |
| Meta | "38 cards · 2 decks · 9 due" or "nothing due". |
| Card click | Opens the topic page. |

## 7. Empty state (E2)

"No topics yet" with an explanation that topics appear as soon as a card has a tag, an example nesting chain (`biology` → `biology::krebs-cycle` → `…::yield`), and two actions: **New topic**, **Tag cards in Browse**.

## 8. Shortcuts

`/` focus the tree filter · `⌘K` search · `⌘P` commands.

## 9. Mobile

Large title + "+"; search field; segmented filter; "Continue" (two recent topic cards); **Library** list of root topics with counts and mastery. Drilling into a root shows its children (the tree becomes navigation).

## 10. Actions

| Action | Candidate command |
|---|---|
| Create topic | `topic.create` |
| Open topic | `nav.topic.open` |
| Filter / sort topics | `ui.topics.filter.set`, `ui.topics.sort.set` |
| Switch grid/list | `ui.topics.view.set` |
| Draft material with AI | `ai.topic.material.draft` |
| Expand/collapse tree node | `ui.topicTree.node.set` |

## 11. Open questions

1. Should the tree also exist as a collapsible pane here (as in 04) so library → topic doesn't shift layout?
2. Is the subtitle needed, or is it design commentary? (It was removed on Decks.)
3. ~~List view content and columns~~: a table of tag, title, cards, due, material count and mastery bar, sorted by its headers.

## 12. Decisions log

- "Needs work" badge, filter and stat removed.
- Filter moved into the tree (with `/`); New topic lives only in the top bar.
- A topic made from an Anki tag that needed changing (characters a topic path refuses) shows the tag as Anki had it as its title.
- Built (W6, 2026-10-13): the grid and the list view (a table: tag, title, cards, due, material count, mastery bar; a header sorts by its column, again reverses it), the sort menu, the material filter, and the tree with its filter (`/`), each kept per library on the device. A topic's colour is its root tag's, picked from the deck colours by the root's name. A tree row's right-click (a long press on touch) opens the topic's menu (rename / move, merge, pin, delete), as does a pinned topic in the sidebar (to unpin it there); each tree row has a pin that pins or unpins it: dim and shown on hover (or focus) while unpinned, darker and always shown once pinned; on touch, the long press pins. "Draft with AI" waits for `packages/ai`. On a phone (M04): the two most recently studied topics, then the roots, each opening onto its subtopics with a way back and "Open <topic>"; typing in the search lists matching topics.
- Changed (2026-10-16, owner's notes): best known topics first by default (it was weakest first). The list sorts by its headers only (the sort menu stays for the grid, which has none): each column's first click gives its natural order (names A to Z, counts and dates largest first, mastery best first), the next reverses it, and an arrow shows the direction; before, "ascending" meant smallest first on some columns and largest on others. A deck's "All" topics (05) opens this page limited to that deck's topics (`/topics?deck=…`), with a chip naming the deck whose × shows every topic again.
- Changed (2026-10-16, owner's note): Anki's status tags (`leech`, added after too many lapses, and `marked`) are never topics: they stay on the notes (Browse's `tag:leech` finds them, an export takes them back to Anki), but no topic is made from them, a topic can't be created or renamed to one, and one made before is no longer shown. A deck whose only tag was `leech` has no topics.
- Changed (2026-10-17, owner's note): every row of the tree shows its card count (its subtopics' included); a top-level topic showed how many subtopics it has, so a library of flat topics (Anki tags without `::`) showed 0 on every row.
- Changed (2026-10-17, owner's note): changing the sort column keeps the list on screen until the new order is read; the page went blank for a moment between two columns.
- Changed (2026-10-17, owner's note): the list's Due column is headed **Due today**, as the topic page's figure is: it counts the cards due today, overdue and learning ones included, before the daily limits.
- Changed (2026-10-17, owner's note): the tree shows mastery on every row, here as on a topic's page, its subtopics' cards included (a dash without cards); the card counts read differently from the topic page's tree and said less.
- Added (2026-10-17, owner's note): deleting or purging a deck removes the topics its cards leave holding nothing, and the page offers to remove the ones already left (from decks deleted before, or made and never filled), listing them so any can be kept. Topics stayed behind a deleted deck and had to be deleted one by one.
- Changed (2026-10-17, owner's request): the tree lists each level best known first (subtopics too), topics without cards last; it was by name.
- Built (A6a, 2026-10-18): ✦ Draft with AI on a topic without material opens Ask AI on a chat drafting it (`ai.topic.material.draft`): its summary when it has none, notes when it needs them, steered there.
- Changed (2026-10-18, owner's note): on wide screens the tree stays in place as the topics scroll (scrolling on its own when it's taller than the window); below that it stays above the topics.
- Changed (2026-10-18, owner's request): ✦ Draft with AI left the topic cards: the topic's page has it, a click away, and every card without material repeated it.
- Removed (2026-10-20, owner's request): the top bar (breadcrumb, search, New …): search is `⌘K`, New card `⌘N`, everything in the `⌘P` palette; a side panel carries its own toggle.
- Fixed (2026-10-21, logic audit F07): Due today counts by the same rule as the topic page and the queue (one burial test), so the grid and the page agree after a day-start or time-zone change.
- Changed (2026-10-21, owner's decision, audit F24t): topics are derived from tags. A topic is listed while a live card's note carries its tag (or one under it), or while it holds something of the user's: material, a summary, a title, a description or a pin (a topic made with material before its cards stays). One with nothing in it goes with its last card, by itself, so the "unused topics" notice and its Remove… are gone. A topic deleted on one device while another tagged a card with it is listed again, and tagging any card with a path brings its topic back, with its id. Before, a topic was its row: a deleted one stayed hidden behind tags its cards kept, and tagging again didn't bring it back.
- Changed (2026-10-21, logic-quirks audit F24g): the list, its order (reversed included), the material filter and the phone search come from `topic.list`, and the header and tab counts from `topic.count`, instead of being worked out again on the screen. Tabs count a topic by its own material; the phone's drill-down keeps a topic under "With material" when a subtopic has some, so it still leads there.
- Changed (2026-10-21, paged queries, owner's decision): the grid and the list read `topic.list` a page at a time, 50 topics, with "Showing 50 of 1,284" and Show more under them; the order and filters are the query's, so a page never reorders what's shown. A change re-reads the pages shown, from the first, so the list stays whole and in order. The tree still reads every topic (`topic.tree.get` whole): its filter, sibling order and the open path to the topic shown need all of them.
