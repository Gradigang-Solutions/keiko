# 14 · Sync

What the user sees when a device syncs. Sync works like Anki's: devices exchange rows, and for each row the newest write wins. There's nothing to resolve; when the account's library was replaced, the user picks Upload or Download. Full design: [`docs/architecture/sync.md`](../architecture/sync.md).

Mockups: [`docs/design/mockups/14-sync/`](../design/mockups/14-sync/) — `Y1` syncing, `Y2a` synced toast. `Y2b` synced changes, `Y3` conflicts and `MY3` are from the rebase design and no longer apply.

---

## 1. Flow

| Step | UI |
|---|---|
| Pull the rows changed since the last sync | Y1 overlay when a large library comes down (a new device, a Download); otherwise the account line |
| Push this device's changes | The account line |
| Done | Y2a toast when changes came in |
| The account's library was replaced, this device has changes | Y3 dialog: Upload or Download |

Nothing locks: commands and reviews keep working while a sync runs. A sync never starts during a review session; it waits for the session to end, so the card on screen never changes under the user.

## 2. Y1 · Syncing

Small centred dialog over the dimmed screen, not dismissable.

| Element | Behaviour |
|---|---|
| Shown | While a download brings 1,000 rows or more, after 300 ms, so a quick one doesn't flash it; gone once the library is here. |
| Title | "Syncing…" with the sync icon in an accent tile. |
| Count | "Downloading changes · x / N": rows down of the server's. |
| Progress bar | The share of rows down. |
| Note | "Your library is coming down from your account. You can keep reading." |

## 3. Y2a · Synced toast

Bottom-right, light, auto-dismisses after a few seconds.

| Element | Behaviour |
|---|---|
| Icon + title | Green check, "Synced". |
| Summary | "46 changes from your other devices." |
| × | Dismiss. |

## 4. Y3 · Library replaced

Dialog (448 px), not dismissable: shown when a sync finds the account's library replaced (an upload from another device, a restored backup, an imported library file) while this device has changes not synced yet. A device without changes downloads the new library by itself, with no dialog.

| Element | Behaviour |
|---|---|
| Title | "Your account's library was replaced". |
| Body | How many changes this device holds, and that they wait for the choice. |
| Use the account's library | Download: this device's changes are dropped; a backup is kept on this device. Typed confirmation (`discard`). |
| Upload this device's library | Upload: the account's library becomes this device's; the server keeps the one it replaces as a backup. Typed confirmation (`overwrite`). |

## 5. Settings → Sync & account → Troubleshooting

**Download from server** and **Upload this device**, the same two actions, any time, with the same typed confirmations (08-settings.md).

## 6. Mobile

Y3 as a full-screen sheet with the two choices.

## 7. Actions

| Action | Command |
|---|---|
| Sync now | `sync.run` |
| Download from server | `sync.local.discard` |
| Upload this device | `sync.remote.overwrite` |

## 8. Open questions

1. ~~Where sync status lives when idle.~~ In the sidebar's account line, blocked included (decided).

## 9. Decisions log

