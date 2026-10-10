# topic · doc

A topic is a tag. Tags nest with `::` (`biology::krebs-cycle::yield`). A topic can have a title, a summary note and reference material (documents, notes, links, images) shared by every card that uses the tag.

## topic

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `topic.create` | New topic | S U P | | 10b, M14, E2 |
| `topic.update` | Edit topic details | S U P | | 04 |
| `topic.rename` | Rename / re-parent topic | S U P | | 04 tree, 03 tree |
| `topic.merge` | Merge topics | S U D | | 04, 03 |
| `topic.delete` | Delete topic | S U D | | 04, 03 |
| `topic.summary.update` | Edit summary | S U P | | 04 |
| `topic.pin` | Pin topic | S U P | | sidebar, 04 |
| `topic.unpin` | Unpin topic | S U P | | sidebar |
| `topic.material.add` | Add material | S U P A | | 04, 10b, M14 |
| `topic.material.update` | Edit note | S U P | | 04 |
| `topic.material.rename` | Rename material | S U P | | 04 |
| `topic.material.move` | Move material to topic | S U P | | 04 |
| `topic.material.remove` | Remove material | S U D | | 04 |

## doc (reading documents)

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `doc.highlight.create` | Highlight | S U P | H | 04b, M05b |
| `doc.highlight.update` | Edit highlight note | S U P | | 04b |
| `doc.highlight.delete` | Remove highlight | S U P | | 04b |
| `doc.position.set` | Remember reading position | S H | — | 04b ("Last read p. 634") |
| `doc.card.create` | Make card from selection | L H | | 04b, M05b |

Notes:
- Uploads (`topic.material.add` with a document or image) are async: the blob is stored content-addressed first, then the material record syncs.
- `topic.rename` rewrites the tag on every card that uses it; it's one undo step.
- `doc.card.create` is an interface shortcut: it opens `ui.newCard.open` with the selection as the front and the topic as a tag. The card itself is created by `card.create`.
- Paths are normalized: segments trimmed, lower-cased, spaces turned into `-`.
- `topic.rename` moves the topic's subtopics with it and refuses a path that already exists (use `topic.merge`). `topic.merge` re-roots the source subtree under the target; subtopics that already exist there are merged too.
- `topic.delete` deletes the topic and its subtopics. When cards aren't untagged they keep their tags, which have no topic page until a topic is created at that path again.
- Creating a topic whose path exists returns it, filling in a title or summary it doesn't have yet; it never overwrites one.
