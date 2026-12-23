# Sync

Keiko is offline-first. Every device keeps a full copy of the library and works without a connection. Sync works the way Anki's does: devices exchange **rows**, and for each row **the newest write wins**. There is no history to merge, no replay and no conflict to resolve. When two libraries can't be reconciled that way (the account's library was replaced), the user picks one: **Upload** this device's or **Download** the server's.

Related: [data.md](data.md) (rows and derived tables) · [server.md](server.md#4-sync-api) (the HTTP API).

---

## 1. Concepts

| Term | Meaning |
|---|---|
| **Synced row** | A row of a synced table ([Rows](data.md#1-rows)), with the HLC of its last write. A removed row leaves a grave with its HLC. |
| **Pending** | A row (or grave) written on this device since it last reached the server. |
| **Server library** | Per user, the newest version of each synced row, each with the `seq` it was stored with: the order versions arrived in. |
| **Head** | The highest `seq` on the server. |
| **Cursor** | The `seq` this device has pulled up to. |
| **Generation** | Which library the server holds. Upload, an imported library file and a restored earlier version start a new one: the rows before don't continue into it. |

Only synced tables sync. Derived tables (schedules, counts, stats) are computed on each device from the synced rows; device tables (sessions, interactions, shortcuts, device settings, the account) never leave it.

---

## 2. The sync cycle

```
1. Pull    ask for the rows stored after the cursor, a page (about 4 MB) at a time;
           a page merges 1,000 rows per transaction ([Merging rows](#3-merging-rows)), then the cursor moves past it
2. Push    send pending rows, about 8 MB per request (never fewer than one row), the count moving after each;
           the server keeps each one newer than its own version and gives it the next seq;
           after each request, rows whose HLC didn't change meanwhile stop being pending;
           the device reads the next batch while a request is at the server, and marks the last
           one sent while the next goes up; rows written meanwhile among those read already go up
           in a last pass from the start
3. Done    a toast when something came in ("Synced · 46 changes")
```

- **Files go before their rows.** Before each push request (and each part of an upload), the device uploads the files its rows refer to (media, documents, images: [Files](server.md#5-files)) that it holds, several requests at once. A device that pulls a row whose file isn't there yet shows it missing until it arrives. Other devices fetch a file when it's opened, and in the background after a sync while "Sync media" (`sync.media`) is on.
- **Large downloads merge the rows only.** With 5,000 rows or more to come (a new device, a Download, a large import made elsewhere), the device marks its derived tables stale, merges each page in one transaction without them, and computes them once at the end, then tells the screens. Merged chunk by chunk, every chunk replayed the history of cards whose reviews arrive in random order, more of it as the download went on, and each commit cost more as the library grew. A download cut short leaves them stale: the next start computes them.
- **A device holding nothing downloads no graves**: it has nothing a removal could remove. The server says how many rows are left after the cursor (`left`), which is what the progress counts towards, not every version since.
- **Nothing locks.** A merge is an ordinary store transaction, serialized with commands like any other: the user keeps working while a sync runs. A large download (a new device, a Download) shows an overlay with progress (Y1) while its pages come down; each chunk of a page is its own transaction, so it never freezes the app, and the progress counts rows as they merge, files as they go up, then rows as they go up.
- **Everything is repeatable.** A pull cut short carries on from the last page kept. A push whose reply was lost is sent again: the server keeps only versions newer than its own, so nothing changes twice. A push whose cursor is the server's head moves the cursor past its own rows, so they don't come back on the next pull.
- One sync operation at a time per device: automatic syncs, Sync now, Upload and Download queue up.
- **Sync waits for the review session to end**, so the card on screen never changes under the user; a session's end triggers the sync it held back.

### 2.1 Triggers

After a review session ends · on app start and resume · on reconnect · every 10 minutes while active (not while live sync's channel is open, [Live sync](#22-live-sync)) · after a proposal is applied or rejected · `sync.run` (Sync now). Only when `settings.sync.auto` is on, except `sync.run`. With live sync on as well ([Live sync](#22-live-sync)): when the server says the library changed, and 1.5 s after the last write.

### 2.2 Live sync

`settings.sync.live` (off by default, kept on the device, never the AI's to change; shown under "Sync automatically" while that's on) keeps the devices in step as changes are made: a proposal from an MCP client shows within about a second, and edits leave as they're made. It only says *when* to sync: what a sync does is the cycle above, unchanged.

- **The channel.** While signed in with `sync.auto` and `sync.live` on, the app keeps the server's event stream open (`GET /sync/events`, [Live channel](server.md#41-live-channel)), read with `fetch` so a bearer token works as well as the cookie. Each event (`{ head }`) is a change stored by another session, or by an MCP client: the app syncs. A sync under way when it comes may have pulled already, so another follows it.
- **Writes leave soon after.** A command run that changed synced rows (not a sync's own) starts a sync 1.5 s later, each new write restarting the wait. While a review session is open on this device, they wait for its end, which syncs anyway.
- **Reconnecting.** Each connection first syncs, to catch up on what came while it was down. A dropped one reconnects after 1 s, twice as long each time up to 30 s, back to 1 s after a connection that held. Coming back online reconnects at once. The channel closes when either setting turns off or the account signs out.
- **Quiet.** A live sync shows no toast unless changes came in ("Synced · 3 changes"); one the user asks for, and failures, show as always.
- **Later**: the event's `head` lets a device skip the pull when its cursor is already there; the mobile app uses the same stream with its bearer token.

---

## 3. Merging rows

A row from the server replaces this device's version of it (row or grave) only if its HLC is higher. Otherwise nothing changes. Applying a row clears its `pending` mark: a newer version from elsewhere replaces a change made here that wasn't pushed yet. The derived tables follow in the same transaction ([Derived tables](data.md#2-derived-tables)).

The merge is order-independent: any devices, syncing in any order, end with the same rows, so with the same derived tables. What that means for the user:

| Here | Elsewhere | Result |
|---|---|---|
| Edit X | Edit X (later) | The later edit, whole: rows win whole, fields aren't merged |
| Edit X | Delete X (earlier) | X comes back, with the edit. Only the rows the edit wrote come back: a note edited after a delete elsewhere comes back without the cards that delete removed |
| Edit X (earlier) | Delete X | X is deleted |
| Grade card C | Grade card C | Both reviews count: each is a row of its own; the schedule replays them in time order |
| Create deck "French" | Create deck "French" | One deck: decks, topics, presets and note types take ids from their names |
| Set a setting | Set it too | The later change |
| Undo a change | Edited the same row since | Once the edit arrives, the change can't be undone: the step leaves the history and the edit stays ([Undo](data.md#5-undo)). Before it arrives, the undo wins as the later write |
| Tag a note | Tag the same note | The later tag set: tags are a field of the note |

---

## 4. Upload and Download

| Action | Command | Effect |
|---|---|---|
| **Download from server** | `sync.local.discard` | This device's library becomes the server's: a copy of it is kept on the device as an earlier version ([Earlier versions on each device](server.md#71-earlier-versions-on-each-device)), its synced and derived tables are emptied, and everything is pulled from 0. Changes not yet synced are lost (kept in that copy). Clears the undo history. |
| **Upload this device** | `sync.remote.overwrite` | The server's library becomes this device's: the device sends every synced row in parts of about 8 MB; the server holds them aside and switches to them, as a new generation, when the last part arrives. Rows written here during the upload stay pending and push at the next sync. |

Both are in Settings → Sync & account → Troubleshooting, and need a typed confirmation (`discard`, `overwrite`).

**When the server's library was replaced** (an upload from another device, an imported library file, a restored earlier version), the next pull says so. A device with nothing pending downloads the new library by itself. One with pending changes stops and asks once (Y3): **Download** (drop this device's changes) or **Upload** (replace the account's library with this device's). That's the only question sync ever asks.

### 4.1 A library made without an account

The first account that signs in attaches the library made without an account ([Offline-first accounts](server.md#34-offline-first-accounts)). An empty account takes it as it is: its rows push like any changes. An account with data asks first: keep the account's library (Download) or merge, which is an ordinary sync: the newest version of each row wins.

---

## 5. Server rules

- A pull returns the rows stored after the cursor, in `seq` order, about 4 MB per page, with whether more follow, how many rows are left from the cursor, the head and the generation; asked without graves, it leaves removals out. Asked with another generation than the server's, it starts from 0 and says the library was replaced.
- A push names the device's generation: if it's not the server's, the push is refused (`replaced`) and the device asks ([Upload and Download](#4-upload-and-download)). Otherwise each row is kept if the server has no version of it or an older one, and takes the next `seq`.
- Every row is checked before it's kept: a known table, the table's row shape, its id matching, an HLC no more than a day ahead of the server's clock. One bad row refuses the whole request, with the reason, so no device ever pulls a row it can't read.
- An upload arrives in parts, the first starting it (dropping any other unfinished one), each in order; the last replaces the library in the same step. The parts of an abandoned upload are dropped by the next one.
- The server never computes anything from the rows: no schedules, no counts. It keeps them, orders them, and backs them up.

---

## 6. Screens

| Screen | What it shows |
|---|---|
| Syncing | An overlay with progress while a large library (1,000 rows or more) comes down, but not over a review; no command waits |
| Synced | A toast when changes came in |
| Library replaced | Upload or Download, when the account's library was replaced while this device has changes |
| Sync & account | Sync now, Sync automatically, Sync media, and Troubleshooting (Upload, Download) |

---

## 7. Limits & edge cases

| Case | Behaviour |
|---|---|
| The server has rows this app can't read (a newer Keiko's) | Sync stops with "Update Keiko to sync". Changes stay pending; the next sync tries again. |
| The server's version (`Keiko-Version`) is outside the app's range, or it states none | Nothing is pushed: the first reply of a sync stops it ("Server needs an update"). Changes stay pending; each sync checks again. |
| The app's version is outside the server's range (`Keiko-Compatible-App`) | Nothing is pushed: the first reply of a sync stops it ("Update Keiko to sync"). Changes stay pending; each sync checks again. |
| A version or a newer app's rows stopped the sync | The profile picture has an amber outline, restarts included, until a sync works or the app is updated, and its menu says which side to update. A message shows only for a sync the user asked for. |
| The server runs a newer Keiko than the app, each in the other's range | Sync goes on. The profile picture is outlined until its menu is opened for that version, and the menu keeps the update: Reload on the web, which brings the server's release, or the release's page on GitHub in the Android app (Keiko RC is told of candidates only, Keiko of final versions only). |
| The Android app has no account signed in | It asks its server for its version (`/api/version`, without cookies or the page's address) at start and when back online, at most once a day. |
| The server refuses a pushed row (its time more than a day ahead) | The sync fails with the reason ("check this device's clock"); other rows already pushed stay pushed. |
| A remote HLC far ahead of this device's clock | Not followed by this device's clock (local timestamps would run ahead with it); servers refuse such rows anyway. |
| Device removed (`device.remove`) | Requests refused; the user signs in again; pending rows push then. |
| Two devices pushing at once | Both are kept: each row's newest version wins on the server, and each device pulls the other's. |
| Push accepted but the reply lost | The rows push again and change nothing; the next pull brings back the server's versions, the same as this device's. |
| Pull interrupted (app closed, offline) | The pages already merged stay; the next pull continues after them. |
| The generation changes while pulling | The pull starts over from 0 in the new generation (or stops to ask, with pending changes). |
| Live channel down (offline, server restarting) | The app reconnects with growing waits ([Live sync](#22-live-sync)) and syncs once connected; the other triggers carry on meanwhile. |
