# 02 · Review

The study session. It is a full-screen **focus mode**: no app sidebar, no top-bar search, nothing that competes with the card. Everything a learner needs mid-session (explanation, reference material, grading) is reachable without leaving it.

Mockups — desktop: [Question](../design/mockups/02-review/desktop/02a-question.html) · [Answer + Explain](../design/mockups/02-review/desktop/02b-answer-explain.html) · [Session complete](../design/mockups/02-review/desktop/02e-session-complete.html) · [Nothing due](../design/mockups/02-review/desktop/02f-nothing-due.html). Mobile: [Question](../design/mockups/02-review/mobile/M02a-question.html) · [Answer](../design/mockups/02-review/mobile/M02b-answer.html) · [Explain sheet](../design/mockups/02-review/mobile/M02c-explain-sheet.html) · [Material sheet](../design/mockups/02-review/mobile/M02d-material-sheet.html) · [Session complete](../design/mockups/02-review/mobile/M02e-session-complete.html) · [Nothing due](../design/mockups/02-review/mobile/M02f-nothing-due.html).

---

## 1. Layout

### 1.1 Shell

| Region | Size | Behaviour |
|---|---|---|
| Session bar | 56 px tall, full width | Hairline bottom border. Left: exit. Centre: deck + progress, absolutely centred on the window. Right: panel toggles. |
| Stage | Fills the rest | Holds the reading column. |
| Reading column | 640 px max, centred on the **full window width** | Card on top, answer bar pinned to the bottom of the same column. |
| Side panel | 392 px wide, full height under the session bar | **Overlay**, anchored to the right edge, with a soft left shadow. |

### 1.2 The no-reflow rule

This is the defining rule of the screen:

- The column is centred on the window, not on "the space left over", so opening or closing the side panel **never moves or resizes the card or the grade buttons**.
- At 1440 px the column spans x 400–1040 and the panel x 1048–1440: they don't overlap.
- On narrower windows the panel slides **over** the right margin (and, if needed, over the card) rather than pushing it.
- The answer bar is absolutely positioned 32 px from the bottom inside the same 640 px column, so it also never moves.
- The card keeps a 560 px minimum height so revealing the answer grows content downward without shifting the question.

### 1.3 Surfaces

- Paper background. Card: white, 1 px border, 16 px radius, soft two-layer shadow.
- Question in Newsreader 30 px; answer in Newsreader 20 px; tables and meta in Geist.

---

## 2. Session bar

| Element | Content | Behaviour |
|---|---|---|
| End session | ← "End session" + `Esc` | Ends the session (progress is saved after every grade) and returns to Home. |
| Deck name | "Molecular Biology" | Deck of the current card (sessions can span decks). |
| Progress bar | 160 px thin bar | Fraction of the session completed. |
| Counter | `38 / 219` | Cards done / cards in session. Learning cards that come back increase the total. |
| Material toggle | 📖 "Material" + `R` | Opens/closes the side panel on Material. Shows pressed state (accent tint + accent text) when open. |
| Explain toggle | ✦ "Explain" + `E` | Opens/closes the side panel on Explain. Same pressed state. Opening it sends nothing: a card not explained yet shows "Explain this card". |
| More | ⋯ | Card-level actions, as Anki's reviewer More menu: flag, bury card / note, suspend card / note, **Reset to new**, **Set due date…**, **✦ Fix with AI** (Wrong · Ambiguous · Too long, while AI is on), card info, edit, undo. |

The two toggles are the **only** switch between panel contents; the panel itself has no tabs and no title.

---

## 3. Card

