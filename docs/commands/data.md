# account · device · sync · import · export · backup · stats · onboarding

Data lifecycle and account. Most are **H**: the AI and MCP don't sign out, sync, delete accounts or restore backups.

## account & device

| Command | Title | Params | Returns | Flags | Screens |
|---|---|---|---|---|---|
| `account.signIn` | Sign in | `{ method: 'apple' \| 'google' \| 'email', email?: string }` | `{ userId }` | L H A | O1, MO1 |
| `account.useOffline` | Use without an account | — | — | L H | O1, MO1 |
| `account.profile.update` | Edit profile | `{ name?: string, email?: string }` | — | S U H | 08g |
| `account.signOut` | Sign out | — | — | L H D | 08g |
| `account.delete` | Delete account | `{ confirmation: string }` (typed email) | — | S H D A | 08g |
| `device.remove` | Remove device | `{ deviceId }` | — | S H D | 08g |

## sync

See `docs/architecture/sync.md`. Rebase and conflict resolution are blocking; while they run, the sync lock middleware rejects every **S** command and `review.start`.

| Command | Title | Params | Returns | Flags | Screens |
|---|---|---|---|---|---|
| `sync.run` | Sync now | — | `{ status: 'synced' \| 'conflicts' \| 'awaitingReview', incoming: number, reapplied: number }` | L H A | 08g, toast |
| `sync.incoming.apply` | Apply and reapply my changes | — | `{ incoming: number, reapplied: number, conflicts: number }` | L H A | Y2 (when "Rebase automatically" is off) |
| `sync.conflict.resolve` | Resolve conflict | `{ conflictId, keep: 'mine' \| 'theirs' }` | `{ alsoDropped: string[] }` (dependent commands) | L H | Y3, MY3 |
| `sync.conflict.resolveAll` | Keep all mine / Keep all theirs | `{ keep: 'mine' \| 'theirs' }` | — | L H | Y3, MY3 |
| `sync.local.discard` | Discard local changes | `{ confirmation: string }` | `{ discarded: number, backupId }` | L H D A | Y3 More options, 08g Troubleshooting |
| `sync.remote.overwrite` | Overwrite server with this device | `{ confirmation: string }` | `{ epochId, backupId }` | S H D A | Y3 More options, 08g Troubleshooting |

Sync otherwise runs on its own (after sessions, on start and resume, on reconnect, every 10 minutes) when `settings.sync.auto` is on.

## import · export · backup

| Command | Title | Params | Returns | Flags | Screens |
|---|---|---|---|---|---|
| `import.run` | Import | `{ blobId, format: 'apkg' \| 'colpkg' \| 'csv' \| 'markdown', deckId?: string, tagsAsTopics?: boolean }` | `{ decks: number, cards: number, topics: number }` | S U H A | 08h, 05, O2, E1 |
| `export.run` | Export | `{ scope: { kind: 'all' } \| { kind: 'deck', deckId } \| { kind: 'topic', topicId }, format: 'apkg' \| 'csv' \| 'markdown', includeHistory: boolean, includeMaterial: boolean }` | `{ blobId, filename, bytes: number }` | L H A | 08h |
| `backup.create` | Back up now | — | `{ backupId }` | L H A | 08h |
| `backup.restore` | Restore backup | `{ backupId }` | — | S H D A | 08h |
| `stats.export` | Export stats | `{ range, scope?: { deckId?, topicId? }, format: 'csv' }` | `{ blobId, filename }` | L H A | 07 |

Notes:
- `import.run` is one undo step: undoing it removes everything it created.
- `backup.restore` is not undoable through the bus; it creates an automatic backup first.

## onboarding

| Command | Title | Params | Returns | Flags | Screens |
|---|---|---|---|---|---|
| `onboarding.complete` | Finish setup | `{ start: 'import' \| 'ai' \| 'empty' }` | — | L H | O2, O3 |
| `onboarding.skip` | Skip for now | `{ step: 'ai' }` | — | L H | O3 |

Sync notes:
- `sync.local.discard` and `sync.remote.overwrite` take a typed confirmation: the words `discard` and `overwrite`.
- Conflict resolution continues by itself once every conflict has a decision (the interface collects the choices and sends them on **Apply and sync**). A change that still fails after "Mine" comes back as a conflict with the reason; "Theirs" drops it.
- "Mine" on a change to something deleted remotely restores everything that change touched; when its deck, topic or document is gone too, it becomes a conflict with that reason.
- The incoming summary groups changes by device, and by proposal for changes applied from one.
