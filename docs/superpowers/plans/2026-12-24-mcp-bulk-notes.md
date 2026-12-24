# Bulk Notes Implementation Plan (first of two)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent proposes and corrects hundreds of notes in one call, and the user reviews them by deck.

**Architecture:** A command can `expand` into calls of other commands. The bus drafts them in one transaction, one pass, collecting every problem, and stores one ordinary item per call. The store reports changes step by step, so drafting and reading a proposal cost one pass. `proposal.impact.get` groups notes by deck and the review screens draw a section for each.

**Tech Stack:** TypeScript, zod, Vitest, SQLite (`store-sqlite`), React.

**Spec:** `docs/superpowers/specs/2026-12-24-mcp-bulk-notes-design.md`. Images, `files`, addresses, the upload link, file retention and undo of media are the second plan.

## Global Constraints

- No comments in code. Tests go through the bus or the MCP client; no mocks, snapshots or UI tests; existing tests aren't edited to pass.
- `core` and `commands` stay framework-free. No `Date.now()` or `Math.random()` in `execute`.
- Interface strings come from `packages/i18n`, in every launch language. Start/end classes only. Files are 200 lines at most.
- MCP instructions stay under 3,800 characters.
- No change to stored row shapes. `docs/architecture/` isn't edited: what it would need goes in the pull request.
- Problems are listed up to 50; note ids in a tool's answer up to 50 notes; a section shows 50 notes first; sections appear with a new deck or more than 10 notes.
- Commit subjects at most 50 characters, bodies wrapped at 72.

## Review Focus

- A batch that uses a deck and note type created earlier in the same proposal: ids redirect as for single calls (Task 2).
- A batch into a proposal the user closed meanwhile: refused, nothing written (Task 2).
- `deck.create` that returned an existing deck of that name: its notes show under the existing deck (Task 4).
- Putting a left-out deck back brings back its notes, and leaves out nothing else (Task 3).
- A proposal from an older app, with no `makes`: still reads and groups (Task 4).

---

### Task 1: One pass to draft and read a proposal

**Files:** Modify `packages/core/src/store.ts`, `packages/store-sqlite/src/store.ts`, `packages/commands/src/proposal/dryRun.ts`. Test `packages/commands/test/proposal.test.ts`.

**Interfaces:** Produces `Transaction.step(): RowChange[]`: what changed since the last `step()` (or the start), each row's `before` as it was then, rows back to that value left out. `CommandStore` omits it, as it does `changes`.

- [ ] **Step 1: Failing test** `reading a proposal costs one pass over its items`: propose a deck and 1,500 `note.create` items by writing the row through one proposal, read `proposal.get`, and compare its time with a preview applying the same items; assert reading takes less than 4 times as long. Beside it, `an item shows only what it changes itself`: two items edit the same note, and the second's preview has the first's text as `before`.
- [ ] **Step 2:** Run `pnpm vitest run packages/commands/test/proposal.test.ts`. Expected: the time test FAILS; the second passes and pins today's behaviour.
- [ ] **Step 3:** Implement `step()` with a map of rows touched since the last step, filled where `changes` is. Use it in `draftCall` and `draftProposal`; delete `changedSince`.
- [ ] **Step 4:** Run the file, then `pnpm test`. Expected: PASS.
- [ ] **Step 5:** Commit `Read a proposal in one pass`.

### Task 2: note.batch.write

**Files:** Create `packages/commands/src/content/batch.ts`, `packages/commands/src/proposal/batch.ts`, `packages/commands/test/batch.test.ts`. Modify `define.ts`, `bus.ts`, `registry.ts`, `proposal/commands.ts`, `proposal/dryRun.ts`, `ai/tools.ts`, `docs/commands/note.md`.

**Interfaces:**
- Command `note.batch.write`, title `Write notes`, `ai: 'propose'`, `writes: true`. Params: `{ notes: { fields, noteId?, deckId?, noteTypeId?, tags? }[] (min 1), deckId?, noteTypeId?, tags? }`.
- `CommandDefinition.expand?(params, ctx): Promise<{ calls: { at: number; commandId: string; params: JsonValue }[]; problems: { at: number; message: string }[]; unchanged: number }>`, and `forAi?(result)` as queries have.
- Result: `{ noteIds: string[]; added: number; changed: number; unchanged: number; cards: number; cardsRemoved: number }`, `noteIds` in the order given.
- `writeProposal` takes `items: { commandId, params, preview, makes }[]` and returns `itemIds`; `CallOutcome` keeps `itemId` (the first) and adds `itemIds`.
- Run by the user, `execute` runs the same calls with `ctx.execute`: one undo step.

- [ ] **Step 1: Failing tests** in `batch.test.ts`:
  - `a batch becomes one item per note, applied and undone together`: a deck proposed first, then 3 notes with a shared deck, type and tags, one overriding its tags; 4 items; applied, the notes and cards exist; undone, they don't.
  - `a batch adds and corrects`: one new, one corrected, one already right: `added 1, changed 1, unchanged 1`, two items, the corrected card keeps its id and schedule.
  - `every problem is listed by its place, and nothing is proposed`: an unknown field, no deck, an unknown `noteId`, the same `noteId` twice, a correction with tags (names `note.tags.update`), an unclosed cloze: messages start `notes[0]`…, no proposal row is written.
  - `a correction is refused only for a problem it brings`.
  - `a retried batch answers with the first, applied or not`; `a retry id used for another change is refused`.
  - `a correction says how many cards it removes`: a cloze losing `c2` gives `cardsRemoved: 1`.
