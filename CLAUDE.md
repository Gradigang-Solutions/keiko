# CLAUDE.md

Keiko is an offline-first spaced repetition app (Anki-like core) with a course layer built on tags and an AI assistant. Read `docs/README.md` first; the command catalog is in `docs/commands/`, architecture in `docs/architecture/`.

## Repository

pnpm monorepo.

Work on a branch per task; changes reach `main` through a pull request (`gh pr create`). Never push to `main` directly or force-push it.

```
apps/
  server/         the server (Hono; a SQLite file per user, Postgres for accounts and devices, Garage): sync API, accounts (Better Auth), devices, files, chats, the MCP endpoint
  web/            web app (current focus)
  android/        the Android app: the web app's build in a Capacitor shell, with its native side in Java
  mcp/            the MCP server: queries and commands as tools on a library per user, mounted by the server at `/mcp`
packages/
  core/           domain model, tables and row shapes, derived data, FSRS scheduling - no framework code
  commands/       command + query registry and the bus, and the AI tools, chats and views built on them - no framework code
  data/           storage-neutral: the sync engine, the sync server's rules, and a test sync server
  store-sqlite/   the store on SQLite (Store / DeviceStore) over a synchronous driver: node:sqlite and opfs-sahpool in the web app's worker
  anki/           Anki package reader (.apkg, .colpkg, every generation) - no framework code; Node adapter in `anki/node`
  ai/             AI providers, the agent loop, prompts
  markdown/       Markdown + KaTeX + HTML rendering and sanitising
  i18n/           interface languages: message catalogs (FormatJS), language resolution, direction
  tokens/         the colour themes, as CSS variables
  ui-web/         React components for web
  config/         shared tsconfig, oxlint, prettier
release/          @keiko/app: the app's version and user-facing changelog, tagged v<version>
```

Commands (Node ≥ 24, pnpm 12; use `pnpm run <script>`, pnpm 12 has no `-s`):

- `pnpm install` - install the workspace.
- `pnpm test` - Vitest, run once (`pnpm test:watch` to watch). Tests live in `packages/*/test/` or next to source as `*.test.ts`.
- `pnpm test:server` - the tests that need the local stack (`docker compose up`): Postgres and Garage. CI runs both.
- `pnpm typecheck` - `tsc -b` over the project references.
- `pnpm lint` - oxlint + prettier check + knip (unused exports, files and dependencies); `pnpm format` to fix formatting.
- `pnpm build` - tsdown builds each package to `dist/`.
- `nix build .#server .#web` - the packages the server runs (`flake.nix`), which CI builds too. The flake pins the hash of the pnpm dependencies: a change to `pnpm-lock.yaml` needs the new one, which `nix build --rebuild .#server.pnpmDeps` prints as `got:` (without `--rebuild`, a download with the old hash already in the store passes).
- `pnpm run doctor` - React Doctor's scan of the React code (`pnpm doctor` is pnpm's own command). It's advice: follow a finding only when the code gets better for it, otherwise ignore that line with the reason (`// react-doctor-disable-next-line <rule> -- <reason>`).
- `pnpm check:catalog` - fails if a registered command or query id is missing from `docs/commands/`.
- `pnpm --filter @keiko/web dev` - the web app on `http://localhost:5173`, with `/api` sent to a local server on port 3000 (`docker compose --profile server up`). In development, `keiko` in the browser's console is the running device (`keiko.bus.execute(…)`).

Packages import each other's TypeScript source in dev and tests through the `@keiko/source` export condition (`customConditions` in tsconfig, `resolve.conditions` in Vitest), so no build is needed before typechecking or testing.

