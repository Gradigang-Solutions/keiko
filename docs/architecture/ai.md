# AI

How Keiko's AI assistant works: where model calls run, which providers and models qualify, what the AI can read and change, how answers stream, and how its proposals reach the user. Commands are in [commands/ai.md](../commands/ai.md) and [commands/proposal.md](../commands/proposal.md); screens in [09 Ask AI](../screens/09-ask-ai.md) and [08 Settings](../screens/08-settings.md) §4–5.

## 1. Principles

- **The user brings the model.** Keiko sells no plan: each user connects their own Anthropic or OpenAI account with an API key. Keiko's server never sees a key, a prompt or an answer.
- **Only when asked.** The AI acts only on a user's action (Explain, a chat message, Build a deck…). Nothing runs in the background, on a timer or on its own initiative.
- **One switch, full access.** AI is one global setting (`settings.ai.enabled`). When it's on, the AI can search and read everything stored in the user's library to help them; turning it on says so plainly (§5).
- **It proposes, the user decides.** Changes to the user's data are proposals the user reviews and applies (§8). The AI never applies them itself.

## 2. Where model calls run

On the device, straight to the provider, with the key stored on that device.

- **Keys** are kept in the device's local store, per account (like the rest of a library's device-only data), never synced and never sent to Keiko's server. Each device is connected on its own (`ai.provider.connect`, flag **L**). Signing out leaves them; deleting the library on the device deletes them.
- **Browsers** call the providers' APIs directly: OpenAI's allows it, and Anthropic's needs the `anthropic-dangerous-direct-browser-access` header. The key is visible to code running in the page, which is why it never leaves the device and the app loads no third-party scripts.
- **What this costs.** AI needs a connection, the one part of Keiko that doesn't work offline: AI commands refuse with a clear message when the provider can't be reached. There's no server-side limit, cache or log: the request log is the device's own (§7).
- **MCP is different:** an MCP client brings its own model and calls Keiko's commands as tools (`apps/mcp`); no key is involved there.

## 3. Providers and models

First-class: **Anthropic** (Messages API) and **OpenAI** (Responses API). A provider or model qualifies only if it offers everything Keiko relies on, now and for any added later:

