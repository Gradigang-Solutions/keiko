# settings · shortcut

Every setting is one command, `settings.<section>.<key>.set`, which takes the new value. All have **U** (undo restores the previous value) and an `isEnabled` that's always true unless noted. Settings commands apply instantly, including from the palette and the AI (no proposal), except where marked **D**, and except those marked **P**: they reschedule every card, so the AI proposes them for the user to accept. The palette shows the current value from the store and lists `options` for enumerable values.

Account-wide settings sync (**S**). Device settings stay local (**L**).

## General (08d)

| Command | Title | Flags |
|---|---|---|
| `settings.general.language.set` | Interface language | S U |
| `settings.general.weekStart.set` | Week starts on | S U |
| `settings.general.dayStart.set` | Next day starts at | S U P |
| `settings.general.startScreen.set` | Open on | L U |
| `settings.general.resumeSession.set` | Resume unfinished session | L U |
| `settings.general.dailyReminder.set` | Daily review reminder | L U |
| `settings.general.streakReminder.set` | Streak reminder | L U |

## Review (08a)

| Command | Title | Flags |
|---|---|---|
| `settings.review.scheduler.set` | Scheduler | S U P |
| `settings.review.retention.set` | Desired retention | S U P |
| `settings.review.learningSteps.set` | Learning steps | S U P |
| `settings.review.maxInterval.set` | Maximum interval | S U P |
| `settings.review.buryRelated.set` | Bury related cards | S U |
| `settings.review.learnAhead.set` | Learn ahead limit | S U |
| `settings.review.showIntervals.set` | Show next interval | S U |
| `settings.review.openMaterialOnAgain.set` | Open material after Again | S U |

## AI assistant (08b)

| Command | Title | Flags |
|---|---|---|
| `settings.ai.enabled.set` | AI features | S U H |
| `settings.ai.model.set` | Model for a feature | S U |
| `settings.ai.groundInMaterial.set` | Ground answers in topic material | S U |
| `settings.ai.explanationDepth.set` | Explanation depth | S U |
| `settings.ai.cardStyle.set` | Generated card style | S U |
| `settings.ai.useHistory.set` | Use review history for insights | S U H |
| `settings.ai.spendingLimit.set` | Monthly spending limit | S U H |

`H` here: the AI can't change its own switch, its access to history or its budget.

## Appearance (08e)

| Command | Title | Flags |
|---|---|---|
| `settings.appearance.theme.set` | Theme | S U |
| `settings.appearance.accent.set` | Accent colour | S U |
| `settings.appearance.cardTextSize.set` | Card text size | L U |
| `settings.appearance.cardFont.set` | Card font | S U |
| `settings.appearance.density.set` | Density | L U |
| `settings.appearance.reduceMotion.set` | Reduce motion | L U |

## Sync & backups (08g, 08h)

| Command | Title | Flags |
|---|---|---|
| `settings.sync.auto.set` | Sync automatically | L U H |
| `settings.sync.media.set` | Sync media | L U H |
| `settings.sync.autoRebase.set` | Rebase automatically | L U H |
| `settings.backup.auto.set` | Automatic backups | L U H |

## shortcut (08f)

| Command | Title | Flags |
|---|---|---|
| `shortcut.update` | Change shortcut | S U H |
| `shortcut.reset` | Reset shortcut(s) | S U H |

Notes:
- Shortcuts are bound to command ids, so any command can be given a key, including ones without a default.
- `shortcut.update` refuses a combination already in use: it fails and names the command that has it, and the UI asks before reassigning. A success always means it was saved.
