# account · device · sync · import · export · backup · stats · onboarding

Data lifecycle and account. Most are `ai: never`: the AI and MCP don't sign out, sync, delete accounts or restore backups.

## account & device

| Command | Title | Properties | Screens |
|---|---|---|---|
| `account.signIn` | Sign in | writes, no undo, ai: never | O1, MO1 |
| `account.useOffline` | Use without an account | writes, no undo, ai: never | O1, MO1 |
| `account.profile.update` | Edit profile | writes, no undo, long, ai: never | 08g, O1 |
| `account.signOut` | Sign out | writes, no undo, confirm, ai: never | 08g |
| `account.delete` | Delete account | confirm, long, ai: never | 08g |
| `library.detach` | Keep on this device only | writes, no undo, ai: never | 08g |
| `device.register` | Register this device | long, ai: never | after sign-in |
| `device.remove` | Remove device | confirm, ai: never | 08g |

Notes:
- `account.delete`, `device.register` and `device.remove` act on the server and write nothing on the device. Deleting needs a fresh sign-in (a session under 10 minutes old); removing a device signs it out for good, and removing it again changes nothing. A device registers itself after each sign-in, and registering again changes nothing.
- Signing in is the interface's ceremony (a provider's page, a passkey, a recovery key): it can wait on the user for minutes, so no command runs it. `account.signIn` records the account it ended with in the open library: the library is that account's from then on (server.md §3.4). The interface opens each account's own library first, so another account's is refused only as a safety net. `account.signOut` keeps the library and ends the open account's session only; other accounts stay signed in.
- `library.detach` keeps the library on this device after its account was deleted: it's used without an account from then on, every row this device's to push again, so an account that signs in later takes it whole, as a library made without an account. Refused while an account is signed in. Removing the library from the browser instead is the interface's (the registry of the device's libraries), not a command.
- `account.profile.update` renames the account, or changes its picture, on the server and records them on the device. A picture is a file on the device (cropped to a square by Edit profile), uploaded to the user's files and set as the account's picture; null removes it. After a passkey sign-up, onboarding asks for the name.

## sync

See `docs/architecture/sync.md`. A sync pulls the rows changed on the server, keeps the newest copy of each, then pushes this device's changed rows. Nothing blocks while it runs: merges are ordinary transactions, and a review session keeps going.

| Command | Title | Properties | Screens |
|---|---|---|---|
| `sync.run` | Sync now | long, ai: never | 08g, toast |
| `sync.local.discard` | Download from server | confirm, long, ai: never | Y3, 08g Troubleshooting |
| `sync.remote.overwrite` | Upload this device | confirm, long, ai: never | Y3, 08g Troubleshooting |

Sync otherwise runs on its own (after sessions, on start and resume, on reconnect, every 10 minutes) when `settings.sync.auto` is on.

## import · export · backup

| Command | Title | Properties | Screens |
|---|---|---|---|
| `import.run` | Import | writes, no undo, long, ai: never | 15 (from 08h, 05, O2, E1) |
| `import.abort` | Abort import | writes, no undo, confirm, long, ai: never | 15, 01, 08h |
| `export.run` | Export | writes, no undo, long, ai: never | 08h |
| `library.export` | Export library file | long, ai: never | 08h |
| `library.import` | Import library file | confirm, long, ai: never | 08h |
| `library.deleted.purge` | Clear deleted items | writes, no undo, confirm, long, ai: never | 08h |
| `backup.create` | Back up now | long, ai: never | 08h |
| `backup.restore` | Restore backup | confirm, long, ai: never | 08h |
| `backup.delete` | Delete backup | confirm, long, ai: never | 08h |
| `stats.export` | Export stats | writes, no undo, long, ai: never | 07 |

