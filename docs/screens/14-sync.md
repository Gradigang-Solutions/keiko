# 14 · Sync

What the user sees when a device syncs. Sync works like Anki's: devices exchange rows, and for each row the newest write wins. There's nothing to resolve; when the account's library was replaced, the user picks Upload or Download. Full design: [`docs/architecture/sync.md`](../architecture/sync.md).

Mockups: [`docs/design/mockups/14-sync/`](../design/mockups/14-sync/) — `Y1` syncing, `Y2a` synced toast. Y3 (library replaced) has no mockup: it's a dialog of two choices.

---

## 1. Flow

| Step | UI |
|---|---|
| Pull the rows changed since the last sync | Y1 when the user asked for the sync (Sync now), or when a large library comes down (a new device, a Download); otherwise the account line |
| Push this device's changes | Y1 when asked for; the account line |
| Done | Y2a toast when changes came in |
| The account's library was replaced, this device has changes | Y3 dialog: Upload or Download |

Nothing locks: commands and reviews keep working while a sync runs. A sync never starts during a review in progress (a session not ended, started this study day); it waits for the session to end, so the card on screen never changes under the user. Sync now asked for meanwhile says so ("A review is in progress: Keiko syncs once it ends."). A session left open from an earlier study day (the app closed mid-review) holds nothing back: automatic, live and after-write syncs run again.

## 2. Y1 · Syncing

Small centred dialog over the dimmed screen.

| Element | Behaviour |
|---|---|
| Shown | From the moment the user asks for a sync (Sync now, in the account menu or Settings), whatever the sync waits on first, until it ends; and on its own while a download brings 1,000 rows or more, till the library is here and its cards prepared. Either way after 300 ms, so a quick one doesn't flash it. |
| Title | "Syncing…" with the sync icon, turning, in an accent tile. |
| Step | "Getting ready…" until the sync names its step, then the step and its count: "Downloading changes · x / N", after a large download "Preparing your cards · x / N", "Uploading media · x / N", "Uploading · x / N". |
| Progress bar | The step's share; its track pulses while the count is unknown. |
| Hide | For a sync the user asked for: "You can keep using Keiko meanwhile." and **Hide** (or Esc, or a tap outside); the sync goes on, the account line and the avatar's dot showing it. The dialog of a library coming down on its own can't be hidden. |

## 3. Y2a · Synced toast

Bottom-right (top on a phone), light, after every sync that works (automatic ones too; a live sync only when changes came in), gone after 1.2 seconds.

| Element | Behaviour |
|---|---|
| Icon + title | Green check, "Synced". |
| Summary | "46 changes from your other devices." |
| × | Dismiss. |

## 4. Y3 · Library replaced

Dialog (448 px), not dismissable: shown when a sync finds the account's library replaced (an upload from another device, a restored earlier version, an imported library file) while this device has changes not synced yet. A device without changes downloads the new library by itself, with no dialog.

| Element | Behaviour |
|---|---|
| Title | "Your account's library was replaced". |
| Body | How many changes this device holds, and that they wait for the choice. |
| Use the account's library | Download: this device's changes are dropped; a backup is kept on this device. Typed confirmation (`discard`). |
| Upload this device's library | Upload: the account's library becomes this device's; your other devices follow at their next sync, each keeping a copy of its library first (an earlier version). Typed confirmation (`overwrite`). |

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

## 8. Decisions log

