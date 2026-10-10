# topic · doc

A topic is a tag. Tags nest with `::` (`biology::krebs-cycle::yield`). A topic can have a title, a summary note and reference material (documents, notes, links, images) shared by every card that uses the tag.

## topic

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `topic.create` | New topic | `{ path: string, title?: string, summary?: string }` | `{ topicId }` | S U P | | 10b, M14, E2 |
| `topic.update` | Edit topic details | `{ topicId, title?: string, description?: string }` | — | S U P | | 04 |
| `topic.rename` | Rename / re-parent topic | `{ topicId, path: string }` | `{ retaggedCards: number }` | S U P | | 04 tree, 03 tree |
| `topic.merge` | Merge topics | `{ sourceId, targetId }` | `{ retaggedCards: number }` | S U D | | 04, 03 |
| `topic.delete` | Delete topic | `{ topicId, untagCards: boolean }` | — | S U D | | 04, 03 |
| `topic.summary.update` | Edit summary | `{ topicId, markdown: string }` | — | S U P | | 04 |
| `topic.pin` | Pin topic | `{ topicId }` | — | S U | | sidebar, 04 |
| `topic.unpin` | Unpin topic | `{ topicId }` | — | S U | | sidebar |
| `topic.material.add` | Add material | `{ topicId, kind: 'document' \| 'note' \| 'link' \| 'image', title?: string, blobId?: string, url?: string, markdown?: string }` | `{ materialId }` | S U P A | | 04, 10b, M14 |
| `topic.material.update` | Edit note | `{ materialId, markdown: string }` | — | S U P | | 04 |
| `topic.material.rename` | Rename material | `{ materialId, title: string }` | — | S U P | | 04 |
| `topic.material.move` | Move material to topic | `{ materialId, topicId }` | — | S U P | | 04 |
| `topic.material.remove` | Remove material | `{ materialId }` | — | S U D | | 04 |

## doc (reading documents)

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `doc.highlight.create` | Highlight | `{ materialId, page: number, range: { start: number, end: number }, text: string }` | `{ highlightId }` | S U | H | 04b, M05b |
| `doc.highlight.update` | Edit highlight note | `{ highlightId, note: string }` | — | S U | | 04b |
| `doc.highlight.delete` | Remove highlight | `{ highlightId }` | — | S U | | 04b |
| `doc.position.set` | Remember reading position | `{ materialId, page: number }` | — | S H | — | 04b ("Last read p. 634") |
| `doc.card.create` | Make card from selection | `{ materialId, highlightId?, text: string }` | — (opens New card prefilled) | L H | | 04b, M05b |

Notes:
- Uploads (`topic.material.add` with a document or image) are async: the blob is stored content-addressed first, then the material record syncs.
- `topic.rename` rewrites the tag on every card that uses it; it's one undo step.
- `doc.card.create` is an interface shortcut: it opens `ui.newCard.open` with the selection as the front and the topic as a tag. The card itself is created by `card.create`.
- Paths are normalized: segments trimmed, lower-cased, spaces turned into `-`.
- `topic.rename` moves the topic's subtopics with it and refuses a path that already exists (use `topic.merge`). `topic.merge` re-roots the source subtree under the target; subtopics that already exist there are merged too.
- `topic.delete` deletes the topic and its subtopics. With `untagCards: false` the cards keep their tags, which have no topic page until a topic is created at that path again.
