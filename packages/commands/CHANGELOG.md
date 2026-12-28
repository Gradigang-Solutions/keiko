# @keiko/commands

## 0.5.2

### Patch Changes

- Daily limits hold a deck and its subdecks together (`dailyAllowance`), and new cards come in deck list order within a top-level deck; `deck.get` gives the inherited settings, the lowest parent limits and how many subdecks an edit reaches

## 0.5.1

### Patch Changes

- `contextKey` is exported
- Adds the app.version.get query, which gives the versions of the app and its server

## 0.5.0

### Minor Changes

- `note.batch.write` takes a deck by path (`deck`), for the batch or a note, and proposes the missing decks as items before the notes
- `proposal.item.withdraw` takes `lastItemId` and answers with counts; a batch's reply names its first and last item; `deck.create` picks a missing colour; `proposal:<id>` finds the cards a proposal makes; ids are told as renamed only when the CSS names them; `card_preview` shows each note it is given
- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- `noteType.create` and `noteType.update` take the files their templates show, stored with the proposal's item. Over MCP they take images by web address, and an uploaded batch brings its note types' template images as an item of their own
- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added
- Proposed notes are refused only when they can't work; retries answer with what they first proposed; the AI reads images as marks; search matches file names
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass
- `proposal.apply` fails with `newerVersion` when an item has a command or a param this version doesn't know, and the app says to update
- `noteType.update` takes `edits`, texts to find and replace in the CSS or a template; a proposal stores them as given
- `card.search`, `card.count` and `card.groups.count` take `proposalId` to read a pending proposal as if applied; `proposal.get` takes `limit` and `brief`; a card preview takes a `query` and shows fields both filled and empty

### Patch Changes

- proposal.get's brief names a note by its first text, not by the field a correction sent, and a paged list's description no longer promises the whole list
- A file sent with a proposal is named after its content when it's proposed, in the texts that show it too, and each change holds every file it shows: applying adds them as they are, and never drops, renames or replaces one. A name is read as the note or template it's in shows it, by the name sent too. `note.create`, `note.update` and `noteType.template.add` tell the images they name that lead to nothing, and `renamedImages` is gone from the replies. A proposed field takes 50,000 characters, 500,000 in HTML. The card check shares its thread and stops after 5 seconds, and editing a proposed note saves only the fields typed in
- `proposal.apply` leaves out files later items replaced; `proposal.list` names the decks and note types each proposal makes, `deck.list` takes `topLevel`, `card_preview` says it doesn't check the layout, and the upload link says how wide images need to be
- `card_preview` shows the widest, tallest and smallest of the images sent, its page says what a card's edge cuts off, and the template reference covers clipping, `{{FrontSide}}` and large images
- `noteType.update` stores its `edits` as given, so one left out stays out; `proposal.impact.get` gives a note's `fields` with the change each was last written in, counts the cards left, and folds only what the proposal makes; a batch past what a proposal holds stops early, long ones let other work run, and a deck the user left out isn't made again by its path
- `proposal.impact.get` folds what corrects a note or note type of the same proposal into its item (`merged`); the MCP instructions and the upload link say how to revise a pending proposal, and `proposal.withdraw` returns what it withdrew

## 0.5.0-rc.1

### Patch Changes

- proposal.get's brief names a note by its first text, not by the field a correction sent, and a paged list's description no longer promises the whole list

## 0.5.0-rc.0

### Minor Changes

- `note.batch.write` takes a deck by path (`deck`), for the batch or a note, and proposes the missing decks as items before the notes
- `proposal.item.withdraw` takes `lastItemId` and answers with counts; a batch's reply names its first and last item; `deck.create` picks a missing colour; `proposal:<id>` finds the cards a proposal makes; ids are told as renamed only when the CSS names them; `card_preview` shows each note it is given
- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- `noteType.create` and `noteType.update` take the files their templates show, stored with the proposal's item. Over MCP they take images by web address, and an uploaded batch brings its note types' template images as an item of their own
- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added
- Proposed notes are refused only when they can't work; retries answer with what they first proposed; the AI reads images as marks; search matches file names
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass
- `proposal.apply` fails with `newerVersion` when an item has a command or a param this version doesn't know, and the app says to update
- `noteType.update` takes `edits`, texts to find and replace in the CSS or a template; a proposal stores them as given
- `card.search`, `card.count` and `card.groups.count` take `proposalId` to read a pending proposal as if applied; `proposal.get` takes `limit` and `brief`; a card preview takes a `query` and shows fields both filled and empty

### Patch Changes

- A file sent with a proposal is named after its content when it's proposed, in the texts that show it too, and each change holds every file it shows: applying adds them as they are, and never drops, renames or replaces one. A name is read as the note or template it's in shows it, by the name sent too. `note.create`, `note.update` and `noteType.template.add` tell the images they name that lead to nothing, and `renamedImages` is gone from the replies. A proposed field takes 50,000 characters, 500,000 in HTML. The card check shares its thread and stops after 5 seconds, and editing a proposed note saves only the fields typed in
- `proposal.apply` leaves out files later items replaced; `proposal.list` names the decks and note types each proposal makes, `deck.list` takes `topLevel`, `card_preview` says it doesn't check the layout, and the upload link says how wide images need to be
- `card_preview` shows the widest, tallest and smallest of the images sent, its page says what a card's edge cuts off, and the template reference covers clipping, `{{FrontSide}}` and large images
- `noteType.update` stores its `edits` as given, so one left out stays out; `proposal.impact.get` gives a note's `fields` with the change each was last written in, counts the cards left, and folds only what the proposal makes; a batch past what a proposal holds stops early, long ones let other work run, and a deck the user left out isn't made again by its path
- `proposal.impact.get` folds what corrects a note or note type of the same proposal into its item (`merged`); the MCP instructions and the upload link say how to revise a pending proposal, and `proposal.withdraw` returns what it withdrew

## 0.4.0

### Minor Changes

- The `appearance.systemColors` setting, kept on the device
- Stats page cards kept as a synced layout, with their commands and the queries behind the new kinds.
- `review.queue.get` takes a `day`, today or a later study day, and answers what that day's limits will hold if nothing is reviewed before it
- `background` marks a command the app starts by itself and can cut off without losing anything

### Patch Changes

- stats.layout.set puts back a whole Stats page

## 0.4.0-rc.2

No changes in this release.

## 0.4.0-rc.1

### Minor Changes

- `review.queue.get` takes a `day`, today or a later study day, and answers what that day's limits will hold if nothing is reviewed before it
- `background` marks a command the app starts by itself and can cut off without losing anything

### Patch Changes

- stats.layout.set puts back a whole Stats page

## 0.4.0-rc.0

### Minor Changes

- Stats page cards kept as a synced layout, with their commands and the queries behind the new kinds.

## 0.3.3

No changes in this release.

## 0.3.2

No changes in this release.

## 0.3.1

No changes in this release.

## 0.3.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.

## 0.3.0-rc.1

No changes in this release.

## 0.3.0-rc.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.

## 0.2.0

### Minor Changes

- Add account.passkey.rename, which renames one of the account's passkeys through Better Auth's update-passkey endpoint.

### Patch Changes

- Update zod to 4.6.7, KaTeX to 0.18 and Vite to 8.4, and force patched zod, KaTeX and glob in dependencies, clearing pnpm audit.

## 0.1.1

### Patch Changes

- A user's file on the server records its layout (SQLite's `user_version`), and Keiko's Postgres tables come from numbered migrations recorded in `keiko_migrations`; a newer one is refused. Frozen copies of v0.3.0's and layout 2's stores are opened by tests with the current code
