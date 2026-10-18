# topic · doc

A topic is a tag. Tags nest with `::` (`biology::krebs-cycle::yield`). A topic can have a title, a summary note and reference material (documents, notes, links, images) shared by every card that uses the tag.

## topic

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `topic.create` | New topic | writes, ai: propose | | 10b, M14, E2 |
| `topic.update` | Edit topic details | writes, ai: propose | | 04 |
| `topic.rename` | Rename / re-parent topic | writes, ai: propose | | 04 tree, 03 tree |
| `topic.merge` | Merge topics | writes, confirm, ai: propose | | 04, 03 |
| `topic.delete` | Delete topic | writes, confirm, ai: never | | 04, 03 |
| `topic.unused.delete` | Remove unused topics | writes, confirm, ai: never | | 03 |
| `topic.summary.update` | Edit summary | writes, ai: propose | | 04 |
| `topic.pin` | Pin topic | writes, ai: propose | | sidebar, 04 |
| `topic.unpin` | Unpin topic | writes, ai: propose | | sidebar |
| `topic.material.add` | Add material | writes, long, ai: propose | | 04, 10b, M14 |
| `topic.material.update` | Edit note | writes, ai: propose | | 04 |
| `topic.material.rename` | Rename material | writes, ai: propose | | 04 |
| `topic.material.move` | Move material to topic | writes, ai: propose | | 04 |
| `topic.material.remove` | Remove material | writes, confirm, ai: never | | 04 |

## doc (reading documents)

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `doc.highlight.create` | Highlight | writes, ai: propose | H | 04b, M05b |
| `doc.highlight.update` | Edit highlight note | writes, ai: propose | | 04b |
| `doc.highlight.delete` | Remove highlight | writes, ai: propose | | 04b |
| `doc.card.create` | Make card from selection | ai: never | | 04b, M05b |

Notes:
- Uploads (`topic.material.add` with a document or image) are async: the blob is stored content-addressed first, then the material record syncs.
- `topic.rename` rewrites the tag on every card that uses it; it's one undo step.
- `doc.card.create` is an interface shortcut: it opens `ui.newCard.open` with the selection as the front and the topic as a tag. The card itself is created by `note.create`.
- Paths are normalized: segments trimmed, lower-cased, spaces turned into `-`.
- `topic.rename` moves the topic's subtopics with it and refuses a path that already exists (use `topic.merge`). `topic.merge` re-roots the source subtree under the target; subtopics that already exist there are merged too.
- A topic is unused when nothing holds it: no live note is tagged at or under it, no subtopic stays, no material is in it, and it has no title, description, summary or pin. `topic.unused.delete` removes those of the given topics that are unused (the others stay), and `deck.delete` and `deck.purge` remove the unused topics their cards' tags reached.
- `topic.delete` deletes the topic and its subtopics. When cards aren't untagged they keep their tags, which have no topic page until a topic is created at that path again.
- Creating a topic whose path exists returns it, filling in a title or summary it doesn't have yet; it never overwrites one.
