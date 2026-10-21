# Structure audit (2026-10-21)

A read of the apps and packages for structural problems, duplicated logic and hand-rolled code a library would do better. Each item says what's wrong, where, and what to do. Line numbers are as of commit `af613087` and will drift; search for the names given.

## Decisions taken

- **S1 is approved**: `ui.*` commands are kept only where they earn it, and CLAUDE.md's rule "Local UI state uses `ui.*`" changes with it.
- **AI conversations stay on the device** (S10): Keiko's server stores no chat, and existing chats are dropped.

## Bugs

### B1. Korean messages print their placeholders

`packages/i18n/src/messages/ko.ts` lines 360, 393, 431 and 463 put single quotes around a placeholder (`"'{deck}'을(를) 삭제할까요?"`). In ICU message syntax a single quote before `{` starts a literal, so users see `{deck}`, `{preset}` or `{filter}` instead of the name. Use other quotation marks (`‘{deck}’` or `「{deck}」`) or none.

### B2. Nothing checks the catalogs against English

`Catalog` is `Partial` (`packages/i18n/src/index.ts`), so a missing message silently falls back to English. 45 keys exist only in `en.ts` (for example `confirm.discardTitle`, `browse.queryPlaceholder`). Add a small helper that runs with the tests (`packages/i18n/test/catalogs.test.ts`, picked up by `pnpm test`, which is what CI runs) and fails, naming the language and keys, when a catalog:

- misses a key `en` has, or has one `en` doesn't;
- has a message whose argument names differ from English's, which catches B1. Parse with `@formatjs/icu-messageformat-parser`: it's already in the lockfile through `@formatjs/intl`, but add it to `@keiko/i18n`'s devDependencies, since pnpm only lets a package import what it declares.

Optionally, it also lists keys no source file uses (for example `ask.effortLevel`).

In the same change, translate the 45 missing keys and fix B1, so the check passes from the start.

### B3. Failed actions are only logged to the console

133 call sites in `apps/web/src` end with `.catch(console.error)`: when the command fails, the user sees nothing. About 8 features also wrap `bus.execute` in a `run` of their own (`Browse.tsx`, `Search.tsx`, `NoteTypeEditor.tsx`, `fresh.tsx`…), some with `bus.execute as (...)` casts. Add one hook in `lib/` that executes a command and reports a failure the way `reportFailure` does, and use it everywhere.

### B4. Home reads each deck's queue separately and sorts decks itself

`apps/web/src/features/home/Home.tsx` (`useToday`, around line 90) asks `review.queue.get` once per deck, and sorts decks by due, studied and maturity in the component (around line 387). Move both into one query (or an option of `deck.list`), so the screen makes one read and the AI and MCP get the same figures.

### B5. Saved views aren't kept per library

`viewsFor` in `apps/web/src/lib/views.ts` is never called, so saved views (sort, columns, editor width) are shared by every library and account on the device. Key them by library and account, as the function intends: device storage is always scoped to the account.

### B6. HTML to text decodes few entities, in two places

`stripHtml` in `packages/core/src/domain/templates.ts` decodes 6 entities; `plainText` in `packages/core/src/domain/text.ts` decodes a short table plus numeric ones. Anki imports are full of named entities (`&eacute;`, `&hellip;`…) that both miss. Make one function and decode with `decodeHTML` from `entities` (already installed through rehype-parse; small, framework-free).

## Structure

### S1. `ui.*` commands that only change their own screen

`packages/commands/src/ui/actions.ts` defines about 54 `ui.*` actions. About 35 have no shortcut, no palette entry and no caller outside their screen (`ui.browse.filter.remove`, `ui.browse.editor.resize`, `ui.doc.zoom.set`, `ui.stats.range.set`, `ui.sidePanel.resize`…); `ui.browse.query.set` is never executed. Each costs a definition, a member of the hand-written `UiAction` union (`define.ts`), a title in 10 catalogs, a catalog entry in `docs/commands/app.md`, a handler and a call.

- Keep `ui.*` for actions with a key, a palette entry, or a caller outside the screen (AI, MCP, another feature). Turn the rest into plain component state or `saveView`.
- For those that stay, have `uiAction` build `{ type: id without "ui.", ...params }` itself (only `browse.columns.set` does more: it removes duplicate columns) and derive `UiAction` from the schemas instead of writing the union by hand.
- Update CLAUDE.md's rule on `ui.*`, `docs/commands/app.md` and the catalogs in the same change.

