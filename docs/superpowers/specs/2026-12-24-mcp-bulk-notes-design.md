# Bulk notes and images over MCP

Second of three pieces that make deck building fast for AI agents. The first loosened the card rules; card previews come next.

## Why

An agent building a deck makes one call per note and has no way to add an image. 300 notes took 300 calls, each checked on top of all those before it. Agents that can run scripts (Claude Code, Claude Desktop) should generate a deck in one go; the Claude app on a phone, which can't, should still send many notes in one call.

## Goals

- Hundreds of notes in one call, or in one upload from a script.
- Images from the agent's own files, or from a web address.
- Everything stays a proposal: the user sees each note with its images, edits it, leaves it out.
- Filling a new deck, adding to one that exists and correcting its notes all work the same way, in one batch if need be.
- A mistake in one note is reported with every other, by its place in the list.

**The benchmark**, set by the user, is what this piece must handle well: a deck of every European country's first-level subdivisions (name, and location on a map) and a deck of Pokémon with their name and hidden ability. Together about 1,000 notes making 2,000 to 3,000 cards, with an image on most notes.

Not goals: audio or video made by Keiko, moving, retagging or deleting in bulk (the bulk commands do), card previews.

## Approaches

- **A, chosen by the user: one bulk tool, two ways in.** Notes in the call, or a short-lived link a script uploads to; both expand to ordinary note items.
- **B: an upload tool and a create tool.** The agent uploads, gets ids, then names them. More calls, and files nobody uses.
- **C: a package import.** Anki packages already import, but not as proposals, and the agent would have to write SQLite.

## What an agent sees

**`note_bulkWrite`** takes `notes`, and defaults for what most share: `deckId`, `noteTypeId`, `tags`. A note gives its `fields`, and any of those three to override. A note with the `noteId` of one in the library is a correction: only the fields it gives change, its cards keep their history, and the defaults don't apply to it. `images` lists `{ name, url }`: Keiko fetches each and keeps it under that name, which the notes' fields use. It takes `proposalId`, `retryId` and `dryRun` as every change does.

**`note_upload_create`** returns a link, good for 15 minutes, with how to use it. It takes the same `proposalId` and `dryRun`. A script sends either the JSON that `note_bulkWrite` takes, or a zip with that JSON as `notes.json` and the images beside it, each kept under its file name. The answer to the upload is what the tool would have answered, as JSON. The link needs no sign-in: whoever has it can propose notes for that user, nothing else, until it expires. Sending to it again after a batch was proposed returns that batch's answer, so a lost reply never makes a second one; after a refusal, it takes the corrected batch.

**All or nothing.** When any note can't work, nothing is proposed, and the answer lists every problem (the first 50) by the note's place in the list. The script fixes them and sends it again, with no half-made batch to reconcile.

**Warnings, not refusals:** an image no note uses, which isn't stored, and an image or sound a field names that is neither sent nor in the library. Code and ordinary links don't count as naming a file.

**The answer** gives the proposal, how many notes it adds and changes, how many cards, and the warnings. The tool lists the notes' ids up to 50 notes, since more would fill the agent's context; an upload's answer lists them all. `proposal_get` pages through a proposal's items.

## How it's kept

- **One item per note**, a `note.create` or a `note.update` as today. The batch is checked and stored in one pass, in one transaction, so its cost grows with the number of notes, not its square. Reading a proposal for review does too, which today grows with the square: 1 second for the benchmark, 3.5 for twice that.
- **A note's images travel in its item.** Both take `files`: each image's name, content hash and size. Applying it adds them to the library's media as `media.add` does; a name already holding another file gets a new one, and the note's fields follow. An image two notes share is in both, and kept once. Leaving a note out leaves its images out, and so does removing one from a field while reviewing. `files` is Keiko's own: no agent sees it in a tool or may send it.
- **The server stores images before the batch reaches the library**, once the whole batch passes its checks and fits the user's storage limit. It has them all when a proposal exists, so applying doesn't wait for a device to download them.
- **Files a proposal names are kept** while it's pending, and for 30 days once it's closed, so undoing an apply finds them. They count towards the user's storage, download to devices for reviewing offline, and go with a library's export. Ticking a note doesn't send them again.
- **Undoing an apply leaves its images in the library**, as with `media.add`: another note may use them by then.
- **Older apps** refuse to apply a note that brings images, saying they don't know `files`. They keep syncing.

## Reviewing

A proposal shows its cards by deck, whether the deck is new or not. Today only the first new deck gets the deck review: a second one's cards are shown under it, and cards for a deck that exists are a plain list of changes.

- **Each deck is a section:** its name, whether it's new or how many cards it already has, and the notes it gains. A new deck's name, colour and settings are edited there, as today.
- **Corrections** come under their deck, after the new notes, with the old text struck through as today.
- **Everything else** a proposal changes stays in "Other changes".
- **Images show**, which they don't in today's review. One a note brings is found by the note's own `files` before the library's, so a proposed `map.png` is never mistaken for another.
- **Long lists** draw the rows in view only, and a section can be left out or included as a whole.

A small proposal with neither a new deck nor more than a few new notes keeps today's list.

## Limits

Notes and images aren't counted: what bounds a batch is its size.

| What | Limit |
|---|---|
| One proposal | 24 MB, as today, since it syncs as one row: about 9,000 notes like the benchmark's. Images aren't in it |
| One upload | 200 MB, unpacked too, one at a time for a user |
| One image | 10 MB |
| Fetching images by address | 40 seconds for the whole call, under the 60 a client waits |
| A user's files | their storage limit, as today |

A batch past one of these is refused with its size and the limit, so the agent splits it.

Images are PNG, JPEG, GIF, WebP, AVIF and SVG, told by their content, not their name. A name with a space, bracket, quote or slash is refused, as in the editor, and names are compared whatever way their accents are written. Two different images under one name are refused.

**A zip is checked as it's read:** each file's declared size and checksum against what it unpacks to, no name twice, and a broken one is refused, never half read. What macOS adds (`__MACOSX`, `.DS_Store`) and a single wrapping folder are ignored.

## Fetching addresses safely

The server fetches addresses an agent gives, so an address must never reach the server's own network. Only `https`, on port 443, by name (no bare IP address) and with no user name in it. Every address the name resolves to must be public, which leaves out private, loopback, link-local and Tailscale's shared range, in IPv6 forms too; the connection goes to the one that was checked. Each redirect (three at most) is checked the same way, and the body is cut at the limit whatever its header says. A failure names the address and says only that it couldn't be fetched, never what the server saw.

## The in-app assistant

It gets `note_bulkWrite` without `images`: it has no server to fetch with. Its prompts lose the caps written for older models (about 15 cards an answer, a split into at most 3 cards): it drafts a topic at a time, as many cards as the topic needs.

## Testing

Through the bus and the MCP client, as today: a batch proposed, applied and undone; defaults and overrides; a batch that adds and corrects; two new decks and an existing one reviewed by deck; every problem listed; a retry answering with the first batch; images named, renamed on a clash and left out with their note; the review query giving proposed images; an upload as JSON and as a zip, sent twice and expired; an apply undone while another note uses its image; broken, oversized and path-climbing zips; private, redirected and oversized addresses against a local fake; the clean-up keeping a proposal's files. The benchmark's shape (1,000 notes, 3,000 cards, 1,000 images) is timed: proposing, reviewing and applying.