| Capability | Used for |
|---|---|
| Streaming | Answers appear as they're written; Stop works mid-answer. |
| Tool calls (several per turn) | Reading the library and proposing changes (§4). |
| Reasoning (a thinking budget or effort level) | Building decks and courses, analysing sessions and weak spots. |
| Web search (the provider's own tool) | Material and facts from outside the library, with sources. |
| Document reading (PDF) and images | Reference material, highlights, pasted pictures. |

- `packages/ai` defines one **provider interface** over both: a request (instructions, messages made of text, image and document parts, tools, reasoning level, web search on or off) and a stream of events back (text, tool calls, search results with their sources, usage, the end and why). Each provider maps it to its own API. Nothing outside `packages/ai` knows which provider runs.
- **Models** come from a curated list per provider, kept in code: only models known to meet the bar, updated as providers release new ones. A model a provider lists but Keiko doesn't know isn't offered.
- The user picks a model per kind of work (Settings 08b): quick explanations during review, Ask AI, and drafting (decks, material). Defaults are the provider's current fast model for explanations and its strongest for the others.
- Ollama and other local models are out until one meets the bar (web search and document reading especially).

## 4. Tools and the agent loop

The loop runs on the device, in `packages/ai`: it sends the conversation, runs the tool calls the model makes, sends their results back, and repeats until the model answers or a step limit is reached.

- **Tools are the command registry.** Every query and command not flagged **H** is offered as a tool, its parameters from its zod schema (as JSON Schema), its title and catalog notes as the description. The AI uses the same bus as every other interface, with `ctx.actor` set to `ai`.
- **Reads run directly:** queries (search, cards, decks, topics, material, review history, stats) answer from the store.
- **Changes become proposals:** a **P** command called by the AI is stored as a proposal item (`commands/proposal.md`) instead of running. The few commands the AI may run directly (none that changes the user's learning content) are listed in the catalog.
- **Documents** in the library are sent as documents (PDFs) or text when a tool reads them; web search is the provider's own tool, its sources shown with the answer.
- **Every tool call is shown** in the conversation (09 §5), so the user sees what was read.
- **Stop** aborts the provider's stream and the loop (`ai.chat.stop`, through `ctx.signal`): what was written so far stays, marked as stopped; tool calls in flight are dropped; nothing half-proposed is kept.

## 5. Context and privacy

- **Everything stored can be sent:** topics, decks, cards and notes, material and documents, review history, stats, settings. The AI needs all of it to tailor its help, and finds what it needs through its tools rather than through what the user attached.
- **Context chips** (09 §7) point the AI at something ("these 3 cards", "this PDF", "today's session"); they don't limit what it can read.
- **Turning AI on** shows what that means, once, before the switch takes effect: the AI can search and read everything in the library, what's sent goes to the connected provider under the user's own account and that provider's terms, and nothing is sent unless the user asks for something.
- Turning it off stops every AI command at once; chats and proposals stay, read-only, and come back when it's on again.

## 6. Streaming

- Answers stream into the conversation as they're written, tool calls appearing as they happen.
- While an answer streams, **Stop** replaces Send (and Esc stops it): a standard chat composer.
- A dropped connection ends the answer as stopped, with Retry.

## 7. Usage

- Neither provider's API says what a request cost, so Keiko shows **no prices, estimates or spending limits**. What the APIs do report is shown as reported: tokens in, out and from cache, per request.
- The **request log** (08c) is the device's own: time, feature, provider, model, tokens, duration and outcome of each request. The user sees costs in their provider's dashboard.

## 8. Proposals and notifications

- **Notifications** are one place, in the app shell, for what needs the user's attention or tells them something finished: AI proposals, and what today shows as passing toasts that matter later (a sync that brought changes or found conflicts, an import or export finished, a backup made or restored).
- **Proposals** land there as soon as the AI makes them, with their chat; pending ones stay until applied or discarded. They're synced like proposals already are, so a proposal made on one device waits on the others too. Other notifications are the device's own.
- **Reviewing** opens a modal built from the proposal views of the Ask AI mockups (09 §6: 09a, 09b, M12b, M12c), not a new design: each item with its kind (SPLIT, REWRITE, NEW, RETAG), the old version struck through above the new one, a new card as the new version only, and **Accept** or **Reject** on each (the mockups' checkbox and Reject); **Accept all** / **Reject all** at the foot (their Apply N changes / Reject all). A whole deck uses the deck proposal view (09b: deck, parent, topics, cards). Applying runs the accepted items as one undo step (`proposal.apply`), as today.
- The chat shows a proposal as a compact card ("Proposed changes · 6 cards · Review") opening the same modal, so a proposal is reviewed the same way wherever it's found.

## 9. Testing

- A fake provider in `packages/ai` plays scripted streams (text, tool calls, search results, errors, a stop) with no network; command tests run the agent loop through the bus against it, as every other command test does.
- Each real provider's mapping is checked against recorded responses, not live calls.

## 10. What this changes elsewhere

These docs say otherwise and follow this one once it's agreed:

- **Settings 08b–08c and M11:** no spending limit (`settings.ai.spendingLimit.set` goes), no amounts ("$3.40 this month", costs in the request log); no Ollama / "On this device" provider; the master switch shows §5's notice.
- **commands/ai.md:** the request log records tokens, not cost; tools and proposals as in §4.
- **09 Ask AI:** context chips focus rather than gate ("the only way to add cards…" goes); proposals are reviewed in the notifications modal, the chat showing a card; Stop replaces Send while streaming.
- **Home's insight** (`home.insight.get`): proactive, so it becomes something the user asks for, or goes.
- **A notifications inventory and mockups** for the bell and the list before they're built; the review modal reuses the 09 proposal views and needs only its frame.

## 11. Open questions

1. Notifications: where the bell sits (top bar, sidebar), and which of today's toasts move into it.
2. The step limit of the agent loop, and whether reaching it asks to continue.
3. Whether chats sync (the catalog has them **S**, so their messages, tool results included, are stored on Keiko's server like any other library data).
4. Reasoning shown or hidden: providers stream a summary of the model's thinking; show it collapsed, or not at all.
5. The AI's language: the interface language, the user's own setting (08 §11, decided, not yet added), or the language of the user's message.
