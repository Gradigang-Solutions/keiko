# 16 · Pending changes

Where the changes the AI or MCP proposed wait for the user: one list of the pending proposals, each reviewed and applied or rejected. Design: [`docs/architecture/ai.md`](../architecture/ai.md) §9. It replaces a notifications list (owner's choice, 2026-10-18): pending changes are the one thing that needs the user's action.

Mockups: the items reuse 09's proposal views and [09d](../design/mockups/09-ask-ai/desktop/09d-proposal-impact.html) (what a proposal changes).

---

## 1. Where

| Where | Behaviour |
|---|---|
| Desktop | A **Pending changes** row in the sidebar, above Settings, with the count of changes waiting (accent badge, as Review's). Shown only while something waits. One line in every language: a shorter label where the full one can't fit ("En attente", "Ausstehend"), cut if still too long, the full one in its tooltip. |
| Phone | The same count on the Ask AI tab, and a "N pending changes" row at the top of its chat list; with AI off (no Ask AI tab), a Pending changes row in More. |
| Review | Nothing (focus mode): what arrives meanwhile waits. |
| ⌘P | **Review pending changes**, while something waits. |

## 2. The modal

| Element | Behaviour |
|---|---|
| Header | "Pending changes" + how many proposals. |
| A proposal | Where it came from ("From the chat “…”", opening that chat; "From Claude": an MCP client by the name it registered with, "From an MCP client" when it gave none), when, what it touches ("44 cards", else its changes); its items; **Reject all** · **Apply** (one undo step). Newest first. Applied or rejected, it leaves the list; once the last one has, the modal closes. |
| Items | Each with its kind (NEW, REWRITE, SPLIT, RESET, MOVE, ORDER, RETAG, RENAME, MERGE, SUMMARY, SETTING, NEW NOTE…) and what it does in the user's terms; a note's old version struck through above the new (a new item shows only the new one); the cards it changes as they are now → after, five then Show all, and Open in Browse (09d); **Include** or **Reject**, Edit for a note. A fix that splits a card (02, Fix with AI) shows as SPLIT: the old card struck through, its rewrite, then the cards split off it indented under it. A whole deck will use the deck proposal view (09b). |
| Footer | "Each proposal is applied as one step, undone with ⌘Z". |
| Empty | "Nothing waiting." |

A proposal's card in a chat (09 §6) opens the same view for that one proposal.

## 3. Actions

| Action | Command |
|---|---|
| Open | `ui.pendingChanges.open` |
| Include / reject / edit an item | `proposal.item.accept`, `proposal.item.reject`, `proposal.item.update` |
| Apply / reject a proposal | `proposal.apply`, `proposal.discard` |
| The AI or an MCP client takes back its own (it leaves the list) | `proposal.withdraw` |
| Open its chat, open its cards | `nav.ai.open`, `nav.browse.open` (`proposal:<id>/<itemId>`) |

## 4. Decisions log

- Notifications start broad (every toast lands there too) to see what's worth keeping; AI proposals are the important ones (owner's choice, 2026-10-14). Replaced (owner's choice, 2026-10-18): only pending changes, in a sidebar row opening this modal; toasts aren't kept.
- The review modal reuses the Ask AI proposal views rather than a new design (owner's note, 2026-10-14).
- The review modal is built with Ask AI (A3, 2026-10-17), opened from a proposal's card in a chat. SPLIT, which needs to know an item replaces another, comes later.
- Built (A4, 2026-10-18): the sidebar row, the phone's tab badge and row, the modal of every pending proposal, `ui.pendingChanges.open`. Items keep their full height in the modal (they were cropped to fit it).
- Built (A5, 2026-10-18): SPLIT, for a fix (a chat whose task is to fix a card) that rewrites a note and adds cards: the rewrite is tagged SPLIT, the new cards follow under it, in the modal, Pending changes and a chat's proposal card.
- MERGE (2026-10-18): the AI may propose merging topics (Clean up my tags merges duplicates); the item names both topics and lists the notes it retags, as RETAG does.
- Built (A6a, 2026-10-18): a proposal that creates a deck shows as the deck (09b's content: name and parent, topics, cards), with Discard and Create deck.
- A summary, a note added and a note rewritten show what they write (owner's note, 2026-10-18: a drafted summary read only "Change · Edit summary · 1 change to your library"): the Markdown rendered, what it replaces struck through above it; tagged SUMMARY, NEW NOTE and REWRITE.
- A change with no wording of its own (CHANGE) shows the command it runs and its params, and a Commands toggle at the bottom left (here and in the review modal, in place of "Applied as one step…") lists every command a proposal runs, in order, with its params, those left out marked (owner's request, 2026-10-18): applying a change is never blind.
- An MCP client's proposals name it ("From Claude", 2026-10-19): the name it registered with when the user connected it (17).
- The AI and MCP clients can withdraw their own proposals (2026-10-19, owner's request): asked again after a misunderstanding, the AI took back nothing and the user had to reject the first proposal themselves. A withdrawn proposal leaves Pending changes, and its chat card reads "Withdrawn".
- The sidebar row keeps to one line (2026-10-19, owner's report): in French and German the full label wrapped onto two centred lines; those languages get a short one there, the dialog keeping the full title.
- The modal closes once its last proposal is applied or rejected (2026-10-19, owner's request): an empty list left nothing to do but close it.
- ORDER (2026-10-20): a reposition reads "Study 674 new cards first", with how many cards it named (a query's) and how many already studied keep their place; its cards are listed in their new order, each with its place among its deck's new cards now → after.
- A reposition's places are Browse's positions over the deck's new cards the queue can take (2026-10-21, logic-quirks audit F15): suspended cards aren't counted, and a note's cards placed together share a place.
- A pending proposal shows what it would do now (2026-10-21, logic-quirks audit F11): its items are dry-run in order as it's read, so an edit (a deck renamed), an item left out or withdrawn and the library changing since show at once; a change that can't apply as things stand says so. Leaving out a change leaves out the changes that build on it (cards in a deck it creates), and including one includes what it builds on: the included changes always apply together.
- Apply asks first when it recalculates many cards (2026-10-21, logic-quirks audit F05): from 500 cards, Apply and Create deck go through the recalculation dialog and its progress with Cancel, as a settings change does. Any change says how many cards it recalculates (a preset's retention, a deck moved), counted by the command itself; a daily limit says none.
- An item's kind and tag come from what its command declares (2026-10-21, logic-quirks audit F22): a preset's rename reads RENAME, not SETTING; a topic's rename RENAME with the notes it retags listed; a deck's settings reset SETTING with the cards it recalculates. A fix's SPLIT is recognised from the proposal itself (it keeps the task it came from), so it shows as one on any device.
- Open in Browse opens every card a change touches, not only the 200 listed (2026-10-21, logic-quirks audit F24b), as far as a Browse query holds (about 540 cards, its URL's limit); past that it still opens the first ones.
- Open in Browse opens on the change itself (2026-10-21, owner's call after the logic-quirks audit, F24b): the search term `proposal:<id>/<itemId>` finds the cards the change changes (a pending proposal's by its dry run now, a closed one's by the rows it stored), so any number of cards opens, no longer only the first ~540 a `cid:` list in the URL held. `proposal:<id>` finds a whole proposal's.
