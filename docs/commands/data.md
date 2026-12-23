# account · device · sync · import · export · library · stats · onboarding

Data lifecycle and account. Most are `ai: never`: the AI and MCP don't sign out, sync, delete accounts or restore earlier versions.

## account & device

| Command | Title | Properties |
|---|---|---|
| `account.signIn` | Sign in | writes, no undo, ai: never |
| `account.useOffline` | Use without an account | writes, no undo, ai: never |
| `account.profile.update` | Edit profile | writes, no undo, long, ai: never |
| `account.signOut` | Sign out | writes, no undo, confirm, ai: never |
| `account.delete` | Delete account | confirm, long, ai: never |
| `account.signInMethod.remove` | Remove sign-in method | confirm, ai: never |
| `account.passkey.rename` | Rename passkey | ai: never |
| `library.detach` | Keep on this device only | writes, no undo, ai: never |
| `device.register` | Register this device | long, ai: never |
| `device.reminders.set` | Set this device’s reminders | long, ai: never |
| `device.remove` | Remove device | confirm, ai: never |
| `connection.remove` | Disconnect app | confirm, ai: never |

Notes:
- `account.delete`, `device.register` and `device.remove` act on the server and write nothing on the device. Deleting needs a fresh sign-in (a session under 10 minutes old); removing a device signs it out for good, and removing it again changes nothing. A device registers itself after each sign-in, and registering again changes nothing.
- `account.signInMethod.remove` removes a passkey or a linked provider from the account on the server, writing nothing on the device. It needs a fresh sign-in, the account's last way to sign in is refused, and removing one already gone changes nothing. Adding one (a passkey, or linking a provider from its own page) is the interface's ceremony, not a command; it needs a fresh sign-in too, and a linked provider keeps the account's email as it is.
- `account.passkey.rename` renames one of the account's passkeys on the server, writing nothing on the device; renaming it again changes nothing. Only passkeys have names: a linked provider shows as the provider.
- `device.reminders.set` gives the server what it needs to remind this device (its push subscription, its reminder times, time zone and language), or tells it the device takes none; the device sends it again at each start, sync and change of its reminder settings, and sending the same again changes nothing.
- `connection.remove` disconnects an app (an MCP client the user allowed: [Sessions and devices](../architecture/server.md#33-sessions-and-devices)) on the server, writing nothing on the device: its consent and tokens go, so its next call is refused and connecting it again asks the user to allow it. What it proposed stays pending. Disconnecting it again changes nothing. Allowing an app is the connect page's ceremony, not a command.
- Signing in is the interface's ceremony (a provider's page, a passkey, a recovery key): it can wait on the user for minutes, so no command runs it. `account.signIn` records the account it ended with in the open library: the library is that account's from then on ([Offline-first accounts](../architecture/server.md#34-offline-first-accounts)). The interface opens each account's own library first, so another account's is refused only as a safety net. `account.signOut` keeps the library and ends the open account's session only; other accounts stay signed in.
- `library.detach` keeps the library on this device after its account was deleted: it's used without an account from then on, every row this device's to push again, so an account that signs in later takes it whole, as a library made without an account. Refused while an account is signed in. Removing the library from the browser instead is the interface's (the registry of the device's libraries), not a command.
- `account.profile.update` renames the account, or changes its picture, on the server and records them on the device. A picture is a file on the device (cropped to a square by Edit profile), uploaded to the user's files and set as the account's picture; null removes it. After a passkey sign-up, onboarding asks for the name.

## sync

See `docs/architecture/sync.md`. A sync pulls the rows changed on the server, keeps the newest copy of each, then pushes this device's changed rows. Nothing blocks while it runs: merges are ordinary transactions, and a review session keeps going.

| Command | Title | Properties |
|---|---|---|
| `sync.run` | Sync now | long, ai: never |
| `sync.local.discard` | Download from server | confirm, long, ai: never |
| `sync.remote.overwrite` | Upload this device | confirm, long, ai: never |

