# 09 · Ask AI

A full app page for conversations with the assistant. The AI can explain, analyse and **propose** changes; every change is a preview the user accepts, edits or rejects. Context (cards, topics, decks, files, a review session) points the AI at something; it can search and read the whole library anyway (architecture/ai.md §5).

Mockups — desktop: [New chat](../design/mockups/09-ask-ai/desktop/E4-new-chat.html) · [What a proposal changes](../design/mockups/09-ask-ai/desktop/09d-proposal-impact.html) · [Editing cards](../design/mockups/09-ask-ai/desktop/09a-editing-cards.html) · [Proposed deck](../design/mockups/09-ask-ai/desktop/09b-proposed-deck.html) · [Session analysis](../design/mockups/09-ask-ai/desktop/09c-session-analysis.html). Mobile: [Chats](../design/mockups/09-ask-ai/mobile/M12a-chats.html) · [Proposal in chat](../design/mockups/09-ask-ai/mobile/M12b-proposal-in-chat.html) · [Proposed deck](../design/mockups/09-ask-ai/mobile/M12c-proposed-deck.html) · [Session analysis](../design/mockups/09-ask-ai/mobile/M12d-session-analysis.html).

---

## 1. Layout

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar (Ask AI active) | Standard. |
| Chat list | 248 px, `#F7F7F4`, hairline border | Its header: Ask AI and its toggle at the end; closed, the toggle floats at the top-start corner. Resizable by its end edge. New chat at the top of the list. |
| Chat | Fills the rest; messages max 760 px centred | Messages anchored to the bottom; composer pinned at the bottom. |
| Proposal panel (09b) | 500 px, white, right | Appears for proposals large enough to need their own surface (a whole deck). |

## 2. Top bar

None since 2026-10-20: search is `⌘K` and New card `⌘N`, both also in the `⌘P` palette; the screen's content starts at the top. New chat is at the top of the chat list.

## 3. Chat list

New chat at the top (desktop), then "Filter chats…"; groups Today / This week / Earlier; current chat as a white pill.

## 4. New chat (E4)

Centred: ✦ mark, "What do you want to learn?", note that nothing is saved without acceptance.
**Featured:** "Analyze my latest session" (accent card with session time, cards, duration, lapses), when there's a session: it starts the session's analysis at once (`ai.session.analyze`), the session as its chip.
**Suggestions:** Build a deck from a PDF · Create a course on a topic · Why do I keep failing these? · Clean up my tags. The first two make the chat one that builds a deck (`ai.deck.draft`), their request in the composer to send as it is or completed; the other two, like the featured session, start their analysis at once (`ai.topic.analyze` over the whole library, `ai.tags.cleanup`).

A chat started for one job shows what it's for until its first message: **Build a deck** ("Tell me what you want to learn…") or **Edit with AI** ("Tell me what to change in these cards…", the cards as a context chip).

## 5. Messages

| Element | Behaviour |
|---|---|
| User message | Right-aligned grey bubble. |
| AI message | ✦ avatar + serif text (Newsreader 16.5 px). |
| Thinking | Collapsed "Thinking" row above the answer while and after the model reasons ("Thought" once done); opens to its summary. |
| Writing | While an answer runs, something always shimmers unless its text is coming in: "Thinking…" before the first word or when the text pauses for a second (a long call being written), the activity line's "Working" while the model calls tools or thinks between them, a tool's "Running…". Still without motion. |
| Tool calls | Compact expandable rows: mono call `deck_list()` + its result ("3 results", "Proposed", a quiet "Sent back" when a check refused it and the model fixes it); open to the call's input and what it answered. Two calls or web searches in a row, with the thinking between them, fold into one line, closed like Thinking, that says what they did ("Looked up 3 things · searched the web once · proposed 10 changes · 6 sent back by a check") and opens to each; while they run, "Working" shimmers before the counts. So the user can always see what was read, one click away. |
| Web searches | Each search the provider ran ("Searched the web: …"), in the activity line or on its own. |
| Sources | The web pages an answer drew on, listed under it. |
| Status steps | Checklist rows ("Read 46 pages", "Compared with 90 days of reviews"…). |
| Inline chart | Small chart under a message's chips, drawn by the app from the data the model got, never by the model: a session's Again per 20 cards (the blocks above its average in amber), a trend's retention by week against the goal. |
| Quick replies | Chips ("Fewer, harder cards", "Add cloze versions"…). |
| Paused | At the step limit (25 rounds of tool calls unless Settings › AI assistant says otherwise) the answer pauses with what it has: **Continue** · Stop. |
| Stopped | An answer stopped (Stop, Esc, a dropped connection) keeps what was written, marked stopped, with Retry. A failed one says why, with Retry. |
| Streaming | Each piece of the answer reaches the screen as the provider sends it, drawn once per frame; a chat opened while its answer is written catches up and follows it. |

