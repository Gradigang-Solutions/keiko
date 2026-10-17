# 16 · Notifications

One place for everything the app tells the user, and where the AI's proposals wait for review. Design: [`docs/architecture/ai.md`](../architecture/ai.md) §9.

Mockups: **none yet** for the bell and the list: the inventory below is what to design from. The review modal reuses the proposal views of the Ask AI mockups (09a, 09b, M12b, M12c) inside a modal frame.

---

## 1. The bell

| Where | Behaviour |
|---|---|
| Desktop | In the sidebar's header, beside the library's name: a bell with two counts, important (accent: AI proposals waiting) and unread (the others). |
| Phone | At the top of Home, the same bell and counts. |
| Review | Not shown (focus mode); what arrives meanwhile waits in the list. |

## 2. The list

A panel over the screen (a sheet on a phone), newest first.

| Element | Behaviour |
|---|---|
| Important | AI proposals first, in the accent colour: "Proposed changes · 6 cards", the chat or feature that made it, when; **Review**. They stay until applied or discarded; opening the list doesn't clear them. |
| Others | Every message the app shows as a toast (sync results, imports and exports finished, backups made and restored, failures…), with when; read once the list is opened. A toast still shows at the moment. |
| Actions | A notification that leads somewhere opens it (the sync review list, the import, the exported file); Clear read. |
| Empty | "Nothing new." |

Proposals are synced (a proposal made on one device waits on the others); the other notifications are the device's own.

## 3. The review modal

Opened from a proposal in the list, or from its card in a chat (09 §6).

| Element | Behaviour |
|---|---|
| Header | "Proposed changes" + summary ("3 cards → 6 cards") + NOT APPLIED; the chat it came from. |
| Items | The 09 proposal views: each item with its kind (NEW, REWRITE, RESET, MOVE, RETAG, RENAME, SETTING…) and what it does in the user's terms; a note's old version struck through above the new one (a new item shows only the new one); the cards it changes as they are now → after, five then Show all, and Open in Browse (09d); **Include** or **Reject** on each, Edit for a note. A whole deck uses the deck proposal view (09b: deck, parent, topics, cards). |
| Footer | "Applied as one step, undone with ⌘Z" · **Reject all** · **Apply**. |

## 4. Actions

| Action | Candidate command |
|---|---|
| Open / close the list | `ui.notifications.open`, `ui.notifications.close` |
| Clear read | `ui.notifications.clear` |
| Open a proposal | `ui.proposal.open` (with `proposalId`) |
| Accept / reject / edit an item | `proposal.item.accept`, `proposal.item.reject`, `proposal.item.update` |
| Accept all / reject all | `proposal.apply`, `proposal.discard` |

## 5. Open questions

- How long read notifications are kept before they go (a count or an age).

## 6. Decisions log

- Notifications start broad (every toast lands there too) to see what's worth keeping; AI proposals are the important ones (owner's choice, 2026-10-14).
- The review modal reuses the Ask AI proposal views rather than a new design (owner's note, 2026-10-14).
- The review modal is built with Ask AI (A3, 2026-10-17), opened from a proposal's card in a chat: items with their kind (NEW, REWRITE, RETAG, NEW DECK, NEW TOPIC), a note's old version struck through above the new, Include or Reject, Edit for a proposed note's fields, Reject all and Apply N changes. SPLIT, which needs to know an item replaces another, comes later. The bell and the list come with A4.
