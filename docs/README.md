# Keiko docs

Keiko is an offline-first spaced repetition app with a course layer built on tags (topics with reference material) and an AI assistant that proposes, never silently applies, changes.

| Folder | What's in it |
|---|---|
| [`progress.md`](progress.md) | What has been built so far (surface level), the decisions still in force with their reasons, what waits for later, and the next step. |
| [`commands/`](commands/) | The command catalog: every state-changing action and every read query, with properties and shortcuts (params and results are defined by the schemas in code). [`README`](commands/README.md) defines the command model and bus middleware. |
| [`architecture/`](architecture/) | [`data.md`](architecture/data.md) — rows, derived tables, undo. [`sync.md`](architecture/sync.md) — offline-first sync the Anki way: rows, newest write wins, Upload or Download. [`import.md`](architecture/import.md) — importing Anki collections. [`server.md`](architecture/server.md) — the server: accounts, sync API, files, backups, self-hosted on Coolify (stack in [`deploy/`](../deploy/)). [`i18n.md`](architecture/i18n.md) — languages, translations and right to left. [`storage.md`](architecture/storage.md) — SQLite on every platform, what syncs, library files. [`ai.md`](architecture/ai.md) — the AI assistant: on-device calls with the user's own key, providers, tools and proposals (draft). |
| [`design/`](design/) | [`design-system.md`](design/design-system.md) — tokens, type, components, layout rules. |

## Keeping docs honest

- When adding a command, add it to the catalog.
- `pnpm check:catalog` checks that every registered id is in `commands/` with the registry's properties.