`core` and `commands` must stay framework-free: they run in the browser (the web app's worker) and in Node (MCP, server).

## Releases

Versions and changelogs come from changesets (`docs/releases.md`): every package has its own, and `@keiko/app` (`release/`) is the app users run, tagged `v<version>` and deployed by that tag.

- Every pull request that changes a package carries a changeset; CI fails one without. Write them with `pnpm exec changeset add -m "<note>" --<bump> <packages>`, never the prompt.
- A change users notice: one changeset for `@keiko/app` saying what they notice, starting with its kind (`feature:` is a minor; `enhancement:`, `fix:` and `security:` are patches, unless they change stored data or make older versions update), plus one for the packages it touches with the technical note. Internal work: `pnpm exec changeset add --empty`.
- Before opening a pull request, check whether the last released app and server still work with it, and set `compatibility` in `release/package.json` to `>=next` for the side that doesn't (`docs/releases.md`). Check it whenever the diff touches a synced row or its values, the sync API, or a command the AI or MCP can propose: a proposal stores its command's id and params, and an app that doesn't know one can't apply it. Say in the pull request what you found.
- Changing stored data (layout, row shapes, Postgres tables) can't be undone: say so in the app's note, add the last release's frozen copy, ship an RC first.
- Changesets wait on `main` until I run the Release workflow, which commits the versions to the branch and tags them. Never merge a pull request, run the Release workflow or move tags yourself: releasing is my call.

## Architecture: command bus

All app behavior goes through commands. The command bus is the engine of the app; every interface (UI, keyboard shortcuts, command palette, API, MCP, AI agent) is a thin adapter that calls it.

Rules:

- Every action that changes state (settings, cards, notes, etc.) is a command registered in the command registry. Never change state directly from a component, hook, route handler, or keybinding.
- A command is defined in `packages/commands/src/<namespace>/` with:
  - `id`: `<namespace>.<object>.<verb>` - camelCase segments, **verb last**, singular namespace (e.g. `card.create`, `card.tags.update`, `settings.appearance.fontSize.set`). Navigation uses `nav.*`. `ui.*` is for an interface action with a shortcut, a palette entry or a caller outside its screen (another feature); state only its own screen changes stays in that screen (component state, or `saveView` when it is remembered). Ids are a public API; don't rename them without asking me.
  - `title`: human-readable, used by the palette and menus.
  - `schema`: a zod schema for params. Required for every command that takes params.
  - its properties (`docs/commands/README.md`): `writes` (runs in a store transaction), `ai` (`'run'`, `'propose'` or `'never'`: how AI and MCP may call it), and when they apply `undo: false` (a writing run is undoable by default), `confirm` (needs the user's confirmation), `long` (progress and cancel).
  - `execute(params, ctx)`: the business logic. Uses `ctx` for the store and services, never imports UI code.
  - `isEnabled` only when it makes sense.
- Params and return values must be plain serializable data (no functions, class instances, or DOM objects).
- A command takes everything it acts on as params (a grade names its card and session) and may only check facts about those entities: no hidden session, selection or screen state. Screen-flow rules ("reveal before grading") belong to the interface. `app.undo` / `app.redo` are the only commands that rely on device history.
- Commands are idempotent: repeating a call changes nothing (deleting something already deleted, creating a topic that exists, setting a value already set). The one exception is `deck.purge`, which removes a deck with everything in it for good, to free the space. Create commands accept an optional caller-chosen UUID and return the existing item when it's repeated.
- No `Date.now()`, `Math.random()` or id generation inside `execute`: use `ctx.clock` and `ctx.ids`, so previews and tests are predictable and every row a run writes carries the run's HLC.
- All writes go through the `ctx.store` transaction (`put`, `patch`, `delete`). A command writes only the rows it means to change: a written row syncs whole and wins over older versions of it. A command that calls another uses `ctx.execute`.
- Long-running commands report progress via `ctx.progress` and honour `ctx.signal`.
- Interfaces only call the bus: `bus.execute(id, params)` for commands, queries for reads. They contain no business logic.
- Reads never go through commands: they are read-only **queries** registered alongside commands (same shape, read verbs: `get`, `list`, `search`, `count`). Screens read them with `useQuery`, which re-runs a query when the tables it read change; the AI and MCP call the same queries.
- Cross-cutting concerns (validation, availability, actor permissions, confirmation, undo history, logging) belong in bus middleware, not in individual commands. `ctx.actor` says who is calling.
- When adding a command, define it without `export` and add it to its module's `commands` list (`queries` for a query): `packages/commands/src/registry.ts` builds the registry and the typed command map from those lists, so calls are checked at compile time, and lint flags a definition left out. A new module's lists go into `registry.ts`. Add the command to `docs/commands/`.

## Data & sync

- Rows are the source of truth (`docs/architecture/data.md`), one SQLite database per library. Each table is synced (the user's data, each row with the HLC of its last write), device (never leaves the device) or derived (schedules, counts, stats: computed from the synced rows in the same transaction, never synced).
- Derived data is a function of the current rows, never of the order they were written or arrived in, nor of history that's gone.
- Offline-first sync the Anki way (`docs/architecture/sync.md`): pull the rows changed since the last sync, keep the newest version of each (by HLC, removals included), push this device's changed rows. No replay, no conflicts, no lock. When the account's library was replaced, the user picks Upload or Download.
- Changes the AI or MCP makes to user data are proposals the user accepts. Never apply them directly.

## Testing

The command bus is the surface we test. Keep the test suite small and stable; tests should survive refactors.

What to write:

- Command tests: execute commands through the real bus (`createTestApp()`, on `store-sqlite` over in-memory `node:sqlite`, the store every platform runs), then assert on resulting state. This is the main test layer.
- One test per new command for the happy path, plus one for invalid params only if the schema has non-trivial rules. Add an undo test if the command defines `undo`.
- Queries are tested the same way, through the bus.
- Use fakes (in-memory implementations) for external services. Do not use mocks or assert on call counts or internal function calls.
- Sync correctness may use property-based tests (any order of concurrent histories must reach the same state).
- There are no end-to-end tests. Do not add any unless I ask.

What not to do:

- Don't test UI components, handlers, or helpers in isolation; test through the bus.
- Don't test framework behavior, types the compiler already checks, or trivial code.
- Don't write multiple tests that check the same behavior with slightly different inputs. Use one property-based test instead if it really matters.
- Don't add snapshot tests.
- Don't modify or delete existing tests to make them pass; fix the code, or tell me if you think the test is wrong.

Before adding more than 3 tests in one task, stop and tell me which ones you plan to write and why.

## UI

- Web UI components are built on **shadcn/ui** (in `packages/ui-web`), themed with our design tokens so they match `docs/design/design-system.md`. The `shadcn` MCP server is configured in `.mcp.json`: use it to look up, search and add components instead of writing them from scratch. Add components from `apps/web` (`pnpm dlx shadcn@latest add <name>`): they land in `packages/ui-web`. Components import `cn` from `@keiko/ui-web/lib/utils`, which knows Keiko's token names (lint rejects the `cn` package itself).
- Follow `docs/design/design-system.md`. Sizes come from its tokens, named in `packages/ui-web/src/styles/globals.css`: text takes a type role (`text-meta`, `text-ui`, `text-body`…), never a px size (`pnpm lint` checks); a value that repeats becomes a token, and off-grid spacing uses Tailwind's quarter steps (`gap-4.5`).
- Repeated markup is a structural component in `apps/web/src/shared/ui/` (`Page`, `Panel`, `Section`, `ListRow`, `IconButton`, `Metric`…): use it before writing a panel, a row, a title or an empty line by hand. Each option is a fixed class list, at most three per prop; `className` is only for placement.
- Every shortcut is bound to a command id. Visible shortcut hints use the shared kbd component.
- The review card never moves: side panels overlay, never reflow.
- Card fields are Markdown source (KaTeX, HTML) rendered by `packages/markdown`.
- Every interface string comes from `packages/i18n` (`useT`), in all launch languages, never written in a component; English is complete, others fall back per message (`docs/architecture/i18n.md`).
- A screen runs a command with `useRun()` (`shared/hooks/device/useRun.ts`), which tells the user when it fails; a chained or awaited call reports with `reportFailure`. Never only log a failed action.
- The layout mirrors right to left: use start/end classes (`ms-`, `pe-`, `start-`, `text-start`), never left/right ones (`pnpm lint` checks); show the user's own content with `dir="auto"`.

## Web app layout

`apps/web/src` has four folders, each importing only from the ones before it: `shared/` → `features/` → `pages/` → `app/`; `theme/` (the theme, appearance and fonts) and `worker/` sit beside them.

- `shared/`: what several pages or features use; `node scripts/check-direction.ts` fails a file there that fewer than two areas use (features, page folders, `app/`, `theme/`, the worker), counting through other `shared/` files. `ui/` draws (structural components and shared pieces, grouped by area: `page/`, `panel/`, `rows/`, `dialogs/`…; shadcn's primitives stay in `packages/ui-web`), `hooks/` reads and keeps React state (`useQuery`, `useT`, `usePhone`, `useDevice`, `useRun`…), `lib/` holds plain code (sync, account, views, the device's types). `hooks/` never imports `ui/`; `lib/` imports neither.
- Domain code goes in its feature. It sits in `shared/` only when the worker or `shared/` itself needs it (account sign-in, which sync uses), or when its feature can't hold it without an import loop (`TopicChip`: `material` shows it and `topics` imports `material`).
- `features/<domain>/`: what several pages (or the app) use from one domain, by the data it shows and acts on: `review`, `decks`, `topics`, `material`, `cards`, `noteTypes`, `stats`, `ai`, `account`, `sync`, `importExport`, `onboarding`, `search`, `palette`.
- `pages/<page>/`: one folder per route, with its `<Name>Page.tsx` and the pieces only that page uses; App also renders `signIn`, `connect`, `appSignIn` and `onboarding` outside the router.
- `app/`: startup and wiring (startup, running, router, notices, device) and the app shell (`app/shell/`).
- `worker/`: the device's worker, which runs the database, files and sync off the page. It imports only packages and `shared/lib`, never React, and only `app/` starts it.

Each of `shared/`, a feature and a page folder splits by kind: `components/` (`ui/` in shared) for what draws, `hooks/` for hooks used by several files, `lib/` for plain functions and types, which never imports React (a store with its hook goes to `hooks/`). The kind folders are used even for a single file; inside a kind, files go by area once it passes about 8.

Pages:

- The page file only arranges: it reads route params and search (`useParams`, `useSearch({ strict: false })`), picks the phone or wide arrangement with `usePhone`, and places its folder's pieces, feature pieces and structural components. It never calls `useQuery`, `useRun`, `useDevice` or the bus, and may keep arrangement state with `useState`. Lint lets it import only its own folder, `shared/ui`, feature indexes, `usePhone` and `useT`.
- A page may read, through its own hooks, what decides its arrangement: the route's entity and whether it exists (`useTopic`, `useMaterialItem`, `useReviewSession`), or whether there's anything to show (`useLibraryEmpty`). It passes that entity down, so it is read once, "not found" is shown once and every piece shows the same version.
- Everything else, the page's `components/` and `hooks/` read themselves and run their own commands, like a feature's. Pieces placed apart that share screen state outside the store get a provider (`BrowseProvider`, `NoteTypeDraft`, `StatsFilterProvider`).
- A page folder never imports another page's; a piece two pages need goes to a feature or `shared/`. Nothing below `app/` imports a page.

Features:

- A component draws; its data reading and derived figures go in a hook. A piece reads its own data and runs its commands with `useRun`, so whoever places it passes no data in.
- State that follows a prop or a query is derived from it. When it can't be, the component is mounted again (a `key`, or a form that exists only while its dialog is open); comparing with the previous value while rendering is for when neither fits. An effect never resets state.
- `index.ts` at the feature's root exports what pages and other features use; nothing else in it is reached from outside. Features import each other only through `@/features/<name>`, in one direction, with no cycles.
- Inside a feature or a page folder imports are relative; `node scripts/check-direction.ts` fails one that leaves it.

Files and folders:

- A page file is 80 lines at most. Any other file aims for 60–150 lines, 200 at most; `pnpm lint` fails a longer one unless its first line says `size-ok: <reason>`.
- One exported component per file, named like the file. A hook or a small part (under about 30 lines) with one user sits in that user's file, below it; a pure helper under about 20 lines with one user too. A hook gets its own file in `hooks/` when two or more files use it, when a page calls it, or when it is over about 60 lines.
- A file with one user lives next to that user: a piece only one page uses lives in that page's folder. An area folder holds at least 3 files, and no folder holds only one subfolder.
- Folder names are camelCase (`noteTypes`, `importExport`). Components are `PascalCase.tsx`, hooks `useX.ts`, plain modules camelCase `.ts`; a hook or module that returns JSX is `.tsx`.

Imports across folders use the `@/` alias (`@/shared/hooks/read/useQuery`, `@/features/decks`), within a folder relative ones. `pnpm lint` checks these rules (`no-restricted-imports` in `packages/config/oxlint.json`). Plain logic the server or MCP also needs goes to a package (`core`, `commands`, `markdown`), not `shared/`.

## Docs

- `docs/commands/` lists each command's id, title, properties and keys, never its param or return shapes, and has no code examples: the zod schemas in `packages/commands` are the only contract. Design params from what the intent needs (self-contained), not from prose.
- Ask before changing anything in `docs/architecture/`.
