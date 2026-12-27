# Queries

Read-only, registered like commands (id, title, zod schema, serializable result) so the AI agent and the MCP server can ask for data. The UI reads the store directly and doesn't need them, but may use them. Queries never change state and are never undone or synced. Those marked `ai: never` aren't exposed to AI/MCP.

## Paging

The lists that grow with the library read a page at a time: `deck.list`, `topic.tree.get`, `topic.list`, `topic.unused.list`, `stats.byDeck.get`, `stats.byTopic.get`, `proposal.list`, `review.session.list` and `ai.chat.list`. They page one way, `card.search`'s: a call that names a `limit` or a `cursor` gets a page, its rows under the list's name with `total` (every row there is) and `nextCursor` (null on the last page: the "more" indicator); passing it back as `cursor`, with the other params as they were, reads the next page. A page holds 50 rows unless the call says (at most 1,000): what the AI reads of a list, and what the AI and MCP are told is a good page.

- The cursor is the next page's offset, as `card.search`'s: a row added or removed before it between two reads shifts the next page by that much.
- Without `limit` or `cursor`, a list comes whole, as before paging: the screens that need every row (deck pickers, the topic tree, Home) and every existing caller keep working, and a short list reads in one call. `review.session.list` keeps its 20 most recent sessions there. An AI or MCP reading a whole list too long for its reply gets its first rows, with a note that says to page it.
- A tree pages by its top-level nodes, each whole with its subtree (`total` counts top-level nodes); `rootId` reads one subtree alone, on demand. A depth limit would cut subtrees in the middle; the top level is where a library grows wide (flat Anki tags, many decks).
- Each page is worked out from the current rows, as the whole list is: a screen showing several pages asks again for all of them from the first when a table it read changes, so what it shows stays whole and in order.
- Lists bounded by one item stay whole: a card's review history, a topic's material, a document's highlights; so do the short lists of presets and note types. `card.search` and `review.session.get` already paged; `ai.request.group.list` and `noteType.card.list` (screens only) keep their offsets.

## Review & scheduling

| Query | Title | Properties |
|---|---|---|
| `review.queue.get` | Due today: what a session would hold, or what one will hold on a coming study day if nothing is reviewed before it (a study day starts at `general.dayStart` in the device's time zone; one that is over is refused) | ai: run |
| `review.forecast.get` | Upcoming reviews | ai: run |
| `review.intervals.get` | Next intervals for a card | ai: never |
| `review.session.get` | Review session | ai: run |
| `review.session.list` | Recent sessions | ai: run |
| `review.streak.get` | Streak | ai: run |
| `review.current.get` | Current review | ai: never |
| `review.today.get` | Today's study day (by the day start in the device's time zone), and the weekday the week starts on: what screens count and label days from, never the calendar | ai: never |
| `review.reschedule.count` | Cards a change recalculates (the cards of the decks whose scheduler a command would change, deleted ones included as their schedules are recalculated too; the dialog before a long change reads it) | ai: never |

## Presets

| Query | Title | Properties |
|---|---|---|
| `preset.list` | Presets | ai: run |
| `preset.get` | Preset | ai: run |

## Note types

| Query | Title | Properties |
|---|---|---|
| `noteType.list` | Note types | ai: run |
| `noteType.get` | Note type | ai: run |
| `noteType.card.list` | Cards of a note type | ai: never |

## Cards