- [ ] **Step 2:** Run the file. Expected: FAIL, unknown command.
- [ ] **Step 3:** Implement. `expand` applies defaults, finds slips and drops corrections that change nothing, reading notes earlier items make. `draftCalls` replays earlier items once, then for each call: `checkProposal` before, invoke, `checkProposal` after, `step()`, collecting `CommandError`s. More than 50 problems end with how many more. A batch where all is already right is refused, saying so. `itemOfRequest` finds every item of the request, in closed proposals too, and says the proposal's status.
- [ ] **Step 4:** MCP and in-app replies: counts, removed cards, already right, ids up to 50 notes. Test in `apps/mcp/test/mcp.test.ts`: `a batch of 60 notes answers with counts, not ids`.
- [ ] **Step 5:** Run both files, `pnpm check:catalog`, `pnpm test`. Expected: PASS.
- [ ] **Step 6:** Commit `Write many notes in one proposed change`.

### Task 3: Leave a deck out, or put it back, in one step

**Files:** Modify `packages/commands/src/proposal/commands.ts`, `docs/commands/proposal.md`. Test `packages/commands/test/proposal.test.ts`.

**Interfaces:** `proposal.item.accept` and `proposal.item.reject` take `itemId` or `itemIds` (one of the two). `dependentsOf` and `requirementsOf` take a set of ids and make one pass.

- [ ] **Step 1: Failing test** `a deck and its notes are left out and put back in one step`: two new decks with notes; reject the first's items, the second's stay accepted; accept them, all are back.
- [ ] **Step 2:** Run. Expected: FAIL, `itemIds: not a param`.
- [ ] **Step 3:** Implement. **Step 4:** Run `pnpm test`. Expected: PASS.
- [ ] **Step 5:** Commit `Include or exclude many changes at once`.

### Task 4: A proposal's notes by deck

**Files:** Create `packages/commands/src/proposal/decks.ts` (takes `deckOf` out of `impact.ts`). Modify `proposal/impact.ts`, `proposal/commands.ts` (`proposal.get` pages its items). Test `packages/commands/test/proposal.test.ts`.

**Interfaces:**
- `Impact.decks: { deckId: string; itemId: string | null; name; parent; color; existingCards: number; cards: number; added: string[]; corrected: string[] }[]`, empty below the threshold and for a card split; `itemId` null for a deck that exists.
- `Impact.topics` and `Impact.documents` move up from `deck`, once for the proposal. `Impact.deck` goes.
- `ItemImpact.note` becomes `{ before, after, changed: { name, before, after }[], cardsRemoved: number } | null`.
- `proposal.get` takes `cursor` and `limit` for its items when the AI reads it.

- [ ] **Step 1: Failing tests:** `notes are grouped by the deck their cards land in` (two new decks, an existing one, a `deck.create` that found an existing deck, a correction); `a small proposal has no deck sections` (10 notes in an existing deck: none; 11: one); `a correction shows the fields it changes`; `an agent pages through a proposal`.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run `pnpm test`. Expected: PASS.
- [ ] **Step 5:** Commit `Group a proposal's notes by deck` together with Task 5, which its result shape needs to compile.

### Task 5: The review screens

**Files:** Create `apps/web/src/features/ai/components/proposals/deck/DeckSection.tsx`, `NoteChanges.tsx`. Modify the files that read `impact.deck`, `ItemView.tsx`, `packages/i18n` catalogs.

- [ ] **Step 1:** `DeckCards` draws a `DeckSection` per deck: a new deck's `DeckFields` (ids from `useId`) or an existing one's name and card count, a checkbox for the whole deck, its new notes, then corrections, 50 first with "Show more".
- [ ] **Step 2:** `NoteChanges` shows each changed field by name, old struck above new, and "Removes N cards"; `ItemView` and `DeckSection` use it.
- [ ] **Step 3:** The apply button says "Create deck" only for a single new deck, else "Apply"; "Open deck" opens the first deck.
- [ ] **Step 4:** Run `pnpm typecheck` and `pnpm lint`. Expected: PASS. Look at both screens in the running app, wide and phone, light and dark.
- [ ] **Step 5:** Commit with Task 4.

### Task 6: What agents are told, and the benchmark

**Files:** Modify `packages/ai/src/tasks.ts`, `packages/ai/src/` writing rules, `apps/mcp/src/endpoint.ts`; create changesets.

- [ ] **Step 1:** Instructions name `note_batch_write` for more than a few notes. In-app prompts lose "about 15 facts", "about 15 cards" and "at most 2 more". Run `apps/mcp` and `agent` tests. Expected: PASS, instructions under 3,800 characters.
- [ ] **Step 2:** Run the benchmark from a script: 1,000 notes, 3,000 cards, then 4,000 notes: propose, read, apply. Expected: reading 4,000 takes about 4 times 1,000.
- [ ] **Step 3:** Changesets: `@keiko/app` `feature:`, and the packages touched. Run every check, and `pnpm test:server`.
- [ ] **Step 4:** Commit `Tell agents to write notes in bulk`.
