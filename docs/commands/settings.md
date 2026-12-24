# settings · shortcut

Every setting is one command, `settings.<section>.<key>.set`, which takes the new value. All are undoable (undo restores the previous value) and have an `isEnabled` that's always true unless noted. Settings commands apply instantly from the interface and the palette. From the AI or MCP, every setting is proposed for the user to accept (`ai: propose`), this device's own included (a proposal applies on the device where it's accepted), except the AI's own switch, sync and onboarding (`ai: never`). Five settings reschedule every card they reach (day start, scheduler, retention, learning steps, maximum interval): a proposal of one says how many cards it reschedules. The palette shows the current value from the store and lists `options` for enumerable values.

**Scope**: `synced` settings are the account's and sync; `device` ones belong to this device and never sync. The scope is the setting's, not the command's: a setting's row lives in the table of its scope.

## General

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.general.language.set` | Interface language | device | writes, ai: propose |
| `settings.general.weekStart.set` | Week starts on | synced | writes, ai: propose |
| `settings.general.dayStart.set` | Next day starts at (a quarter hour; a time stored before counts as the quarter hour at or before it) | synced | writes, ai: propose |
| `settings.general.startScreen.set` | Open on | device | writes, ai: propose |
| `settings.general.resumeSession.set` | Resume unfinished session | device | writes, ai: propose |
| `settings.general.onboarded.set` | Setup done | device | writes, ai: never |
| `settings.general.dailyReminder.set` | Daily review reminder | device | writes, ai: propose |
| `settings.general.streakReminder.set` | Streak reminder | device | writes, ai: propose |

## Review

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.review.scheduler.set` | Scheduler | synced | writes, ai: propose |
| `settings.review.retention.set` | Desired retention | synced | writes, ai: propose |
| `settings.review.learningSteps.set` | Learning steps | synced | writes, ai: propose |
| `settings.review.maxInterval.set` | Maximum interval | synced | writes, ai: propose |
| `settings.review.buryRelated.set` | Bury related cards | synced | writes, ai: propose |
| `settings.review.learnAhead.set` | Learn ahead limit | synced | writes, ai: propose |
| `settings.review.showIntervals.set` | Show next interval | synced | writes, ai: propose |
| `settings.review.openMaterialOnAgain.set` | Open material after Again | synced | writes, ai: propose |
| `settings.review.autoplayAudio.set` | Play audio automatically | device | writes, ai: propose |

## AI assistant

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.ai.enabled.set` | AI features | synced | writes, ai: never |
| `settings.ai.model.set` | Model for a feature | device | writes, ai: never |
| `settings.ai.effort.set` | Effort for a feature | device | writes, ai: never |
| `settings.ai.stepLimit.set` | Steps before an answer pauses | synced | writes, ai: never |

The AI can't change its own switch; everything else it may propose.

## Connected apps

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.connectedApps.timeZone.set` | Time zone for connected apps | synced | writes, ai: propose |

MCP clients run on the server ([Sessions and devices](../architecture/server.md#33-sessions-and-devices)), which has no time zone of its own: their "today", due counts and study days follow this zone, an IANA name, or UTC while it's unset (null). The devices keep following their own clock's zone.

## Appearance

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.appearance.theme.set` | Theme | device | writes, ai: propose |
| `settings.appearance.lightTheme.set` | Light theme | device | writes, ai: propose |
| `settings.appearance.darkTheme.set` | Dark theme | device | writes, ai: propose |
| `settings.appearance.systemColors.set` | Use system colours | device | writes, ai: propose |
| `settings.appearance.cardTextSize.set` | Card text size | device | writes, ai: propose |
| `settings.appearance.cardFont.set` | Card font | device | writes, ai: propose |
| `settings.appearance.density.set` | Density | device | writes, ai: propose |
| `settings.appearance.reduceMotion.set` | Reduce motion | device | writes, ai: propose |

## Sync

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.sync.auto.set` | Sync automatically | device | writes, ai: never |
| `settings.sync.live.set` | Live sync | device | writes, ai: never |
| `settings.sync.media.set` | Sync media | device | writes, ai: never |

## shortcut

| Command | Title | Scope | Properties |
|---|---|---|---|
| `shortcut.update` | Change shortcut | device | writes, ai: never |
| `shortcut.reset` | Reset shortcut(s) | device | writes, ai: never |

Notes:
- Shortcuts are bound to command ids, so any command can be given a key, including ones without a default.
- `shortcut.update` refuses a combination already in use: it fails and names the command that has it, and the UI asks before reassigning. A success always means it was saved.
