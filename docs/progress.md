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
| 3 | Command bus: registry, typed command map, middleware, undo/redo, preview; settings + shortcut commands | planned |
| 4 | Decks, cards, topics: commands, projections, Browse query parser, related queries | planned |
| 5 | Scheduling & review: FSRS + SM-2, queue builder, `review.*` commands, review and stats queries | planned |
| 6 | Material, highlights, AI proposals (accept / reject / apply) | planned |
| 7 | Sync: outbox, fake server, rebase engine, conflicts, epochs, `sync.*` commands | planned |
| 8 | Dexie store behind the same `Store` interface, shared contract suite | planned |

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

## Open questions

- **Notes vs cards:** `basicReverse` and cloze create several cards from one source, but the catalog has no note entity. Proposed: a `noteId` shared by sibling cards, with `card.update` editing the shared fields. Touches `docs/architecture/data.md`, so it needs approval first.

## Next

Step 3 — Command bus.