Notes:
- An import (Anki `.apkg` / `.colpkg`, import.md) runs as steps, each one `import.run` call: a setup (note types, decks, presets), media and notes in batches, then the finish. The app's import driver runs them in turn with progress and cancel; an interrupted import resumes from where it stopped, and a step repeated changes nothing. One import at a time: a new one can't start while another is unfinished (or aborted with removal under way). Only the decks chosen bring cards; their parent decks are made but bring none of their own.
- A finished import isn't undone: its notes are ordinary data. Until it finishes, `import.abort` removes what it brought (notes, cards, the history it added, and the decks, presets, note types, topics and media it created that nothing else uses); steps arriving after an abort, from another device too, no longer apply.
- Anki's day rollover isn't imported: Keiko keeps your day start. Each preset the import makes uses FSRS or SM-2 as the Anki collection did.
- `library.deleted.purge` deletes for good what was deleted, as `deck.purge` does for one deck: every deleted card with its reviews and schedule changes, the notes left without a live card, the deleted decks no live card or deck needs, and the media no live note or note type refers to (when in doubt, a file counts as used), removed in bulk. Stats stop counting them and the space is freed: the device then lets go of the files nothing refers to any more (as after `deck.purge`), and the server deletes them from the account's storage once a day, a day after nothing refers to them (rows, backups, an unfinished upload, the account's picture). It can't be undone and empties the undo history.
- `export.run` writes everything, a deck (with its subdecks) or a topic (its notes) as a file on the device for the interface to hand over: an Anki package (`.apkg`, the schema Anki 2.1 wrote, which every Anki imports: note types, decks, a preset per set of settings the decks study with, notes with Markdown fields as HTML and math in MathJax's delimiters, cards with their schedule and flags, media, and the review history unless it's left out) or CSV (note type, deck, tags, then the fields as written). `stats.export` writes the review log behind Stats for its range and scope as CSV, one row per answer.
- `library.export` writes the whole library as a library file (`.keiko`, storage.md §7): its rows, and unless left out the files they refer to that this device holds, for the interface to hand over. `library.import` replaces the library with one: the user types `replace`; the file is untrusted (each row is checked against its table's shape, timestamps more than a day ahead refused; its files must hash to their names and are kept only once the rows pass; nothing derived is read from it) and refused whole if anything in it is wrong. The library it replaces is backed up on the device. When the library is an account's, the account's on the server is replaced in the same step, as a new generation (the server keeps the library it replaced as a backup, as after a restore), so it needs a connection; a library that has synced with an account can't be replaced on the device alone. The file's files are stored only once every check that needs none has passed. It reports its progress and can be cancelled until the server switches; importing the file the library already is (on the account: what the server holds) changes nothing, and says so. It's not undoable, and clears the undo history.
- A server backup is a copy of the account's rows. `backup.restore` is not undoable through the bus; the library it replaces becomes a backup too. A user keeps as many backups as they like, one per point of the library, and deletes them themselves (`backup.delete`): nothing is deleted on its own. Restoring the backup the library is at changes nothing; Back up now there returns that backup. `backup.create`, `backup.restore` and `backup.delete` act on the server and write nothing on the device; the device sees a restore as a new generation at its next sync.

## onboarding

| Command | Title | Properties | Screens |
|---|---|---|---|
| `onboarding.complete` | Finish setup | writes, no undo, ai: never | O2, O3 |
| `onboarding.skip` | Skip for now | writes, no undo, ai: never | O3 |

Sync notes:
- `sync.local.discard` (Download from server) replaces this device's library with the account's: its changes not yet synced are lost. `sync.remote.overwrite` (Upload this device) replaces the account's library with this device's, as a new generation every other device downloads at its next sync. Both take a typed confirmation (the words `discard` and `overwrite`). A download backs up the library it replaces on the device and clears the undo history; an upload leaves this device's library as it is, and the server keeps the one it replaced as a backup.
- When the account's library was replaced (an upload from another device, a restore, a library file), a device with nothing pending downloads it by itself at its next sync; one with pending changes asks once: Upload or Download.
- Each row keeps the copy written last (its HLC): two devices editing the same note keep the later edit whole, and a delete loses to a later edit (the item comes back). Reviews and schedule changes are rows of their own, so grades from every device all count.
- Decks (by name within their parent), topics (by path), presets and note types (by name) made on two devices are one row: their ids come from their names.
