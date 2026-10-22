# Structure audit (2026-10-21)

A read of the apps and packages for structural problems, duplicated logic and hand-rolled code a library would do better. Each item says what's wrong, where, and what to do. Line numbers are as of commit `af613087` and will drift; search for the names given.

## Structure

### S12. Exports nothing else uses

About 85 exports in `commands` and `core` are used only in their own file (for example `csvValue`, `csvRow`, `deleteNote`, `valuesById`, `requireMaterial`, `parseTemplate`, `isEmptyField`, `SM2_DEFAULTS`, `sessionCards`, several schemas in `schemas/content.ts`, row types in `tables.ts`), and `ui-web`'s `badge.tsx` and `separator.tsx` are unused. Add **knip** to `pnpm lint` and clear what it reports.

## Optional

- Comlink for messaging between the page and the worker (`app/host.ts`, `app/device.ts`, `lib/remote.ts`), only when that code is next changed. It needs a transfer handler for `CommandError` and the abort path; keep the change batching and the de-duplication of identical queries.

## Looked at and kept as they are

- **AI providers** (`packages/ai`): they rely on provider betas (thinking binding, tool search, 1-hour cache) and send the provider's own blocks back unchanged, which SDKs hide; SDKs also add weight in the worker and on React Native.
- **Anki reader**: `zip.ts` reads by position from a byte source, so large media never sits in memory, and handles zip64; `protobuf.ts` decodes about three messages, where a library would need Anki's `.proto` files and code generation; zstd already uses `fzstd`.
- **Search parser, Anki template engine, HLC, ids, time and time zones, paging**: small, stable and specific; no library does Anki's filters and cloze, or `derivedId`'s format.
- **`useQueries` vs TanStack Query**: re-reading when a table it read changes is the point, and that fits in a small hook.
- **Keyboard handling**: layout-aware and bound to command ids, which libraries don't do.
- **Command metadata** in `define.ts` (impact, effects, palette, freeze, reschedules): used throughout.
- **Heatmap, forms, `packages/markdown`, `tokens/src/themes/monkeytype.ts`** (data run through `themeFromPalette`), **rate limiting, the live channel, tokens, the test sync server** (it reuses the real sync service).
