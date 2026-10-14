# 07 · Stats

Long-range progress: volume, retention, workload and where knowledge is weak.

Mockups — desktop: [Stats](../design/mockups/07-stats/desktop/07-stats.html). Mobile: [Stats](../design/mockups/07-stats/mobile/M10-stats.html).

---

## 1. Layout

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar + top bar | Standard. |
| Content | Max 1240 px, 28 px padding, 16 px between sections | Header, KPI row, heatmap, then three rows of paired cards. |
| Paired rows | Two cards, each min 420 px | Wrap to one column on narrow widths. |

## 2. Top bar

Breadcrumb "Stats", global search `⌘K`, New card.

## 3. Header

Title "Stats" + summary sentence ("Last 12 months, all decks. Retention is above your 90% goal for the sixth week running."). Right side: **scope** (All decks ▾, All topics ▾) and **range** (1M · 3M · YTD · 1Y · All; YTD from 1 January of the study day's year).

## 4. Sections

| Section | Content |
|---|---|
| KPIs | Reviews 48,210 (+8%) · Retention 91.4% (goal 90%) · Time studied 231h (38 min/day) · Cards learned 3,912 (4,108 mature) · Streak 37 days (best 61). |
| Review history | Heatmap over the range (1M, 3M, YTD, 1Y; All from the first review, at least a year), scrolled to today when wider than its card; Mon/Wed/Fri labels, month labels with the year above them (at the first and each January); 5 shades by count (none, 1–49, 50–99, 100–199, 200 and more); tooltip "N reviews". |
| Retention by week | Line chart with dashed 90% goal, 85–95 axis. |
| Forecast · next 30 days | Bars, today in accent, next 7 days darker; "2,926 reviews · 98 / day". |
| Time studied · 14 days | Bars, average label. |
| Answer buttons | Again / Hard / Good / Easy share for mature cards. |
| By deck | Deck · Reviews · Retention (amber < 90%) · Time · Mature. |
| By topic · weakest first | Topic · Retention · Lapses · Mastery; rows open the topic; "All topics". |

Imported history counts like any other. Answers that didn't reschedule (previews, Anki cramming) count in Reviews, Time and the heatmap, but not in Retention, Cards learned or lapses.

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
