# 04 · Topic page

The "course" view of a single tag — here `biology::krebs-cycle`. It gathers the topic's reference material, its place in the topic tree, the cards that use it, the decks it appears in, and how well it's known. It's primarily a **reading** page.

Mockups — desktop: [Topic page](../design/mockups/04-topic/desktop/04-topic.html) · [Document viewer](../design/mockups/04-topic/desktop/04b-document-viewer.html). Mobile: [Topic page](../design/mockups/04-topic/mobile/M05-topic.html) · [Document reader](../design/mockups/04-topic/mobile/M05b-document-reader.html).

---

## 1. Layout

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar 232 px | Standard. |
| Topic tree pane | 264 px, full height, `#F7F7F4`, hairline right border | Structural navigation, not a card. Its header: Topics, New topic (under this topic), and its toggle at the end; closed, the toggle floats at the page's top-start corner and scrolls with it. Resizable by its end edge. |
| Content | Max 1240 px, 28 px padding | Header, stats strip, then main column + right rail. |
| Main column | Grows 2×, min 560 px | Summary, Documents, Links, Images, Cards. |
| Right rail | Grows 1×, min 300 px | Weak spots, In decks, Reviews. |

When the tree is hidden, the content takes the full width; the reading column stays readable because it's capped.

---

## 2. Top bar

None since 2026-10-20: search is `⌘K` and New card `⌘N`, both also in the `⌘P` palette; the screen's content starts at the top. The tree's toggle is in its own header (§1).

## 3. Topic tree pane

