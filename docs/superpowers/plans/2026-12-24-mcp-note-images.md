# Images for Bulk Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent sends images with its notes, by web address or in a zip a script uploads, and the user reviews each note with them.

**Architecture:** `note.create` and `note.update` take `files` (name, hash, size), set only by Keiko's MCP server. The server gets the images, stores them once the whole batch passes its checks, then proposes the notes. A pending proposal's files, and those of one closed under 30 days, count as referenced wherever files are kept, counted or downloaded.

**Tech Stack:** TypeScript, zod, Vitest, Hono, Node's `https`, `dns`, `net` and `zlib`.

**Spec:** `docs/superpowers/specs/2026-12-24-mcp-bulk-notes-design.md` (second of its two pull requests)

## Global Constraints

- One upload 200 MB, unpacked too, one at a time for a user; one image 10 MB; 20,000 files a zip; fetching 40 s for the whole call, 8 at a time; a link lasts 15 minutes; closed proposals' files stay 30 days.
- PNG, JPEG, GIF, WebP, AVIF and SVG, by content. Names match `MEDIA_NAME`, 200 characters at most, compared as NFC.
- Only `https`, port 443, by name, no user name; every resolved address public; the connection goes to the checked address; 3 redirects, each checked; failures never say what the server saw.
- All or nothing; unused and missing images are warnings, and an unused image isn't stored.
- `files` is in no tool's schema and refused from an agent. Interface strings in all ten languages. No comments in code. Tests through the bus and the MCP client, with fakes.

## Review Focus

- An image name written with its accents apart in the zip and together in the field: the same file.
- A field naming an image in code or a link only: no missing-image warning.
- The same batch sent again after a lost reply: the first answer, without fetching or storing again.
- An image under a name the library already uses for another picture: both kept, each note showing its own, in the review too.
- Storage full, or no file store on this server: refused before anything is stored, saying so.

### Task 1: Notes that bring files

**Files:** `packages/core/src/domain/media.ts`, `packages/commands/src/content/{files,notes,batch}.ts`, `define.ts`, `bus.ts`, `proposal/{batch,impact}.ts`, `ai/tools.ts`; test `packages/commands/test/noteFiles.test.ts`

**Interfaces:**
- `NoteFile = { name: string; hash: string; size: number }`; `note.create`/`note.update` param `files?: NoteFile[]`.
- `CallOptions.files?: readonly NoteFile[]`, `CallOptions.sent?: JsonValue` (hashed into the retry id with the params), `dryRun?: boolean | 'unlessProposed'` (answers with an earlier batch of that request, else checks).
- `note.batch.write` answers `unusedImages?: string[]` and `missingImages?: string[]`.
- `ItemImpact.note.files: Record<string, string>` (name to hash).
- `mcpTools().run(bus, name, input, client, { files, sent, dryRun, requestId })`; its outcome also carries `outcome` (the bus's) or `refusal`.

- [ ] Tests: a batch with files proposed, applied and undone (media rows stay); a file under a taken name renamed in that note's fields only; two notes sharing one; a left-out note's file never added; an image removed by an edit never added; unused and missing listed, code and links ignored; a correction whose text is the same but whose image differs is a change; `files` absent from every tool schema and refused from `mcp`; the review gives each note's files.
- [ ] Run, see them fail, implement, run the suite, commit "Let a note bring its images".

### Task 2: Keep a proposal's files

**Files:** `packages/core/src/files.ts`, `packages/data/src/sync/engine.ts`, `packages/store-sqlite/node/server.ts`, `apps/server/src/server.ts`, `apps/web/src/worker/files/{deviceFiles,transfer}.ts`; tests `packages/data` or `packages/commands` sync tests, `apps/server/test/files.test.ts`

**Interfaces:** `proposalFiles(row, now): NoteFile[]`; `keptFiles(table, row, now): string[]` (`filesOf` plus proposals); `filesOf` unchanged, so ticking a note sends nothing. `filesInUse` also takes `proposals` and `now`.

- [ ] Tests: the clean-up keeps a pending and a just-closed proposal's file and removes one closed 31 days ago; export and a full upload include them; an ordinary push doesn't send them.
- [ ] Implement, run the suite, commit "Keep the files a proposal names".

### Task 3: Images by address

**Files:** create `apps/mcp/src/{notes,images,addresses}.ts`; modify `endpoint.ts`; test `apps/mcp/test/images.test.ts`

**Interfaces:** `createMcpEndpoint({ files?: { fits(userId, files), store(userId, files) }, fetchImage? })`; `createImageFetcher({ resolve, get })`, with `isPublic(address)` real in tests.

- [ ] Tests: notes with addresses proposed with their images stored; every bad address listed at once; private, loopback, link-local, Tailscale, IPv4-in-IPv6 and bare addresses, other ports and schemes, a redirect inwards, a fourth redirect, too large, not an image: refused without details; a retry fetches nothing; a batch with a bad note fetches nothing; storage full stores nothing.
- [ ] Implement, check once against a real public image, commit "Fetch a batch's images by address".

### Task 4: The upload link

**Files:** create `apps/mcp/src/{upload,unzip}.ts`; modify `packages/anki/src/zip.ts` (checked reading), `endpoint.ts`, `apps/server/src/mcp/routes.ts`, `files.ts`, `server.ts`; tests `apps/mcp/test/upload.test.ts`, `apps/server/test/mcp.test.ts`

**Interfaces:** tool `note_upload_create({ proposalId?, dryRun? })`; `POST /mcp/upload/:token`, body JSON or zip; JSON answers: 200 as the tool's, 400 `{ error, problems }`, 401 expired or disconnected, 409 another upload running, 413 too large.

- [ ] Tests: JSON and zip proposed; sent twice answers the same; corrected after a refusal; expired, tampered, disconnected; wrapping folder and macOS files ignored; duplicate, truncated, wrong checksum, lying size, path-climbing and nested-folder names refused; over the limit refused while it streams.
- [ ] Implement, run `pnpm test:server`, commit "Take notes and images from a script".

### Task 5: Images in the review

**Files:** `apps/web/src/shared/ui/MarkdownView.tsx`, `shared/hooks/media/`, `features/ai/components/proposals/**`

- [ ] `MarkdownView` takes `resolve`; a note's own `files` win over the library's by name. Checked in the browser with two images of one name, wide and phone.
- [ ] Commit "Show a proposal's images while reviewing".

### Task 6: Instructions, docs, release notes

- [ ] MCP instructions (under 3,800 characters) say how to send images; docs, changesets; the benchmark with 1,000 images; full checks; commit; review of the whole branch; pull request.