## 6. Proposals

In the chat a proposal is a compact card (M12b): "Proposed changes", what it touches ("44 cards", else its changes) and its state (NOT APPLIED, APPLIED, REJECTED), its first three items each with its checkbox, kind and what it does ("Reset 44 cards to New"), **Review all changes** (the review modal, 16 §2), **Reject all** and **Apply N changes**. The views below are the modal's content (architecture/ai.md §9).

| Element | Behaviour |
|---|---|
| Header | "Proposed changes" + summary ("3 cards → 6 cards") + **NOT APPLIED** pill. |
| Item | Number, kind tag (SPLIT / REWRITE / NEW / RETAG), note, Edit, Reject. Old version struck through; new cards marked NEW/EDIT with a checkbox each. |
| Footer | Safety note ("Originals are suspended, not deleted"; "Rewritten cards keep their review history") · Reject all · **Apply N changes**. |
| Deck proposal panel (09b) | NOT SAVED; deck name; parent deck; Topics (existing / NEW TOPIC, with what material they receive, and under each the changes that make it or write to it — its summary, its notes and documents — each shown with what it writes and its checkbox); Cards (All / Unchecked filter, checkbox, note type, its fields, topics, edit); every other change after them; footer count (cards, not notes) + Discard / **Create deck**. |

## 7. Composer

Context chips ("3 selected cards", `biology::krebs-cycle`, a PDF, "Session · today 09:12"), each removable; input "Ask, or tell me what to change…"; 📎 attach (a PDF or a picture); the chips go with the next message and leave the composer then, shown above the message they went with; **+ Context** (a popover searching decks, topics, material and cards as ⌘K does, and "My latest review session"); **Search** toggle (web search for this chat, off by default); one menu for the model and its effort ("Claude Sonnet 5.5 · High", always in full): the models of the providers connected here, each with what it's for, and an Effort submenu with the provider's own levels (Claude: Low, Medium, High, Extra, Max; OpenAI: Light, Medium, High, Extra high, Max), both this device's settings for Ask AI; on a long chat whose cache has expired (its last request over 5 minutes ago, over 30,000 tokens), an amber-ringed "≈ 48K tokens" beside it, its tooltip saying the next message sends that much and a new chat costs less; send, replaced by **Stop** while an answer streams. What's typed and not sent is kept on the device as it's typed, per chat (a new chat's for the next new chat, which Ask AI then opens on rather than the last chat); Review's Explain keeps its question the same way. With AI off or no provider connected, a note and **Open AI settings** take the composer's place; the chats stay readable.

## 8. Shortcuts

`⌘J` open Ask AI · `⌘↵` send · `Esc` stop generation.

## 9. Mobile

Ask AI is a tab (Home, Decks, Topics, AI, More), labelled with the short word for AI (AI, IA, KI, ИИ…) so it's no wider than the others. Chats list (M12a) with filter, New chat and Today / This week / Earlier groups; a chat (M12b, M12d) with "← Chats" in the top bar, compact proposal cards and the composer, whose row keeps to **+**, the model menu (a bottom sheet: the models under their provider, then an Effort row with the level, which opens the levels in the sheet's place, with Back), a round Search mark while search is on, the cache warning as a count ("≈ 42.6K") and Send: **+** opens a bottom sheet with Attach, Context (its search opens in the sheet, with Back) and the Search switch; the review modal full screen. The full-screen deck proposal (M12c) comes with Build a deck (A6).

