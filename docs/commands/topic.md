# topic · doc

A topic is a tag. Tags nest with `::` (`biology::krebs-cycle::yield`). A topic can have a title, a summary note and reference material (documents, notes, links, images) shared by every card that uses the tag.

Topics are derived from the rows (data.md §2): a topic exists while a live note carries its path or one under it, or while it holds something of the user's (live material, or a title, description, summary or pin), and so do the topics above it. A topic row holds those details; it doesn't make a topic by itself. Anki's status tags (`leech`, `marked`) are never topics.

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
- `topic.rename` rewrites the tag on every card that uses it, and moves the rows (details, material) of the topic and its subtopics; it's one undo step.
- `doc.card.create` is an interface shortcut: it opens `ui.newCard.open` with the selection as the front and the topic as a tag. The card itself is created by `note.create`.
- Paths are normalized: segments trimmed, lower-cased, spaces turned into `-`.
- `topic.rename` moves the topic's subtopics with it and refuses a path that already exists (use `topic.merge`). `topic.merge` re-roots the source subtree under the target; subtopics that already exist there are merged too.
- `topic.merge` folds each topic of the source's subtree into the one at its new path (the details it lacks, its material), or moves it there when there's none.
- `topic.delete` takes the tag off every note carrying the topic or a subtopic, removes their material and clears their details: the topic is gone until a note is tagged with it again, which brings it back under the same id, with nothing in it. Repeating it changes nothing.
- A topic row is unused when it makes no topic (no note carries its path, nothing is in it): a topic made with only a name, or left so when its notes were untagged. Nothing lists it; `topic.unused.delete` removes those of the given rows that are unused (the others stay), and `deck.delete` and `deck.purge` remove those their cards' tags reached.
- Creating a topic whose path has a row returns it, filling in a title or summary it doesn't have yet; it never overwrites one. A topic made with only a path isn't listed until a note carries it or something is put in it, but its id names it (its page, its material, its details).
- Rows sharing a path (made or moved there on two devices) are one topic: any of their ids names it, each detail comes from the first row that has it, and material in any of them is its; writing its details folds them into one row.