### S2. The registry lists every command by hand

`packages/commands/src/registry.ts` imports each command and query by name and lists them again. Have each module export its `commands` and `queries` (`as const`) and build the registry from those lists, keeping the typed `CommandMap`. A command defined but never registered then can't happen.

### S3. `bus.ts` and `define.ts` hold several jobs each

- `createBus` (`packages/commands/src/bus.ts`, from about line 374) is one closure holding the undo history (`keepHistory`, `restore`, `stepOf`, `history`, with `loadUndoHistory` and `holds` above it), proposals (`propose`, `dryRunProposal`) and `runCommand`. Move the undo history to its own file and the proposal dry run to `proposal/`, over a small internal API.
- `define.ts` mixes command and query definition types, about 200 lines of service interfaces (Sync, Account, Anki, Export, LibraryFiles…) and screen types (`Route`, `UiAction`, the browse, topic and stats enums, `statsRangeDays`). Split it into definitions, services and `ui/` types. `CommandInfo` repeats part of `CommandDefinition` and can be a `Pick` of it.

### S4. Oversized components and query files

- `Palette()` in `apps/web/src/features/palette/Palette.tsx` is one function of about 600 lines: move its state and keys into a hook or reducer.
- `DocumentViewer()` (`features/material/DocumentViewer.tsx`) is about 470 lines in one function.
- `features/browse/Browse.tsx` (989 lines): split into the table, the phone list, the docked editor and the filters.
- `TopicPage.tsx` is already split into small components; only `PhoneTopic` should move to its own file.
- `packages/commands/src/content/queries.ts` (1,173 lines) holds the card, deck, topic and search-results queries and the AI shapes, and has the deepest nesting in the package. Split it by subject; its `load()` builds a full study view and material counts for every query, even `topic.get`, so have each query read only what it needs.
- `packages/core/src/derive/schedules.ts`: `reschedule` and `deriveSchedules` handle schedules, counts and the global, deck and topic review buckets together. Move the bucket tallying into the existing `derive/buckets.ts`.

### S5. UI pieces built several times

- **Phone bottom sheets** are hand-built 7 times with different heights and safe-area handling: `ai/PhoneSheet.tsx`, `components/ModalFrame.tsx`, `import/ImportDialog.tsx`, `material/DocumentViewer.tsx`, `topics/TopicPage.tsx`, `ai/Explain.tsx`, `review/MaterialPanel.tsx`. Add shadcn's Drawer (vaul) and use it for all of them.
- **Confirmation dialogs** are hand-built with `AlertDialog` in 13 files (9 uses in `settings/ImportExport.tsx`), and 27 calls pass `confirmed: true`. Make one confirm component (title, body, action, destructive) and use it.
- **Drag-to-resize** exists twice, near-identical: `components/SidePanel.tsx` and the editor handle in `browse/Browse.tsx`. Neither separator responds to the keyboard. Make one hook with arrow-key support. (react-resizable-panels doesn't fit: side panels overlay, they don't reflow.)

### S6. Logic in the web app that belongs in commands or queries

- `features/settings/NoteTypeEditor.tsx` (around line 178) works out which cards a template change affects: the effect query beside it should return that.
- `features/stats/Stats.tsx` computes totals and the average that leaves out days before the first study (around lines 454 and 512): move them into `stats.time.get` and the forecast query.
- `features/ai/Messages.tsx` (`runsOf`, `toolsOf`, `repliesOf`) parses stored chats; mobile will need the same, so they belong in `packages/commands/src/ai`.
- Setting value labels are defined twice, in `useValueLabel` (`Palette.tsx`) and the option lists in `settings/Preferences.tsx`, and already disagree (languages named by `Intl.DisplayNames` in one, `ownName` in the other). Make one table of setting options in `lib/` for both.

### S7. Duplicated helpers

