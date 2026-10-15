# Command catalog

Every action that changes state in Keiko is a command on the command bus. UI, keyboard shortcuts, the ⌘P palette, the MCP server and the AI agent are adapters that call `bus.execute(id, params)`. Reads go through the store; for adapters that can't subscribe (AI, MCP), read-only **queries** are listed in [queries.md](queries.md).

This catalog covers every behaviour described in the screen inventories (`docs/screens/01–13`).

## Files

| File | Namespaces | Commands |
|---|---|---|
| [app.md](app.md) | `app`, `nav`, `ui` | 65 |
| [review.md](review.md) | `review` | 5 |
| [note.md](note.md) | `note`, `noteType` | 14 |
| [card.md](card.md) | `card` | 9 |
| [deck.md](deck.md) | `deck`, `preset` | 12 |
| [topic.md](topic.md) | `topic`, `doc` | 17 |
| [ai.md](ai.md) | `ai` | 22 |
| [proposal.md](proposal.md) | `proposal` | 5 |
| [settings.md](settings.md) | `settings`, `shortcut` | 34 |
| [data.md](data.md) | `account`, `device`, `sync`, `import`, `export`, `backup`, `stats`, `onboarding` | 20 |
| [queries.md](queries.md) | read-only queries | 54 |

**Total: 203 commands + 54 queries.**

## Naming

`<namespace>.<object>.<verb>` — camelCase segments, **verb last**, singular namespace.

- Settings: `settings.<section>.<key>.set`.
- Navigation: `nav.<destination>.open`.
- Local interface state: `ui.*`.
- Queries use read verbs: `get`, `list`, `search`, `count`.
- Verbs: create, update, delete, rename, move, set, add, remove, open, close, start, end, run, apply, discard, accept, reject; AI also uses propose, draft, explain, analyze.
- No `toggle`: a command that flips state isn't idempotent (a retry undoes it). Use `set` with the value; a shortcut that toggles sends the opposite of the current state.

Ids are a public API. Don't rename them without agreement.

## Flags

Each command row has flags. They're metadata on the command definition, read by bus middleware.

| Flag | Meaning | Enforced by |
|---|---|---|
| **S** | Changes **synced** data. Its changes go to the sync outbox. | sync middleware |
| **R** | **Remote**: acts on the server and writes nothing on the device (needs a connection). No store transaction, so the sync lock never holds it. | bus (no transaction) |
| **L** | Changes **local** state only (UI, device). Never synced. | — |
| **U** | Undoable: recorded in undo history. Its `undo` reverts its own events; a command that only runs others (`card.deck.set`) is undone through theirs. | undo middleware |
| **D** | Destructive. Needs explicit user confirmation from **any** caller. | confirmation middleware |
| **P** | When called by AI or MCP, becomes a **proposal** instead of running (see [proposal.md](proposal.md)). | actor middleware |
| **H** | Hidden from AI and MCP (not exposed as a tool). | tool registry |
| **A** | Async / long-running. Reports progress via `ctx.progress`, cancellable via `ctx.signal`. | — |

Every **S** command is also **P**, **H** or **D**: the AI's changes to data are always proposals, **H** marks what only a person does (grading, reviewing a proposal), and **D** commands are never exposed to the AI. The one exception is settings, which apply instantly. The registry refuses a command that breaks this. Every `ui.*` and `nav.*` command is **L** and **H**. A command is exactly one of **S**, **L** or **R** (the registry checks it), and an **R** command writes nothing on the device.

What only concerns one device is **L**, never in the log (storage.md §10): how the device looks (Appearance), its interface language, its keyboard shortcuts, the AI model chosen for its providers, and the interactions of a review session (a grade carries what other devices need, the panels opened). Synced preferences (the remaining settings, a topic's pin) never conflict: set on two devices, the later change wins.

## Command definition

Commands and queries are defined in `packages/commands` (`defineCommand` / `defineQuery`). Their **zod schemas are the only contract** for params and results; this catalog deliberately lists no shapes. Read the code for what a command takes and returns.

`ctx` provides: `store` (reads + `emit(eventType, entityId, data)`, recorded in the run's transaction), `settings` (effective setting values), `clock` (`now()` and `hlc`, fixed for the run: the only source of time), `ids` (id generation), `actor` (`user` | `shortcut` | `palette` | `ai` | `mcp`), `execute` (call another command through the bus), `progress`, `signal`, and services (`ai`, `blobs`, `scheduler`).

A command that can recalculate schedules (a scheduling setting, a deck's or preset's settings, a preset or parent for a deck) says which decks, presets and settings it would leave changed (`reschedules`), so `review.reschedule.count` can say how many cards it reaches before it runs. While it runs, the schedules projection reports cards done through `ctx.progress`'s channel (`onProgress`) and stops when the caller's signal aborts: the run's transaction rolls back whole and the call fails with `cancelled`. Every top-level run is also reported as it starts, progresses and ends (`bus.onActivity`), for an interface's activity cue.

A command that needs the network (an AI provider, the server) makes those calls in its `prepare` step, before the bus opens its transaction; `execute` receives what it returned, and a synced command's outbox entry keeps it, so a replay never calls it again. Inside a transaction, the network services throw. A command with a prepare step can't be nested, previewed or proposed.

S commands write to the synced store; L commands write to a separate device-local store that never syncs. Undo usually appends the compensating events for `run.events`: events carry the `previous` value they replace.

Rules carried by every command:
- Params and results are plain serializable data.
- No `Date.now()`, `Math.random()` or id generation inside `execute`: use `ctx.clock` and `ctx.ids`, so the server can replay commands deterministically.
- A command that calls another uses `ctx.execute`; undo groups them as one step.
- A command takes everything it acts on as params and only checks facts about those entities (a card exists, deck names are unique, a proposal is pending). No hidden session, selection or screen state. `app.undo` / `app.redo` are the exception: they act on this device's history.
- Repeating a call changes nothing: deletes of something already deleted, creates by path, setters to the current value. Create commands accept an id chosen by the caller (a UUID); repeating one returns what it created.

## Middleware order

1. **Validation** — zod schema.
2. **Availability** — `isEnabled`.
3. **Permissions / actor** — hides H commands from AI/MCP; turns P commands from AI/MCP into proposals.
4. **Confirmation** — D commands require a user confirmation token.
5. **Undo** — records U commands.
6. **Execute** inside a store transaction.
7. **Sync** — S changes to the outbox.
8. **Logging** — command id, actor, duration, result status (AI requests also go to the request log).

`bus.preview(id, params)` runs steps 1–6 in a rolled-back transaction and returns the resulting changes. It's used to render AI proposals and the palette's live preview.

A **sync lock** check sits between steps 3 and 4: during the blocking phase of a sync it rejects every S command and `review.start` (sync.md §2.1).

## Columns used in the area files

| Column | Content |
|---|---|
| Command | id |
| Title | label in the palette and menus |
| Flags | see above |
| Keys | default shortcut, if any |
| Screens | where it's triggered (inventory numbers) |

## Decisions recorded here

- Undo is a bus feature: `app.undo` / `app.redo` replace per-area undo commands ("Undo last grade" is `app.undo`).
- Opening an item is navigation (`nav.*`), not a domain command.
- AI generation commands return a `proposalId`; applying it runs the real domain commands.
- "Preview every change" and "Side panel overlays" are fixed product rules, so they have no command.