Sync otherwise runs on its own (after sessions, on start and resume, on reconnect, every 10 minutes, after a proposal is applied or rejected) when `settings.sync.auto` is on; with `settings.sync.live` on too, also when the server says the library changed and soon after each write, and no longer every 10 minutes ([Live sync](../architecture/sync.md#22-live-sync)).

## import · export · library

| Command | Title | Properties |
|---|---|---|
| `import.run` | Import | writes, no undo, long, ai: never |
| `import.abort` | Abort import | writes, no undo, confirm, long, ai: never |
| `export.run` | Export | long, ai: never |
| `library.export` | Export library file | long, ai: never |
| `library.import` | Import library file | confirm, long, ai: never |
| `library.version.restore` | Restore an earlier version | confirm, long, ai: never |
| `library.deleted.purge` | Clear deleted items | writes, no undo, confirm, long, ai: never |
| `library.compact` | Compact the library | writes, no undo, confirm, ai: never |
| `stats.export` | Export stats | long, ai: never |

Notes:
- An import (Anki `.apkg` / `.colpkg`, import.md) runs as steps, each one `import.run` call: a setup (note types, decks, presets), media and notes in batches, then the finish. The app's import driver runs them in turn with progress and cancel; an interrupted import resumes from where it stopped, and a step repeated changes nothing. One import at a time: a new one can't start while another is unfinished (or aborted with removal under way). Only the decks chosen bring cards; their parent decks are made but bring none of their own. A media file whose name holds other content is kept under a name of its own, and the notes and the note types the import makes (templates, styling) follow it.
- A finished import isn't undone: its notes are ordinary data. Until it finishes, `import.abort` removes what it brought (notes, cards, the history it added, and the decks, presets, note types, topics and media it created that nothing else uses); steps arriving after an abort, from another device too, no longer apply.
- Anki's day rollover isn't imported: Keiko keeps your day start. Each preset the import makes uses FSRS or SM-2 as the Anki collection did.
- `library.deleted.purge` deletes for good what was deleted, as `deck.purge` does for one deck: every deleted card with its reviews and schedule changes, the notes left without a live card, the deleted decks no live card or deck needs, and the media no live note or note type refers to (as their fields, templates and styling name a file: `src` and the like, `[sound:…]`, Markdown, CSS `url(…)`; a name starting with `_` always counts as used, as in Anki, since templates may build it), removed in bulk. Stats stop counting them and the space is freed: the device then lets go of the files nothing refers to any more (as after `deck.purge`), and the server deletes them from the account's storage once a day, a day after nothing refers to them (rows, backups, an unfinished upload, the account's picture). It can't be undone and empties the undo history.
- `library.compact` frees the space applied and rejected proposals take: each keeps what was proposed, which items were included and the ids they made, but of the rows its items' dry runs wrote only the cards' and schedule changes' (what `proposal:` search and the impact view read). A bulk retag stores every note twice, so closed ones can be most of a library. Pending proposals stay whole. A proposal closes this way already; this is for those closed before. Repeating it changes nothing, and it can't be undone. The sync after it lets the server compact the library file.
- `export.run` writes everything, a deck (with its subdecks) or a topic (its notes) as a file on the device for the interface to hand over: an Anki package (`.apkg`, the schema Anki 2.1 wrote, which every Anki imports: note types, decks, a preset per set of settings the decks study with, notes with Markdown fields as HTML and math in MathJax's delimiters, cards with their schedule, flags and positions (a new card's as its Anki due, a studied card's as its original position, suspended cards keeping theirs), the media the notes and note types name (a font the styling loads too), and the review history unless it's left out) or CSV (note type, deck, tags, then the fields as written). `stats.export` writes the review log behind Stats for its range and scope as CSV, one row per answer.
- `library.export` writes the whole library as a library file (`.keiko`, [The library file](../architecture/storage.md#7-the-library-file)): its rows, and unless left out the files they refer to that this device holds, for the interface to hand over. `library.import` replaces the library with one: the user types `replace`; the file is untrusted (each row is checked against its table's shape, timestamps more than a day ahead refused; its files must hash to their names and are kept only once the rows pass; nothing derived is read from it) and refused whole if anything in it is wrong. The library it replaces is backed up on the device. When the library is an account's, the account's on the server is replaced in the same step, as a new generation (the server keeps the library it replaced as a backup, as after a restore), so it needs a connection; a library that has synced with an account can't be replaced on the device alone. The file's files are stored only once every check that needs none has passed. It reports its progress and can be cancelled until the server switches; importing the file the library already is (on the account: what the server holds) changes nothing, and says so. It's not undoable, and clears the undo history.
- Before the library is replaced on a device (a download, a library file, a restore), the device keeps a copy of it, the last three: its **earlier versions** (`library.version.list`: when, and what replaced it). `library.version.restore` makes one the library again, as `library.import` does a library file's (typed `replace`; with `account`, the server's too, as a new generation every device follows), the library replaced kept first as an earlier version in turn. There are no backups on the server.

## stats

| Command | Title | Properties |
|---|---|---|
| `stats.card.add` | Add stats card | writes, ai: propose |
| `stats.card.update` | Edit stats card | writes, ai: propose |
| `stats.card.move` | Move stats card | writes, ai: propose |
| `stats.card.delete` | Remove stats card | writes, ai: propose |
| `stats.layout.arrange` | Arrange stats page | writes, ai: propose |
| `stats.layout.set` | Set stats page layout | writes, ai: never |
| `stats.layout.reset` | Reset stats page | writes, ai: propose |

The Stats page is a list of cards, each of a kind with its own size and options, laid out in order on four columns. A card follows the page's range and deck or topic unless it has its own. The list is one synced row of settings, so the later change wins whole; until the first change there is none, and the default cards show (fewer on a phone). A card this version doesn't know (its kind or an option) isn't shown, and edits to the others keep it as it is. `stats.layout.set` puts back a whole page read earlier; `stats.layout.reset` goes back to the default cards.

## onboarding

| Command | Title | Properties |
|---|---|---|
| `onboarding.complete` | Finish setup | writes, no undo, ai: never |
| `onboarding.skip` | Skip for now | writes, no undo, ai: never |

Onboarding notes:
- `onboarding.state.get` says whether the library is set up: the step finished or skipped on this device, or a library holding something (a deck or an import), read from the rows as they are; nothing is written for a library that fills. It also gives what the first-run step weighs for an account's library that never synced (signed in, auto sync, ever synced); what the server holds is the interface's to ask.

Sync notes:
- `sync.local.discard` (Download from server) replaces this device's library with the account's: its changes not yet synced are lost. `sync.remote.overwrite` (Upload this device) replaces the account's library with this device's, as a new generation every other device downloads at its next sync. Both take a typed confirmation (the words `discard` and `overwrite`). A download backs up the library it replaces on the device and clears the undo history; an upload leaves this device's library as it is.
- When the account's library was replaced (an upload from another device, a restore, a library file), a device with nothing pending downloads it by itself at its next sync; one with pending changes asks once: Upload or Download.
- Each row keeps the copy written last (its HLC): two devices editing the same note keep the later edit whole, and a delete loses to a later edit (the item comes back). Reviews and schedule changes are rows of their own, so grades from every device all count.
- Decks (by name within their parent), topics (by path), presets and note types (by name) made on two devices are one row: their ids come from their names.
