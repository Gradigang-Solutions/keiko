# account · device · sync · import · export · backup · stats · onboarding

Data lifecycle and account. Most are **H**: the AI and MCP don't sign out, sync, delete accounts or restore backups.

## account & device

| Command | Title | Flags | Screens |
|---|---|---|---|
| `account.signIn` | Sign in | L H A | O1, MO1 |
| `account.useOffline` | Use without an account | L H | O1, MO1 |
| `account.profile.update` | Edit profile | L H A | 08g, O1 |
| `account.signOut` | Sign out | L H D | 08g |
| `account.delete` | Delete account | R H D A | 08g |
| `device.register` | Register this device | R H A | after sign-in |
| `device.remove` | Remove device | R H D | 08g |

Notes:
- `account.delete`, `device.register` and `device.remove` act on the server and write nothing on the device. Deleting needs a fresh sign-in (a session under 10 minutes old); removing a device signs it out for good, and removing it again changes nothing. A device registers itself after each sign-in, and registering again changes nothing.
- Signing in is the interface's ceremony (a provider's page, a passkey, a recovery key): it can wait on the user for minutes, so no command runs it. `account.signIn` records the account it ended with in the open library: the library is that account's from then on (server.md §3.4). The interface opens each account's own library first, so another account's is refused only as a safety net. `account.signOut` keeps the library and ends the open account's session only; other accounts stay signed in.
- `account.profile.update` renames the account, or changes its picture, on the server and records them on the device. A picture is a file on the device (cropped to a square by Edit profile), uploaded to the user's files and set as the account's picture; null removes it. After a passkey sign-up, onboarding asks for the name.

## sync

See `docs/architecture/sync.md`. Rebase and conflict resolution are blocking; while they run, the sync lock middleware rejects every **S** command and `review.start`.

| Command | Title | Flags | Screens |
|---|---|---|---|
| `sync.run` | Sync now | L H A | 08g, toast |
| `sync.incoming.apply` | Apply and reapply my changes | L H A | Y2 (when "Rebase automatically" is off) |
| `sync.conflict.resolve` | Resolve conflict | L H | Y3, MY3 |
| `sync.conflict.resolveAll` | Keep all mine / Keep all theirs | L H | Y3, MY3 |
| `sync.local.discard` | Discard local changes | L H D A | Y3 More options, 08g Troubleshooting |
| `sync.remote.overwrite` | Overwrite server with this device | L H D A | Y3 More options, 08g Troubleshooting |

Sync otherwise runs on its own (after sessions, on start and resume, on reconnect, every 10 minutes) when `settings.sync.auto` is on.

## import · export · backup

| Command | Title | Flags | Screens |
|---|---|---|---|
| `import.run` | Import | S H A | 15 (from 08h, 05, O2, E1) |
| `import.abort` | Abort import | S H D A | 15, 01, 08h |
| `export.run` | Export | L H A | 08h |
| `library.export` | Export library file | L H A | 08h |
| `library.import` | Import library file | L H D A | 08h |
| `backup.create` | Back up now | R H A | 08h |
| `backup.restore` | Restore backup | R H D A | 08h |
| `backup.delete` | Delete backup | R H D A | 08h |
| `stats.export` | Export stats | L H A | 07 |

