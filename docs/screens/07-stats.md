# 07 · Stats

Long-range progress: volume, retention, workload and where knowledge is weak.

Mockups — desktop: [Stats](../design/mockups/07-stats/desktop/07-stats.html). Mobile: [Stats](../design/mockups/07-stats/mobile/M10-stats.html).

---

## 1. Layout

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar | Standard. |
| Content | Max 1240 px, 28 px padding, 16 px between sections | Header, KPI row, heatmap, then three rows of paired cards. |
| Paired rows | Two cards, each min 420 px | Wrap to one column on narrow widths. |

## 2. Top bar

None since 2026-10-20: search is `⌘K` and New card `⌘N`, both also in the `⌘P` palette; the screen's content starts at the top.

## 3. Header

Title "Stats" + summary sentence ("Last 12 months, all decks. Retention is above your 90% goal for the sixth week running."). Right side: **scope** (All decks ▾, All topics ▾) and **range** (1M · 3M · YTD · 1Y · All; YTD from 1 January of the study day's year).

## 4. Sections

| Section | Content |
|---|---|
| KPIs | Reviews 48,210 (+8%) · Retention 91.4% (goal 90%) · Time studied 231h (38 min/day) · Cards learned 3,912 (4,108 mature) · Streak 37 days (best 61). One strip, as a topic's: the five side by side between hairlines in one bordered box, their figures (26 px down to 17 px) and padding shrinking with its width, never wrapping. Phone: the four cards, two by two. |
| Review history | Heatmap over the range (1M, 3M, YTD, 1Y; All from the first review, at least a year), scrolled to today when wider than its card; Mon/Wed/Fri labels, month labels with the year above them (at the first and each January); 5 shades by count (none, 1–49, 50–99, 100–199, 200 and more); tooltip "date: N reviews · time studied" (at least 1 min on a day with reviews), shown at once on hover. |
| Retention by week | Line chart with the review settings' goal dashed, the axis from the lowest to the highest value (at least 5 points either side of the goal), ticks at the goal and the bounds that don't crowd it. |
| Forecast · next 30 days | Grey bars (the grey of Home's next 7 days) from tomorrow, on a true scale; "133 reviews · 4 / day" over those days. Above them, today: "Today: 1,075 due · 703 in today's queue" (every card due by now, a backlog included, and what the day's limits leave of them; a topic scope has no queue, so due only), or "Nothing left today". |
| Time studied · 14 days | Bars in the accent, average label. |
| Answer buttons | Again / Hard / Good / Easy share for mature cards. |
| By deck | Every deck, its subdecks' cards and reviews included, scrolling under a sticky header at the same height as By topic: Deck · Reviews · Retention (amber below the goal) · Time · Mature (the share of its cards); every column sorts (reviews, most first, to start). The first 50 decks, then "Showing 50 of 312" and Show more. |
| By topic | Every topic with cards, scrolling under a sticky header: Topic · Retention (amber below the goal) · Again (its Again answers, learning steps included) · Mastery; every column sorts (mastery, weakest first, to start); rows open the topic; "All topics". The first 50 topics, then "Showing 50 of 1,284" and Show more. |

Imported history counts like any other. Answers that didn't reschedule (previews, Anki cramming) count in Reviews, Time and the heatmap, but not in Retention, Cards learned or Again.

## 5. Interactions

Scope and range re-compute every section. Hover shows exact values. Deck and topic rows navigate.

## 6. Mobile

Back to More; range segmented control; KPI 2×2; heatmap over the range (scrolls); 14-day forecast; Weakest topics list.

## 7. Actions

| Action | Candidate command |
|---|---|
| Change range | `ui.stats.range.set` |
| Change scope (deck / topic) | `ui.stats.scope.set` |
| Open a deck / topic from a table | `nav.deck.open`, `nav.topic.open` |
| Explain a trend with AI | `ai.stats.explain` |
| Export stats | `stats.export` |

## 8. Open questions

1. Should KPIs and charts be clickable into filtered Browse views (e.g. lapsed cards)?
2. Per-hour study pattern chart?

## 9. Decisions log

- Scope and range controls moved from the top bar to the header so the top bar matches every other screen.
- Previews count as reviews and time, not in retention or learned; imported history counts as is.
- Built (W7, 2026-10-13): KPIs (reviews against the period before, retention against the review settings' goal, time with its daily average, cards learned and mature, streak with the best), the review history (53 weeks, 26 on a phone), retention by week (by month over all time), the 30-day forecast (14 on a phone), time studied over 14 days, answer buttons, by deck, and by topic weakest first; a deck or topic scope and the range, kept per library on the device, re-compute each section (the deck and topic tables follow the range). Charts are drawn in SVG with the design tokens, no library. "Explain a trend" waits for `packages/ai`; export for `stats.export`.
- Changed (M3b · F7, 2026-10-14): the review history follows the range instead of always a year (26 weeks on a phone), and its shades are fixed steps by count rather than shares of the busiest day, so a day reads the same in any range.
- Changed (M3b · F7, 2026-10-14, owner's note): a YTD range (from 1 January; Reviews compares it with the same number of days just before, as the other ranges do), and the heatmap shows the year above its month labels, at the first and at each January.
- Built (M3b · F4, 2026-10-14): "Export the review log" (a download icon by the range, desktop): the answers behind the range and scope shown as CSV (`stats.export`), one row per answer.
- Changed (M3b · F4, 2026-10-14, owner's note): changing the range or scope keeps every card's content (KPIs, the review history, retention, forecast, time, answers, by deck, weakest topics) until the new one arrives (and each range's are kept for when it's chosen again), so the cards don't empty and the page doesn't shift.
- Changed (2026-10-16, owner's notes): charts move to shadcn Chart (Recharts) for instant, reliable tooltips; the retention goal line sits at its value on a real axis; a backlog due today no longer flattens the forecast (today's bar is cut, its tooltip says due and today's queue); time studied is in the accent; By deck and By topic sort by any column, flag retention against the goal, and By topic lists every topic rather than the six weakest (a phone still shows the six weakest).
- Changed (2026-10-16, owner's note): the forecast starts tomorrow, on a true scale, with today's due and queue as a line above it. Cutting today's bar to keep a backlog from flattening the chart made its scale untrue; a backlog is what's left to do now, not what's coming.
- Built (A6b, 2026-10-18): ✦ Explain with AI in the header, one for the whole view (owner's choice), for the range and the deck or topic shown (while AI is on; on a phone, full width under the range): an Ask AI chat (`ai.stats.explain`) whose message shows the retention by week (by month for all time) the AI was given, drawn by the app.
- Changed (2026-10-20, owner's report): the daily averages of time studied (the KPI and the 14-day chart) count from the first day studied within the range, not from the range's start: five days of study read 4 min a day over a month and 1 min over three months, so two devices on different ranges disagreed. All time now has an average too.
- Changed (2026-10-20, owner's report): the heatmap's day box is drawn over the page, centred on its square and kept within the window (under the square without room above), so the heatmap's scroller no longer cuts it off at the edges; a day without reviews shows no box.
- Changed (2026-10-20, owner's report): By deck and By topic each take a full row, By topic under By deck: side by side, topic paths left By topic too narrow, so it scrolled sideways and cut off Mastery. Both tables then scroll under a sticky header at the same height (By deck grew to every deck while By topic stopped at about eight rows).
- Changed (2026-10-20, owner's report): the forecast's bars take the grey of Home's next 7 days and Caught up's Coming up; they were darker.
- Removed (2026-10-20, owner's request): the top bar (breadcrumb, search, New …): search is `⌘K`, New card `⌘N`, everything in the `⌘P` palette; a side panel carries its own toggle.
- Added (2026-10-20, owner's request): the heatmap's tooltip gives each day's time studied beside its reviews.
- Fixed (2026-10-20, owner's report): the KPIs wrapped four and one, Streak alone on its row; they're now one strip of five, its figures shrinking with the room it has.
- Fixed (2026-10-21, logic audit F07): the forecast leaves suspended cards out and counts a buried card on the day its burial ends, not today; an interday learning card counts on its due day, as the queue does.
- Changed (2026-10-21, logic-quirks audit F08/F20, owner's decision): By deck counts each deck with its subdecks, as Decks does. By topic's Lapses column is Again: it counted every Again answer, learning steps included, while a lapse elsewhere (a card's, a session's) is Again on a card in review. Cards learned is a new card's first answer whatever its grade, as the session summary now counts it too.
- Changed (2026-10-21, paged queries, owner's decision): By deck and By topic read `stats.byDeck.get` and `stats.byTopic.get` a page at a time (50 rows; a phone's six weakest are one page of six), with "Showing 50 of …" and Show more under the table. A column header sorts in the query, not on the screen, so the order holds over every page; By topic asks for the topics with cards alone. A change or the minute re-reads the pages shown, from the first.