- **Row sync** (2026-10-16, owner's decision): sync works like Anki's: rows, the newest write winning, Upload and Download for the rest; no conflicts to resolve, no changes to review, nothing locked while syncing. What a user can lose: of two edits to the same item on two devices, the earlier one, whole; an edit made after a delete elsewhere brings the item back. A setting or a topic's pin changed on two devices goes to the later change; Appearance, the interface language and shortcuts don't sync at all.
- Y3 is the one question sync asks: the account's library was replaced while this device has changes. **Use the account's library** (Download) or **Upload this device's library** (Upload), each with its typed confirmation.
- Y1 shows only for a large download (1,000 rows or more): a sync that brings a few changes merges them in a moment.
- A sync's count follows its work (2026-10-16, owner's report: the count sat at 0 while media uploaded, and moved once per page on a phone): Downloading changes counts rows as they merge, 1,000 at a time; Uploading media counts the files this device sends before its rows, as their batches (several at once) finish; Uploading counts the rows.
- A large download shows the cards being prepared as a step of its own (2026-10-18, owner's report: the dialog sat at 100% while the device computed every schedule, 17 s on a phone for a 190,000-row library): "Preparing your cards · x / N", counted in cards.
- Sync status lives in the sidebar's account line: Synced · when, Syncing… (the step and its count: Downloading changes, Preparing your cards, Uploading media, Uploading), Downloading media with a count after a sync brings files, Offline, N changes waiting, Your account's library was replaced, Sign in (again) to sync, and **Update Keiko to keep syncing** when blocked. A thin bar under the line fills while a sync or the media download runs; on a phone the avatar carries a pulsing dot meanwhile. Clicking the line opens the account menu: its first item syncs now or signs in; then, under "On this device", the other accounts with a library on this device and the libraries without an account, by their name with "On this device only" (switching opens that library), and Add an account, whose dialog also offers "Use offline, without an account": a new library without an account ("Library 2", renamed in Settings), opening on How to start; last, **Manage account** opens Settings › Sync & account. Sign out is only in Settings → Sync & account, which says what it does (from the account menu it seemed to do nothing).
- A sync says how it went (owner's request): Sync now toasts "Synced" when nothing came in (the changes toast says it when something did) and "You're offline…" when there's no connection; any sync that fails toasts "Sync failed" with the reason, once until a sync works again.
- Keiko runs in one tab at a time: the library's database is opened exclusively by one tab's worker.
- Signing in with a library made without an account: an empty account takes the library as it is; when both hold changes, the user picks **Merge** (the newest version of each item kept) or **Use the account's library** (this device's changes dropped, with a backup).
- Switching accounts works offline: back online, the library's account becomes the active one on its own (the switch was the choice). Otherwise, when the browser's active account isn't the open library's, the server refuses its syncs and a dialog asks: **Use Ada's account here** (the library syncs again; Ada signs in again if her session ended meanwhile) or **Go to Bob's library**. It can't be dismissed: the library doesn't sync until the user picks.
- Changed (2026-10-17, owner's note): a browser holds several libraries without an account, each with a name: Add an account offers "Use offline, without an account" (a new one, named "Library 2" and so on), Settings renames and removes them, and the account menu lists them under "On this device" with the accounts. Before, a second one only came from deleting an account and keeping its library.
- Changed (2026-10-17, owner's note): the texts no longer say the server keeps a backup (gone since earlier versions replaced server backups): replacing or uploading says each device keeps a copy of its own library first.
- Changed (2026-10-17, owner's report: after deleting most decks for good, Sync now on a phone seemed to do nothing for minutes, no dot, until the library was replaced from the account): a sync the user asks for opens Y1 at once, saying it's getting ready until its first step, with Hide; the avatar's dot pulses from the moment it's asked for. What held it: the device letting go of the deleted decks' media rewrote its files database in one go after each deletion (`architecture/storage.md` §2), the worker answering nothing meanwhile; it now goes a few files and pages at a time.
- Changed (2026-10-17, owner's report: 38,000 changes showed "Uploading · 0 / 38,000" until the sync was over): a push goes about 128 KB at a time and its count moves after each request, up to the total; 38,000 removals had fit in one 8 MB request.
- Changed (2026-10-17, owner's comparison: with 128 KB requests a large import's push was noticeably slower): pushes are about 8 MB again; the count still moves after each request.
- Changed (2026-10-17, owner's request): every sync that works toasts "Synced", automatic ones too (on start, when the tab comes back, every 10 minutes, after reviews, after a proposal is applied or rejected), and the synced toasts show for 1.2 seconds, not 4. Offline and failures are unchanged.
- Changed (2026-10-17, owner's request): coming back to the tab syncs only when the last sync is 10 minutes old or more (as the timer would); switching away and back (Alt-Tab) no longer syncs each time.
- Added (2026-10-19, owner's request): **Manage account** at the bottom of the account menu, below Add an account, opening Settings › Sync & account.
- The account menu's actions have icons (2026-10-19, owner's request): its first item's (sign in, what's waiting, sync now), Add an account and Manage account, each as wide as the accounts' pictures so every label lines up.
- Changed (2026-10-20, owner's report): with automatic sync on, applying a proposal or rejecting it whole syncs at once (after a sync under way, which may have pushed before it). The owner applied a proposal and asked the AI for a change before the next sync: the AI still saw the proposal pending, withdrew it and proposed again without it.
- Added (2026-10-20, owner's choices): **Live sync** (`sync.live`, off by default, under Sync automatically while that's on): the app keeps the server's event stream open, so a change from another device or a connected app (an MCP proposal) arrives within about a second, and this device's writes go 1.5 s after the last one (`architecture/sync.md` §2.2). Server-sent events, not a WebSocket: the server only tells. A live sync toasts only when changes came in ("Synced" for nothing would show after every edit); Sync now and failures toast as before.
- Changed (2026-10-20, owner's request): while live sync's channel is open, the 10-minute sync stops: the server's events keep the device up to date. Coming back to the tab still syncs when the last sync is 10 minutes old (a stream can die silently while the computer sleeps).
- Fixed (2026-10-21, audit F04): one rule for "a review is in progress" (`review.session.state.get`'s `inProgress`: not ended, started this study day), used by `sync.run`, live sync's after-write sync and Home. Live sync checked for any session not ended: one left open by a closed tab stopped writes from going out, for days. A Sync now held back by a review now says why instead of nothing.
