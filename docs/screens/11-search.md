# 11 · ⌘K Search

Finds **things**: cards, topics, decks — plus a few actions related to the query. Opens from the top-bar search field or `⌘K` on any screen.

Mockups — desktop: [⌘K search](../design/mockups/11-search/desktop/S1-search.html). Mobile: [Search](../design/mockups/11-search/mobile/MS1-search.html).

---

## 1. Layout

Centred modal, 660 px wide, 96 px from the top, over the dimmed current screen. Input (58 px) · filter tabs · results (max ~580 px, scrolls) · key-hint footer.

## 2. Elements

| Element | Behaviour |
|---|---|
| Input | 🔍 + query (18 px) + `Esc`. |
| Filter tabs | All · Cards · Topics · Decks, each with a count. `Tab` cycles. |
| Result groups | **Topics** (tag path mono, title, card and document counts, mastery) · **Cards** (rendered question, deck · topic · due/lapses; "Show all 9 cards") · **Decks** (cards matching) · **Actions** ("Ask AI about '…'" ⌘↵, "New card tagged …" ⌘N). |
| Match highlight | Matched text tinted with the accent. |
| Active row | Accent tint + "Open ↵". |
| Footer | ↑↓ Navigate · ↵ Open · ⌘↵ Ask AI · Tab Switch filter. |

## 3. Behaviour

- Results update as you type; recent items shown when the query is empty (not designed).
- `↵` opens the item (topic page, Browse focused on the card, deck in Decks).
- `⌘↵` sends the query to Ask AI.
- `Esc` closes and returns focus to where it was.

## 4. Mobile

Full-screen: search field + Cancel; filter chips; grouped lists (Topics, Cards, Actions).

## 5. Actions

`ui.search.open`, `ui.search.query.set`, `ui.search.filter.set`, `ui.search.result.open`, `ai.chat.new` (with query).

## 6. Relation to ⌘P

⌘K finds things; ⌘P runs commands. The Actions group in ⌘K is a small, query-relevant subset of commands.

## 7. Open questions

1. Empty-query state (recent items, pinned topics?).
2. Search inside topic documents (PDF text, notes)?

## 8. Decisions log

- Card results show the card's rendered question (notes have fields by note type).
