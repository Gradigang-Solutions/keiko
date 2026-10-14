# CLAUDE.md

Keiko is an offline-first spaced repetition app (Anki-like core) with a course layer built on tags and an AI assistant. Read `docs/README.md` first, then `docs/progress.md` (what's done, decisions made, what's next); screen specs are in `docs/screens/`, the command catalog in `docs/commands/`, architecture in `docs/architecture/`.

## Repository

pnpm monorepo.

Work on a branch per task; changes reach `main` through a pull request (`gh pr create`). Never push to `main` directly or force-push it.

```
apps/
  server/         the server (Hono on Postgres, Garage): sync API, accounts (Better Auth), devices, files, backups
  web/            web app (current focus)
  mcp/            later: MCP server exposing commands and queries as tools
  mobile/         later: React Native (Expo)
packages/
  core/           domain model, events, projections, FSRS scheduling — no framework code
  commands/       command + query registry and the bus — no framework code
  data/           storage-neutral: the in-memory store, the sync engine and a fake sync server
  store-postgres/ the server's Store on Postgres (one user per store), passing the storage contract
  store-dexie/    the device store on IndexedDB (Dexie) for the web app, passing the storage contract
  store-sqlite/   later (mobile milestone): SQLite backend for Store / DeviceStore
  anki/           Anki package reader (.apkg, .colpkg, every generation) — no framework code; Node adapter in `anki/node`
  ai/             providers, prompts, tool definitions generated from the registry
  markdown/       Markdown + KaTeX + HTML rendering and sanitising
  i18n/           interface languages: message catalogs (FormatJS), language resolution, direction
  tokens/         design tokens for CSS and React Native
  ui-web/         React components for web
  config/         shared tsconfig, oxlint, prettier
```

Commands (Node ≥ 24, pnpm 12; use `pnpm run <script>`, pnpm 12 has no `-s`):

- `pnpm install` — install the workspace.
- `pnpm test` — Vitest, run once (`pnpm test:watch` to watch). Tests live in `packages/*/test/` or next to source as `*.test.ts`.
- `pnpm test:server` — the tests that need the local stack (`docker compose up`): Postgres and Garage. CI runs both.
- `pnpm typecheck` — `tsc -b` over the project references.
- `pnpm lint` — oxlint + prettier check; `pnpm format` to fix formatting.
- `pnpm build` — tsdown builds each package to `dist/`.
- `pnpm check:catalog` — fails if a registered command or query id is missing from `docs/commands/`.
- `pnpm --filter @keiko/web dev` — the web app on `http://localhost:5173`, with `/api` sent to a local server on port 3000 (`docker compose --profile server up`). In development, `keiko` in the browser's console is the running device (`keiko.bus.execute(…)`).

Packages import each other's TypeScript source in dev and tests through the `@keiko/source` export condition (`customConditions` in tsconfig, `resolve.conditions` in Vitest), so no build is needed before typechecking or testing.

`core` and `commands` must stay framework-free: they run in the browser, in Node (MCP, server) and in React Native. Share tokens and logic between web and mobile, not UI components.

## Architecture: command bus

All app behavior goes through commands. The command bus is the engine of the app; every interface (UI, keyboard shortcuts, command palette, API, MCP, AI agent) is a thin adapter that calls it.

Rules:

- Every action that changes state (settings, cards, notes, etc.) is a command registered in the command registry. Never change state directly from a component, hook, route handler, or keybinding.
- A command is defined in `packages/commands/src/<namespace>/` with:
  - `id`: `<namespace>.<object>.<verb>` — camelCase segments, **verb last**, singular namespace (e.g. `card.create`, `card.tags.update`, `settings.appearance.fontSize.set`). Local UI state uses `ui.*`, navigation uses `nav.*`. Ids are a public API; don't rename them without asking me.
  - `title`: human-readable, used by the palette and menus.
  - `schema`: a zod schema for params. Required for every command that takes params.
  - `flags`: see `docs/commands/README.md` (S synced, L local, U undo, D destructive, P proposal when called by AI/MCP, H hidden from AI/MCP, A async).
  - `execute(params, ctx)`: the business logic. Uses `ctx` for the store and services, never imports UI code.
  - `undo` and `isEnabled` only when they make sense.
- Params and return values must be plain serializable data (no functions, class instances, or DOM objects).
- A command takes everything it acts on as params (a grade names its card and session) and may only check facts about those entities: no hidden session, selection or screen state. Screen-flow rules ("reveal before grading") belong to the interface. `app.undo` / `app.redo` are the only commands that rely on device history.
- Commands are idempotent: repeating a call changes nothing (deleting something already deleted, creating a topic that exists, setting a value already set). Create commands accept an optional caller-chosen UUID and return the existing item when it's repeated.
- Commands must be deterministic: no `Date.now()`, `Math.random()` or id generation inside `execute`. Use `ctx.clock` and `ctx.ids`, asking for each id by a key that says what it's for (`ctx.ids.next('note')`, `` `card:${ord}` ``), unique within the run. Commands are replayed during sync rebase, and a replay hands back ids by key.
- All writes go through the `ctx.store` transaction so they become events. A command that calls another uses `ctx.execute`.
- Long-running commands report progress via `ctx.progress` and honour `ctx.signal`.
- Interfaces only call `bus.execute(id, params)`. They contain no business logic.
- Reads go through the store, never through commands. Components subscribe to the store to re-render. Adapters that can't subscribe (AI, MCP) use read-only **queries** registered alongside commands (same shape, read verbs: `get`, `list`, `search`, `count`).
- Cross-cutting concerns (validation, availability, actor permissions, confirmation, undo history, sync lock, logging) belong in bus middleware, not in individual commands. `ctx.actor` says who is calling.
- When adding a command, register it in `packages/commands/src/registry.ts` (the typed command map is derived from it, so calls are checked at compile time), and add it to `docs/commands/`.

