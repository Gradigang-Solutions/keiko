# Sync

Keiko is offline-first. Every device keeps a full local copy and works without a connection. The server holds one **linear history** per user. Devices integrate with it the way Git does with `pull --rebase` and fast-forward-only `push`: there are **no merge events**, so the history only contains meaningful events.

---

## 1. Concepts

| Term | Meaning |
|---|---|
| **Event log** | Server-side, append-only, one stream per user. Each event has a server-assigned sequence number (`seq`). This order is canonical. |
| **Head** | The highest `seq` on the server. |
| **Base** | The `seq` a device last synced to. |
| **Pending commands** | Commands executed locally since the base, not yet accepted by the server. Stored with their original inputs: params, actor, clock time, generated ids. |
| **Local state** | Projection of (server events up to base) + (events produced by pending commands). |
| **Base tables** | The projection of the server events up to base alone, kept by the device next to its tables. A rebase replays on a scratch store that reads through to them and writes only what changes, then rewrites just those rows: its cost is the pulled events plus what's pending, not the whole history or state. |
| **Staged events** | Server events fetched since base but not yet rebased, kept in the device's store as they arrive, so an interrupted fetch resumes where it stopped. |
| **Epoch** | A history generation. A force push or a restored backup starts a new epoch. |

Commands are intents; events are facts. The server stores **events** (with the originating command id and actor as metadata). Devices **replay commands**, not events, when rebasing, so validation and business logic run against the new state.

---

## 2. The sync cycle

```
1. Fetch      background   pull server events after base, page by page, into the stage,
                             until a page says nothing more follows
2. Rebase     BLOCKING     one local transaction:
                             a. start from the base tables (state at base)
                             b. apply the staged server events
                             c. replay pending commands in order, with their original inputs
                             d. detect conflicts (§4)
3. Resolve    BLOCKING     only if conflicts: user decides (§5)
4. Push       background   send pending runs, oldest first, whole runs only, as many per request
                             as fit, each request "based on <head>" (the head the previous one returned)
                             server accepts only if <head> is still the head (fast-forward)
                             if rejected → back to 1 (runs already accepted stay pushed)
5. Done       notify       summary of incoming changes (§6)
```

**Files go before their events.** Before each push request (and each part of a force push), the device uploads the files its events refer to (media, documents, images: server.md §5) that it holds. The server doesn't check them: a device that fetches one not there yet shows it missing until it arrives. Other devices fetch a file when it's opened, and in the background after a sync while "Sync media" (`sync.media`) is on.

The base only moves when a rebase commits (to the last staged event it applied) or a push is accepted (to the head the server returns): never to a head the device hasn't fetched.

### 2.1 What "blocking" means

- Only steps 2 and 3. Fetching and pushing happen in the background.
- While blocked, the bus's **sync lock middleware** rejects every command flagged **S** (synced data) and `review.start`. `ui.*`, `nav.*` and queries keep working, so the user can still read.
- The UI shows a compact, non-dismissable "Syncing…" overlay with progress (§7, Y1).
- A sync never starts during a review session. If one is due, it waits for `review.end`. `review.start` while a sync is pending runs the sync first.

### 2.2 Triggers

After a review session ends · on app start and resume · on reconnect · every 10 minutes while active · `sync.run` (Sync now). Only when `settings.sync.auto` is on, except `sync.run`.

---

## 3. Replaying pending commands

