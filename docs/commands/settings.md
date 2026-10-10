# settings · shortcut

Every setting is one command: `settings.<section>.<key>.set` with `{ value }`. All have **U** (undo restores the previous value) and an `isEnabled` that's always true unless noted. Settings commands apply instantly, including from the palette and the AI (no proposal), except where marked **D**. The palette shows the current value from the store and lists `options` for enumerable values.

Account-wide settings sync (**S**). Device settings stay local (**L**).

## General (08d)

| Command | Title | Value | Flags |
|---|---|---|---|
| `settings.general.language.set` | Interface language | `'en' \| 'fr' \| 'es' \| 'de' \| 'ja' \| …` | S U |
| `settings.general.weekStart.set` | Week starts on | `'monday' \| 'sunday' \| 'saturday'` | S U |
| `settings.general.dayStart.set` | Next day starts at | `'HH:MM'` | S U |
| `settings.general.startScreen.set` | Open on | `'home' \| 'decks' \| 'topics' \| 'lastScreen'` | L U |
| `settings.general.resumeSession.set` | Resume unfinished session | `boolean` | L U |
| `settings.general.dailyReminder.set` | Daily review reminder | `{ enabled: boolean, time: 'HH:MM' }` | L U |
| `settings.general.streakReminder.set` | Streak reminder | `{ enabled: boolean, time: 'HH:MM' }` | L U |

## Review (08a)

| Command | Title | Value | Flags |
|---|---|---|---|
| `settings.review.scheduler.set` | Scheduler | `'fsrs' \| 'sm2'` | S U |
| `settings.review.retention.set` | Desired retention | `number` (0.70–0.99) | S U |
| `settings.review.learningSteps.set` | Learning steps | `string[]` (e.g. `['1m','10m']`) | S U |
| `settings.review.maxInterval.set` | Maximum interval | `number` (days) | S U |
| `settings.review.buryRelated.set` | Bury related cards | `boolean` | S U |
| `settings.review.showIntervals.set` | Show next interval | `boolean` | S U |
| `settings.review.openMaterialOnAgain.set` | Open material after Again | `boolean` | S U |

## AI assistant (08b)

| Command | Title | Value | Flags |
|---|---|---|---|
| `settings.ai.enabled.set` | AI features | `boolean` | S U H |
| `settings.ai.model.set` | Model for a feature | `{ feature: 'explain' \| 'chat' \| 'generation', model: string }` | S U |
| `settings.ai.groundInMaterial.set` | Ground answers in topic material | `boolean` | S U |
| `settings.ai.explanationDepth.set` | Explanation depth | `'brief' \| 'standard' \| 'deep'` | S U |
| `settings.ai.cardStyle.set` | Generated card style | `'atomic' \| 'cloze' \| 'mixed'` | S U |
| `settings.ai.useHistory.set` | Use review history for insights | `boolean` | S U H |
| `settings.ai.spendingLimit.set` | Monthly spending limit | `number \| null` (USD) | S U H |

`H` here: the AI can't change its own switch, its access to history or its budget.

## Appearance (08e)

| Command | Title | Value | Flags |
|---|---|---|---|
| `settings.appearance.theme.set` | Theme | `'light' \| 'dark' \| 'system'` | S U |
| `settings.appearance.accent.set` | Accent colour | `'fuji' \| 'aiIro' \| 'ruri' \| 'aotake' \| { custom: string }` | S U |
| `settings.appearance.cardTextSize.set` | Card text size | `number` (−2…+3 steps) | L U |
| `settings.appearance.cardFont.set` | Card font | `'serif' \| 'sans'` | S U |
| `settings.appearance.density.set` | Density | `'comfortable' \| 'compact'` | L U |
| `settings.appearance.reduceMotion.set` | Reduce motion | `boolean` | L U |

## Sync & backups (08g, 08h)

| Command | Title | Value | Flags |
|---|---|---|---|
| `settings.sync.auto.set` | Sync automatically | `boolean` | L U H |
| `settings.sync.media.set` | Sync media | `boolean` | L U H |
| `settings.sync.autoRebase.set` | Rebase automatically | `boolean` (default `true`) | L U H |
| `settings.backup.auto.set` | Automatic backups | `boolean` | L U H |

## shortcut (08f)

| Command | Title | Params | Returns | Flags |
|---|---|---|---|---|
| `shortcut.update` | Change shortcut | `{ commandId, keys: string }` | `{ conflictWith?: string }` | S U H |
| `shortcut.reset` | Reset shortcut(s) | `{ commandId?: string }` (all if omitted) | — | S U H |

Notes:
- Shortcuts are bound to command ids, so any command can be given a key, including ones without a default.
- `shortcut.update` refuses a combination already in use and returns the conflicting command id; the UI asks before reassigning.