## Data & sync

- Event-sourced backend with CQRS (`docs/architecture/data.md`): events are the source of truth; commands are metadata on events; projections are the current state, updated in the same transaction as the event insert.
- Offline-first sync by rebase, never merge (`docs/architecture/sync.md`): pull remote events, replay pending local commands on top with their original inputs, push fast-forward only.
- During the blocking phase of a sync (rebase and conflict resolution), the sync lock middleware rejects every data-changing command and `review.start`. Don't bypass it.
- Changes the AI or MCP makes to user data are proposals the user accepts. Never apply them directly.

## Testing

The command bus is the surface we test. Keep the test suite small and stable; tests should survive refactors.

What to write:

- Command tests: execute commands through the real bus with an in-memory store (`createTestApp()`, backed by the in-memory implementation in `packages/data`), then assert on resulting state. This is the main test layer.
- One test per new command for the happy path, plus one for invalid params only if the schema has non-trivial rules. Add an undo test if the command defines `undo`.
- Queries are tested the same way, through the bus.
- Use fakes (in-memory implementations) for external services. Do not use mocks or assert on call counts or internal function calls.
- Sync merge/rebase correctness may use property-based tests (any order of concurrent histories must reach the same state).
- End-to-end tests only for the few critical flows listed in `tests/e2e/`. Do not add new ones unless I ask.

What not to do:

- Don't test UI components, handlers, or helpers in isolation; test through the bus.
- Don't test framework behavior, types the compiler already checks, or trivial code.
- Don't write multiple tests that check the same behavior with slightly different inputs. Use one property-based test instead if it really matters.
- Don't add snapshot tests.
- Don't modify or delete existing tests to make them pass; fix the code, or tell me if you think the test is wrong.

Before adding more than 3 tests in one task, stop and tell me which ones you plan to write and why.

## UI

- Web UI components are built on **shadcn/ui** (in `packages/ui-web`), themed with our design tokens so they match `docs/design/design-system.md`. The `shadcn` MCP server is configured in `.mcp.json`: use it to look up, search and add components instead of writing them from scratch. Add components from `apps/web` (`pnpm dlx shadcn@latest add <name>`): they land in `packages/ui-web`. Components import `cn` from shadcn's `cn` package.
- Follow `docs/design/design-system.md` and the screen inventories. Mockups in `docs/design/mockups/` are the visual reference; inventories win when they disagree.
- Every shortcut is bound to a command id. Visible shortcut hints use the shared kbd component.
- The review card never moves: side panels overlay, never reflow.
- Card fields are Markdown source (KaTeX, HTML) rendered by `packages/markdown`.
- Every interface string comes from `packages/i18n` (`useT`), in all launch languages, never written in a component; English is complete, others fall back per message (`docs/architecture/i18n.md`).
- The layout mirrors right to left: use start/end classes (`ms-`, `pe-`, `start-`, `text-start`), never left/right ones (`pnpm lint` checks); show the user's own content with `dir="auto"`.

## Web app layout

`apps/web/src` has five folders, each importing only from the ones before it:

- `lib/`: code over the device with no UI (`useDevice`, `useRead`, `useT`, formatting, views, files, auth).
- `theme/`: the theme, appearance and fonts.
- `components/`: app components shared by several features (deck tile, deck select, drop zone, card face…); shadcn's primitives stay in `packages/ui-web`.
- `features/<name>/`: one folder per screen or flow (home, review, topics, settings, sync, editor…), flat. Another folder reaches a feature only through its `index.ts`, which exports what really belongs to it; a piece two features need goes to `components/` or `lib/`.
- `app/`: startup and wiring (boot, device, router, surfaces); it may use any feature's index.

Imports across folders use the `@/` alias (`@/lib/read`, `@/features/decks`), within a folder relative ones. `pnpm lint` checks these rules (`no-restricted-imports` in `packages/config/oxlint.json`). Plain logic that mobile would need the same goes to a package (`core`, `markdown`), not `lib/`.

## Docs

- `docs/progress.md` tracks what has been built and why. Read it at the start of a task. At the end of a task, update its Status, add any decisions made (with the reason) and set Next, in the same change. Keep it surface-level: no file lists or code detail.
- `docs/commands/` lists each command's id, title, flags, keys and screens, never its param or return shapes, and has no code examples: the zod schemas in `packages/commands` are the only contract. Design params from what the intent needs (self-contained and replayable), not from mockups or prose.
- When behaviour of a screen changes, update its inventory in `docs/screens/` (including the Decisions log) in the same change.
- Ask before changing anything in `docs/architecture/`.
