# note · noteType

A **note** holds the content: field values and tags (topics). Its **note type** decides its fields and its cards: one card per card template whose front shows something, or one per cloze number for a cloze note type ([Keiko's model grows to hold it](../architecture/import.md#2-keikos-model-grows-to-hold-it)). Cards keep their deck, schedule, flag and suspension; their topics are their note's.

| Command | Title | Properties | Keys |
|---|---|---|---|
| `note.create` | New note | writes, ai: propose | ⌘↵ (in form) |
| `note.update` | Save note | writes, ai: propose | |
| `note.batch.write` | Write notes | writes, ai: propose | |
| `note.tags.update` | Retag notes | writes, ai: propose | |
| `note.delete` | Delete notes | writes, confirm, ai: never | |
| `note.type.set` | Change note type | writes, ai: propose | |
| `media.add` | Add media | writes, no undo, ai: never | paste or drop in a field |
| `noteType.create` | New note type | writes, ai: propose | |
| `noteType.rename` | Rename note type | writes, ai: propose | |
| `noteType.update` | Edit note type | writes, ai: propose | |
| `noteType.delete` | Delete note type | writes, confirm, ai: never | |
| `noteType.unused.delete` | Remove unused note types | writes, confirm, ai: never | |
| `noteType.field.add` | Add field | writes, ai: propose | |
| `noteType.field.rename` | Rename field | writes, ai: propose | |
| `noteType.field.move` | Move field | writes, ai: propose | |
| `noteType.field.remove` | Remove field | writes, confirm, ai: never | |
| `noteType.template.add` | Add card template | writes, ai: propose | |
| `noteType.template.remove` | Remove card template | writes, confirm, ai: never | |

Notes:
- `note.tags.update` names its notes, or takes a card search query and retags the notes of the cards it finds; proposed, the query becomes those notes at once, as for the bulk card commands (card.md).
- Fields are named in params as the note type names them (case-insensitive); a name the note type doesn't have is refused. Field values are Markdown (with KaTeX and HTML), or HTML for fields an import created.
- A note's cards follow its values: a new cloze number or a newly filled field adds a card, a removed one deletes it. A deletion may name several numbers, as Anki writes `{{c1,2::…}}`: it's hidden on each of their cards. A change that would leave a note without cards is refused.
- A note's cards get `<noteId>.<slot>` ids, the slot being the template id or the cloze number (`c1`, `c2`…). A card made again on a slot a card already had is a new card with a new id: the old one keeps its history, and undo brings it back. A deleted note created again under its id (a redo, or a caller reusing the id: an import run again, a retried AI call) gets its cards' old ids back, and they start over; undoing past that re-creation shows the old cards without their earlier history (the reviews stay stored and count in stats).
- Tags are normalized topic paths (`Biology :: Krebs Cycle` → `biology::krebs-cycle`). New tags create their topic and its missing ancestors, in the same undo step.
- Deleting a note deletes its cards; deleting a note's last card deletes the note. Reviews stay and count in stats.
- `note.type.set` changes notes all of one note type (the maps name its fields and templates; a mix is refused; notes already of the new type are left as they are). It maps fields (by name, then position, unless given) and templates (by position, unless given): a card whose template is mapped keeps its history; the others are deleted and their replacements start new. Cloze to cloze keeps each cloze number's card.
- `note.batch.write` adds and corrects many notes at once: one naming a note corrects its fields, the others are new, and what they share (deck, note type, tags) is given once. A deck is given by id or by path (`Europe::France`), and the decks missing along it are made. All or nothing: a refusal lists every problem by the note's place. Proposed, each note is an item of its own (`note.create` or `note.update`); a correction that changes nothing makes none. Images come with their notes, only over MCP: fetched from web addresses, or uploaded in a zip to a short-lived link (`note_upload_create`, a tool of the MCP server's own). An image only the note type's templates show gets an item of its own (`noteType.update`), so leaving notes out keeps it; `noteType.create` and `noteType.update` take images from web addresses too. Each image gets a name no other content has when it's proposed (`map.png` becomes `map-3f2a91c0.png`), written into the texts that show it; each item holds the images it shows, which join the library's media when it's applied.
- The answers to a proposed `note.create`, `note.update`, `note.batch.write`, `noteType.create`, `noteType.update` or `noteType.template.add` say what is wrong with the cards it makes or changes: a side that shows nothing, a Markdown field inside an attribute, what sanitising removes. They never refuse it. `card_preview`, a tool of the MCP server's own, gives short-lived links to a page (`/preview`) that shows a few of the cards as the review screen draws them.
- AI rewrites that keep history use `note.update`; AI splits use `note.create` + `card.suspend` on the original (see `proposal.apply`).
- A picture, sound or video pasted or dropped into a card's field is stored on the device first, then kept as the library's media by `media.add` under its file name (or a name of its own when that name holds other content), and named where the cursor is (`![](name)`, `[sound:name]`, a video element). It uploads with the next sync.
- A note made from a document highlight ("Make card" in the document viewer) names it as its source: the highlight's cards are that note's live cards, as they are now (a card added to the note later counts, a deleted one doesn't). Highlights whose cards were listed before notes named them keep those cards' notes.
- Built-in note types (Basic, Basic and reversed card, Cloze) exist on every device and can't change; duplicate one (`noteType.create` from it) to make your own. A note type is identified by its name: creating one that exists returns it.
- A note type that can't work is refused: two fields or templates with one name, a field named like a special field (Deck, Tags…), a template showing a field the type doesn't have, a cloze type whose template doesn't use the cloze filter.
- `note.type.set` gives each old field and card to one new one at most; explicit mappings are applied first.
- Templates use Anki's template language: `{{Field}}`, filters (`text`, `cloze`, `cloze-only`, `hint`, `type`, `furigana`, `kana`, `kanji`, `tts`), sections `{{#Field}}…{{/Field}}` and `{{^Field}}…{{/Field}}`, `{{FrontSide}}` and the special fields (Tags, Type, Deck, Subdeck, Card, CardFlag).
- Adding a template, or a template edit that makes its front show a field, creates the cards it now makes; removing a template deletes its cards. Renaming a field rewrites the templates that name it; a field a template shows can't be removed. Moving a field changes only its place in the list (the editor, Browse): nothing a card shows.
- A note type's colours meet the theme in three ways, each on unless switched off (`noteType.create`, `noteType.update`; a copy keeps them): a plain white background and black text give way to the theme's paper and ink; other text colours keep their hue with a lightness that reads on the theme; on the dark theme, pictures drawn on white turn light on dark.
