# Progress

What has been built, at a surface level, and the decisions made along the way. Update it at the end of every task: Status, any new Decisions (with the reason), and Next.

Full plan for the current milestone: steps below; details live in the task that implements each step.

## Status

### Milestone 1 — Shared core (core + bus + sync + Dexie, before the web app)

| Step | What | State |
|---|---|---|
| 0 | Progress & decisions file (this file), referenced from `CLAUDE.md` | done |
| 1 | Scaffold: pnpm workspace, shared config, CI, empty `core` / `commands` / `data` packages | done: lint, typecheck, test and build all pass on empty packages; CI runs the same four. |
| 2 | Core foundations: ids, HLC clock, event envelope + catalog, `Store` interface, projections, in-memory store | done: `SettingChanged` is the first event and `settings` the first table; the in-memory store passes the shared store contract suite. |
| 3 | Command bus: registry, typed command map, middleware, undo/redo, preview; settings + shortcut commands | done: the bus runs all 31 settings commands, `shortcut.*`, `app.undo` / `app.redo`, `command.list` and `settings.get`; `pnpm check:catalog` keeps ids and docs in step. P→proposal, D confirmation and nested runs are built but wait for the first commands that use them. |
| 4 | Decks, cards, topics: commands, projections, Browse query parser, related queries | done: every `card.*`, `deck.*` and `topic.*` command except material, with their queries and `search.results.get`. A property test checks that any sequence of them is fully undone. Scheduling fields (due, learning, mastery) arrive with step 5. |
| 5 | Scheduling & review: FSRS + SM-2, queue builder, `review.*` commands, review and stats queries | done: FSRS (`ts-fsrs`) and SM-2 behind one interface; daily queue with limits, order and burying; full review sessions with undo; every review and stats query plus `topic.weakSpots.get`; search, decks and topics now show scheduling state and mastery. |
| 6 | Material, highlights, AI proposals (accept / reject / apply) | done: topic material (notes, links, documents, images), highlights with "card made" links and reading position; AI/MCP calls through `bus.call`, where P commands become proposals the user includes, edits, applies (one undo step) or discards with `proposal.*`. |
| 7 | Sync: outbox, fake server, rebase engine, conflicts, epochs, `sync.*` commands | done: pending commands recorded from bus runs; in-memory server (fast-forward pushes, epochs); rebase in a scratch store with replay through the bus; every §4 conflict rule, dependency chains, discard, force push and epoch review; incoming-changes summary; a three-device property test shows every device ends with the server's exact state. |
| 8 | Per-deck scheduling configuration: learning / relearning steps, maximum interval and FSRS parameters as deck overrides (deck → parent → global) | planned |
| 9 | Dexie store behind the same `Store` interface, shared contract suite | planned |

Out of milestone 1: `nav.*` / `ui.*`, `packages/ai` and AI generators, import / export / backup, account / device, MCP, mobile, markdown, tokens.

## Decisions