| Element | Content | Behaviour |
|---|---|---|
| Meta line | `REVIEW · LAST SEEN 6 DAYS AGO` | Mono, muted. Card state (New / Learning / Review / Relearning) + time since last review, shown once the answer is (its line kept empty before, so the card doesn't move), in words in the interface's language ("vue il y a 441 jours"), never a signed short form ("-441 j"). |
| Question | The card's question, rendered from its note type's front template | Newsreader 30 px. Fields written in Keiko are Markdown (KaTeX, HTML); imported fields are HTML. Images by file name (the media table); `[sound:…]` shows a play button; with **Play audio automatically** on (Settings → Review, this device's), the question's sounds play as the card shows, one after another, about half a second apart. |
| Hint (question side) | "Answer in your head first. Reveal when ready." | Bottom of the card, muted. |
| Divider | "ANSWER" | Appears on reveal. |
| Answer | The card's answer, rendered from its note type's back template | Newsreader 20 px. Example contains a small comparison table. |
| Edit | ✎ icon | Opens the card in the editor (mid-session edit; returns to the same card). |
| Flag | ⚑ icon | Marks the card for later attention, in one of seven colours (red, orange, green, blue, pink, turquoise, purple; as in Anki). |

Topics are **not** shown on the card. They're reached through Material.

---

## 4. Answer bar

| State | Content | Behaviour |
|---|---|---|
| Question | Full-width "Show answer" button, accent fill, `Space` | Reveals the answer. |
| Answer | Four buttons in a row: Again `1` <10m · Hard `2` 2d · Good `3` 6d · Easy `4` 14d | Grades the card and shows the next one. Label colour per grade (red / brown / accent / green); next interval in mono under each label (setting: *Show next interval*). |

---

## 5. Side panel

Overlay, 392 px, white, close button floating top-right (`×`). No header, no tabs.

### 5.1 Explain

| Element | Behaviour |
|---|---|
| Provenance line | "Explanation · grounded in your topic material". |
| Explanation | Newsreader 16 px, 1.6 line height. Generated for the current card. |
| Memory hook | The explanation's last line, plain Markdown like the rest. |
| Sources | Links to the topic documents/notes used. Open the doc viewer (04b). |
| Follow-up thread | User bubble (right, grey) + AI answer (serif). |
| Quick follow-ups | "Simpler", "Give an analogy", "+ Propose a card". Proposing a card produces a proposal, never a saved card. |
| Input | "Ask a follow-up…" + send button. |

### 5.2 Material

| Element | Behaviour |
|---|---|
| Per-topic section | One section per tag on the card: tag chip + "Topic page ↗". |
| Material rows | Icon (PDF, note, image, link), title, meta (pages, highlights, last edit, domain). Open the doc viewer or the link. |
| Preview | Excerpt of the first note, readable inline. |

---

## 6. End states

### 6.1 Session complete (02e)

| Element | Behaviour |
|---|---|
| Session bar | Only "← Home" + `Esc` and the scope ("All decks"). |
| Header | Accent check circle, "Session complete", "219 cards in 41 minutes. That's everything due today." |
| Summary card | Retention for the session (vs goal), new cards learned (+ still learning), streak (+1 today). |
| Grade split | Bar + legend: Again / Hard / Good / Easy percentages. |
| Slipped today | Topics with the most lapses this session (Again on a review card; not a new or learning card's); each opens its topic page. |
| This week | Streak week strip + "Tomorrow: 98 cards · ~17 min". |
| Analyze with AI | The only action. Opens Ask AI on "Analyze my latest session" with the session as context. |

### 6.2 Nothing due (02f)

| Element | Behaviour |
|---|---|
| Header | Soft accent check, "You're all caught up", time until the next card is due. |
| Coming up | 7-day forecast, tomorrow highlighted, "~17 min tomorrow"; the same chart library as Stats, a day's reviews on hover. |
| Suggestions | "Read: Yield bookkeeping" (note in the weakest topic) and "Add new cards" (with a note that today's new-card limit is used). |

---

## 7. Interactions & shortcuts

| Input | Result |
|---|---|
| `Space` | Show answer; once it shows, Good (3), as in Anki. |
| `1` `2` `3` `4` | Again / Hard / Good / Easy (answer side only). The screen gives each shown card a new review id and sends it with the grade, so a double press grades once. |
| `E` | Toggle Explain panel. |
| `R` | Toggle Material panel. |
| `⌘E` | Edit current card. |
| `⌘Z` · `Backspace` | Undo, within the session: hides a revealed card's answer, else takes back the session's last step (a grade, or a flag, bury, suspend, reset or due date from the card's menus), its card shown again. Never a change made outside the session (the undo history outlives a reload). |
| `Esc` | Close panel if open, otherwise end session. |

---

## 8. States

| State | What changes |
|---|---|
| Question side | Show answer button; card hint visible. |
| Answer side | Divider, answer, card actions, four grade buttons. |
| Panel open | Toggle pressed; panel overlays the right side. Card unchanged. |
| AI off | Explain toggle, the Explain panel and Fix with AI disappear; E does nothing. Material stays. |
| Learning card returns | Counter total increases; meta line shows "LEARNING". It comes back when its step is due, or **early** when nothing else is left and it's due within the learn-ahead limit (Settings → Review, 20 minutes by default, as in Anki), so a 10-minute step doesn't mean waiting 10 minutes. |
| Session complete / nothing due | See §6. Session complete ends the session, so sync can run; leaving it (Home, Esc) goes back Home. |
| Done for now | Only learning cards due later today are left, beyond the learn-ahead limit: the session completes as in Anki, with "Finished for now · more cards later today, next in 45 min" on the session-complete screen. Each comes back once it's due: in this session if it's still open, otherwise in the next one. |
| Preview (custom session, Count toward my schedule off) | A "Preview" chip in the session bar. Answers count in stats and history but don't reschedule. As in Anki, **Again** and **Hard** bring the card back after a short delay (1 and 10 minutes, Anki's defaults), shown under the buttons; **Good** and **Easy** end it for the session. A card brought back comes early under the same learn-ahead as learning cards. |
| Resumed | A session left open when the app closed, resumed from Home: same queue, done count and position. |
| Sync | Never starts during a session: it waits for End session (an open session holds back sync for the rest of its study day). |

---

## 9. Mobile

- No tab bar during a session. Top bar: × (end), counter + thin progress, Material and Explain icons.
- Card is 500 px tall, 20 px radius. **Tap anywhere** reveals the answer (no Show answer button).
- Four grade buttons span the bottom (62 px tall).
- Explain and Material open as **bottom sheets** over the dimmed screen; the card underneath doesn't move.
- Session complete: summary, "Slipped today", "Analyze with AI", full-width "Done".

---

## 10. Actions

| Action | Candidate command |
|---|---|
| Reveal answer | `review.reveal` |
| Grade card (again/hard/good/easy) | `review.grade` |
| Undo within the session | `review.answer.hide`, `app.undo` with the session's scope |
| End session | `review.end` |
| Toggle Explain / Material panel | `ui.review.panel.set` |
| Ask a follow-up | `ai.explanation.followUp` |
| Propose a card from the explanation | `ai.card.propose` |
| Edit current card | `ui.cardEditor.open` |
| Flag / suspend / bury card | `card.flag`, `card.suspend`, `card.bury` |
| Reset to new / set due date | `card.forget`, `card.dueDate.set` |
| Open a material item | `nav.material.open` |
| Analyze session | `ai.session.analyze` |

---

## 11. Open questions

1. ~~Contents of the ⋯ menu in the session bar.~~ As Anki's reviewer More menu (§2): flag, bury card / note, suspend card / note, Reset to new, Set due date…, undo; card info and edit arrive with the editor (W5).
2. Does flagging have a meaning elsewhere (a Browse filter per colour)?
3. Undo depth: last grade only, or several?
4. Should the session bar show elapsed time?
5. ~~Preview delays~~: as Anki, Again and Hard bring the card back after 1 and 10 minutes (§8).

## 12. Decisions log

- Panel overlays the margin; the card never moves.
- No tabs or title in the side panel; the session-bar toggles switch content.
- Topic chips removed from the card.
- Mobile: tap-to-reveal, card height 500 px.
- Session complete keeps only "Analyze with AI".
- Grading names the session and card, and carries a review id the screen makes per shown card; "answer side only" is enforced by the screen, not the command.
- Flags have seven colours (import.md §2).
- ⋯ menu as Anki's reviewer More menu, Reset to new and Set due date included.
- Cards render from their note type's templates; imported fields are HTML, media by file name, audio with a play button.
- A preview mode (custom session, Count toward my schedule off) where answers don't reschedule; Again and Hard bring the card back after a short delay, as in Anki (owner, 2026-10-11).
- Learn-ahead (a setting, 20 minutes by default as in Anki) documented here: learning cards, and preview cards brought back after their delay, come early when nothing else is left.
- "Done for now" (as in Anki) when only learning cards due later today are left: the session completes and says when the next is due.
- Built (W4, 2026-10-13): fields render through `packages/markdown` (Markdown with KaTeX, imported HTML, both sanitised); the back shows below an ANSWER divider when its template has Anki's answer line (`<hr id=answer>`), else whole, as Anki shows it; an imported note type's CSS applies inside the card only, built-in types use the design here; media show a placeholder until the import brings files. Explain and Material stay hidden (as with AI off) until `packages/ai` and the topic material (W6); Edit and Card info until W5. A closed menu leaves focus on the page, so Space still shows the answer. The counter reads left to right in every language. In a preview, Good and Easy show "Done" under the buttons.
- Built for phones (W5b, 2026-10-13): × to end, the counter with a thin bar, ⋯; the card 500 px tall with 20 px corners; a tap anywhere reveals the answer ("Tap anywhere to reveal"); four 62 px grades across the bottom, within the safe area. Session complete and You're all caught up keep their content, with × in the bar and a full-width Done. Explain and Material sheets come with `packages/ai` and W6.
- Built (M3b · F1, 2026-10-14): Space grades Good once the answer shows; Backspace undoes like ⌘Z; the undo history is kept on the device, so a grade can be taken back after a reload. The card's state label keeps what it showed until the next card, rather than flashing the grade's new state. On a phone, Session complete's "Slipped today" scrolls past about four topics, and the stats above it never shrink.
- Built (M3b · F2, 2026-10-14): "Slipped today" counts lapses only (Again on a review card), as the session's own lapse count does: Again on a new or learning card isn't forgetting.
- Built (M3b · F4, 2026-10-14): the Material panel (R, or the session bar's Material button, pressed while open; Esc closes it before ending the session): a section per topic of the card (its tag, "Topic page", its material: documents and notes open in the viewer, links in a new tab), over the window's end without moving the card, a bottom sheet on a phone. With "Open material after Again" on, an Again opens it on the card just forgotten, which it keeps until closed. Explain waits for `packages/ai`.
- Built (M3b · F5, 2026-10-14): the next two cards of the queue are read ahead while one shows: their faces kept, their media found on the device (or fetched) and their pictures decoded, so the next card shows at once.
- Built (M3b · F5, 2026-10-14, owner's note): an imported card drops the default `.card` rule every Anki note type carries (Arial, 20px, centred, black on white), so plain cards take Keiko's fonts and background (no white box in the dark theme); a value a note type set itself (another font, a colour) stays, as do its other rules. Only how cards show: the note type's CSS is kept as imported, for export. Whether Keiko centres cards is open.
- Fixed (2026-10-15, owner's report): a card whose answer shows stays until it's graded. Before, revealing a card read after a learning card came due (one graded Again a minute earlier) showed that card's question instead: the session picks the next card when it reads, and the revealed one was no longer first.
- Sounds play on their own (2026-10-16, owner's request): while `review.autoplayAudio` is on (the default, set per device), a card's question sounds play as it shows and, once revealed, the answer's, each after the one before ends with a pause of about 0.6 s; a sound already played on that showing isn't played again (a back repeating its front), and moving on stops what's playing. A browser that won't play before a tap (a phone, on arrival) leaves the question's for the reveal, which plays them before the answer's; one it can't play at all (a missing file, a format it lacks) is skipped.
- Autoplay after a refusal (2026-10-16, review of the files change): a question sound the browser refused before the first tap plays on reveal, before the answer's, whether the card has an answer line or not; a sound that can't be played is skipped and the next one plays, rather than stopping the rest.
- Sound button (2026-10-16, owner's note): a sound shows as a round play button in the accent, a little taller than the card's text, instead of the browser's audio player: a press plays it (from the start once it has ended) or pauses it, playing one stops any other, and its ring fills as it plays, autoplay included. The same button shows in the editor's preview.
- Plain colours (2026-10-16, owner's note): a white or near-white background and black or near-black text (neutral greys only) are left out wherever a card sets them, in its note type's CSS (any rule, not only `.card`, `@media` included) and in its fields' inline styles and `<font color>`, so the card takes the theme's paper and ink; colours that mean something (red text, a yellow highlight) stay. The same applies to every rendered field (editor preview, topic notes). A note type can keep its own colours (`themeColors` off, in Settings → Note types), for a design whose white is meant, such as transparent diagrams drawn for it.
- Readable colours and pictures (2026-10-16, owner's note): a card's other colours fit the theme too, hue kept: text lightness held to what reads on the paper (dark blue lifts to a clear blue on the dark theme, pale yellow darkens on the light one), a highlight behind the theme's ink deepened on the dark theme; a background set with its own text colour stays, a pair designed together. On the dark theme, a picture that is mostly blank with few strong colours (a stroke order, a chart) turns light on dark, its hues kept; a photo is dimmed a little and rounded. A note type that keeps its own colours keeps its pictures as they are too.
- Time since last seen in words (2026-10-16, owner's note): "Vue il y a 441 jours" rather than "Vue -441 j", the narrow form some languages write as a sign; the same for the Sync screen's last sync.
- Meta line after the reveal (2026-10-16, owner's note): before it, the card's state and when it was last seen hint at the answer ("Relearning", "2 days ago": recently forgotten), so the line stays empty until the answer shows, its space kept.
- Fixed (2026-10-16, owner's report): the card shown stays until it's graded, before its answer shows too. The screen reads the session again each minute (and when a phone wakes), and a card graded Again replaced the question being read once its minute was up; the session now picks its card as of its last answer, as Anki does.
- Row sync (2026-10-16): a sync no longer clears the undo history; only replacing the library (Download, a library file) does. Undoing a grade after a sync removes its review on every device.
- Changed (2026-10-16, owner's note): card content is centred, as Anki's default card style has it; a note type's own `text-align` wins.
- Fixed (2026-10-17, owner's note): a note type's own fonts (`@font-face` naming a file in the deck's media, as `url('_yumin.ttf')`) load from that file on the device; they pointed at the page instead and failed, so a card meant to show a kanji in four fonts showed it in one.
- Changed (2026-10-17, owner's note): a card takes Anki's platform classes beside `.card`, so a note type's platform styles apply (`.mac .japanese { … }`): `mobile` on a phone or tablet (and `android` on Android), else `win`, `mac` or `linux` with `isWin`, `isMac`, `isLin`; from the system, not the window's width.
- Changed (2026-10-17, owner's note): the card's face (`.card`) takes the card's height left between its top line and the hint (the answer's, once revealed), so a note type can centre its content vertically (`display: flex; justify-content: center`), as in Anki; the note type preview does the same. Plain cards still start at the top.
- A note type can keep its sounds for their button (2026-10-17, owner's request): a card whose note type sets Play audio automatically to Off (Settings → Note types) doesn't play its sounds on its own, whatever the device's setting.
- Built (A5, 2026-10-18): Explain (E, or the session bar's ✦ Explain) opens the panel over the window's end, a sheet on a phone. An explanation is a chat of the card's own, kept but out of Ask AI's list: explaining the card again shows it with no request. The panel follows the card shown: a card not explained yet shows "Explain this card". The explanation ends with its memory hook as a callout; Sources are the material it read, opening the viewer; Simpler, Give an analogy and + Propose a card (a proposal in Pending changes, never a saved card) under it; "Continue in Ask AI" lists it there.
- Fix with AI (A5, owner's choice, 2026-10-18) is in ⋯ with a reason (Wrong, Ambiguous, Too long): it runs while the session goes on, keeps the same fact and splits the card into at most three; the result waits in Pending changes, shown as the card split (16).
- Opening Explain sends nothing (owner's request, 2026-10-18): the panel says what the AI will do and waits for "Explain this card", so opening it by mistake or out of curiosity costs no request. A card explained already shows its explanation at once.
- The card itself has no Explain with AI or Topic material buttons (owner's request, 2026-10-18): the session bar's Material and Explain are always in view, with the same keys. Only the flag stays under the answer.
- "Explain this card" is a card in Ask AI's welcome style, at the panel's foot where the follow-up input then shows (owner's note, 2026-10-18); on a phone the sheet stays as small as the Material sheet until it's pressed, then grows to 80% of the screen.
- Fixed (2026-10-18, owner's report): a card's SVG drawings show (a pitch accent graph), in the text as in Anki, black lines following the dark theme; the sanitiser dropped them, leaving their letters as loose text.
- Fixed (2026-10-18, owner's report): Review's Undo stays within the review: it hides a revealed answer, then takes back the session's grades and the card actions taken from its menus, one at a time, and does nothing once none is left. It took back whatever was last undoable anywhere (a Settings change), and never a reveal.
- Built (A6b, 2026-10-18): Session complete's ✦ Analyze with AI (while AI is on), centred under the cards, full width on a phone: an Ask AI chat on the session (`ai.session.analyze`), its chip carrying the session's digest and, under it, the app's chart of Again per 20 cards.
- Changed (2026-10-20, owner's choice): Caught up's Coming up is drawn with the chart library Stats uses (Recharts), like Home's next 7 days, in place of bars of its own.
- Fixed (2026-10-21, logic audit F07, owner's choice): one rule says when a card is due, as Anki: a learning card whose step ends on a later study day than it was answered is due, and shown, from that day's start (Home counted it while Start review waited for its exact time), and Caught up's next card is when it enters the queue (a review at its due day's start, a buried card when its burial ends), not its exact due time.
- Changed (2026-10-21, logic-quirks audit F20, owner's decision): "New learned" counts each new card answered for the first time, whatever the grade, as Stats' Cards learned does (it left out a first Again, so the two disagreed); the session's retention rests on the same answers as Stats' (answers on cards in review), and says how many.
- Fixed (2026-10-21, logic audit F16): the answer is what the back shows below Anki's answer line wherever the template puts it, inside a `<div>` too (kept in that `<div>`, so its styling still applies); before, only a line at the top level split the back, and the AI read the part below it while Review showed the whole back. The renderer gives the parts; Review, the AI and the card checks read the same ones.
- Changed (2026-10-21, logic-quirks audit F23): the key hints (End, Material, Explain, Edit) show the keys the commands are bound to, a rebound one included. A preview session's grade buttons read their delays, and which answers end the card, from `review.intervals.get` with the session.
- Fixed (2026-10-21, logic-quirks audit F24r): the state line under a card no longer says "New" when its card can't be read (deleted meanwhile): it then shows only when the card was last seen, and other read failures are reported, not shown as "New".
- Changed (2026-10-21, owner's call after the logic-quirks audit F22): the memory hook is no longer pulled out into a callout by matching the English "Memory hook:" label; the explanation renders whole as Markdown, and the explain prompt asks for a way to remember it without a fixed label.
