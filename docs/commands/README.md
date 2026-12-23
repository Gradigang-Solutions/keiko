# Command catalog

Every action that changes state in Keiko is a command on the command bus. UI, keyboard shortcuts, the ⌘P palette, the MCP server and the AI agent are adapters that call `bus.execute(id, params)`. Reads go through the store; for adapters that can't subscribe (AI, MCP), read-only **queries** are listed in [queries.md](queries.md).

## Files

| File | Namespaces | Commands |
|---|---|---|
| [app.md](app.md) | `app`, `nav`, `ui` | 70 |
| [review.md](review.md) | `review` | 5 |
| [note.md](note.md) | `note`, `noteType` | 15 |
| [card.md](card.md) | `card` | 9 |
| [deck.md](deck.md) | `deck`, `preset` | 12 |
| [topic.md](topic.md) | `topic`, `doc` | 17 |
| [ai.md](ai.md) | `ai` | 25 |
| [proposal.md](proposal.md) | `proposal` | 5 |
| [settings.md](settings.md) | `settings`, `shortcut` | 31 |
| [data.md](data.md) | `account`, `device`, `sync`, `import`, `export`, `library`, `stats`, `onboarding` | 27 |
| [admin.md](admin.md) | `admin` | 12 |
| [queries.md](queries.md) | read-only queries | 69 |

**Total: 228 commands + 69 queries.**

## Naming

`<namespace>.<object>.<verb>` - camelCase segments, **verb last**, singular namespace.

- Settings: `settings.<section>.<key>.set`.
- Navigation: `nav.<destination>.open`.
- Interface actions with a shortcut, a palette entry or a caller outside their screen: `ui.*`. State only its own screen changes is no command.
- Queries use read verbs: `get`, `list`, `search`, `count`.
- Verbs: create, update, delete, rename, move, set, add, remove, open, close, start, end, run, apply, discard, accept, reject; AI also uses propose, draft, explain, analyze.
- No `toggle`: a command that flips state isn't idempotent (a retry undoes it). Use `set` with the value; a shortcut that toggles sends the opposite of the current state.

Ids are a public API. Don't rename them without agreement.

## Properties

Each command row lists its properties: named fields on the command definition, read by the bus. A property left out has its default.