- Text similarity three ways: trigram Jaccard (`content/checks.ts`), letter-pair Dice and Levenshtein (`ai/digests.ts`). Pick one measure per purpose, in one place.
- Mastery computed twice: `masteryOf` (`stats/queries.ts`) and `masteryFrom` with `topicFigures` (`content/queries.ts`).
- `groupBy` written twice (`import/commands.ts`, `ai/digests.ts`).
- The topic-subtree test written inline several times in `content/queries.ts` instead of `isWithinTopic`.
- The AI's card and note context line built twice (`cardWhere` in `ai/digests.ts`, and `ai/details.ts`), and field clipping twice (`noteTexts`, `cardDetails`).
- `addDay` and `daysBetween` in `apps/web/src/features/stats/charts.tsx` repeat `core/domain/time.ts`.
- `useCardPages` and `allCardIds` in `features/browse/cards.ts` repeat the paging loop of `usePages` (`lib/read.ts`); `useAiQuery` in `settings/Ai.tsx` is a third data hook beside `useQueries` and `useAsync`.
- Colour maths twice: `packages/tokens/src/palette.ts` (mix, luminance, contrast) and `packages/markdown/src/colors.ts`, whose parser can't read `hsl()` or most named colours (so imported Anki styles in those formats aren't themed). Use `colord` (with its a11y and mix plugins) for both.

### S8. The sync wire format is typed twice

The zod schemas are in `apps/server/src/sync/routes.ts`; the matching interfaces are hand-written in `packages/data/src/sync/types.ts`, bridged with `as unknown as` casts. Move the schemas into `packages/data` and derive the types from them.

### S9. Two pools of open per-user SQLite files

`packages/store-sqlite/node/server.ts` and `apps/mcp/src/libraries.ts` each keep a map of open files with trimming, busy counts, a set of files being deleted and a path function, and differ in their eviction rules and file-name encoding (`%xxxx` hex vs `encodeURIComponent`). Extract one keyed pool (open, close, keep open, delete) and use it in both. Keep each side's existing file names: renaming files on disk needs a migration.

### S10. Chats sync through a protocol of their own

Chats have a second sync next to the row sync: `packages/data/src/chats/*`, `apps/server/src/chats/routes.ts`, `packages/store-sqlite/src/chats.ts` and the chat storage in `node/server.ts`. It brings sync machinery to a problem that needs none (a queue of changes on the device, a time stamp per field, a change feed read with a cursor, deletions kept and listed, refused changes dropped from the queue), and it breaks what `docs/architecture/ai.md` promises: "Keiko's server never sees a key, a prompt or an answer". **Decided: chats stay on the device.** The keys and the request log already do; the AI's requests already go from the device to the provider.

