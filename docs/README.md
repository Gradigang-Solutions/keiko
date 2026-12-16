# Keiko

https://keiko.sn.ls

Keiko is an offline-first spaced repetition app with a course layer built on tags (topics with reference material) and an AI assistant that proposes, never silently applies, changes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/home-dark.png">
  <img alt="Keiko's home page: cards due today, the next seven days, the streak and the decks" src="images/home-light.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/stats-dark.png">
  <img alt="Keiko's stats page: reviews, retention, time studied, a year of review history, retention by week and the forecast" src="images/stats-light.png">
</picture>

| Folder | What's in it |
|---|---|
| [`commands/`](commands/) | The command catalog: every state-changing action and every read query, with properties and shortcuts (params and results are defined by the schemas in code). [`README`](commands/README.md) defines the command model and bus middleware. |
| [`architecture/`](architecture/) | [`data.md`](architecture/data.md) - rows, derived tables, undo. [`sync.md`](architecture/sync.md) - offline-first sync the Anki way: rows, newest write wins, Upload or Download. [`import.md`](architecture/import.md) - importing Anki collections. [`server.md`](architecture/server.md) - the server: accounts, sync API, files, backups, self-hosted on Coolify (stack in [`deploy/`](../deploy/)). [`i18n.md`](architecture/i18n.md) - languages, translations and right to left. [`storage.md`](architecture/storage.md) - SQLite on every platform, what syncs, library files. [`ai.md`](architecture/ai.md) - the AI assistant: on-device calls with the user's own key, providers, tools and proposals (draft). |
| [`design/`](design/) | [`design-system.md`](design/design-system.md) - tokens, type, components, layout rules. |
| [`releases.md`](releases.md) | Versions, changesets, releases and release candidates on `next`, and how they're deployed. |

## Keeping docs honest

- When adding a command, add it to the catalog.
- `pnpm check:catalog` checks that every registered id is in `commands/` with the registry's properties.
