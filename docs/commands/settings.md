# settings · shortcut

Every setting is one command, `settings.<section>.<key>.set`, which takes the new value. All are undoable (undo restores the previous value) and have an `isEnabled` that's always true unless noted. Settings commands apply instantly, including from the palette and the AI (`ai: run`, no proposal), except those marked `ai: never`, which only a person changes, and those marked `ai: propose`: they reschedule every card, so the AI proposes them for the user to accept. The palette shows the current value from the store and lists `options` for enumerable values.

**Scope**: `synced` settings are the account's and sync; `device` ones belong to this device and never sync. The scope is the setting's, not the command's: a setting's row lives in the table of its scope.

## General (08d)

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.general.language.set` | Interface language | device | writes, ai: run |
| `settings.general.weekStart.set` | Week starts on | synced | writes, ai: run |
| `settings.general.dayStart.set` | Next day starts at | synced | writes, ai: propose |
| `settings.general.startScreen.set` | Open on | device | writes, ai: run |
| `settings.general.resumeSession.set` | Resume unfinished session | device | writes, ai: run |
| `settings.general.onboarded.set` | Setup done | device | writes, ai: never |
| `settings.general.dailyReminder.set` | Daily review reminder | device | writes, ai: run |
| `settings.general.streakReminder.set` | Streak reminder | device | writes, ai: run |

## Review (08a)

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.review.scheduler.set` | Scheduler | synced | writes, ai: propose |
| `settings.review.retention.set` | Desired retention | synced | writes, ai: propose |
| `settings.review.learningSteps.set` | Learning steps | synced | writes, ai: propose |
| `settings.review.maxInterval.set` | Maximum interval | synced | writes, ai: propose |
| `settings.review.buryRelated.set` | Bury related cards | synced | writes, ai: run |
| `settings.review.learnAhead.set` | Learn ahead limit | synced | writes, ai: run |
| `settings.review.showIntervals.set` | Show next interval | synced | writes, ai: run |
| `settings.review.openMaterialOnAgain.set` | Open material after Again | synced | writes, ai: run |
| `settings.review.autoplayAudio.set` | Play audio automatically | device | writes, ai: run |

## AI assistant (08b)

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.ai.enabled.set` | AI features | synced | writes, ai: never |
| `settings.ai.model.set` | Model for a feature | device | writes, ai: run |
| `settings.ai.effort.set` | Effort for a feature | device | writes, ai: run |
| `settings.ai.explanationDepth.set` | Explanation depth | synced | writes, ai: run |
| `settings.ai.cardStyle.set` | Generated card style | synced | writes, ai: run |

`H` here: the AI can't change its own switch, its access to history or its budget.

## Appearance (08e)

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.appearance.theme.set` | Theme | device | writes, ai: run |
| `settings.appearance.lightTheme.set` | Light theme | device | writes, ai: run |
| `settings.appearance.darkTheme.set` | Dark theme | device | writes, ai: run |
| `settings.appearance.cardTextSize.set` | Card text size | device | writes, ai: run |
| `settings.appearance.cardFont.set` | Card font | device | writes, ai: run |
| `settings.appearance.density.set` | Density | device | writes, ai: run |
| `settings.appearance.reduceMotion.set` | Reduce motion | device | writes, ai: run |

## Sync (08g)

| Command | Title | Scope | Properties |
|---|---|---|---|
| `settings.sync.auto.set` | Sync automatically | device | writes, ai: never |
| `settings.sync.media.set` | Sync media | device | writes, ai: never |

## shortcut (08f)

| Command | Title | Scope | Properties |
|---|---|---|---|
| `shortcut.update` | Change shortcut | device | writes, ai: never |
| `shortcut.reset` | Reset shortcut(s) | device | writes, ai: never |

Notes:
- Shortcuts are bound to command ids, so any command can be given a key, including ones without a default.
- `shortcut.update` refuses a combination already in use: it fails and names the command that has it, and the UI asks before reassigning. A success always means it was saved.