- **Where a chat lives:** in the library it was made in, on that device, signed in, signed out or without an account. It isn't on the user's other devices. Removing the library from the device removes its chats.
- **Keiko's server stores no conversation:** no chat routes, no chat tables in the user's file, nothing about chats in the clean-up of stored files. The files a message refers to stay on the device, kept while a chat refers to them, as today.
- **What syncs is what the AI proposes:** proposals are library data, as MCP's are. A proposal names the chat it came from; on a device without that chat, it says it came from a chat on another device, with nothing to open.
- **Existing chats are dropped**, on the server and on devices, with no migration: only the owner has used Ask AI so far (agreed 2026-10-21, an exception to keeping released data). The old chat tables are removed, not read. Files stored on the server only for chats go with the next clean-up, once nothing refers to them.
- **What goes:** the device's chat sync (queue, cursor, merging, refused changes), the server's chat routes and storage, and `ai.chat.sync` (Refresh chats), with its entry in `docs/commands/ai.md`. The chat commands keep their ids.
- **Tests:** the chat sync's go with it (`apps/server/test/chats.test.ts`, and in `packages/commands/test/chats.test.ts` the cases on syncing between devices and on refused changes); the chat commands' stay.
- **Before S3, S9 and S13:** it removes code they would otherwise rework (the chat service in `define.ts`, the chat storage in the server's pool, chat files in the clean-up).
- Update `docs/architecture/ai.md` (Chats, and Usage if it mentions the server), `server.md` (the chat routes, the user's file, garbage collection) and `storage.md` where they describe the chat store.

### S11. Test generators written three times

`packages/commands/test/undo.test.ts`, `idempotency.test.ts` and `sync/convergence.ts` each build their own fast-check generator of command calls over the same seeded library, with their own fixed ids; `sync/suite.ts` (`through`, `DROPPED`) and `convergence.ts` (`flakyNetwork`, `LOST`) each fake a dropped connection. Share one generator and one network fake. Check whether `scheduling.test.ts` ("any arrival order") and `schedules.test.ts` ("projection = replay") test what the convergence suite already covers. Per CLAUDE.md, don't weaken or delete a test to make this fit: say so instead.

### S12. Exports nothing else uses

About 85 exports in `commands` and `core` are used only in their own file (for example `csvValue`, `csvRow`, `deleteNote`, `valuesById`, `requireMaterial`, `parseTemplate`, `isEmptyField`, `SM2_DEFAULTS`, `sessionCards`, several schemas in `schemas/content.ts`, row types in `tables.ts`), and `ui-web`'s `badge.tsx` and `separator.tsx` are unused. Add **knip** to `pnpm lint` and clear what it reports.

### S13. Server plumbing

- **MCP sign-in check**: `apps/server/src/mcp/routes.ts` parses the bearer token, verifies it, checks its scope and writes the `WWW-Authenticate` challenge by hand. `@better-auth/mcp`, already a dependency, provides this (`createMcpProtectedRequestHandler` / `requireMcpAuth`, with required scopes and the RFC 9728 challenge). Keep only the consent lookup. The same file queries Better Auth's own tables (`oauthConsent`, `oauthClient`, `oauthRefreshToken`, `oauthAccessToken`) with raw SQL: use the plugin's API where it lists and revokes consents.
- **Hand-typed `Auth` interface** in `apps/server/src/auth/auth.ts` copies Better Auth's internal shapes and drifts on upgrades. Try the inferred type again on the current TypeScript and Better Auth, and delete the interface if it works.
- **Live-sync stream**: the SSE route in `apps/server/src/sync/routes.ts` builds its `ReadableStream`, pings, abort and close guards by hand. Use Hono's `streamSSE` (`hono/streaming`), keeping the `x-accel-buffering` header and making sure shutdown still ends open streams.
- **S3 file store** (`apps/server/src/files/files.ts`): list-then-delete is written twice with its own paging, the not-found check twice, and batches of 8 in parallel twice. Use the SDK's `paginateListObjectsV2` with one delete helper and one not-found helper.
- **Server environment** (`apps/server/src/main.ts`): read it through one zod schema instead of the `required`, `bytes` and `provider` helpers, and share one "run every N ms, never overlapping" helper between the snapshot and file clean-up timers.

## Optional

- `@noble/hashes` (synchronous, audited, pure JS, runs on React Native) instead of the hand-written SHA-256 in `packages/core/src/hash.ts`, with `TextEncoder` for UTF-8. `derivedId`'s byte layout must stay exactly as it is: released ids depend on it.
- `eventsource-parser` instead of the hand-written SSE parsing in `packages/ai/src/sse.ts`.
- Comlink for messaging between the page and the worker (`app/host.ts`, `app/device.ts`, `lib/remote.ts`), only when that code is next changed. It needs a transfer handler for `CommandError` and the abort path; keep the change batching and the de-duplication of identical queries.

## Looked at and kept as they are

- **AI providers** (`packages/ai`): they rely on provider betas (thinking binding, tool search, 1-hour cache) and send the provider's own blocks back unchanged, which SDKs hide; SDKs also add weight in the worker and on React Native.
- **Anki reader**: `zip.ts` reads by position from a byte source, so large media never sits in memory, and handles zip64; `protobuf.ts` decodes about three messages, where a library would need Anki's `.proto` files and code generation; zstd already uses `fzstd`.
- **Search parser, Anki template engine, HLC, ids, time and time zones, paging**: small, stable and specific; no library does Anki's filters and cloze, or `derivedId`'s format.
- **`useQueries` vs TanStack Query**: re-reading when a table it read changes is the point, and that fits in a small hook.
- **Keyboard handling**: layout-aware and bound to command ids, which libraries don't do.
- **Command metadata** in `define.ts` (impact, effects, palette, freeze, reschedules): used throughout; only the file it lives in should change (S3).
- **Heatmap, forms, `packages/markdown`, `tokens/src/themes/monkeytype.ts`** (data run through `themeFromPalette`), **rate limiting, the live channel, tokens, the test sync server** (it reuses the real sync service).