| Date | Decision | Why |
|---|---|---|
| 2026-10-10 | Milestone 1 covers core, bus, sync and the Dexie store before any web UI. | The web app should only be thin adapters over a finished, tested engine. |
| 2026-10-10 | Scheduling wraps `ts-fsrs` behind a `Scheduler` interface in `core`; SM-2 is our own implementation. A card's state is always recomputed from its `ReviewRecorded` events. | Proven FSRS without maintaining it ourselves; SM-2 is exposed in settings; recomputing means scheduler upgrades need no migration. |
| 2026-10-10 | Toolchain: TypeScript strict with project references, Vitest + fast-check, oxlint + prettier, tsdown for package builds, Node 24 / pnpm. | Fast, framework-free, works for browser, Node and React Native targets. |
| 2026-10-10 | The `Store` interface lives in `core`; the sync engine lives in `data` and gets command replay injected. | `commands` never depends on a storage implementation, and there's no `data → commands` cycle. |
| 2026-10-10 | Events carry field-level data; tag changes are add / remove sets. | Sync conflicts are detected per field, and tag edits never conflict (sync.md §4). |
| 2026-10-10 | Web UI components are built on shadcn/ui, themed with our design tokens; the `shadcn` MCP server is configured in `.mcp.json`. | Accessible, owned component source we can restyle to the design system, and the MCP lets Claude find and add components directly. |
| 2026-10-10 | `nav.*` / `ui.*` commands and AI generator commands are deferred. | They need the web app and `packages/ai`; nothing in the core depends on them. |
| 2026-10-10 | Latest majors: TypeScript 7 (native compiler), Vitest 5, pnpm 12. tsdown warns that TS 7's API is experimental when emitting `.d.ts`; accepted. | Start on current versions rather than migrate soon after; builds work despite the warning. |
| 2026-10-10 | Workspace packages export their `src` under a `@keiko/source` condition, and `dist` otherwise. | Typecheck and tests run on source with no prebuild; builds stay available for MCP, server and mobile. |
| 2026-10-10 | Prettier style: no semicolons, single quotes, trailing commas, 100 columns. `docs/` is excluded from prettier. | Matches the code samples in the docs; the hand-written docs and mockups shouldn't be reformatted. |
| 2026-10-10 | Ids are plain `string`s, not branded types. | Params arrive as zod-parsed plain data and events are JSON; branding would mean casts everywhere for little safety. |
| 2026-10-10 | One HLC timestamp per command run, shared by all its events (`meta.hlc`). Ids handed out during a run are recorded, and a replay gets them back in order. | Replaying a pending command during rebase then only needs its stored timestamp and id list to be deterministic. |
| 2026-10-10 | Events have `seq: null` until the server accepts them. | Local and server-accepted events share one envelope; sync fills in `seq`. |
| 2026-10-10 | Transactions write only by appending events; projections are the only code that touches tables. A projection may read and write any table, but only from the event and current rows. | Keeps "every write is an event" enforced by the API, while allowing derived tables (e.g. counts) later. |
| 2026-10-10 | `core` stays on the plain ES library: no DOM or Node types. Web Crypto is reached through `globalThis` with an injectable fallback; stores copy rows with a JSON round-trip. | The same code has to run in browsers, Node and React Native. |
| 2026-10-10 | Vitest resolves workspace packages to source through both `resolve.conditions` and `ssr.resolve.conditions`. | Vite resolves Node-side imports with the SSR conditions; without them, tests silently used stale `dist` builds. |
| 2026-10-10 | The typed `CommandMap` / `QueryMap` is derived from the registry (settings commands from the settings catalog), not written by hand. | It can't drift from the registered commands. |
| 2026-10-10 | L commands write to a second, device-local store with the same interface; S commands to the synced store. | Rebase rebuilds synced state from server events, so local-only state must live outside it to survive. |
| 2026-10-10 | Events that overwrite a value carry `previous`; `undo` gets a fourth argument with the run's own events and usually appends their inverse. | One generic undo for most commands, and the sync summary (Y2) gets "before → after" for free. |
| 2026-10-10 | Until proposals exist (step 6), a P command called by AI/MCP is rejected (`proposalRequired`), never applied. D commands are hidden from AI/MCP like H ones. | AI changes to data must never apply directly; the catalog says D is never exposed to AI. |
| 2026-10-10 | The bus reports every run (params, HLC, ids used, events, status) to `onRun` listeners: the logging feed now and the sync outbox in step 7. | One record has everything a deterministic replay needs. |
| 2026-10-10 | Setting defaults where the docs are silent: AI features off, bury related on, max interval 36 500 days, models unset, reminders off (09:00 / 20:00). | Need a value; easy to change in the settings catalog. |
| 2026-10-10 | Shortcut format is `Mod+Shift+Z` (modifiers Mod, Ctrl, Alt, Shift in that order; Mod = ⌘ / Ctrl), normalized on save. Conflicts are checked across all commands for now. | Comparable strings; per-screen scopes (Space on Home vs Review) come with step 5. |
| 2026-10-10 | Sibling cards (reverse, cloze) share a `noteId`; each card row keeps the content, and `card.update` edits every sibling and adds/removes cards when the type or cloze numbers change. | No new projection table, so `data.md` is unchanged; tags and deck stay per card as the catalog says. |
| 2026-10-10 | Deleting appends an event carrying a snapshot; undo appends a `…Restored` event. Projections keep tombstones (`deleted: true`), dropping card content. | Undo never rewrites history, and sync can propagate deletes. |
| 2026-10-10 | Card tags are stored sorted. | Tags are a set; sorting makes the state independent of the order of tag changes (and of undo). |
| 2026-10-10 | Each command run records the device's time zone next to its HLC timestamp; study-day maths (`dayStart`, bury) uses it. | Day boundaries depend on the time zone, and replays must compute the same ones. |
| 2026-10-10 | Refusals that depend only on params are schema rules (`invalidParams`); refusals that depend on state are `failed`. | Callers can tell a malformed call from one that doesn't fit the current data. |
| 2026-10-10 | Undo is tested by one property test over every content command (random sequences, then undo all) instead of one undo test per command. | Stronger than ~25 near-identical tests, and in line with the "one property test" rule in CLAUDE.md. |
| 2026-10-10 | A card's schedule is computed when read (replaying its reviews), not stored in a table. | Changing scheduler or retention recomputes everything with no migration. Fine at current sizes; cache per card if it gets slow. |
| 2026-10-10 | FSRS runs without fuzz. `ts-fsrs` adds helpers to `Date.prototype` when loaded; accepted. | The same reviews must always give the same schedule (sync replays, tests). |
| 2026-10-10 | Review sessions (queue, revealed answer) live in the device-local store; grades are synced `ReviewRecorded` events, and session summaries and history are computed from them. | A session belongs to one device, but its results must be visible everywhere. |
| 2026-10-10 | Added query `review.current.get` (H): the session's current card, revealed flag and progress. | Picking the next card is study logic; the interface shouldn't reimplement it. |
| 2026-10-10 | Shortcuts have a scope (`global`, `home`, `review`, `browse`, `cardEditor`, `cardForm`); bindings only clash within a scope or with a global one. | Space starts a review on Home and reveals the answer in Review. |
| 2026-10-10 | Grade keys 1–4 aren't bound in the registry: a shortcut can't carry params. The interface maps them to `review.grade`. | Revisit with the web app (e.g. shortcuts with fixed params). |
| 2026-10-10 | Per-deck scheduling configuration (steps, maximum interval, FSRS parameters) is part of milestone 1, as step 8, after sync. | Required before the milestone closes; after sync, its conflict handling is tested with the full set of deck settings. |
| 2026-10-10 | Daily limits apply to each deck's own cards (parents don't cap their subdecks yet). Learn-ahead is 20 minutes. | Simplest rule that matches the screens; Anki-style parent caps can come later. |
| 2026-10-10 | Mastery = mean probability of recall now (new cards count 0). | One measure for topics, decks and stats, matching the 70 / 50 colour bands. |
| 2026-10-10 | The AI and MCP only call regular commands, through `bus.call(actor, id, params)`. A P command's run records the proposal (`ProposalCreated` / `ProposalItemAdded`) under its own command id and actor instead of applying the change. `bus.execute` keeps its typed results and refuses P calls from AI/MCP. Supersedes the step 3 stopgap that rejected them. | No AI-specific write commands; the run record replays like any other during sync. |
| 2026-10-10 | Proposal review commands are `proposal.*` (`proposal.item.accept`, `.reject`, `.update`, `proposal.apply`, `proposal.discard`; queries `proposal.get`, `proposal.list`), renamed from `ai.proposal.*`. Not gated by `settings.ai.enabled`. | They're the user's actions on changes from the AI or MCP, not AI features. |
| 2026-10-10 | `proposal.apply` is all or nothing. Previews are stored when proposed and cleared when an item is edited (interfaces re-render with `bus.preview`). | A half-applied proposal is hard to reason about; a command can't dry-run another inside its own transaction. |
| 2026-10-10 | Blob storage and PDF text extraction are services behind interfaces (`blobs.has`, `documents.pages`). Commands only reference blobs; text is extracted when `topic.material.get` reads it. | Commands stay deterministic for replay; tests use in-memory fakes. |
| 2026-10-10 | `card.create` takes an optional `source: { highlightId }` that links the new cards to the highlight ("card made"). Topic merge moves the material of merged topics; topic delete removes material and highlights with it. `doc.card.create` waits for the web app with the other interface commands. | The topic page shows these links, and material must never be left on a deleted topic. |
| 2026-10-10 | The store has an atomic `reset(events)`. After a sync, local synced state is the server's events plus the replayed pending ones; the rebase is computed in a scratch in-memory store and swapped in. | One code path for rebase, discard and force push; a failed rebase leaves local state untouched. |
| 2026-10-10 | The sync engine lives in `data`; the bus replays pending commands (`bus.replay`) with their original run id, HLC, time zone and ids. Commands marked `replay: 'events'` (grades, review interactions, reading position) and undo runs re-append their events. | Deterministic replay of intents; facts stay facts. |
| 2026-10-10 | Conflicts are detected from events per entity and field (sync.md §4). "Mine" on a remote deletion restores everything the change touched, unless its parent is gone; a change that still fails after a decision is asked again as `invalid`. Undo history is cleared after a rebase. | Every conflict can always be settled; undo never refers to rewritten history. |
| 2026-10-10 | Sync settles conflicts one at a time and continues when all are decided; no separate "apply" command. Typed confirmations are the words `discard` and `overwrite`. | Matches the commands in the catalog. |
| 2026-10-10 | Not built yet: snapshots (rebuilds replay the full server log), backups beyond an in-memory copy, the 30-day divergence and old-app-version rules, removed devices, and the automatic triggers (they belong to the app shell). | Each needs persistence or the app shell; noted for step 9 and the web milestone. |

## Open questions

- **Replay of fact commands (sync.md §3).** §3 says every pending command is re-executed during a rebase. Grades, review interactions, reading position and undo runs are instead replayed by re-appending their original events: re-running a grade would depend on the device's session state at that moment, and they're facts that never conflict (§4). Should `sync.md` say so?

## Later (not scheduled)

- **FSRS parameter optimization** from a deck's own reviews (a long-running command with progress). Step 8 makes the parameters configurable per deck; optimizing them needs an optimizer library and a UI for the results.

## Next

Step 8 — Per-deck scheduling configuration.