- Each pending command is re-executed through the bus with its **original** `ctx.clock` time and its **original ids, by key**: a command asks for each id by what it's for (`note`, `card:1`, `topic:lang::verbs`), and a replay gets back the id recorded for that key. A review done offline keeps its original timestamp; a card created offline keeps its id, so later local commands that reference it still work, even when the replay takes a different branch (a topic it used to create now exists).
- Commands are replayed **in their original order**.
- **One exception: undo.** An undo has no params; its intent is "revert that run", so it's replayed as the compensating events it produced rather than re-executed. It's still checked against the new state: an undo that would leave something another device added since inside what it deletes (a card in the deck it removes, a highlight on the document) is a conflict to drop.
- **A change undone before it was pushed** cancels out with its undo: neither is replayed. An undo whose original change is dropped is dropped too.
- **Things created on both devices:** a topic (by path) or deck (by name within its parent) that a replayed command would create but already exists remotely is the same thing. The local copy merges into it, and later pending commands that refer to the local id are redirected to the existing one.
- **Dependency chains:** commands touching the same entity, or an entity created by an earlier pending command, form a chain. If a command in a chain is dropped (the user kept theirs), every later command in that chain is re-checked: it's kept if it still succeeds on its own, otherwise it's dropped with it, and the user is told as part of the same decision ("also drops: tag 12 cards with `biology::krebs`").
- A replayed command that fails validation (e.g. its target was deleted remotely) becomes a conflict (§4).
- **Imports** run as one command per step (import.md §6), its rows in a few batch events that conflicts read as the rows they hold, each replayed like any other, from the file, which stays on the device until its steps are pushed. A step replayed after its import was aborted on another device fails (§4) and is dropped.

---

## 4. What counts as a conflict

Only these. Everything else applies automatically.