- A change that no longer applies offers only **Drop**: keeping it can't succeed. **Keep all mine** leaves those open, to drop one by one.
- **Mine** on a change to something deleted elsewhere holds until the change is pushed: if another device syncs first, the next rebase restores it again rather than asking anew.
- "Does more now" conflicts list extra deletions and untaggings a replay would cause; a change undone before syncing never shows up (it cancels out).
- Import steps that no longer apply (the import was aborted elsewhere) are grouped per import.
- The previous epoch after a force push is kept as a backup the user deletes (no limit; none when a backup already points there).
- Sync status lives in the sidebar's account line: Synced · when, Syncing… (once the sync reports it, its step and count: "Downloading changes · 1,200 / 8,000"), Downloading media with a count after a sync brings files, Offline, N changes waiting, Changes conflict, Changes to review, Sign in (again) to sync, and **Update Keiko to keep syncing** when blocked. Clicking it opens the account menu: its first item syncs now, or opens what's waiting (conflicts, changes to review), or signs in; then the other accounts with a library on this device (switching opens that library), and Add an account. Sign out is in Settings → Sync & account.
- Keiko runs in one tab at a time: a rebase in one tab would race another tab's changes.
- Signing in with a library made without an account: an empty account takes the library as it is; when both hold changes, the user picks **Merge** (a rebase) or **Use the account's library** (this device's changes dropped, with a backup).
- Switching accounts works offline: back online, the library's account becomes the active one on its own (the switch was the choice). Otherwise, when the browser's active account isn't the open library's, the server refuses its syncs and a dialog asks: **Use Ada's account here** (the library syncs again; Ada signs in again if her session ended meanwhile) or **Go to Bob's library**. It can't be dismissed: the library doesn't sync until the user picks.
- Changed (M3b · F7, 2026-10-14): the account menu (sidebar and phone) drops Sign out; it's in Settings → Sync & account, which says what it does.
- Built (M3b · F4, 2026-10-14): Y1 counts each step as the engine reports it (downloaded of the server's, applied, reapplied, uploaded), the step in progress with "12 / 46", and fills its bar by them.
- Changed (M3b · F4, 2026-10-14, owner's request): a sync says how it went. Sync now (the account menu, Settings) toasts "Synced" when nothing came in (the changes toast says it when something did) and "You're offline…" when there's no connection; any sync that fails toasts "Sync failed" with the reason, once until a sync works again (automatic syncs run on start, when the tab comes back, every 10 minutes and after reviews, so a success toast for each would be noise).
- Built (M3b · F5, 2026-10-14, owner's note): incoming changes are one line per thing changed: a setting, a note's field, a deck or a topic changed several times shows once, from its first value to its last, and one changed back (the theme tried and put back) isn't listed.
- Preferences never conflict (milestone 6, step 2, 2026-10-15): a setting or a topic's pin changed on two devices goes to the later change, with no conflict screen. Appearance, the interface language and shortcuts don't sync at all.
- The blocking phase ends in one transaction (milestone 6, steps 5–8, 2026-10-16; storage.md §6): a rebase is built aside and committed in one SQLite transaction, so a sync cut off mid-rebase (the tab closed, a crash) changes nothing, and the next one starts again.
- Y1 for every sync that brings changes (2026-10-16, owner's request): the pulsing dot and the account line weren't enough to keep anyone from starting a review mid-import. Y1 shows from the download on, after 300 ms, with only the steps that sync goes through, and a Saving step for the commit, which can take seconds on a large library. Its counts come from the worker as the engine reports them (a status read waited for the step to end, so applying an import sat at "0 / 30" until it was over), and applying counts rows, not events (an import's 30 batch events hold 14,000 rows). The bus's lock is unchanged: it holds from the rebase, as before; during the download the overlay covers the screen, and a screen's keys (Space to start a review) don't reach behind it.
- A long sync shows how far it is (2026-10-16, owner's request): the account line names the step and its count while a sync runs, then "Downloading media · done / total" while the library's files come down after it (they used to come with no sign); a thin bar under the line fills as it goes, and on a phone the avatar carries a pulsing dot meanwhile.
- **Row sync** (2026-10-16, owner's decision): sync works like Anki's: rows, the newest write winning, Upload and Download for the rest. The rebase, its conflicts (Y3 as it was, MY3), the changes summary (Y2b), "Rebase automatically" and the lock while syncing are gone: they grew more complex with every bug found, and a large import could stop sync for good. What a user can lose: of two edits to the same item on two devices, the earlier one, whole; an edit made after a delete elsewhere brings the item back.
- Y1 shows only for a large download (1,000 rows or more): a sync that brings a few changes merges them in a moment, with nothing locked meanwhile.
- Y3 is now the one question sync asks: the account's library was replaced while this device has changes. **Use the account's library** (Download) or **Upload this device's library** (Upload), each with its typed confirmation.
- The account line: Synced · when, Syncing… (with the step and its count), Downloading media with a count, Offline, N changes waiting, Your account's library was replaced, Sign in (again) to sync, and **Update Keiko to keep syncing** when blocked.