Notes:
- An import (Anki `.apkg` / `.colpkg`, import.md) runs as steps, each one `import.run` call: a setup (note types, decks, presets), media and notes in batches, then the finish. The app's import driver runs them in turn with progress and cancel; an interrupted import resumes from where it stopped, and a step repeated changes nothing. One import at a time: a new one can't start while another is unfinished (or aborted with removal under way). Only the decks chosen bring cards; their parent decks are made but bring none of their own.
- A finished import isn't undone: its notes are ordinary data. Until it finishes, `import.abort` removes what it brought (notes, cards, the history it added, and the decks, presets, note types, topics and media it created that nothing else uses); steps arriving after an abort, from another device too, no longer apply.
- Anki's day rollover isn't imported: Keiko keeps your day start. Each preset the import makes uses FSRS or SM-2 as the Anki collection did.
- `export.run` writes everything, a deck (with its subdecks) or a topic (its notes) as a file on the device for the interface to hand over: an Anki package (`.apkg`, the schema Anki 2.1 wrote, which every Anki imports: note types, decks, a preset per set of settings the decks study with, notes with Markdown fields as HTML and math in MathJax's delimiters, cards with their schedule and flags, media, and the review history unless it's left out) or CSV (note type, deck, tags, then the fields as written). `stats.export` writes the review log behind Stats for its range and scope as CSV, one row per answer.
- `library.export` writes the whole library as a library file (`.keiko`, storage.md §11): its log and projections, and unless left out the files its log refers to that this device holds, for the interface to hand over. `library.import` replaces the library with one: the user types `replace`; the file is untrusted (its log is checked as a push is, timestamps more than a day ahead included; its files must hash to their names and are kept only once the log passes; its projections are never read) and refused whole if anything in it is wrong. The library it replaces is backed up on the device. When the library is an account's, the account's on the server is replaced in the same step, as a new epoch (the server keeps the history it replaced as a backup, as after a restore), so it needs a connection; a library that has synced with an account can't be replaced on the device alone. Nothing else changes the library meanwhile (the sync lock is held); a command already running then is kept, pending on top of the imported library (in the backup only if it can't apply there). The file's files are stored only once every check that needs none has passed. It reports its progress and can be cancelled until the server switches; importing the file the library already is (on the account: what the server holds) changes nothing, and says so. It's not undoable, and clears the undo history.
- `backup.restore` is not undoable through the bus; the history it replaces becomes a backup too. A user keeps as many backups as they like, one per point in the history, and deletes them themselves (`backup.delete`): nothing is deleted on its own. Restoring the backup the history is at changes nothing; Back up now there returns that backup. `backup.create`, `backup.restore` and `backup.delete` act on the server and write nothing on the device; the device sees a restore as an epoch change at its next sync.

## onboarding

| Command | Title | Flags | Screens |
|---|---|---|---|
| `onboarding.complete` | Finish setup | L H | O2, O3 |
| `onboarding.skip` | Skip for now | L H | O3 |

Sync notes:
- `sync.local.discard` and `sync.remote.overwrite` take a typed confirmation: the words `discard` and `overwrite`.
- Conflict resolution continues by itself once every conflict has a decision (the interface collects the choices and sends them on **Apply and sync**). A change that still fails after "Mine" comes back as a conflict with the reason. A change that no longer applies can only be dropped: both choices drop it, so the screen offers just "Drop".
- "Mine" on a change to something deleted remotely restores everything that change touched; when its deck, topic or document is gone too, it becomes a conflict with that reason.
- The incoming summary groups changes by device, and by proposal for changes applied from one.
- A change undone before it was pushed cancels out with its undo: neither is replayed nor pushed.
- Replayed on the new state, a change that would delete or untag more than it did (deleting a deck that now holds a card added elsewhere, setting tags that would remove one added elsewhere) is a conflict listing the extra effects: "Mine" applies it as it now is, "Theirs" drops it.
- A topic (by path) or deck (by name within its parent) created on both devices becomes one: the local copy merges into the existing one, and later local changes that referred to it land on the merged one.
- A change the server refuses becomes a conflict with the server's reason, to drop; the rest still syncs.
- "Also drops" lists the later changes that touch what a dropped change touched; the ones that still apply on their own are kept.
- Restoring a deleted copy (undoing a delete, or "Mine" on one) counts as a change to every field of it, so it conflicts with edits made elsewhere since instead of overwriting them.
- Renaming or merging a topic moves tags to the new path; that's not an untagging, so it doesn't raise a "does more now" conflict.