## 10. Actions

| Action | Candidate command |
|---|---|
| New chat / open chat / rename / delete chat | `ai.chat.new`, `nav.ai.open` (with `chatId`), `ai.chat.rename`, `ai.chat.delete` |
| Send message | `ai.chat.send` |
| Stop / continue an answer | `ai.chat.stop`, `ai.chat.continue` |
| Search the web in this chat | `ai.chat.search.set` |
| Add / remove context | `ai.context.add`, `ai.context.remove` |
| Read chats changed elsewhere (on opening) | `ai.chat.sync` |
| Attach file | `ai.context.add` |
| Accept / reject / edit a proposal item | `proposal.item.accept`, `proposal.item.reject`, `proposal.item.update` |
| Apply all / reject all | `proposal.apply`, `proposal.discard` |
| The AI takes back its proposal (the user clarified) | `proposal.withdraw` |
| Analyze session | `ai.session.analyze` |
| Toggle / resize chat list | `ui.sidePanel.set`, `ui.sidePanel.resize` |

Every change the AI proposes is a list of **commands** (`note.update`, `note.create`, `note.tags.update`, `topic.create`, `deck.create`…) shown for confirmation; applying runs them.

## 11. Open questions

1. View usage for one chat (the ⋯ menu has Rename and Delete).

## 12. Decisions log

