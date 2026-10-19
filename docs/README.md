# Keiko docs

Keiko is an offline-first spaced repetition app with a course layer built on tags (topics with reference material) and an AI assistant that proposes, never silently applies, changes.

| Folder | What's in it |
|---|---|
| [`progress.md`](progress.md) | What has been built so far (surface level), the decisions still in force with their reasons, what waits for later, and the next step. |
| [`screens/`](screens/) | One inventory per screen: layout, every element and its behaviour, states, mobile differences, actions (command ids), open questions, decisions. Start here when building a screen. |
| [`commands/`](commands/) | The command catalog: every state-changing action and every read query, with properties, shortcuts and screens (params and results are defined by the schemas in code). [`README`](commands/README.md) defines the command model and bus middleware. |
| [`architecture/`](architecture/) | [`data.md`](architecture/data.md) — rows, derived tables, undo. [`sync.md`](architecture/sync.md) — offline-first sync the Anki way: rows, newest write wins, Upload or Download. [`import.md`](architecture/import.md) — importing Anki collections. [`server.md`](architecture/server.md) — the server: accounts, sync API, files, backups, self-hosted on Coolify (stack in [`deploy/`](../deploy/)). [`i18n.md`](architecture/i18n.md) — languages, translations and right to left. [`storage.md`](architecture/storage.md) — SQLite on every platform, what syncs, library files. [`ai.md`](architecture/ai.md) — the AI assistant: on-device calls with the user's own key, providers, tools and proposals (draft). |
| [`design/`](design/) | [`design-system.md`](design/design-system.md) — tokens, type, components, layout rules. [`mockups/`](design/mockups/index.html) — static HTML of every screen (open `index.html`). |

## Screens

| # | Screen | Inventory | Mockups |
|---|---|---|---|
| 01 | Home | [01-home.md](screens/01-home.md) | [01-home/](design/mockups/01-home/) |
| 02 | Review | [02-review.md](screens/02-review.md) | [02-review/](design/mockups/02-review/) |
| 03 | Topics | [03-topics.md](screens/03-topics.md) | [03-topics/](design/mockups/03-topics/) |
| 04 | Topic page | [04-topic.md](screens/04-topic.md) | [04-topic/](design/mockups/04-topic/) |
| 05 | Decks | [05-decks.md](screens/05-decks.md) | [05-decks/](design/mockups/05-decks/) |
| 06 | Browse | [06-browse.md](screens/06-browse.md) | [06-browse/](design/mockups/06-browse/) |
| 07 | Stats | [07-stats.md](screens/07-stats.md) | [07-stats/](design/mockups/07-stats/) |
| 08 | Settings | [08-settings.md](screens/08-settings.md) | [08-settings/](design/mockups/08-settings/) |
| 09 | Ask AI | [09-ask-ai.md](screens/09-ask-ai.md) | [09-ask-ai/](design/mockups/09-ask-ai/) |
| 10 | Create modals | [10-create.md](screens/10-create.md) | [10-create/](design/mockups/10-create/) |
| 11 | ⌘K Search | [11-search.md](screens/11-search.md) | [11-search/](design/mockups/11-search/) |
| 12 | ⌘P Command palette | [12-command-palette.md](screens/12-command-palette.md) | [12-command-palette/](design/mockups/12-command-palette/) |
| 13 | Onboarding & empty states | [13-onboarding.md](screens/13-onboarding.md) | [13-onboarding/](design/mockups/13-onboarding/) |
| 14 | Sync | [14-sync.md](screens/14-sync.md) | [14-sync/](design/mockups/14-sync/) |
| 15 | Import (Anki) | [15-import.md](screens/15-import.md) | none yet |
| 16 | Pending changes | [16-pending-changes.md](screens/16-pending-changes.md) | 09's proposal views, 09d |
| 17 | Connect an app | [17-connect.md](screens/17-connect.md) | none (13 · O1's card) |

## Keeping docs honest

- When a screen changes, update its inventory (and its Decisions log) in the same PR.
- Command ids in inventories must exist in `commands/`. When adding a command, add it to the catalog.
- `pnpm check:catalog` checks that every registered id is in `commands/` with the registry's properties.