| Element | Behaviour |
|---|---|
| Filter | "Filter topics…" + `/`. |
| Tree | Whole library. Ancestors of the current topic expanded; current topic highlighted as a white pill; its children expanded. Other roots collapsed. |
| Row | Chevron (if children), mono name, 📄 if it has material, mastery % coloured by threshold (its subtopics' cards included; a dash without cards), as on Topics, siblings best known first. Guide lines show depth. |

## 4. Header

| Element | Content |
|---|---|
| Tag chip | `biology::krebs-cycle` + "3 subtopics · updated 3 days ago" |
| Title | "Citric acid cycle" (Newsreader 42 px) |
| Lead | One-paragraph description (Newsreader 18 px). |

No study button: topics aren't study queues.

## 5. Stats strip

One card, five cells: **Mastery** 48% (−6 this week) with a stacked bar Mature/Young/Learning/New · **Retention** 79% (goal 90%) · **Cards** 38 (in 2 decks) · **Due today** 9 (~4 min, informational) · **Time studied** 2h 10m.

## 6. Main column

| Section | Content | Actions |
|---|---|---|
| Summary | Note card, "✦ Drafted with AI" while the AI's summary is unedited, Newsreader 17 px, max 640 px line length. | Edit · ✦ Draft with AI (no summary yet, AI on) |
| Documents | PDF card with page thumbnail, "29 pages · 12 highlights". Dashed drop zone: "Drop PDFs, slides or notes · Shared by every card using this tag". | Upload |
| Links | 4 rows: icon, title, host, meta (video length, article…), external icon. | Add link |
| Images | Figure with caption (placeholder). | — |
| Cards | Mini table: Question (serif, the card's rendered question), Status, Due, Lapses (amber ≥ 3). The first 5 by due date, then a last row to the rest in Browse ("33 more cards in Browse"; "Open in Browse" when all five fit). | — |

## 7. Right rail

| Section | Content |
|---|---|
| Weak spots | AI/stats insight in serif ("6 of your 9 lapses this week are yield questions…"), an info mark beside the title explaining it (a tooltip; a popover a tap opens on a phone), top 3 lapsing items with counts read as "2× Again" (Again answers in the last 30 days, learning steps included; answers in a preview don't count), "✦ Ask AI why ⌘J". Hidden when AI is off (falls back to the lapse list). |
| In decks | Decks containing cards with this tag, with card counts. Opens Decks. |
| Reviews | 30-day bar chart of reviews on this topic, the last 30 study days with today (the same chart library as Stats); last week in accent; hovering a day gives its reviews. |

## 8. Document viewer (04b)

Replaces the content area; tree pane stays.

| Element | Behaviour |
|---|---|
| Toolbar | ← Topic · PDF icon + title · page `16 / 29` · zoom − 100% + · search in document · open original. |
| Page | Rendered PDF page on a grey reading surface, centred, max 600 px. |
| Highlights | Yellow highlights on the page. |
| Selection menu | On text selection: **Highlight**, **Make card** (opens New card prefilled, tagged with the topic), **✦ Explain**. |
| Highlights panel | 300 px right: list of highlights with page, note, and "card made" marker; footer "✦ Draft cards from highlights" while AI is on and a highlight has no card: a proposal in Pending changes, a toast saying so with Review. |

## 9. Shortcuts

`/` tree filter · `⌘\` toggle side panel (tree) · `⌘K` · `⌘P` · in the viewer: `←/→` pages, `⌘F` search in document.

## 10. Mobile

- Back to parent topic; tree icon opens the tree as a sheet.
- Header, horizontally scrolling stats chips, **Subtopics** list (tree as drill-down), Summary excerpt + "Read full note", **Material** list, "38 cards → Open in Browse".
- Reader (M05b): full-screen page in serif, floating dark selection menu (Highlight / Make card / Explain), bottom bar with page, highlight count and ✦.

## 11. Actions

| Action | Candidate command |
|---|---|
| Toggle / resize tree | `ui.sidePanel.set`, `ui.sidePanel.resize` |
| Edit summary | `topic.summary.update` |
| Upload document / add link / add image | `topic.material.add` |
| Remove / rename material | `topic.material.remove`, `topic.material.rename` |
| Open document | `nav.material.open` |
| Highlight text | `doc.highlight.create` |
| Make card from selection | `note.create` (prefilled) |
| Explain selection | `ai.selection.explain` |
| Draft cards from highlights | `ai.card.draftFromHighlights` |
| Ask AI about weak spots | `ai.topic.analyze` |
| Create subtopic | `topic.create` (with parent) |
| Rename / merge / delete topic | `topic.rename`, `topic.merge`, `topic.delete` |
| Open cards in Browse | `nav.browse.open` (filter `tag:`) |

## 12. Open questions

1. ~~Where do rename / merge / delete live~~: a ⋯ beside the tag chip (Rename / move, Merge into…, Pin, Delete), and the same menu on a tree row's right-click (a long press on touch).
2. "Due today" in the stats strip: keep as information, or replace with last reviewed? Kept as information for now (no time estimate).
3. ~~Note editor~~: the same Markdown field as cards, for the summary and for notes.

## 13. Decisions log

- "Study this topic" and the tag practice popover removed.
- Top-bar Add material and ⋯ removed; sections have their own actions.
- Tree is a structural pane (not a card) with a top-bar toggle.
- New topic moved out of the tree into the top bar.
- Cards show their rendered question (notes have fields by note type, not Front/Back).
- Built (W6, 2026-10-13): the page with its tree pane (toggled from the top bar or ⌘\, kept per library), the breadcrumb through the tag's levels, the stats strip (mastery with its mature / young / learning / new bar, retention over 30 days against the review settings' goal, cards and decks, due today, time studied), the summary edited in place, documents and notes as cards, links, images, the first five cards by due date (each opens the card editor), weak spots (the AI's reading and "Ask AI why" wait for `packages/ai`), in decks, and the 30-day review bars. Title and description are edited from a pencil beside the title (`topic.update`). The pin beside its tag chip pins or unpins it (dim while unpinned, darker once pinned), as in the tree; the sidebar's pinned topics open the same menu on a right-click. Files are added by dropping them or with Upload: a PDF becomes a document, an image an image, a Markdown or text file a note. Mastery's "−6 this week" and "updated 3 days ago" wait for a history of mastery and of topic changes.
- Built (W6): the document viewer (04b) shows one page at a time with pdf.js, its text selectable. A highlight is a range of the page's text (its runs in order, a line break after each line's last run), so it doesn't depend on the zoom or the screen. Selecting text shows Highlight (H) and Make card, which highlights the selection then opens New card with it as the first field, tagged with the topic, the card marked "card made" on the highlight. ←/→ turn pages, ⌘F searches the whole document, ⌘+/⌘− zoom. Explain and "Draft cards from highlights" wait for `packages/ai`. On a phone (M05b): the page fits the width, the highlights open as a sheet, the bottom bar shows the page and the counts.
- Built (W6): on a phone (M05), back goes to the parent topic (or Topics), the tree opens as a sheet, the stats are chips in a row, subtopics are a drill-down list, the summary shows five lines with "Read full note".
- Built (M3b · F4, 2026-10-14): the tag line says when the topic last changed ("updated 3 days ago": the newest change to it, a subtopic, their material or a note tagged with them), and Mastery its change over the week ("−6 this week": the same cards' mastery a week ago, from their history replayed to then).
- No reading position (owner's decision, 2026-10-15): a document opens at its first page, and the list no longer shows "Last read". Keiko doesn't keep where someone stopped reading.
- Changed (2026-10-17, owner's note): Weak spots says what it counts: an info mark beside its title (the cards answered Again most in the last 30 days, learning steps included, cramming not), and each count reads "2× Again". "17 lapses" beside "4" read as a contradiction.
- Changed (2026-10-17, owner's note): the way to Browse is the table's last row, saying how many more cards it holds ("33 more cards in Browse"), not a link beside the heading.
- Changed (2026-10-17, owner's note): on a phone, the way back (to the parent topic, or Topics) is in the top bar, and the tree and the topic's menu at the end of the header's first row (beside the path, the pin and when it changed), not a row of their own; a material's "← Topic" is in the top bar too.
- Built (A5, 2026-10-18): ✦ Explain in the document viewer's selection menu (while AI is on) explains the passage in a chat of its own, in the Explain panel over the highlights (a sheet on a phone): the same panel as Review's, with follow-ups, + Propose a card and Continue in Ask AI.
- The viewer's bar has ‹ › around the page field on wide screens (owner's note, 2026-10-18): only typing a page number, or ←/→ with nothing showing them, moved through a document. A phone has them in its bottom bar already.
- Built (A6a, 2026-10-18): ✦ Draft with AI beside Write summary when the topic has none; a summary or note the AI wrote reads "Drafted with AI" until the user edits it (owner's choice: the mark goes away with an edit, rather than "edited by you"). ✦ Draft cards from highlights in the highlights panel (and the phone's sheet): cards for the highlights without one, each linked to its highlight once applied, into the deck holding most of the topic's cards.
- Fixed (2026-10-18, owner's note): the tree pane stays in place as the page scrolls, its background the window's height; the page was held to the window's height, so the pane scrolled away and its background ended there.
- Built (A6b, 2026-10-18): Weak spots' ✦ Ask AI why (while AI is on, when some card lapsed): an Ask AI chat on why the topic's cards answered Again most fail (`ai.topic.analyze`), with the topic as its chip. Not ⌘J, which opens Ask AI everywhere. The serif reading above the list isn't written: it would cost a request each time the page opens.
- Changed (2026-10-20, owner's choice): Reviews is drawn with the chart library Stats uses (Recharts), in place of bars of its own.
- Changed (2026-10-20, owner's request): the summary reads from the start of the line (left in left-to-right languages), not centred as a card's face is, in a column of reading width centred in its box (the same margin on both sides). Drafted with AI (or Note) sits beside the Summary heading, not in the box.
- Added (2026-10-20, owner's request): the tree beside a topic and its document is resized by dragging its end edge (200–480 px, at most 40% of the window), remembered on this device, as Browse's editor is.
- Removed (2026-10-20, owner's request): the top bar (breadcrumb, search, New …): search is `⌘K`, New card `⌘N`, everything in the `⌘P` palette; a side panel carries its own toggle.
- Changed (2026-10-21, logic-quirks audit F20): Weak spots and Ask AI why rank the same cards the same way (most Again, then the latest, then the most answered) over the same 30 days; the page shows the first three, Ask AI why reads the first fifteen.
- Changed (2026-10-21, owner's decision, audit F24t): Delete always takes the tag off the topic's cards (and its subtopics'): a topic is its cards' tag, so one whose cards kept it never went. The dialog says how many cards lose the tag (the "Also remove the tag" checkbox is gone); the material, summary and details go too, and Undo brings everything back. A topic made with only a name (New topic) opens its page, where cards and material are added, but is listed only once a card is tagged with it or something is kept in it.
- Changed (2026-10-21, logic-quirks audit F24d): a highlight's "card made" marker and Draft cards from highlights read the cards from the notes made from it, as they are now: a card added to such a note later counts, a deleted card or note no longer does. Before, the highlight kept a list of card ids written once.
- Fixed (2026-10-21, logic-quirks audit F12): the topic's card list and Open in Browse search its exact path (a quoted, escaped `tag:` term): a path with `_` read it as "any one character", so the list held cards of other topics (`jlpt-n5` beside `jlpt_n5`) and disagreed with the count.
- Fixed (2026-10-21, audit F18): Reviews' 30 days and the cards' Due are study days, from the queries (`stats.heatmap.get` filled, `dueInDays`): the bars were local calendar days, so between midnight and the day start a zero bar stood for a day that hadn't begun.
