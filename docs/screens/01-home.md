# 01 · Home

The daily starting point. It answers three questions in order: *how much do I have to do today*, *am I keeping it up*, and *where should I look next*. It's a page in the app shell, not a modal or a focus mode.

Mockups — desktop: [Home](../design/mockups/01-home/desktop/01-home.html) · [Home — no cards](../design/mockups/01-home/desktop/E1-home-empty.html). Mobile: [Home](../design/mockups/01-home/mobile/M01-home.html) · [Home — no cards](../design/mockups/01-home/mobile/ME1-home-empty.html) · [More](../design/mockups/01-home/mobile/M03-more.html).

---

## 1. Layout

### 1.1 App shell

| Region | Size | Behaviour |
|---|---|---|
| Sidebar | 232 px wide, full height; collapsed, a 56 px rail of icons | Expanded or collapsed with ⌘B or its toggle (`ui.sidebar.set`): beside the logo, and collapsed the logo itself, showing the expand icon on hover so the rail's rows stay where they are;, kept on this device. Shared with every app screen except Review, which is a full-screen focus mode. |
| Main column | Fills the rest | A scrolling content area. |
| Content | Max 1240 px wide, centred, 28 px side padding, 32 px top padding | Stacks vertically with 28 px between sections. |

### 1.2 Content grid

The content is four bands, top to bottom:

1. **Greeting** — full width.
2. **Hero row** — *Due today* (wide) next to a narrow column holding *Streak* above *Retention*.
3. **Content row** — *Decks* table (wide) next to *Recently studied topics* (narrow).

Proportions inside each row, at 1440 px:

| Row | Left | Right | Gap |
|---|---|---|---|
| Hero | Due today: grows 2×, min 460 px | Streak + Retention column: grows 1×, min 260 px | 16 px |
| Content | Decks: grows 2×, min 560 px | Recent topics: grows 1×, min 320 px | 16 px |

### 1.3 Resizing

- Rows wrap rather than squeeze: when the window can't fit both columns at their minimum width, the right column drops below the left one at full width.
- The Decks table keeps a 640 px minimum and scrolls horizontally inside its card on narrow widths; the page itself never scrolls sideways.
- Inside *Due today*, the forecast moves below the totals when the card is narrower than ~520 px.
- Below phone width the app switches to the mobile layout (see §7) rather than reflowing further.

### 1.4 Surfaces

- Page background: paper `#FAFAF8`. Cards: white, 1 px `#E6E5E1` border, 14 px radius, no heavy shadow.
- Section titles in Geist 600 15 px. The greeting uses Newsreader 36 px. Numbers, tag paths and keys use Geist Mono.

---

## 2. Sidebar

Shared component ([mockup](../design/mockups/00-foundations/sidebar-component.html)). Background `#F3F3F0`, 1 px right border.

| Element | Content | Behaviour |
|---|---|---|
| Logo | 稽 mark on the accent colour + "Keiko" in Newsreader | Decorative. Follows the accent setting. |
| Home | Icon + label | Current page: white pill with hairline border, ink colour, medium weight. |
| Review | Icon + label + due badge | Badge shows total cards due today (`142`), white on accent. Opens a session across all decks. |
| Decks | Icon + label | Navigates to 05 Decks. |
| Topics | Icon + label | Navigates to 03 Topics. |
| Browse | Icon + label | Navigates to 06 Browse. |
| Stats | Icon + label | Navigates to 07 Stats. |
| Ask AI | Icon + label + `⌘J` hint | Navigates to the Ask AI page. `⌘J` does the same from anywhere. |
| Pinned topics | Section label + up to N topics | Each row: root-tag colour dot + tag path in mono. Opens that topic's page. |
| Pending changes | Icon + label + count | Above Settings, only while the AI or MCP has changes waiting; opens them (16). |
| Settings | Icon + label | Pinned to the bottom of the sidebar. Opens Settings → General. |
| Account | Avatar initial, name, sync status | "Synced · just now". Avatar uses the accent tint. |

Rules:
- Rows are 32 px tall, 7 px radius, hover fills with `#EAE9E5`.
- No quick-action icons in the sidebar; search and create live only in the top bar.

---

## 3. Top bar

None since 2026-10-20: search is `⌘K` and New card `⌘N`, both also in the `⌘P` palette; the screen's content starts at the top.

---

## 4. Content sections

### 4.1 Greeting

