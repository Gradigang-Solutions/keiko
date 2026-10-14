# 09 · Ask AI

A full app page for conversations with the assistant. The AI can explain, analyse and **propose** changes; every change is a preview the user accepts, edits or rejects. Context (cards, topics, decks, files, a review session) points the AI at something; it can search and read the whole library anyway (architecture/ai.md §5).

Mockups — desktop: [New chat](../design/mockups/09-ask-ai/desktop/E4-new-chat.html) · [Editing cards](../design/mockups/09-ask-ai/desktop/09a-editing-cards.html) · [Proposed deck](../design/mockups/09-ask-ai/desktop/09b-proposed-deck.html) · [Session analysis](../design/mockups/09-ask-ai/desktop/09c-session-analysis.html). Mobile: [Chats](../design/mockups/09-ask-ai/mobile/M12a-chats.html) · [Proposal in chat](../design/mockups/09-ask-ai/mobile/M12b-proposal-in-chat.html) · [Proposed deck](../design/mockups/09-ask-ai/mobile/M12c-proposed-deck.html) · [Session analysis](../design/mockups/09-ask-ai/mobile/M12d-session-analysis.html).

---

## 1. Layout

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar (Ask AI active) + top bar | Standard. |
| Chat list | 248 px, `#F7F7F4`, hairline border | Toggleable from the top bar. |
| Chat | Fills the rest; messages max 760 px centred | Messages anchored to the bottom; composer pinned at the bottom. |
| Proposal panel (09b) | 500 px, white, right | Appears for proposals large enough to need their own surface (a whole deck). |

## 2. Top bar

| Element | Behaviour |
|---|---|
| Chat list toggle | Panel icon, no background, hairline after it. |
| Breadcrumb | Ask AI / *chat title*. |
| Global search | `⌘K`. |
| New chat | 112 px. |

## 3. Chat list

"Filter chats…" with `/`; groups Today / This week / Earlier; current chat as a white pill.

## 4. New chat (E4)

Centred: ✦ mark, "What do you want to learn?", note that nothing is saved without acceptance.
**Featured:** "Analyze my latest session" (accent card with session time, cards, duration, lapses).
**Suggestions:** Build a deck from a PDF · Create a course on a topic · Why do I keep failing these? · Clean up my tags.

## 5. Messages

| Element | Behaviour |
|---|---|
| User message | Right-aligned grey bubble. |
| AI message | ✦ avatar + serif text (Newsreader 16.5 px). |
| Thinking | Collapsed "Thinking" row above the answer while and after the model reasons; opens to its summary. |
| Tool calls | Compact expandable rows: mono call `get_review_session(latest)` + green result ("219 events · 09:12–09:53"). Always visible so the user sees what data was read. |
| Status steps | Checklist rows ("Read 46 pages", "Compared with 90 days of reviews"…). |
| Inline chart | Small chart inside the message (lapses per 20 cards). |
| Quick replies | Chips ("Fewer, harder cards", "Add cloze versions"…). |
| Paused | At the step limit (25 rounds of tool calls) the answer pauses with what it has: **Continue** · Stop. |
| Stopped | An answer stopped (Stop, Esc, a dropped connection) keeps what was written, marked stopped, with Retry. |

## 6. Proposals

In the chat a proposal is a compact card ("Proposed changes · 6 cards · Review") that opens the proposal review modal (16 Notifications), where it also waits; the views below are that modal's content, reused (architecture/ai.md §9).

| Element | Behaviour |
|---|---|
| Header | "Proposed changes" + summary ("3 cards → 6 cards") + **NOT APPLIED** pill. |
| Item | Number, kind tag (SPLIT / REWRITE / NEW / RETAG), note, Edit, Reject. Old version struck through; new cards marked NEW/EDIT with a checkbox each. |
| Footer | Safety note ("Originals are suspended, not deleted"; "Rewritten cards keep their review history") · Reject all · **Apply N changes**. |
| Deck proposal panel (09b) | NOT SAVED; deck name; parent deck; Topics (existing / NEW TOPIC, with what material they receive); Cards (All / Unchecked filter, checkbox, note type, its fields, topics, edit); footer count + Discard / **Create deck**. |

## 7. Composer

Context chips ("3 selected cards", `biology::krebs-cycle`, a PDF, "Session · today 09:12"), each removable; input "Ask, or tell me what to change…"; 📎 attach; **+ Context** (points the AI at cards, topics, decks, files or sessions); **Search** toggle (web search for this chat, off by default); "Changes are always previewed"; send, replaced by **Stop** while an answer streams.

## 8. Shortcuts

`⌘J` open Ask AI · `/` filter chats · `⌘↵` send · `Esc` stop generation.

## 9. Mobile

Chats list (M12a) with filter and Today / This week groups; chat (M12b, M12d) with compact proposal cards (Review / Apply) and a composer with "+" context and chips; full-screen deck proposal (M12c) with sticky "Create deck".

## 10. Actions

| Action | Candidate command |
|---|---|
| New chat / open chat / rename / delete chat | `ai.chat.new`, `nav.ai.open` (with `chatId`), `ai.chat.rename`, `ai.chat.delete` |
| Send message | `ai.chat.send` |
| Stop / continue an answer | `ai.chat.stop`, `ai.chat.continue` |
| Search the web in this chat | `ai.chat.search.set` |
| Add / remove context | `ai.context.add`, `ai.context.remove` |
| Attach file | `ai.context.add` |
| Accept / reject / edit a proposal item | `proposal.item.accept`, `proposal.item.reject`, `proposal.item.update` |
| Apply all / reject all | `proposal.apply`, `proposal.discard` |
| Analyze session | `ai.session.analyze` |
| Toggle chat list | `ui.sidePanel.set` |

Every change the AI proposes is a list of **commands** (`note.update`, `note.create`, `note.tags.update`, `topic.create`, `deck.create`…) shown for confirmation; applying runs them.

## 11. Open questions

1. + Context picker design.
2. Undo after Apply (one step per proposal?).
3. Chat-level ⋯ menu (rename, delete, view usage for this chat).

## 12. Decisions log

- Ask AI is a page, not a global modal; floating AI button removed.
- Context only via + Context; "opened from" header chip and Esc/close removed.
- Chat list toggle added to the top bar.
- Session analysis added (tool calls visible; proposals for rewrites and new cards).
- Proposal review commands renamed from `ai.proposal.*` to `proposal.*`: they're the user's actions on changes proposed by the AI or MCP, not AI features.
- Proposed cards are notes: a note type and its fields (Front / Back for Basic), not front and back.
- Following architecture/ai.md (2026-10-14, with the owner): context points rather than gates (the AI can read the whole library); proposals are reviewed in the notifications' review modal, the chat showing a card; Stop replaces Send while streaming, and an answer pauses at the step limit with Continue; reasoning shows collapsed; web search per chat, off by default; chats sync outside the event log.
