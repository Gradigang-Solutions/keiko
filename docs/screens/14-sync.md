# 14 · Sync

What the user sees when a device syncs. Sync works like Git with `pull --rebase`: remote changes are applied first, local changes are replayed on top, and there are no merge events. Full design: [`docs/architecture/sync.md`](../architecture/sync.md).

Mockups: [`docs/design/mockups/14-sync/`](../design/mockups/14-sync/) — `Y1` syncing, `Y2a` synced toast, `Y2b` synced changes, `Y3` conflicts, `MY3` conflicts (mobile).

---

## 1. Flow

| Step | Blocking | UI |
|---|---|---|
| Fetch remote changes | No | Y1 overlay when changes come in; otherwise nothing (sync state in the account line) |
| Apply remote + reapply local, save | **Yes** | Y1 overlay |
| Resolve conflicts (only if any) | **Yes** | Y3 dialog |
| Push | No | Y1 overlay until done, when changes came in |
| Done, no conflicts | No | Y2a toast → Y2b summary |

While blocked, the bus rejects every data-changing command and `review.start`; reading and navigation keep working. A sync never starts during a review session; it waits for the session to end. Y1 covers the screen for the whole of a sync that brings changes, download and upload included, so nothing is started on a library about to change; a sync with nothing coming in (only this device's changes going up) shows only in the account line.

## 2. Y1 · Syncing

Small centred dialog over the dimmed screen, not dismissable.

| Element | Behaviour |
|---|---|
| Shown | From the moment the download finds changes coming in until the sync is over (synced, stopped on conflicts, or failed), after 300 ms, so a quick one doesn't flash it. Also while applying incoming changes held for review, or after conflicts are resolved. |
| Title | "Syncing…" with the sync icon in an accent tile. |
| Steps | Only this sync's: Downloading changes ✓ · Applying remote changes · Reapplying your changes (when this device has changes) · Saving the changes · Uploading (when this device has changes). Each done, in progress (spinner) or to come, with "x / N" while the engine counts it: changes downloaded, rows applied (an import's batch counts each note, card and review it holds), changes reapplied and uploaded. Saving has no count (its commit is one step). |
| Progress bar | Overall progress: the steps done, plus the share of the current one. |
| Note | "Editing and reviews are paused for a moment. You can keep reading." |

## 3. Y2a · Synced toast

Bottom-right, light, auto-dismisses after a few seconds.

| Element | Behaviour |
|---|---|
| Icon + title | Green check, "Synced". |
| Summary | "46 changes from MacBook and Claude · 12 of yours reapplied on top. No conflicts." |
| View changes | Opens Y2b. |
| × | Dismiss. |

## 4. Y2b · Synced changes

Dialog (640 px). Header: "Synced changes" + time and counts.

Grouped by **source**, then by **type**:
- **MacBook Pro** (date range): reviews (count per deck), cards edited (expandable before → after per field), cards reset to new and given a due date, topics created, settings changed (old → new).
- **Claude via MCP** (proposal accepted on …): cards created, cards retagged.
- **This iPhone · reapplied on top**: reviews, edits.

Footer: "Every change is in your history and can be undone." · **Done**.

When "Rebase automatically" is **off**, the same summary appears **before** applying, with **Apply and reapply mine** (default), **Discard my local changes** and **Overwrite server**.

## 5. Y3 · Sync conflicts

Blocking dialog (720 px).

| Element | Behaviour |
|---|---|
| Header | Amber flag, "3 changes conflict", how many remote and local changes applied cleanly, "editing resumes once they're resolved". |
| Bulk row | "For all": **Keep all theirs** · **Keep all mine** · More options ▾ (Discard local changes · Overwrite server). |
| Conflict item | Title (card front or entity), field chip, two option cards **Theirs** (device, date, value) and **Mine** (device, date, value). Values in serif for content, mono for tags. |
| Dependent changes | Amber note when "Theirs" may also drop later local changes ("tag 12 cards with `biology::tca-yield`"): those touching what it touched; any that still apply are kept. |
| Edit vs delete | Badge "DELETED ON MACBOOK"; Theirs = card deleted, Mine = keep the card with your edit. |
| No longer applies | A change that fails on the new state, or that the server refused: the reason, and a single **Drop** instead of Theirs / Mine. An import's steps after it was aborted on another device show as one item per import ("Import of Spanish.apkg · aborted on iPhone"). |
| Does more now | A change that would now also delete or untag things ("also deletes 1 card added on MacBook"): the extra effects listed; **Mine** applies it as it now is, **Theirs** drops it. |
| Footer | "'Theirs' drops your change · 'Mine' reapplies it on top" · **Apply and sync**. |

## 6. Mobile (MY3)

Full screen: nav bar "3 conflicts" + More; summary sentence; Keep all theirs / Keep all mine; each conflict as stacked Theirs / Mine cards; dependent-change note; sticky **Apply and sync**.

## 7. Actions

| Action | Command |
|---|---|
| Sync now | `sync.run` |
| Apply incoming (manual mode) | `sync.incoming.apply` |
| Resolve one conflict | `sync.conflict.resolve` |
| Keep all mine / theirs | `sync.conflict.resolveAll` |
| Discard local changes | `sync.local.discard` |
| Overwrite server | `sync.remote.overwrite` |
| View synced changes | `ui.syncSummary.open` |
| Rebase automatically | `settings.sync.autoRebase.set` |

## 8. Open questions

1. ~~Where sync status lives when idle.~~ In the sidebar's account line, blocked included (decided).
2. Should incoming AI/MCP changes always be highlighted differently in Y2b?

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