| Local change | Remote change since base | Result |
|---|---|---|
| Set field F of entity X to *a* | Set field F of X to *b*, *a* ≠ *b* | **Conflict** |
| Set field F of X to *a* | Set field F of X to *a* | Identical — apply once, no conflict |
| Any change to X | Deleted X | **Conflict** (keep deletion / restore with my change) |
| Deleted X | Changed X | **Conflict** (keep their change / delete anyway) |
| Command now fails validation | — | **Conflict** (shown with the reason) |
| Replayed command would delete or untag more than it did | Added a card to the deleted deck, a tag the local "set" would remove | **Conflict** listing the extra effects (apply as it now is / drop) |
| Created topic / deck | Same path / same name in the same parent created | No conflict — merged into one |
| Restored X (undo of a delete) | Changed X since | **Conflict** per field, like any other change |
| Deleted X (undo of a create) | Added something to X since | **Conflict** (shown with the reason; drop the undo) |
| Different fields of the same entity | — | No conflict |
| A synced preference (a setting, a topic's pin) set to *a* | Set to *b* | No conflict — the later change (by HLC) wins: mine replays over theirs, or gives way to it unasked |
| Review of a card | Review of the same card | No conflict — both reviews are facts; scheduling is recomputed from all reviews in time order |
| Tag added / removed | Other tags added / removed | No conflict — set operations |
| New items, highlights, chat messages | — | Never conflict |

---

## 5. Resolving conflicts

Per conflict, the user picks:
- **Keep theirs** → the local command is dropped (and its dependent chain re-checked).
- **Keep mine** → the local command is applied, rebased on top of the remote changes.

Bulk actions: **Keep all mine** · **Keep all theirs**. A change that no longer applies offers only Drop, so "Keep all mine" leaves it open, to drop one by one.

The resolution screen is blocking (Y3). Clean, non-conflicting changes are already rebased and wait in the same transaction; resolving finishes the rebase and the push proceeds.

### 5.1 Dangerous actions

Behind "More options" on the conflict screen and in Settings → Sync & account → Troubleshooting:

| Action | Git analogue | Effect |
|---|---|---|
| **Discard local changes** | `reset --hard origin` | Drops all pending commands; local state is rebuilt from the server. Shows exactly what will be lost; backs up the pending changes first (the confirmed history is already on the server). |
| **Overwrite server with this device** | `push --force` | Starts a **new epoch** whose starting point is this device's state. The previous epoch stays restorable, as a backup the user deletes when they choose (unless a backup points there already). A large history is sent in parts; the server holds them aside and starts the new epoch only when the last part arrives. Other devices replay their own pending commands against the new epoch through the normal rebase. It names the epoch and head it replaces: if another device pushed since this one last fetched, the server refuses and the user syncs first. Never allowed while sync is blocked by a newer app's history, including after a restart. |

Both require typed confirmation.

---

## 6. After a sync

- **No conflicts (default):** a toast — "Synced · 46 changes from MacBook · 12 of yours reapplied · View".
- **View** opens the incoming-changes summary (Y2): grouped by **source** (device, or "Claude via MCP", "Ask AI"), then by **type**:
  - Reviews — counts per deck
  - Cards — created, edited (before → after per field), moved, suspended, deleted
  - Topics & material — created, renamed, material added
  - Decks — created, settings changed
  - Settings — changed values
- **Setting: "Rebase automatically"** (on by default). When off, every sync with incoming changes pauses at the summary and the user chooses **Apply and reapply mine** (default), **Discard my local changes**, or **Overwrite server**.

---

## 7. Screens

| Board | What it shows |
|---|---|
| Y1 · Syncing | Blocking overlay with fetch / apply / reapply progress |
| Y2 · Synced — incoming changes | Toast + grouped summary of remote changes |
| Y3 · Sync conflicts | Per-item choices, bulk keep mine/theirs, dependent chains, More options |
| 08g · Sync & account | Adds "Rebase automatically" and a Troubleshooting group |
| MY3 · Sync conflicts (mobile) | Same flow as a full-screen sheet |

---

## 8. Epochs

- An epoch id is attached to every event and to each device's base.
- A device whose base belongs to an older epoch can't fast-forward. Its pending commands are presented as a review list against the new epoch ("214 changes made before the restore — apply?"), same UI as conflicts.
- Triggers: force push, `backup.restore`, and importing a library file into an account's library (`library.import`, storage.md §11).

---

## 9. Server rules

- Accept a push only if `basedOn == head` (and the epoch matches); otherwise reject with the current head.
- A pull returns at most one page of events, in `seq` order, and says whether more follow; the device asks for the next page after the last `seq` it got.
- A push may carry only some of a device's pending runs: whole runs, the oldest first.
- A force push may arrive in parts. The server holds them aside and starts the new epoch only when the last part arrives, if the epoch and head it names are still current; the parts of an abandoned force push are dropped.
- Validate pushed events against the server projection; reject the batch if any event is invalid (the device rebases again). Invalid includes a malformed envelope (ids, actor, HLC), an event id already stored, and an HLC more than a day ahead of the server's clock: one bad event must never stop other devices from reading the stream.
- A force push is accepted only if the epoch and head it names are still current.
- A push carries the command runs that produced its events (command, params, actor, HLC and wall-clock time, time zone, ids by key), stored with them in the same step.
- Optionally re-execute the originating command server-side for authority from those runs (commands are deterministic: no wall clock, no random ids — §3).
- Projections are updated in the same transaction as the event insert.

---

## 10. Limits & edge cases

| Case | Behaviour |
|---|---|
| App version too old for the server's event schema | Sync blocked, "Update Keiko to sync". Pending commands stay in the local outbox. |
| Device removed (`device.remove`) | Pushes refused; user signs in again; pending commands offered for review. |
| Very long divergence (> 30 days) | Skip automatic rebase; present all pending commands for review. |
| Sync interrupted mid-rebase | The rebase commits in one atomic step; on failure the device keeps its pre-sync state and its staged events. |
| Fetch interrupted (app closed, offline) | The events already fetched stay staged; the next fetch continues after them. |
| The epoch changes while fetching | The staged events belong to the old epoch: they're dropped, and fetching starts over in the new one. |
| Two devices pushing at once | One fast-forwards; the other is rejected and rebases again. |
| Push accepted but the reply lost | The device's next fetch brings its own events back; it recognises them (same event ids) and counts those commands as pushed, not as remote changes. |
| Two sync operations on one device at once (automatic sync and Sync now, discard during a sync) | They queue: one fetch–rebase–push at a time. |
| A remote HLC far ahead of this device's clock | Not followed (local timestamps would run ahead with it); servers refuse such events anyway. |
