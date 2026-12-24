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

**`note_upload_create`** returns a link, good for 15 minutes and one successful use, with how to use it. It takes the same `proposalId` and `dryRun`. A script sends either the JSON that `note_bulkWrite` takes, or a zip with that JSON as `notes.json` and the images beside it, each kept under its file name. The answer to the upload is what the tool would have answered, as JSON. The link needs no sign-in: whoever has it can propose notes for that user, nothing else, until it's used or expires.

**All or nothing.** When any note can't work, nothing is proposed, and the answer lists every problem (the first 50) by the note's place in the list. The script fixes them and sends it again, with no half-made batch to reconcile.

**The answer** gives the proposal, how many notes it adds and changes, how many cards, and each note's id in order.

**Images the notes don't use** are refused, by name, as is a field naming a file neither sent nor in the library: both are typing mistakes an agent can't see otherwise.

## How it's kept

- **One item per note**, a `note.create` or a `note.update` as today. The batch is checked and stored in one pass, in one transaction, so its cost grows with the number of notes, not its square.
- **A note's images travel in its item.** Both take `files`: each image's name, content hash and size. Applying it adds them to the library's media as `media.add` does; a name already holding another file gets a new one, and the note's fields follow. An image two notes share is in both, and kept once. Leaving a note out leaves its images out.
- **Reviewing shows them.** The review screens find a proposed image by its item before the library has it.
- **The server keeps files a pending proposal names**, which its daily clean-up would otherwise delete after a day. Once the proposal is closed they go, unless the library uses them.
- **Storage limits** count an uploaded image as any file: one that doesn't fit is refused, saying so.
- **Older apps** would apply a note and drop its images without a word, so this release asks apps to update (`>=next`).

## Reviewing

A proposal shows its cards by deck, whether the deck is new or not. Today only the first new deck gets the deck review: a second one's cards are shown under it, and cards for a deck that exists are a plain list of changes.

- **Each deck is a section:** its name, whether it's new or how many cards it already has, and the notes it gains. A new deck's name, colour and settings are edited there, as today.
- **Corrections** come under their deck, after the new notes, with the old text struck through as today.
- **Everything else** a proposal changes stays in "Other changes".
- **Long lists** draw the rows in view only, and a section can be left out or included as a whole.

A small proposal with neither a new deck nor more than a few new notes keeps today's list.

## Limits

Notes and images aren't counted: what bounds a batch is its size.


| What | Limit |
|---|---|
| One proposal | 24 MB, as today, since it syncs as one row |
| One upload | 100 MB, unpacked too, since the server holds it in memory |
| One image | 10 MB |
| Fetching images by address | 60 seconds for the whole call |
| A user's files | their storage limit, as today |

A batch past one of these is refused with its size and the limit, so the agent splits it. A second proposal can't build on a deck the first one still proposes, and the answer says so.

Images are PNG, JPEG, GIF, WebP, AVIF and SVG, told by their content, not their name.

## Fetching addresses safely

The server fetches addresses an agent gives, so an address must never reach the server's own network. Only `https`, on port 443, with no user name in it; every address the name resolves to must be public, and the connection goes to the one that was checked; each redirect (three at most) is checked the same way; the body is cut at the limit whatever its header says. A failure names the address and says only that it couldn't be fetched, never what the server saw.

## The in-app assistant

It gets `note_bulkWrite` without `images`: it has no server to fetch with. Its prompts lose the caps written for older models (about 15 cards an answer, a split into at most 3 cards): it drafts a topic at a time, as many cards as the topic needs.

## Testing

Through the bus and the MCP client, as today: a batch proposed, applied and undone; defaults and overrides; a batch that adds and corrects; two new decks and an existing one reviewed by deck; every problem listed; a retry answering with the first batch; images named, renamed on a clash and left out with their note; the review query giving proposed images; an upload as JSON and as a zip, used once and expired; broken, oversized and path-climbing zips; private, redirected and oversized addresses against a local fake; the clean-up keeping a pending proposal's files. The benchmark's shape (1,000 notes, 3,000 cards, 1,000 images) is timed: proposing, reviewing and applying.
