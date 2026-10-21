# AI

How Keiko's AI assistant works: where model calls run, which providers and models qualify, what the AI can read and change, how answers stream, and how its proposals reach the user. Commands are in [commands/ai.md](../commands/ai.md) and [commands/proposal.md](../commands/proposal.md).

## 1. Principles

- **The user brings the model.** Keiko sells no plan: each user connects their own Anthropic or OpenAI account with an API key. Keiko's server never sees a key, a prompt or an answer.
- **Only when asked.** The AI acts only on a user's action (Explain, a chat message, Build a deck…). Nothing runs in the background, on a timer or on its own initiative.
- **One switch, full access.** AI is one global setting (`settings.ai.enabled`). When it's on, the AI can search and read everything stored in the user's library to help them; turning it on says so plainly ([Context and privacy](#5-context-and-privacy)).
- **It proposes, the user decides.** Changes to the user's data are proposals the user reviews and applies ([Proposals and pending changes](#9-proposals-and-pending-changes)). The AI never applies them itself.

## 2. Where model calls run

On the device, straight to the provider, with the key stored on that device.

- **Keys** are kept in the device's local store, per account (like the rest of a library's device-only data), never synced and never sent to Keiko's server. Each device is connected on its own (`ai.provider.connect`, a long command). Signing out leaves them; deleting the library on the device deletes them.
- **Browsers** call the providers' APIs directly: OpenAI's allows it, and Anthropic's needs the `anthropic-dangerous-direct-browser-access` header. The key is visible to code running in the page, which is why it never leaves the device and the app loads no third-party scripts.
- **What this costs.** AI needs a connection, the one part of Keiko that doesn't work offline: AI commands refuse with a clear message when the provider can't be reached. There's no server-side limit, cache or log: the request log is the device's own ([Usage](#8-usage)).
- **MCP is different:** an MCP client brings its own model and calls Keiko's commands as tools, on the server (`apps/mcp`, [Sessions and devices](server.md#33-sessions-and-devices)); no key is involved there. It reads and proposes as the AI does ([Tools and the agent loop](#4-tools-and-the-agent-loop), [Proposals and pending changes](#9-proposals-and-pending-changes)), through a library of the user's the server holds, and groups its changes into proposals itself.

## 3. Providers and models

First-class: **Anthropic** (Messages API) and **OpenAI**, through its newest **Responses API** only: streaming, reasoning (effort and reasoning summaries), tools, web search and file inputs on every model it offers (GPT-6 Luna included). Never Chat Completions or an "OpenAI-compatible" path: Keiko v0 started there and moving its features to the Responses API afterwards was painful; there's one OpenAI provider, on the Responses API, from the start. A provider or model qualifies only if it offers everything Keiko relies on, now and for any added later:

| Capability | Used for |
|---|---|
| Streaming | Answers appear as they're written; Stop works mid-answer. |
| Tool calls (several per turn) | Reading the library and proposing changes ([Tools and the agent loop](#4-tools-and-the-agent-loop)). |
| Reasoning (a thinking budget or effort level) | Building decks and courses, analysing sessions and weak spots. |
| Web search (the provider's own tool) | Material and facts from outside the library, with sources. |
| Document reading (PDF) and images | Reference material, highlights, pasted pictures. |

- `packages/ai` defines one **provider interface** over both: a request (instructions, messages made of text, image and document parts, tools, reasoning level, web search on or off) and a stream of events back (text, tool calls, search results with their sources, usage, the end and why). Each provider maps it to its own API. Nothing outside `packages/ai` knows which provider runs.
- **Models** come from a curated list per provider, kept in code: only models known to meet the bar, updated as providers release new ones. A model a provider lists but Keiko doesn't know isn't offered.
- The user picks a model per kind of work (Settings 08b, or the composer's model menu): quick explanations during review, Ask AI, and drafting (decks, material), with an effort for each; the AI can't change either. Each provider's default is its cheapest model, for every kind of work.
- Ollama and other local models are out until one meets the bar (web search and document reading especially).

## 4. Tools and the agent loop

The loop runs on the device, in `packages/ai` (on the web, in the worker with the rest of the device, its providers and keys there too: [The web app's device in a worker](storage.md#4-the-web-apps-device-in-a-worker)): it sends the conversation, runs the tool calls the model makes, sends their results back, and repeats until the model answers or a step limit is reached.

- **Never inside a store transaction:** a transaction holds the whole library ([Derived tables](data.md#2-derived-tables)), so a provider call never runs in one. A command that calls a provider does it in its `prepare` step, before the bus opens its transaction; the loop itself runs outside any transaction, each tool call a command of its own.

- **Tools are the command registry.** Every query and command whose `ai` property isn't `never` can be a tool, its parameters from its zod schema (as JSON Schema), its title as the description. The AI uses the same bus as every other interface, with `ctx.actor` set to `ai`.
- **Each task offers its own tools** ([Chats](#7-chats)): Ask AI all of them; Explain, Fix and the generators the reads plus the few commands they propose (a fix rewrites and splits notes; Build a deck creates a deck, topics, summaries, material and notes). A chat offers the same tools on every request, so its cache and its thinking stay valid.
- **Tools are loaded on demand.** Of a task's tools, the few it uses most (3 to 8) are loaded from the start; the others are sent deferred and the model finds them by what it needs with the provider's tool search (Anthropic's), which adds them to the conversation and leaves the cached prefix as it was. Ask AI's first request carries about 600 tokens of tool definitions instead of 12,000. A provider without such a search (OpenAI) gets them all loaded.
- **Quick replies** are a tool of the agent loop itself, not a command: the model ends its answer with up to four short replies, shown as chips that send the one picked. Calling it ends the answer, so no request is spent between the question and the user's reply.
- **Reads run directly:** queries (search, cards, decks, topics, material, review history, stats) answer from the store. The model reads a compact view of what they answer, not the screens' rows: a query may define what the AI reads of its result (`forAi`: a card's ids, deck, state and faces as plain text; a list's first 50 rows and how many more), and nothing else is decided for it: only absent values are left out (`false`, `0`, `null` and empty lists are values), source (a note's fields, a note type's templates and CSS, a summary, a material) comes as written so an edit starts from the real text, and only rendered faces are turned into plain text, each by the query's own view. A result is at most 20,000 characters a call (an MCP client reads up to 100,000: it brings its own model and subscription, [Sessions and devices](server.md#33-sessions-and-devices)); a longer one keeps its largest lists' first rows, then gives its longest texts as an excerpt beside their length (never as a string that could be written back), with a note outside the values on what was left out. On a real library this made a topic list 13 times smaller and a card search 8 times.
- **Changes become proposals:** a **P** command called by the AI is stored as a proposal item (`commands/proposal.md`) instead of running. No command the AI may call applies at once, settings included: the AI can ask for anything a person can do, and the user accepts or rejects it. The one exception acts on no data: the AI withdraws a proposal of its own the user no longer wants (`proposal.withdraw`).
- **Documents** in the library are sent as documents (PDFs) or text when a tool reads them; web search is the provider's own tool, its sources shown with the answer. It's **off by default** and turned on per chat (a Search toggle in the composer, as in other AI chats); work outside a chat (Explain, drafting from a screen) doesn't search.
- **Every tool call is shown** in the conversation, so the user sees what was read.
- **Step limit.** An answer takes at most 25 rounds of tool calls by default; the user sets it between 5 and 100 (Settings › AI assistant, `ai.stepLimit`, which the AI can't change). Each round is a request billed to the user's own account, and a model can loop (searching again and again for something that isn't there); at the limit the answer pauses with what it has and asks **Continue** or **Stop**, so a long job (building a whole deck) goes on only when the user says so.
- **Stop** aborts the provider's stream and the loop (`ai.chat.stop`, through `ctx.signal`): what was written so far stays, marked as stopped; tool calls in flight are dropped; nothing half-proposed is kept.

## 5. Context and privacy

- **Everything stored can be sent:** topics, decks, cards and notes, material and documents, review history, stats, settings. The AI needs all of it to tailor its help, and finds what it needs through its tools rather than through what the user attached.
- **Context chips** point the AI at something ("these 3 cards", "this PDF", "today's session"); they don't limit what it can read.
- **Turning AI on** shows what that means, once, before the switch takes effect: the AI can search and read everything in the library, what's sent goes to the connected provider under the user's own account and that provider's terms, and nothing is sent unless the user asks for something.
- Turning it off stops every AI command at once and hides every AI feature from the interface: Ask AI (its sidebar row and tab, ⌘J, the palette), and the AI's buttons and panels elsewhere (Review, documents, the generators) as they come. Chats are kept and come back when it's on again. Pending changes stay visible ([Proposals and pending changes](#9-proposals-and-pending-changes)): an MCP client can propose changes with AI off.

## 6. Streaming

- Answers stream into the conversation as they're written, tool calls appearing as they happen.
- While an answer streams, **Stop** replaces Send (and Esc stops it): a standard chat composer.
- A dropped connection ends the answer as stopped, with Retry.
- **Reasoning:** when the model thinks before answering, a summary of its thinking streams into a collapsed "Thinking" row above the answer; the user can open it. It isn't sent back to the model later in the chat.
- **Language:** the AI answers in the language the user writes in. Its instructions are in English (models follow them best, and one wording serves every language). Content it writes for a deck that has cards (cards, material) is in the deck's language; when the user writes in another language, the AI asks once which to use before writing any, suggesting the deck's, and keeps to the answer. A new or empty deck takes the material's language, or the user's without material; when the two differ, the AI asks the same way, suggesting the material's.

## 7. Chats

Chats sync, but outside the library: they're conversations, not learning data.

- **Why apart:** a chat is long (answers, tool results, documents read) and only ever grows; nothing else in the library depends on it; two devices never edit the same message; and nothing in it needs undo. In the library, every message would be downloaded by every new device and copied into every earlier version.
- **How:** the server keeps each user's chats in a table of the user's SQLite file on the server ([The server on SQLite](storage.md#3-the-server-on-sqlite): a chat's title, its messages in order, each with an id), behind a small API (list, read, append messages, rename, delete). A device keeps the chats it has opened in its local store, to read them offline, and asks for those changed since its last look when Ask AI opens. A message is written once; renaming takes the last title; deleting removes the chat everywhere.
- **What stays in the log:** what the AI proposed (proposals are library data, applied through the bus), each proposal naming the chat it came from.
- **A chat has a task:** an Ask AI conversation, a card or passage explained, a card being fixed, a deck being built, a topic's material drafted, cards drafted from highlights, cards being edited, or an analysis (a session, the cards failed most, a trend, the topics). The task gives its answers their instructions ([Instructions and card quality](#10-instructions-and-card-quality)), their tools ([Tools and the agent loop](#4-tools-and-the-agent-loop)) and the kind of model (explanations, chats, generation: Settings 08b). Explanations, fixes and drafts from highlights stay out of Ask AI's list until continued there. A deck chat's answers add to the proposal it has pending, so a deck drafted in parts is one proposal.
- **Refused changes:** a device sends its chat changes in order. One the server refuses for what it is (its rules, or a 4xx answer other than signed out, rate-limited or timed out) is dropped, the chat staying as it is on the device, so it doesn't hold back the changes after it; anything else waits for the next try.
- A device's earlier versions ([Earlier versions on each device](server.md#71-earlier-versions-on-each-device)) don't hold chats: restoring one doesn't bring old conversations back, nor remove newer ones. Deleting the account deletes them.

## 8. Usage

- What the APIs report is shown as reported: tokens in, out, read from cache and written to it, per request.
- **An estimate of the cost**, not the bill: neither provider's API says what a request cost, so Keiko prices each request at the providers' list prices, kept with each model in code and dated (`PRICES_AS_OF`), updated by hand when a provider changes them. Each charge at its price: input not read from the cache, cache writes (those kept an hour at theirs), cache reads, output, at a long prompt's higher prices where a model has them. The bill is in the provider's dashboard; Keiko sets no spending limits.
- The **request log** is the device's own: each request's time, feature, chat, model, tokens, estimated cost, duration and outcome, by chat, with the range's totals, its cache hit rate and its cost split by charge. Each request keeps a fingerprint of what it sent (short hashes of the tools, the instructions, the model settings and each message), so the log says why a request couldn't read what the one before it cached: what changed, or that the cache expired.

## 9. Proposals and pending changes

- **Pending changes** are the proposals the AI or MCP made that wait for the user: the one thing the app has to tell them that needs their action. There's no notification list: toasts show at the moment and aren't kept.
- **Where:** a **Pending changes** row in the sidebar, above Settings, with the count of changes waiting, shown only while something waits (desktop); on a phone, the same count on the Ask AI tab and a row at the top of its chat list. Review (a focus mode) shows none: a proposal made while reviewing (Propose a card) waits for after the session.
- **What it opens:** one modal with every pending proposal, newest first, each with where it came from (its chat, which it opens, or an MCP client), when, its items and its own **Reject all** and **Apply**: each applied as one undo step (`proposal.apply`). Proposals sync, so one made on one device waits on the others too.
- **Each proposal shows what it changes**, not the commands it calls (`proposal.impact.get`, 09d): each item worded by its effect ("Reset 44 cards to New"), what it keeps, and the cards it touches as they are now and as they'd be, the old version of a note struck through above the new, a summary or note as it would read; **Include** or **Reject** on each, Edit for a note. A change with no wording of its own shows the command it runs and its params, and a **Commands** toggle lists every command a proposal runs, so applying one is never blind. A proposal that creates a deck shows as the deck (09b: its name and parent, the topics it fills and what they get, its cards), beside the chat or in the review.
- The chat shows a proposal as a compact card ("Proposed changes · 44 cards · Not applied") with Review all changes opening the same view, so a proposal is reviewed the same way wherever it's found.

## 10. Instructions and card quality

What the AI is told, and how what it writes is checked. Much of it comes from Keiko v0's prompts and AI spec, where it held up.

- **One preamble, then the task.** Every request starts with the same English preamble (who Keiko is, what the AI may and may not do, how to write Markdown, KaTeX and cloze, the card rules below), so providers cache it; then the task's own instructions, before the conversation. Each task's instructions carry a version (`deck@1`), recorded in the request log.
- **What a message carries:** what it points at (its context), the notes of the cards it points at when there are 100 or fewer (type, deck, cards, topics, fields), so the model works from them at once, and its attached files with their ids, so a change can refer to one (a PDF made a topic's material). A request a screen makes for the user (Explain, Analyze session, Explain a trend…) is worded in English for the model, so it names the language the user reads Keiko in (the interface language, or the device's when it follows the system), and the model answers in that.
- **Grounded.** Content comes from the user's material and library. Going beyond it is allowed (the user can ask for anything, and web search is there) but said in a few words ("Beyond your material: …"); nothing is invented as if it came from the material.
- **Card rules** (Wozniak's twenty rules, those a card's wording can carry):
  1. One fact per card; the answer 1 to 8 words, never more than 15.
  2. Exactly one acceptable answer: a short cue in front narrows it when needed.
  3. Never ask for a list: one card per member, each with a distinguishing cue; ordered sequences as overlapping cloze deletions.
  4. Cloze for definitions and key sentences; basic for facts, causes and "why"; reversible only for term and meaning pairs (vocabulary), neither side a question.
  5. Answerable without the material open: no "according to the text".
  6. Test the subject, not the example: a card never asks who said a line in a dialogue or what comes next in an example.
  7. Similar cards get contrasting cues, so they don't interfere.
  8. Not what the user already knows well (their review history says), and not a duplicate of a card they have.
- **Checked before it's proposed.** A card the AI proposes (`note.create`, `note.update`) is checked in code first: a cloze that doesn't parse, an answer whose words are all in the question, a near-duplicate of an existing card (by trigram similarity), an answer formatted as a list (list lines), an answer that's too long. A list written as a sentence isn't caught in code (commas can't tell "A, B and C" from one fact like a date or a place): rule 3 rests on the instructions, and on the critic pass below if lists slip through. A failed check refuses the call with the reason, as a tool error, so the model fixes the card within its answer; the user only sees cards that passed. A second model pass that critiques the drafts (v0's critic) is left for later.
- **Large jobs in parts.** A deck is drafted a topic at a time, at most about 15 facts per reply, continuing until the topic is covered; each part's cards are proposed as they're written, into the same proposal.
- **Long chats** keep at least their last 20 messages whole and earlier ones cut to their first sentence, the cut moving 20 messages at a time, so between moves each request begins as the last one did and is read from the cache.
- **Explain** (during review) answers first in at most 150 words (what the card says, why the answer is right, why it matters), then follows the user's questions; it never quizzes them or turns the answer into a card.
- **Building a deck or a course** first finds out, one question at a time and with quick replies when the answer is a choice: the goal, the material, the depth (overview, working knowledge, deep) and how well the user knows the main topics; then proposes. A suggested pace uses v0's arithmetic: about 17 seconds a card shown, and N new cards a day settling at about 4N cards a day.
- **Fixing a card** the user flags (wrong, ambiguous, too long) keeps the same fact, changes only what fixes the problem, and splits it into at most 3 cards.
- **Drafting material** writes a topic's summary when it has none, and notes for what it needs (a formula sheet, a worked example); **drafting from highlights** makes a card or a few per highlight, each linked to it; **editing** changes only what the user asks, a rewritten note keeping its cards' history.
- **Analyses start from a digest.** Analyze session, Ask AI why, Explain a trend and Clean up my tags each send, with their first message, what Keiko computes from the library for them (a session's grades by kind, Again per 20 cards and missed cards; the cards failed most and those like them; a range's figures against the period before; the topic tree with likely duplicates), so the model reasons over real numbers rather than counting reviews itself. A session chip carries its digest in any chat. Charts in a chat are drawn by the app from the data, never by the model: a session's Again per 20 cards, and the retention a trend's digest gave. Each finds at most a few things, with their numbers, then proposes fixes (rewrites, contrast cards, merges, a setting).
- **Drafted with AI:** a summary or note written by applying an AI or MCP proposal is marked so until the user edits it; the bus tells the command it's applying a proposal, so the AI can't set the mark itself.

## 11. Testing

- A fake provider in `packages/ai` plays scripted streams (text, tool calls, search results, errors, a stop) with no network; command tests run the agent loop through the bus against it, as every other command test does.
- Each real provider's mapping is checked against recorded responses, not live calls.

## 12. Open questions

None left for now: the step limit and what notifications keep are tuned with use.