- Ask AI is a page, not a global modal; floating AI button removed.
- Context only via + Context; "opened from" header chip and Esc/close removed.
- Chat list toggle added to the top bar.
- Session analysis added (tool calls visible; proposals for rewrites and new cards).
- Proposal review commands renamed from `ai.proposal.*` to `proposal.*`: they're the user's actions on changes proposed by the AI or MCP, not AI features.
- Proposed cards are notes: a note type and its fields (Front / Back for Basic), not front and back.
- Following architecture/ai.md (2026-10-14, with the owner): context points rather than gates (the AI can read the whole library); proposals are reviewed in the notifications' review modal, the chat showing a card; Stop replaces Send while streaming, and an answer pauses at the step limit with Continue; reasoning shows collapsed; web search per chat, off by default; chats sync outside the library.
- Built (A3, 2026-10-17): the page, the chats synced through the chat store (on the device without an account), streaming answers with Thinking, tool rows, sources, Stop, Continue and Retry, the Search toggle, context chips with + Context and attachments, the proposal card and the review modal. + Context is a search popover as ⌘K searches (owner's choice). Retry carries the stopped answer on rather than asking again. Apply is one undo step per proposal, as `proposal.apply` always was. Inline charts, status steps and quick replies come with the flows that need them (A6). The deck proposal panel (09b) comes with Build a deck (A6).
- The waiting state is "Thinking…" with a sweeping light, not a spinner (owner's request, 2026-10-17).
- A proposal shows what it changes, not the commands it calls (owner's request after a first chat, 2026-10-17; mockup 09d): each item worded by its effect ("Reset 44 cards to New", "Move 12 cards to …", "Retag 64 notes"), what it keeps ("Their reviews stay"), and the cards it touches as they are now and as they'd be, those that lose the most first, five shown, then Show all and Open in Browse (`proposal:<id>/<itemId>` since 2026-10-21; `cid:` before). The count is what changes (44 cards), not the calls (1). Thinking renders its Markdown.
- The chat list's background is the topic tree's (owner's request).
- Tool calls fold into an activity line (owner's request after a chat that made 17 calls, 2026-10-18): runs of two calls or more, closed by default, worded by what they did; a call a check sent back is quiet, not red. Web searches show. Instructions `chat@2`: the model can't open links by their address and says what it actually read (it had claimed to read a PDF it only had the link of).
- With AI off, Ask AI isn't shown anywhere (sidebar, tab bar, ⌘J, the palette); its page, reached by address, only says AI is off (owner's rule, 2026-10-18).
- Opening Ask AI (the sidebar, ⌘J) reopens the chat shown last on this device, if it's still there; New chat starts a fresh one (owner's request, 2026-10-18). On a phone the tab still opens the chat list (M12a).
- The composer's model and effort menu replaces "Changes are always previewed" (owner's request, 2026-10-18): one menu, each model described, effort a submenu named as each provider names its levels; the welcome still says nothing is saved until accepted.
- Context chips go with the next message only, then show above it and leave the composer, as attachments do (owner's request, 2026-10-18): they were staying in the composer, looking unsent; the AI keeps them in the conversation anyway.
- A long chat reopened after its cache expired shows what its next message resends (owner's request, 2026-10-18): each answer keeps its request's tokens.
- New chat also tops the chat list on wide screens, and `/` no longer focuses "Filter chats…" (owner's request, 2026-10-18).
- The composer's model menu groups the models under their provider and marks each provider's default (Haiku, Luna) as Recommended (owner's request, 2026-10-18). Medium, the default effort, is marked Recommended too (owner's request, 2026-10-18).
- The phone's composer folds attach, + Context and Search under a + (owner's request, 2026-10-18), as AI chat apps do: its row was wider than the screen and pushed the page sideways. The model menu stays in the row (owner's request) and opens as a bottom sheet, its effort submenu having left the screen (owner's request); the menu names Claude's models without "Claude" (Haiku 5.5), under their provider anyway.
- The phone's tab reads "AI" in each language, not "Ask AI" (owner's request, 2026-10-18): "Demander à l'IA", "Preguntar a la IA" and the like made it wider than the other tabs.
- The model sheet's effort levels open from an Effort row, in the sheet's place (owner's request, 2026-10-18): listed under the models they took too much height, and more providers would push them off the screen.
- Built (A6a, 2026-10-18): Build a deck. A deck chat asks a few questions with quick replies (chips under the answer that send the one picked; any chat's answer may offer them), then drafts the deck a topic at a time into one proposal; the proposal card says Proposed deck with its cards, new topics and documents, and Review deck opens the deck proposal panel (09b) beside the chat, which also opens by itself as a deck is proposed (wide screens; on a phone Review deck opens the review modal showing the deck). The panel edits the deck's name and parent, lists its topics (new or existing, what material and summary each gets, how many cards) and its cards (All / Unchecked, include or leave out, edit), and has Discard and Create deck (Open deck once made). A proposal shows as a deck when it creates one. Quick replies are a tool the answer ends on, so they cost no request. The cards a message points at (up to 100) go with it as their notes, so the AI doesn't read each one.
- Built (A6b, 2026-10-18): the analyses, each an Ask AI chat with a task of its own whose first message carries a digest Keiko computes: Analyze session (the featured tile, Session complete), Ask AI why (the tile over the whole library's last 30 days, the topic page's weak spots), Explain a trend (Stats), Clean up my tags (the tile). The user's message shows what was asked in their language; the charts are the app's, under the message's chips (owner's choice: the numbers are always real). A session chip in any chat carries the session's digest.
- Added (2026-10-18, owner's request): the message being written is kept on the device as it's typed, per chat, so a closed tab, a quit browser or a crash doesn't lose it; opened without a chat, Ask AI shows the new chat holding one rather than the last chat.
- The AI and MCP clients can withdraw their own proposals (2026-10-19, owner's request): asked again after a misunderstanding, the AI took back nothing and the user had to reject the first proposal themselves. A withdrawn proposal leaves Pending changes, and its chat card reads "Withdrawn".
- Added (2026-10-20, owner's request): the chat list is resized by dragging its end edge (200–480 px, at most 40% of the window), remembered on this device, as Browse's editor is.
- Removed (2026-10-20, owner's request): the top bar (breadcrumb, search, New …): search is `⌘K`, New card `⌘N`, everything in the `⌘P` palette; a side panel carries its own toggle.
- Every change of a deck's proposal shows (2026-10-21, logic-quirks audit F06): a drafted summary or note was applied with only a one-line hint and no checkbox. Each topic lists its changes under it, as the review modal shows them, to read and leave out; the count says cards (a reversed note makes two), not notes. Leaving out the deck itself is Discard.