| Property | Meaning | Enforced by |
|---|---|---|
| `writes` | The command writes to the library: `execute` runs in a store transaction. Without it, the command writes nothing on the device: navigation and interface state, calls to the server, sync itself. | bus (transaction or none) |
| `no undo` | A writing run is undoable by default: undo writes back the rows it changed as they were, redo writes them as it left them. `no undo` opts out (imports, sessions, proposal bookkeeping). | undo history |
| `confirm` | Needs the user's explicit confirmation, from **any** caller. | confirmation |
| `long` | Long-running: reports progress via `ctx.progress`, cancellable via `ctx.signal`. | - |
| `ai: run` / `ai: propose` / `ai: never` | How the AI and MCP may call it: directly, as a proposal the user accepts (see [proposal.md](proposal.md)), or not at all (it isn't offered as a tool). Queries are `ai: run` or `ai: never`. | actor check |

The registry refuses a command that breaks these rules: a `confirm` command is never `ai: run` (applying its proposal is the user's confirmation), and a writing command open to the AI is `ai: propose`, settings included, but for `proposal.withdraw` and `proposal.item.withdraw`, which take back the caller's own proposal, or one change of it, and touch nothing else. Nothing the AI or MCP changes applies before the user accepts it; `ai: never` marks what only a person does (grading, reviewing a proposal). Every `ui.*` and `nav.*` command writes nothing and is `ai: never`.

Whether a write syncs follows from the table it touches, never from the command (data.md): the user's data syncs; what only concerns one device stays on it: its sessions and their interactions, its account, its keyboard shortcuts, the settings of `device` scope (how the device looks, its interface language, the AI model chosen for its providers). A command may write both in one run.

## Command definition

Commands and queries are defined in `packages/commands` (`defineCommand` / `defineQuery`). Their **zod schemas are the only contract** for params and results; this catalog deliberately lists no shapes. Read the code for what a command takes and returns.

`ctx` provides: `store` (reads, and for a writing command `put` / `patch` / `delete`, all in the run's transaction), `settings` (effective setting values), `clock` (`now()`, `hlc` and `order()`, fixed for the run), `ids` (ids for what the command creates), `actor` (`user` | `shortcut` | `palette` | `ai` | `mcp`), `execute` (call another command in the same run), `history` (undo and redo), `progress`, `signal`, and services (`ai`, `blobs`, `sync`, …).

A command the AI or MCP may propose says how a proposal's review describes its change (`impact`): its kind (a reset, a move, a retag, a rename, a setting…) and the kind of row it creates (a deck, a topic, a note), if any. The review words each item from it, never from the command's id; a command without it reads as a change with its rows counted.

A command that can recalculate schedules (a scheduling setting, a deck's or preset's settings, a preset or parent for a deck, deleting a preset, applying a proposal that holds any of these) says which decks, presets and settings it would leave changed (`reschedules`), so `review.reschedule.count` can say how many cards it reaches before it runs; a proposal's review counts each item's the same way, as the items before it leave the library. While it runs, the schedules are recomputed with cards done reported through `ctx.progress`'s channel (`onProgress`), and it stops when the caller's signal aborts: the run's transaction rolls back whole and the call fails with `cancelled`. Every top-level run is also reported as it starts, progresses and ends (`bus.onActivity`), for an interface's activity cue.

Interfaces follow what a command declares, never its id. A command's `effects` say what a run leaves the device to do once it's done: let go of the files nothing refers to (`deck.purge`, `library.deleted.purge`), of an ended import's package, sync (a session's end, a proposal applied or rejected), open or close live sync's channel (its settings), or mark a sync's own writes and an undo or redo. A run's record (`bus.onRun`) carries its command's effects and those of every command it ran inside it. `palette` says how the palette offers a command (its group, whether it's listed, the deck, topic, preset or note type it picks first, whether it needs an account), a setting command names its setting (key, section, unit), `liveChanges` marks a long run whose changes show at once (a chat's answer), and `background` one the app also starts by itself and can cut off without losing anything (`sync.run`, `device.register`, `device.reminders.set`). `command.list` returns all of it with `meta`; a query names what it reads outside the library (`sources`: the chats, the undo history).

A command that needs the network (an AI provider, the server) makes those calls in its `prepare` step, before the bus opens its transaction (a transaction holds the database); `execute` receives what it returned. Inside a transaction, the network services throw. A command with a prepare step can't be nested, previewed or proposed.

Rules carried by every command:
- Params and results are plain serializable data.
- No `Date.now()`, `Math.random()` or id generation inside `execute`: use `ctx.clock` and `ctx.ids`, so previews and tests are predictable and every row a run writes carries the run's HLC.
- A command that calls another uses `ctx.execute`; undo groups them as one step.
- A command takes everything it acts on as params and only checks facts about those entities (a card exists, deck names are unique, a proposal is pending). No hidden session, selection or screen state. `app.undo` / `app.redo` are the exception: they act on this device's history.
- Repeating a call changes nothing (`deck.purge` is the exception: it leaves nothing to find): deletes of something already deleted, creates by path, setters to the current value. Create commands accept an id chosen by the caller (a UUID); repeating one returns what it created. Decks, topics, presets and note types get ids from their names, so the same one made on two devices is one row after sync.
- A command writes only the rows it means to change: a row written syncs whole and wins over other devices' older edits to it.

## Middleware order

1. **Validation** - zod schema.
2. **Availability** - `isEnabled`.
3. **Actor** - refuses `ai: never` commands from AI/MCP; turns `ai: propose` calls from AI/MCP into proposals.
4. **Confirmation** - `confirm` commands need the user's confirmation.
5. **Prepare** - network calls, outside the transaction.
6. **Execute** - inside a store transaction for a writing command; the derived tables follow each write.
7. **Undo** - an undoable run that changed rows becomes an undo step.
8. **Report** - `onRun` listeners get the command id, actor, duration, result status and the tables it changed (AI requests also go to the request log).

`bus.preview(id, params)` runs steps 1–3 and 6 in a rolled-back transaction and returns the rows it would change. It's used to render AI proposals and the palette's live preview.

## Columns used in the area files

| Column | Content |
|---|---|
| Command | id |
| Title | label in the palette and menus |
| Properties | see above (settings also list their scope) |
| Keys | default shortcut, if any |

## Decisions recorded here

- Undo is a bus feature: `app.undo` / `app.redo` replace per-area undo commands ("Undo last grade" is `app.undo`).
- Opening an item is navigation (`nav.*`), not a domain command.
- AI generation commands return a `proposalId`; applying it runs the real domain commands.
- "Preview every change" and "Side panel overlays" are fixed product rules, so they have no command.