| Element | Content | Behaviour |
|---|---|---|
| Date line | `WED · 7 OCTOBER` | Mono, uppercase, muted. Uses the "next day starts at" setting. |
| Greeting | "Good morning, Simon." | Changes with time of day (morning / afternoon / evening). Newsreader 36 px. |
| Summary sentence | "142 reviews across 5 decks today — about 38 minutes. Krebs cycle is slipping; start there." | First half is computed from due counts. The second half is computed from review data (the topic losing the most, by recent lapses), without AI; it only appears when there is one worth saying. |

### 4.2 Due today

| Element | Content | Behaviour |
|---|---|---|
| Label | "Due today" | — |
| Total | `219` · "cards · ~38 min" | Sum of review + learning + new allowed today. Time estimate from the user's average seconds per card. |
| Breakdown bar | Three segments | Review (ink), Learning (amber), New (accent), proportional, 2 px gaps. |
| Legend | Review 142 · Learning 27 · New 50 | Colour squares matching the bar. |
| Start review | Primary button, ▶ icon, `Space` hint | Starts a session over all due cards in all decks. `Space` works anywhere on Home. |
| Custom session | Secondary button | Keiko's Custom Study, as a session rather than Anki's temporary filtered deck. A scope (deck, topic or search), a preset (forgotten today, review ahead, preview new cards, by flag) and a **Count toward my schedule** switch, on by default. Off, it's a preview: answers count in stats and history but don't reschedule. |
| Next 7 days | Mini bar chart, 7 bars with counts, from tomorrow (today's cards are the count beside it), each under its weekday | Grey bars; bar heights relative to the busiest day (the same chart library as Stats); hovering a day gives its reviews. |
| Forecast link | "Forecast" | Opens 07 Stats scrolled to the forecast. |

### 4.3 Streak

| Element | Content | Behaviour |
|---|---|---|
| Label + best | "Streak" · "Best 61" | — |
| Current streak | `37` days | Counts consecutive days with at least one review. |
| Week strip | Mon–Sun cells | Studied days: accent tint with a check. Today: white with a dashed accent outline until the first review, then studied. Future days: empty grey. |

### 4.4 Retention

| Element | Content | Behaviour |
|---|---|---|
| Value | `91.4%` "Retention · 30d" | Share of mature-card reviews answered correctly in the last 30 days. |
| Change | `+1.2` in green | Versus the previous 30 days. Red when negative. |
| Sparkline | 30-day trend | Green smoothed line, no axes (the same chart library as Stats); hovering it gives a day's value ("Oct 16: 67.7%"): the 30-day retention as it stood on each of the last 30 days, so it starts at the previous 30 days' value and ends at the one shown (its direction is the change's). At least 5 points tall, so a drift of a few tenths stays flat. |

### 4.5 Decks table

Header row:

| Element | Behaviour |
|---|---|
| Title + count | "Decks · 6". |
| Sort: Due | Changes row order: Due (most to study first), Name, Last studied, Maturity. Remembered on the device. |
| New deck | Opens the New deck modal (10c). Not shown until the modal is built (W5). |

Columns: Name · New · Learn · Due · Maturity · Last studied · (play).

| Cell | Content | Behaviour |
|---|---|---|
| Deck tile | 30 px tile in the deck's colour with 2-letter initials (or a kanji) | Colour chosen in New deck. |
| Name + meta | "Molecular Biology" · "912 cards · 22 topics" | Opens 05 Decks with this deck selected. |
| New / Learn / Due | Mono counts | New in accent, Learn in amber, Due in ink. Zero values in muted grey. |
| Maturity | Green bar + percentage | Share of cards with interval ≥ 21 days. |
| Last studied | "Today", "Yesterday", "4 days ago"… | Relative date. |
| Play button | 30 px icon button | Starts a session for just this deck (and its subdecks). |

States shown: a deck with nothing due (Art History · Baroque — all zeros, still listed).
Rows are 58 px tall, hover fills `#F7F7F4`.

### 4.6 Recently studied topics

| Element | Content | Behaviour |
|---|---|---|
| Header | "Recently studied topics" + "All topics" link | Link opens 03 Topics. |
| Topic row | Colour dot, tag path (mono), mastery % | Opens that topic's page (04). Up to 5 rows, most recent first. |
| Mastery bar | Thin bar under the tag | Green ≥ 70%, grey 50–69%, amber < 50%. |
| Material line | e.g. "1 PDF, 1 note, 4 links" · "38 cards" | Empty state: "No material yet". |

---

## 5. Interactions & shortcuts

| Input | Result |
|---|---|
| `Space` | Start review (all decks). |
| `⌘K` | Global search modal. |
| `⌘P` | Command palette. |
| `⌘J` | Go to Ask AI. |
| `⌘N` | New card modal. |
| Click a deck row | 05 Decks with that deck selected. |
| Click a deck's play button | Session for that deck only. |
| Click a topic row / pinned topic | 04 Topic page. |

---

## 6. States

| State | What changes |
|---|---|
| Nothing due | Total shows `0`; Start review stays enabled and opens `02f · You're all caught up`. |
| No cards at all | Replaced by `E1 · Home — no cards` (three ways to start + "How Keiko works"). Until onboarding (W8): a short card saying the library is empty and how to add cards. |
| AI turned off | Nothing on Home depends on AI (the AI only acts when asked). |
| Streak at risk | Today's cell stays dashed; optional evening reminder (Settings → General). |
| Loading / syncing | Account line shows "Syncing…"; counts update in place without layout shift. |
| Session left open | The app closed mid-session today (or the user left it): a **Session left open** card above Due today with progress, Resume and End. Until it's ended, it holds back sync for the rest of that study day; from the next study day it's no longer offered and holds nothing back (it stays open until the next review starts, which ends it). Starting another review ends it first. |
| Import unfinished | An import was cancelled or interrupted: a **Resume import** card (file name, progress) with Resume and Abort; it opens the import flow (15). |

---

## 7. Mobile (M01)

Same content, simplified:

- Tab bar replaces the sidebar (Home tab active, `142` badge).
- Large serif title with date eyebrow; search, `+` (New card) and avatar in the header. On every phone screen, that top bar holds the screen's way back at its start (← Settings, ← Decks, ← the parent topic…), and a passing state's actions take the place of search, `+` and the avatar (Browse's Select all · n selected · Done): the screen spends no row of its own on them.
- Due today card: total, breakdown, full-width Start review. No forecast, no Custom session.
- Streak and retention side by side in two small cards.
- Decks as a grouped list: tile, name, New/Learn/Due counts, chevron. No maturity, last studied, sort or New deck.
- Recent topics as a horizontal row of cards.
- More (M03): Browse cards, Stats, Settings, Import from Anki and the account; no Commands row (the palette is for the desktop).
- The system bars take the app's colours: the top one its background, the bottom one (home indicator) the tab bar's, light or dark.

---

## 8. Actions

| Action | Candidate command |
|---|---|
| Start review (all decks) | `review.start` |
| Start review for one deck | `review.start` (scope: deck) |
| Custom session | `review.start` (scope, options to define); answers in a preview don't reschedule (`review.grade`, reschedule off) |
| Resume / end a session left open | `review.start` (its session id), `review.end` |
| Resume / abort an import | the import driver (`import.run` steps), `import.abort` |
| Open deck / topic | `nav.deck.open`, `nav.topic.open` |
| Create card / deck | `note.create`, `deck.create` |
| Sort decks | `ui.home.deckSort.set` |
| Open forecast | `nav.stats.open` (section: forecast) |
| Pin / unpin topic | `topic.pin`, `topic.unpin` |
| Search / command palette / Ask AI | `ui.search.open`, `ui.palette.open`, `nav.ai.open` |

---

## 9. Open questions

1. ~~**Custom session**~~: defined in §4.2 (Anki's Custom Study as a session, with a "Count toward my schedule" switch).
2. **New deck in the decks header** — keep as a local shortcut, or remove for consistency with the top-bar pattern?
3. ~~**Sort options**~~: Due, Name, Last studied, Maturity (§4.5).
4. **Home's sidebar** is still a separate copy of the shared sidebar component; it should use the component so links and changes stay in sync.
5. **Clickable stats** — should Due today, Streak and Retention open 07 Stats at the matching chart?
6. ~~**Nothing due on Home**~~: Start review stays enabled and opens 02f (§6).

## 10. Decisions log

- Sidebar quick actions (search, `+`) removed — redundant with the top bar.
- AI assistant card removed from Home; AI is its own page reachable via `⌘J`.
- Floating AI button removed.
- Streak "studied" cells use the accent tint instead of black.
- Accent: Fuji 藤 `#5847C2`.
- Custom session proposed as Keiko's Custom Study (scope, presets, "Count toward my schedule"), a session rather than a temporary deck; Resume session and Resume import cards added.
- Custom session agreed as defined in §4.2 (owner, 2026-10-11).
- Built (W4, 2026-10-13): decks table sorts by Due, Name, Last studied or Maturity, remembered per device; Start review stays enabled with nothing due and opens 02f; the decks table lists top-level decks with today's counts (subdecks included); Recently studied topics are the five studied most recently; the Retention change compares the last 30 days with the 30 before; the summary sentence has no insight half until AI. New deck and the E1 onboarding wait for W5 and W8.
- Built for phones (W5b, 2026-10-13): below 640 px the sidebar gives way to a tab bar (Home with today's due count, Decks, Topics, More) and the top bar to a slim row with New card and the account (its menu as the sidebar's); each screen shows its own large title. More lists Browse cards (with the card count), Stats and Settings, and the account; Import and Keyboard & shortcuts come with W7. Ask AI joins the tab bar and the sidebar with `packages/ai`; the search icon with search (W8). Home at phone width: Due today with a full-width Start review (no forecast, no Custom session), Streak and Retention side by side (no trend line at half width), the decks as a list opening each deck, the recent topics as a row scrolled sideways. The sidebar gains its Review item with the due badge (§2), starting a session over all decks.
- Built (W7, 2026-10-13): the Resume import card (file, notes done of all, Resume where its file is on this device, Abort confirmed).
- Built (W8, 2026-10-13): the empty Home (E1, ME1): "Welcome, …", Import from Anki and Create a deck (Build with AI waits for `packages/ai`), and How Keiko works in three steps.
- Changed (M3b · F7, 2026-10-14): Home keeps its last numbers while it reads again (a screen opened again shows what it showed, not "Due today 0" and a late greeting line); More drops its Commands row; the phone's system bars follow the app's background and tab bar instead of white and the accent; the app asks the browser to keep its storage (`navigator.storage.persist()`) once past onboarding, so the library and its media aren't cleared under storage pressure or after 7 days without a visit in Safari.
- The summary sentence's second half is computed, not written by the AI (2026-10-14): the AI only acts when the user asks (architecture/ai.md §1).
- Changed (2026-10-16, owner's note): the retention sparkline is the rolling 30-day retention instead of each day's: daily values (a few reviews each, scaled from their lowest to their highest) could climb while the number shown fell against the 30 days before.
- Changed (2026-10-17, owner's note): the empty Home's Import from Anki opens the file picker, and the import flow opens on the file chosen: it opened the import dialog, whose only content was another button to choose the file.
- Changed (2026-10-17, owner's note): the empty Home adds **Open a Keiko library** (a .keiko file), as How to start does, for whoever skipped it.
- Changed (2026-10-17, owner's note): on a phone, a screen's way back and a selection's actions sit in the top bar (its start; in place of search, `+` and the avatar), not in a row of the screen's that pushed its content down.
- Built (A3, 2026-10-17): Ask AI in the sidebar, after Stats, with its ⌘J hint, and in the phone's tab bar between Topics and More.
- Built (A4, 2026-10-18): Pending changes above Settings while changes wait, with their count; on a phone the count is on the Ask AI tab (16).
- Ask AI's sidebar row shows no ⌘J hint (owner's request, 2026-10-18); ⌘J still opens it.
- Built (A6a, 2026-10-18): the empty Home's Build with AI (while AI is on) opens Ask AI on a chat building a deck.
- Changed (2026-10-20, owner's choice): Next 7 days is drawn with the chart library Stats uses (Recharts), its counts above the bars and a day's reviews on hover, in place of bars of its own.
- Fixed (2026-10-20, owner's report): Next 7 days starts tomorrow; it started with today, already the due count beside it.
- Removed (2026-10-20, owner's request): the top bar (breadcrumb, search, New …): search is `⌘K`, New card `⌘N`, everything in the `⌘P` palette; a side panel carries its own toggle.
- Added (2026-10-20, owner's request): the sidebar collapses to a rail of its icons (⌘B, or the toggle beside the logo): each named in a tooltip, Review's due count and pending changes as badges on their icons, pinned topics as their dots, the account as its avatar.
- Changed (2026-10-21, logic-quirks audit F08): the greeting's "N decks today" and the Due sort count each deck's today counts as its row shows them (what a session of it would hold), not every new and due card whatever the limits: a deck of only suspended new cards no longer sorts first or counts as a deck to study. With nothing due the sentence says so; it no longer says "1 deck" for none. A deck's cards and topics include its subdecks; its topics are the topic paths its cards reach.
- Changed (2026-10-21, audit F18/F04): Home counts days as the queries do: the date above the greeting, the week strip's today and the session left open's "today" come from the study day (`review.today.get`, `review.session.state.get`'s `inProgress`), Retention from `stats.retention.recent.get`; none computed on screen (an unknown time zone fell over here while commands counted in UTC).
