# Command catalog

Every action that changes state in Keiko is a command on the command bus. UI, keyboard shortcuts, the ⌘P palette, the MCP server and the AI agent are adapters that call `bus.execute(id, params)`. Reads go through the store; for adapters that can't subscribe (AI, MCP), read-only **queries** are listed in [queries.md](queries.md).

This catalog covers every behaviour described in the screen inventories (`docs/screens/01–13`).

## Files

| File | Namespaces | Commands |
|---|---|---|
| [app.md](app.md) | `app`, `nav`, `ui` | 65 |
| [review.md](review.md) | `review` | 5 |
| [card.md](card.md) | `card` | 10 |
| [deck.md](deck.md) | `deck` | 7 |
| [topic.md](topic.md) | `topic`, `doc` | 18 |
| [ai.md](ai.md) | `ai` | 22 |
| [proposal.md](proposal.md) | `proposal` | 5 |
| [settings.md](settings.md) | `settings`, `shortcut` | 33 |
| [data.md](data.md) | `account`, `device`, `sync`, `import`, `export`, `backup`, `stats`, `onboarding` | 19 |
| [queries.md](queries.md) | read-only queries | 40 |

**Total: 184 commands + 40 queries.**

## Naming

`<namespace>.<object>.<verb>` — camelCase segments, **verb last**, singular namespace.

- Settings: `settings.<section>.<key>.set`.
- Navigation: `nav.<destination>.open`.
- Local interface state: `ui.*`.
- Queries use read verbs: `get`, `list`, `search`, `count`.
- Verbs: create, update, delete, rename, move, set, add, remove, toggle, open, close, start, end, run, apply, discard, accept, reject; AI also uses propose, draft, explain, analyze.

Ids are a public API. Don't rename them without agreement.

## Flags

Each command row has flags. They're metadata on the command definition, read by bus middleware.

| Flag | Meaning | Enforced by |
|---|---|---|
| **S** | Changes **synced** data. Its changes go to the sync outbox. | sync middleware |
| **L** | Changes **local** state only (UI, device). Never synced. | — |
| **U** | Defines `undo`; recorded in undo history. | undo middleware |
| **D** | Destructive. Needs explicit user confirmation from **any** caller. | confirmation middleware |
| **P** | When called by AI or MCP, becomes a **proposal** instead of running (see [proposal.md](proposal.md)). | actor middleware |
| **H** | Hidden from AI and MCP (not exposed as a tool). | tool registry |
| **A** | Async / long-running. Reports progress via `ctx.progress`, cancellable via `ctx.signal`. | — |

Defaults: every **S** command is also **P** (AI changes to data are always proposals). Every `ui.*` and `nav.*` command is **L** and **H**. Commands marked **D** are never exposed to AI unless listed otherwise.

## Command definition

```ts
defineCommand({
  id: 'card.create',
  title: 'New card',
  schema: z.object({ … }),          // required when the command takes params
  flags: ['S', 'U', 'P'],
  keys?: 'Mod+Shift+Z',            // default shortcut; Mod = ⌘ on Apple, Ctrl elsewhere
  isEnabled?: (ctx) => boolean,    // pure read of ctx.store
  execute: async (params, ctx) => result,  // plain serializable result
  undo?: (params, result, ctx, run) => void,  // run.events: the events this run emitted
})
```

`ctx` provides: `store` (reads + `emit(eventType, entityId, data)`, recorded in the run's transaction), `settings` (effective setting values), `clock` (`now()` and `hlc`, fixed for the run: the only source of time), `ids` (id generation), `actor` (`user` | `shortcut` | `palette` | `ai` | `mcp`), `execute` (call another command through the bus), `progress`, `signal`, and services (`ai`, `blobs`, `scheduler`).

S commands write to the synced store; L commands write to a separate device-local store that never syncs. Undo usually appends the compensating events for `run.events`: events carry the `previous` value they replace.

Rules carried by every command:
- Params and results are plain serializable data.
- No `Date.now()`, `Math.random()` or id generation inside `execute`: use `ctx.clock` and `ctx.ids`, so the server can replay commands deterministically.
- A command that calls another uses `ctx.execute`; undo groups them as one step.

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
| Params | zod shape, written TypeScript-style; `?` = optional |
| Returns | result shape, `—` for none |
| Flags | see above |
| Keys | default shortcut, if any |
| Screens | where it's triggered (inventory numbers) |

## Decisions recorded here

- Undo is a bus feature: `app.undo` / `app.redo` replace per-area undo commands ("Undo last grade" is `app.undo`).
- Opening an item is navigation (`nav.*`), not a domain command.
- AI generation commands return a `proposalId`; applying it runs the real domain commands.
- "Preview every change" and "Side panel overlays" are fixed product rules, so they have no command.
