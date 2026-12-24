# Card Previews Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent learns what is wrong with its cards from the call that makes them, and sees them drawn before the user accepts anything.

**Architecture:** Problems are found on the rows a dry run leaves, inside its transaction, and join the call's answer. `card_preview` reads a few cards in the same way and returns signed links to `/preview`, a page of the web app that opens no library and draws them with the review screen's components from one public route's data.

**Tech Stack:** TypeScript, zod, Vitest, Hono, React, unified/rehype.

**Spec:** `docs/superpowers/specs/2026-12-24-mcp-card-previews-design.md` (first of its two pull requests: everything but "Images in templates")

## Global Constraints

- Problems never refuse a call. 5 note ids a problem, 5,000 cards read at most, the answer saying how many were when that cuts.
- At most 6 cards a preview, 2 a page, 390 pixels wide, links good for 15 minutes, built from `APP_URL`.
- What a card draws is compared as sanitised HTML, never as text.
- The token travels after `#` and in a body, never in a request's address. Its purpose is `cardPreview`. It names notes and templates, not card ids.
- The benchmark (1,000 notes, 3,000 cards) proposes in under a second, problems included.
- No comments in code; interface strings in all ten languages; tests through the bus and the MCP client, with fakes.

## Review Focus

- A map whose back only highlights a region: not a back that adds nothing.
- An item the user edited or left out, and a template added in the same proposal: the preview draws the state applying would give.
- A link opened after the proposal was applied, rejected or corrected.
- A token made for uploads or sign-up sent to the preview route, and a preview token sent to theirs.
- A type with 20,000 cards in the library whose CSS alone changes: the call still answers quickly.

### Task 1: Problems in the write tools' answers

**Files:** create `packages/commands/src/content/problems.ts`; modify `packages/markdown/src/index.ts`, `define.ts`, `bus.ts`, `proposal/{dryRun,batch}.ts`, `content/{notes,noteTypes,batch}.ts`; test `packages/commands/test/cardProblems.test.ts`

**Interfaces:**
- `removedFrom(html: string): string[]` in `@keiko/markdown`: `<tag>`, `attribute` and `id` names sanitising takes out or renames, sorted.
- `cardProblems(read: ReadTables, changes: readonly { table; id; before; after }[]): Promise<CardProblem[]>`, `CardProblem = { problem: string; noteType: string; template: string; cards?: number; noteIds?: string[] }`.
- A command says `looks: true` when its answer carries them; `made.problems` is there only when some are found.

- [ ] Tests, each seen failing: every problem of the spec found; a highlighted map, a conditional field, a cloze and the built-in types without any; a note type made with no cards yet; a batch grouping by template; nothing for a card the call didn't touch.
- [ ] Implement, run the suite, commit "Tell agents what is wrong with their cards".

### Task 2: Reading a preview

**Files:** create `packages/commands/src/content/preview.ts`, `apps/mcp/src/preview.ts`; modify `dryRun.ts`, `bus.ts`, `apps/mcp/src/endpoint.ts`, `apps/server/src/mcp/routes.ts`, `server.ts`; tests `packages/commands/test/cardPreview.test.ts`, `apps/mcp/test/preview.test.ts`, `apps/server/test/mcp.test.ts`

**Interfaces:**
- Query `card.preview.get({ proposalId?, deckId?, noteIds?, picked?: { noteId, template }[] })` (`ai: 'never'`): `{ cards: { noteId, template, noteType, face: FaceSource, files: Record<string, string> }[], problems, read, closed?: 'discarded' | 'withdrawn' }`.
- `ctx.inProposal(proposal, read: (tables: ReadTables, drafts) => Promise<R>): Promise<R>`: after the included items, before the rollback.
- `createMcpEndpoint({ previews?: { url, issue, check, callerOf, downloads(userId, hashes), take(userId) } })`; `endpoint.preview(request)` for `POST /mcp/preview`.
- `card_preview` answers `cards`, `pages: string[]`, `picture: string` (the command), `problems`.

- [ ] Tests: each line of the spec's Testing section about links; the choice of cards; a proposed deck's id refused naming `proposalId`; the rate limit taken.
- [ ] Implement, run both suites, commit "Give agents a link to see their cards".

### Task 3: The page

**Files:** create `apps/web/src/pages/preview/`; move `CardSides` to `features/cards`; modify `boot.ts`, `App.tsx`, `packages/i18n`, the web app's served headers

**Interfaces:** `CardSides` takes `phone: boolean` and `scope: string`; `PreviewPage` reads the token from `location.hash`; `body[data-ready]` once fonts and images are in.

- [ ] Build; check by eye, both themes, with a map, a cloze, a missing image and an expired link; take a picture with the command the tool gives.
- [ ] Commit "Show an agent's cards on a page".

### Task 4: What agents and people read

**Files:** `noteTypes.ts` descriptions, `endpoint.ts` instructions, `docs/commands`, changesets

- [ ] A test renders each example of the template reference and finds no problem in it.
- [ ] Benchmark, full checks, commit "Say what templates can use".