`card.get` and `card.search` return each card's question and answer rendered from its note type's templates (the answer what its back shows below Anki's answer line, wherever the template puts it), to read as text, and `card.get` its note's fields by name (for the editor). `card.search` sorts by one key or several, each breaking the ties of the one before: Browse's orders (Front by the question as it reads, the card's own side for a reversed card) or a note field (`field:Level`, as `card.reposition` sorts, card.md); with `idsOnly` it gives the cards' ids alone, and with `fields` each card's id and those note fields as written, up to 5,000 a page: whole over MCP, their first 200 characters for the app's AI (with each cut field's whole length beside them, never a mark in the value). `card.groups.count` counts the cards a query finds by deck, state, flag, tag or a note field's value, the 100 largest groups listed and the rest counted together: what the AI reads instead of paging through cards to count them. `review.session.get` gives the AI a long session's cards 50 at a time, the most telling first, with a cursor to the next. What the AI and MCP read of a query is its own view: source (a note's fields, a note type's templates and CSS, a summary, a note material) as written, so an edit starts from the real text; rendered faces as plain text, with an image, a video, a sound or a drawing as a mark (`[image: map.png]`) and what the back adds above the answer line as `aboveAnswer`; `false`, `0`, `null` and empty lists as values. A card says which card of its note it is (its template's name, or `c1`… for a cloze deletion). A result longer than a call reads keeps its largest lists' first rows, then gives its longest texts as an excerpt beside their length (never as the text, which could be written back), with a note on what was left out.

| Query | Title | Properties |
|---|---|---|
| `card.get` | Card | ai: run |
| `card.search` | Search cards | ai: run |
| `card.count` | Count cards | ai: run |
| `card.groups.count` | Count cards by group | ai: run |
| `card.history.get` | Card review history | ai: run |
| `card.timeline.get` | Card history (reviews and schedule changes, in replay order: the editor) | ai: never |
| `card.face.get` | What a card's faces are rendered from: the card, its note, its note type, its deck's path | ai: never |
| `card.preview.get` | A few cards that stand for a proposal's, a deck's or some notes', what drawing them takes, and what is wrong with them all (the MCP server's `card_preview`) | ai: never |
| `card.list` | Cards by id: what a selection acts on | ai: never |

**Mastery** (topics, decks, stats): 0–100, the mean probability of recalling each card right now; never-reviewed cards count as 0.

## Decks

| Query | Title | Properties |
|---|---|---|
| `deck.list` | Decks | ai: run |
| `deck.get` | Deck | ai: run |

A deck's figures include its subdecks, as in Anki: in `deck.list`, `deck.get`, `stats.byDeck.get` and `topic.list`'s deck filter alike. Its new cards leave suspended ones out, and with its learning and review cards due today are counted whatever today's limits (`review.queue.get` has what they let a session hold, and `deck.list` can give that for each deck it lists, ordered as Home orders them). Its topics are the topic paths its cards reach, parent topics included, status tags (`leech`, `marked`) not. The preset a deck uses is the one it studies with: its own, or, when it inherits, its parent's; `preset:` in a search, `preset.list`'s and `preset.get`'s decks and a preset change's reach in a proposal all follow it.

## Topics & material

| Query | Title | Properties |
|---|---|---|
| `topic.tree.get` | Topic tree | ai: run |
| `topic.paths.list` | Every topic's id, path, title and pin, without counts | ai: never |
| `topic.unused.list` | Unused topics: the topic rows that make no topic | ai: run |
| `topic.list` | Topics | ai: run |
| `topic.count` | Count topics: how many each material filter shows | ai: never |
| `topic.get` | Topic | ai: run |
| `topic.weakSpots.get` | Weak spots | ai: run |
| `topic.material.list` | Topic material | ai: run |
| `topic.material.get` | Material content | ai: run |
| `doc.highlight.list` | Highlights | ai: run |

## Stats

| Query | Title | Properties |
|---|---|---|
| `stats.summary.get` | Stats summary | ai: run |
| `stats.heatmap.get` | Review history | ai: run |
| `stats.retention.get` | Retention trend | ai: run |
| `stats.retention.recent.get` | Recent retention (Home: the last 30 study days against the 30 before, and its trend) | ai: never |
| `stats.answers.get` | Answer buttons | ai: run |
| `stats.time.get` | Time studied | ai: run |
| `stats.byDeck.get` | Stats by deck | ai: run |
| `stats.byTopic.get` | Stats by topic | ai: run |
| `stats.layout.get` | Stats page layout | ai: run |
| `stats.hours.get` | Reviews by hour of day | ai: run |
| `stats.stages.get` | Cards by stage | ai: run |
| `stats.intervals.get` | Cards by interval | ai: run |
| `stats.hardestCards.get` | Hardest cards (most lapses) | ai: run |
| `home.insight.get` | Today's insight (computed from review data, no AI) | ai: run |

