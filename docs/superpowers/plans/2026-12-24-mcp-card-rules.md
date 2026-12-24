# Looser Card Rules and MCP Quick Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent building a deck is refused only for a note that can't work, learns what it needs up front, and sees and finds a card's images.

**Architecture:** The style checks go; what's left is a cloze check in `content/checks.ts`. The bus recognises a retried request before it drafts. What the AI reads of a face goes through `ai/views.ts`, which marks images; search matches file names as values of their own, never as part of the text.

**Tech Stack:** TypeScript, zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-mcp-card-rules-design.md`

## Global Constraints

- Work in `~/Repos/worktrees/keiko-mcp-card-rules`, branch `mcp-card-rules`. Run `pnpm install --frozen-lockfile` first. One pull request, merged by the owner.
- No comments in code: add none, and remove those that describe removed behaviour.
- No change to stored data, row shapes or the proposal review. No new command or query id.
- `core` and `commands` stay framework-free. Files stay under 200 lines unless they already say `size-ok`.
- Marks (`[image: …]`) appear only in what the AI reads: never in `plainText`, `fieldText`, sorting, exports, chat titles or context labels.
- Docs: rewrite the passage as if fresh, never append; `docs/architecture/ai.md` section 10 is approved, nothing else in `docs/architecture/`.
- Commit messages: subject at most 50 characters, body wrapped at 72.
- Tests go through the bus or the MCP tools. No mocks, no snapshots. One existing test changes (`agent.test.ts:92`); no other may be edited to pass.

**Tests planned: ten**, named in their tasks.

## Review Focus

1. **A nested or hinted cloze** (`{{c1::a {{c2::b::hint}}}}`): accepted; it's closed (Task 1).
2. **A retry after the user left the item out, or edited the deck it builds on:** answers with the same item, no error (Task 2).
3. **An image name written as HTML or a URL would** (`src='a&amp;b%20c.png'`): read as `a&b c.png` (Task 3).
4. **An Anki cloze type with an answer line below the sentence** (`{{cloze:Text}}<hr id=answer>{{Extra}}`): the revealed sentence reaches the AI (Task 3).
5. **A negated word** (`-france`): leaves out the card whose only "france" is a file name (Task 4).

---

### Task 1: Refuse only what can't work

**Files:**
- Modify: `packages/core/src/domain/templates.ts`, `packages/core/src/domain/notes.ts`, `packages/commands/src/content/{checks,notes,render}.ts`, `packages/commands/src/proposal/dryRun.ts`
- Test: `packages/commands/test/notes.test.ts`, `packages/commands/test/agent.test.ts:92`
- Docs: `docs/commands/proposal.md` ("Cards are checked before they're proposed"), `docs/architecture/ai.md` ("Checked before it's proposed")

**Interfaces (produced):**

```ts
export function unclosedClozes(text: string): number[]                                        // core, templates.ts
export function unclosedIn(noteType: NoteType, values: Readonly<Record<string, string>>): number[]  // checks.ts
export interface NoteProblem { code: 'unclosed' | 'cloze'; message: string; subject: string }
export async function noteProblems(read: ReadTables, noteId: string): Promise<NoteProblem[]>
```

- [ ] **Step 1: Write the failing tests** in `notes.test.ts`, with `bus.call('mcp', 'note.create', …)`:
  - `'an agent’s note is judged on whether it works, not on its style'`: each is `proposed`: a Basic note with a 25-word back; one whose back is a four-item Markdown list; Front `Quelle est la capitale de Saint-Marin ?`, Back `Saint-Marin, Saint-Marin`; the same note a second time; `{{c1::a {{c2::b::hint}}}}` in a Cloze note.
  - `'cloze syntax shown as code is text; an unclosed deletion is refused, saying so'`: `proposed` for Basic with Back `` `{{c1::answer}}` ``, for the same in a fenced block, and for Cloze with Text `The sky is {{c1::blue}}`, Back Extra `` Written `{{c1::word}}` ``. Rejects for Cloze Text `The sky is {{c1::blue` with a message containing `isn’t closed`; for `{{c1::a}} {{c2::b` with one containing `c2`; for Basic Back `{{c1::x}}` with one containing `Card 1`. Then `bus.execute` creates `{{c1::a}} {{c2::b` as the user, and `bus.call('mcp', 'note.update', …)` to `{{c1::a}} {{c3::c}} {{c2::b` is `proposed`. The same for a user's `basicReverse` note with Front `Say {{c1::x}}` and an empty Back, whose Back an agent sets to `fine`.
- [ ] **Step 2: Run** `pnpm vitest run packages/commands/test/notes.test.ts`. Expected: both FAIL, the first with "The answer has 25 words".
- [ ] **Step 3: Implement `unclosedClozes`** next to `clozeNumbersIn`, on the same parser: the numbers of the deletions still open at the end of the text, each once, sorted.
- [ ] **Step 4: Rewrite `checks.ts`** down to the cloze checks. Text is read as `fieldToTextHtml` gives it with `<pre>…</pre>` and `<code>…</code>` taken out.
  - Cloze type: `unclosedIn` reads the fields its front or back shows through a cloze filter (`clozeFieldNames`). One `unclosed` problem per number, subject `c<n>`: ``c2: a cloze deletion isn’t closed. Write {{c2::answer}}.``
  - Normal type: a rendered question or back holding `{{c<n>::` is a `cloze` problem. Its subject is the id of the field holding the syntax, or `template` when a template does, so a new card doesn't make an old problem new; its message names the first card showing it: ``Card 1: cloze deletions only work in a cloze note type.``
  - Everything else in the file goes, with `RenderedCard.clozes` and the `clozes` of `renderTemplate`. `similarity.ts` stays.
- [ ] **Step 5: `reconcileCards`** says the `unclosed` message when a cloze note has no slot and `unclosedIn` finds one; its other messages stay.
- [ ] **Step 6: `draftCall`** throws every brought problem, messages joined by a line break, not only the first.
- [ ] **Step 7: Change `agent.test.ts:92`** to refuse, then correct, a Cloze note: first Text `Light travels at {{c1::300 000 km/s`, expected content `isn’t closed`; then the closed one. The proposal holds the deck and the closed note.
- [ ] **Step 8: Run** `pnpm test`. Expected: PASS. Rewrite the two doc passages.
- [ ] **Step 9: Commit** `Refuse only notes that can't work`.

### Task 2: A retry answers with what was proposed

**Files:**
- Modify: `packages/commands/src/bus.ts` (`propose`), `packages/commands/src/proposal/{commands,dryRun}.ts`, `packages/commands/src/testing/index.ts`
- Test: `packages/commands/test/proposal.test.ts`
- Docs: `docs/commands/proposal.md` (the two passages on retried calls become one)

**Interfaces (produced):**

```ts
export async function itemOfRequest(read: ReadTables, requestId: string): Promise<{ proposal: ProposalRow; item: ProposalItem } | null>  // commands.ts, pending proposals only
export async function draftedAgain(run: DryRun, proposal: ProposalRow, item: ProposalItem): Promise<{ made?: unknown }>  // dryRun.ts
writeProposal(…): Promise<{ proposalId: string; itemId: string; existing: boolean }>
createTestApp({ ids?: IdGenerator })  // testing/index.ts, sequential ids by default
```

- [ ] **Step 1: Write the failing tests:**
  - `'a retried create names the note it proposed'`: an app with UUID ids (`createUuidV7Ids`; only a UUID is stored as the note's id, as in production). `mcpTools().run` of `deck_create`, then into it `note_create` with `retryId: 'a'`, then twice more, without and with the `proposalId`. All three replies name the same `noteId`, equal to the stored item's `params.noteId`; the proposal has two items. Then `proposal.item.reject` the deck as the user, which leaves the note out too: a fourth call gives the same `noteId` and no error. Two calls at once (`Promise.all`) with a new `retryId` give one item and one `noteId`.
  - `'a retried bulk change reports what it holds, not what its query finds now'`: `card_flag` with `query: 'tag:biology::cell'` and a `retryId`; the user adds a card with that tag; the retry's reply contains `It holds 2 cards.` and not `matched`.
- [ ] **Step 2: Run** `pnpm vitest run packages/commands/test/proposal.test.ts`. Expected: both FAIL.
- [ ] **Step 3: Implement.** In `propose`, before `draftCall` and unless `call.dryRun`, look the request up. When found, return its ids with `made` from `draftedAgain` and, when the item's params name `cardIds` or `noteIds` the call didn't give, the summary `It holds <n> cards.` (or `notes`). `writeProposal` keeps its own look-up, through `itemOfRequest`, for two calls at once: it says `existing`, and `propose` then answers as for any retry, never with its own draft.
  - `draftedAgain` replays the earlier items that are accepted or that it builds on (`requirementsOf`, whatever their status), then the item with its stored params, in a dry run, and returns what it returned. A `CommandError` anywhere gives `{}`. Take the replay loop out of `draftCall` and share it.
- [ ] **Step 4: Run** the file again, then `pnpm test`. Expected: PASS, `'a retried call with the same request id proposes the change once'` included. Rewrite the docs.
- [ ] **Step 5: Commit** `Answer a retry with what it first proposed`.

### Task 3: What the AI reads of a card

**Files:**
- Modify: `packages/commands/src/ai/{views,explain,digests,tools}.ts`, `packages/commands/src/content/{cardQueries,render}.ts`, `packages/commands/src/proposal/commands.ts`, `packages/commands/src/define.ts`, `packages/core/src/domain/media.ts`
- Test: `packages/commands/test/contentQueries.test.ts`, `packages/commands/test/explain.test.ts`
- Docs: `docs/commands/queries.md` ("Cards")

**Interfaces (produced):**

```ts
export function faceText(html: string, max: number): string        // views.ts, now with marks
export function mediaNameIn(written: string): string | null        // core media.ts: today's private fileOf, exported
forAi?(result: R, actor: 'ai' | 'mcp'): unknown                    // define.ts; tools.ts passes the actor
contentOf.sourcesOf(card: CardRow): Promise<ReadonlyMap<string, string>>  // render.ts: raw values by lower-cased field name
```

- [ ] **Step 1: Write the failing tests:**
  - `'the AI reads a card’s images, sounds and drawings as marks, and its fields as written'`: a note type with an `html` field Flag, front `{{Flag}}`. For `<img src="ug-flag-france.svg">`, `card_get` and `card_search` give front `[image: ug-flag-france.svg]`, and `card_search` with `fields: ['Flag']` gives the tag as written. `<img src='a&amp;b%20c.png'>` reads `[image: a&b c.png]`; `[sound:hi.mp3]` reads `[sound: hi.mp3]`; `<svg><text>Rhin</text></svg>` reads `[drawing] Rhin`; `<img alt="a > b" data-src="no.png" src="x.png">` reads `[image: x.png]`; `<!-- <img src="no.png"> -->` reads as nothing. `proposal_get` shows the mark for a card it names; `<img src="data:image/png;base64,AAAA">` reads `[image]`.
  - `'fields come whole over MCP, and what a template adds above the answer line is read'`: a 300-character field comes whole from `mcpTools`, with no `cut`; `agentTools` still cuts it to 200. Back `{{FrontSide}}{{T}}<hr id="answer">{{N}}` gives `aboveAnswer` = T's text and `answer` = N's; a Basic card has no `aboveAnswer`; with a 210-character front, `card_search` gives T's text and none of the front. A cloze type with back `{{cloze:Text}}<hr id=answer>{{Extra}}` gives the revealed sentence as `aboveAnswer`.
  - In `explain.test.ts`, `'a card that is only an image is explained by its name, which its chat’s title leaves out'`: the request contains `[image: map.png]`; the chat's title and context label don't.
- [ ] **Step 2: Run** both files. Expected: the three FAIL.
- [ ] **Step 3: Marks in `faceText`.** Before `plainText`, replace `<img>` and `<video>` by `[image: name]` and `[video: name]`, `[sound:x]` by `[sound: x]`, and put `[drawing] ` before each `<svg`. A name is `mediaNameIn` of the `src`; a web address is kept, cut to 100 characters with `clip`; a `data:` address gives `[image]`. Marks are HTML-escaped, since `plainText` decodes entities. Comments go first; a tag ends at a `>` outside quotes; `src` is an attribute of its own, after whitespace.
- [ ] **Step 4: Use it** in `proposal.get`'s fronts (each listed card also has `marked`, which `forAi` gives as `front`; other callers keep the plain `front`), in `noteTexts` of `digests.ts`, and in `cardText` of `explain.ts`, which returns `{ card, title, front, back }`: `title` is today's plain text, for titles and labels, and `front` and `back` are what the model reads, `back` opening with the text above the answer line when there's any.
- [ ] **Step 5: `card.search` with `fields`** returns `sourcesOf` values whole from `run`. `forAi` cuts at 200 with `cut` for `'ai'` only. Update the param's description. Sorting and grouping keep `fieldsOf`.
- [ ] **Step 6: `aboveAnswer`.** `CardSummary` gains `above: string | null` (`RenderedCard.aboveLine`). `forAi` of `card.get` and `card.search` gives `aboveAnswer`: its whole marked text, less the front's whole marked text when it starts with it, and only then cut; left out when nothing remains.
- [ ] **Step 7: Run** `pnpm test`. Expected: PASS. Rewrite the docs passage.
- [ ] **Step 8: Commit** `Show the AI a card's images and whole fields`.

### Task 4: Search finds file names

**Files:**
- Modify: `packages/core/src/domain/search.ts`, `packages/commands/src/content/{render,search}.ts`
- Test: `packages/commands/test/contentQueries.test.ts`
- Docs: `docs/commands/queries.md`, `docs/commands/note.md` where they describe search terms

**Interfaces:**
- Consumes: `sourcesOf` (Task 3), `mediaNamesIn` (core).
- Produces: `SearchableCard.files: ReadonlyMap<string, readonly string[]>`, file names by lower-cased field name, filled only when the query has a `text` or `field` term.

- [ ] **Step 1: Write the failing test** `'search finds a card by the files its fields name, apart from its text'`, on a type with fields Pays and `html` Flag. Card A: Pays `Paris`, Flag `<img src="ug-flag-france.svg">`. Card B: Pays `dog ![](rex.png)`, Flag empty. Counts:

| Query | Finds |
|---|---|
| `france`, `ug-flag-france.svg`, `field:Flag:*france*`, `field:Flag:_*` | A |
| `svg` | none |
| `Pays:dog`, `rex`, `field:Flag:` | B |
| `re:Paris$` | A |
| `note:<type> -france` | B |

  `Flag:x` still fails, its message containing `field:Flag:`. `Front:_*` and `Front:` on a Basic note whose front is only `![](map.png)`: found, and not found.
- [ ] **Step 2: Run** the file. Expected: FAIL.
- [ ] **Step 3: Match names.** One helper, `fileMatches(match: TextMatch, name: string): boolean`: the pattern matches somewhere in the name without its last extension, or covers the whole name. A `text` term tries the text, then every name. A `field` term tries the value, then that field's names; when the value is empty and there are names, only the names.
- [ ] **Step 4: Parse `field:`.** In `parseTerm`, key `field` with a second unescaped colon whose prefix isn't `re` or `nc` is a field term on that prefix. Otherwise it's today's search of a field named "Field". The `flag:` error ends with `; for a note field named Flag, write field:Flag:…`.
- [ ] **Step 5: `searchQuery`'s description** gains `(and their file names)` after "search the notes' text", and `field:Flag:x when a field has a search key's name` after the field terms. Nothing more: it's repeated in 13 places.
- [ ] **Step 6: Run** `pnpm test`. Expected: PASS. Rewrite the docs passages.
- [ ] **Step 7: Commit** `Find cards by the files they name`.

### Task 5: Instructions that arrive whole

**Files:**
- Modify: `packages/ai/src/preamble.ts`, `apps/mcp/src/endpoint.ts`, `packages/commands/src/ai/tools.ts` (`dryRunParam`), `packages/commands/src/content/{notes,noteTypes,deckQueries}.ts`, `packages/commands/src/stats/queries.ts`
- Test: `apps/mcp/test/mcp.test.ts`, `packages/commands/test/noteTypes.test.ts`
- Docs: `docs/commands/note.md`, `docs/architecture/ai.md` (the card rules list)

- [ ] **Step 1: Write the failing tests:**
  - `'the instructions fit what clients read, whatever the account’s name'`: a 200-character name and a 320-character email; `client.getInstructions()!.length` is under 3800 and contains `isn’t closed`, `proposalId` and `The card rules`; `note_create`'s description contains `makes no card`.
  - `'a note type is made with its colours and sounds set'`: `noteType.create` with `colors: { paper: false }`, `autoplay: false` stores both.
- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Replace `WRITING_RULES`** with (backslashes escaped in the template literal):

```text
Writing cards and material:
- A note's content is refused only when it can't work: it makes no card, a cloze deletion isn’t closed, or cloze deletions are in a note type that isn't cloze.
- Fields are given by name (Basic has Front and Back; Cloze has Text and Back Extra). noteType_get gives each field's format: Markdown, unless it's html. Templates are HTML.
- Math is LaTeX: $…$ or $$…$$ in Markdown fields, \(…\) or \[…\] in HTML; chemistry is \ce{…} inside either.
- An image is ![](name) in Markdown (![](<my name.png>) with a space) and <img src="name"> in HTML, name being a file already in the library: you can't add files.
- Cloze: {{c1::answer}} or {{c1::answer::hint}}. Each number makes one card. A deletion ends at its first }}: put a space between braces inside it (x^{2} }).
- Tags are topics: a::b nests b under a.

The card rules: each card tests one thing and has one right answer. The user's wishes and the deck's style come before any habit of yours.
```

- [ ] **Step 4: Cut the MCP instructions.** Order: whose library and what Keiko is; every change is a proposal and how `proposalId` groups them; `WRITING_RULES`; then the reading notes. The name is cut to 60 characters and the email to 80. "Never look for it elsewhere" stays. Out go "instead of guessing" and "read the reason, fix the call and try again". Moved to schema descriptions: paging (already in `pageParams`), what `deck_list`'s counts mean, and what `again`, `lapses`, `mature` and `matureShare` mean in stats. Check that `review_queue_get` and `card_count` already say theirs.
- [ ] **Step 5: Descriptions.** `note.create` and `note.update` schemas say what is refused, in one sentence. `dryRun` adds "It runs the same checks as proposing."
- [ ] **Step 6: `noteType.create`** takes `colors` and `autoplay`, over those of `from`. Share the two schemas with `noteType.update`, described: `paper` fits light backgrounds to the theme, `text` fits text colours to it, `drawings` adapts images to dark themes; each on by default, off keeps the author's colours. Check the wording against `packages/markdown/src/colors.ts` and `useImageKinds`.
- [ ] **Step 7: Run** `pnpm test`. Expected: PASS. Rewrite the docs passages.
- [ ] **Step 8: Commit** `Shorten what MCP clients are told`.

### Task 6: Release notes and the pull request

- [ ] **Step 1: Changesets:**

```bash
pnpm exec changeset add -m "enhancement: Claude and other connected apps build decks with fewer refusals, and searches find cards by the names of their images and sounds" --minor @keiko/app
pnpm exec changeset add -m "Proposed notes are refused only when they can't work; retries answer with what they first proposed; the AI reads images as marks; search matches file names" --minor @keiko/core,@keiko/commands,@keiko/ai,@keiko/mcp
```

- [ ] **Step 2: Run** `pnpm typecheck && pnpm lint && pnpm test && pnpm check:catalog && pnpm run check:changesets`. Expected: all pass, knip included.
- [ ] **Step 3: Replay the report** in an in-memory library through `mcpTools`: the five countries whose capital shares their name, with a back showing both; Ireland with its long note; `dryRun` on one of each. Expected: none refused.
- [ ] **Step 4: Commit** the changesets, push the branch and open the pull request with `gh pr create`, using the personal GitHub account's token for that command (`gh` is signed in to the work account). Don't merge it.