**Terms** (stats, sessions, the AI's digests), one definition each, in core:
- **Again**: an Again answer, learning steps included, cramming not.
- **Lapse**: an Again answer on a card in review, as the scheduler counts lapses (a card's lapses, a session's).
- **Learned**: a new card's first answer, whatever its grade (as `introduced:` finds it).
- **Retention**: the share of answers on cards in review that weren't lapses, always given with the number of answers it rests on.
- **Mature**: a card in review with an interval of 21 days or more; a count is named for the cards, a share (0–1) as one.
- **Weak spots**: the cards answered Again most in the last 30 days, then the most recently, then the most answered: the topic page shows the first three, Ask AI why reads the first fifteen.

## AI

| Query | Title | Properties |
|---|---|---|
| `ai.chat.list` | Chats | ai: run |
| `ai.chat.get` | Chat | ai: run |
| `ai.chat.answer.get` | Answer being written | ai: never |
| `ai.provider.list` | AI providers | ai: never |
| `ai.model.list` | AI models | ai: never |
| `ai.usage.get` | AI usage | ai: never |
| `ai.request.list` | Request log | ai: never |
| `ai.request.group.list` | Request log by chat | ai: never |

## Proposals

| Query | Title | Properties |
|---|---|---|
| `proposal.get` | Proposal | ai: run |
| `proposal.list` | Pending proposals | ai: run |
| `proposal.impact.get` | What a proposal changes | ai: never |

## Import

| Query | Title | Properties |
|---|---|---|
| `import.inspect` | What an Anki package holds | ai: never |
| `import.get` | Import | ai: never |
| `import.list` | Imports | ai: never |

Notes:
- `import.inspect` reads an uploaded package before the user chooses: its decks (with their cards), note types, totals, media size, scheduler, the notes already here, and what Keiko doesn't keep.
- `import.list` lists imports newest first: one running is offered to resume, one aborted with notes left to finish removing.

## App

| Query | Title | Properties |
|---|---|---|
| `search.results.get` | Global search | ai: run |
| `command.list` | Commands | ai: run |
| `settings.get` | Settings | ai: run |
| `app.version.get` | The versions of Keiko running | ai: run |
| `app.history.list` | Undo history: the steps Undo and Redo reach, with when each was made and what it changed | ai: never |
| `device.list` | Devices | ai: never |
| `device.pushKey.get` | Notification key | ai: never |
| `connection.list` | Connected apps, and the address an app connects to | ai: never |
| `account.signInMethod.list` | Sign-in methods: the account's passkeys and linked providers | ai: never |
| `account.storage.get` | The account's storage: library and files, and its limit | ai: never |
| `admin.access.get` | Whether this account is one of the server's admins | ai: never |
| `admin.overview.get` | The server's accounts, devices, storage, disk and services | ai: never |
| `admin.account.list` | The server's accounts, largest storage first, found by name, email or id | ai: never |
| `admin.account.get` | One account: its storage, library counts, devices and sign-in | ai: never |
| `admin.registration.get` | Who can create an account and how: the mode, whether the configuration sets it, the invite links and methods | ai: never |
| `admin.storage.get` | The storage limit per account, and how shared files count | ai: never |
| `library.version.list` | Earlier versions on this device | ai: never |
| `sync.status.get` | Sync status | ai: never |
| `onboarding.state.get` | Setup state: whether the first-run step is due | ai: never |
| `account.get` | This library's account: who it belongs to (the AI and MCP clients read it to say which account they're connected to) | ai: run |
| `review.session.state.get` | A review session's record on this device, or the active one, and whether it's in progress (not ended, started this study day: what holds sync back and what Home offers to resume) | ai: never |
| `entity.names.get` | What cards, notes, decks, topics and material are called on screen | ai: never |

Screens read only through queries ([The web app's device in a worker](../architecture/storage.md#4-the-web-apps-device-in-a-worker)): the interface asks them through `useQueries` / `useQuery`, which ask again when a table one of them read changes. The `ai: never` queries above serve screens and aren't offered to AI or MCP.
