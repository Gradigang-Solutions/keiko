# Permanent image names and a limit on rendering

## Intent

An image an agent sends reaches the user's library, whatever happens to the proposal on the way. A request from an agent never holds the server for long.

Both failed for the same kind of reason. An image was stored under a name that could mean another file, so proposing, previewing, reviewing and accepting each worked out again which file it was, and accepting dropped those it thought unused. Rendering had no limit of its own, so each caller needed one.

## Rules that must hold

1. Every image the review shows for an accepted change is in the library after accepting, and is the same file.
2. Accepting never replaces a file the library holds.
3. An agent is told at once about a name that leads to no file. No later step guesses.
4. No single step of an ordinary request holds the server for more than about half a second, and checking cards stops after 5 seconds.

Accepting may leave images nothing shows. "Clear deleted items" removes them.

## Images

- **A permanent name.** A sent image is named after its content when it is proposed: `map.png` becomes `map-3f2a91c0.png`, always, not only when the name is taken. The stem is shortened to fit the length limit, and Unicode is composed. A file already named so keeps its name.
- **Written into the text once, when proposed.** Fields and new templates are stored with the permanent name; an edit of a note type stores which image each template shows, by the name it was sent under, so it holds whichever earlier change is left out. Only a change sent an image replaces one that works. A name is looked up in this order:
  1. the images sent with this call;
  2. the images the corrected note or template already shows, by permanent name or by the name they were sent under. When two match, the change is refused and says which;
  3. the images already sent to the proposal, by permanent name or by the name they were sent under, the latest first;
  4. the library.
- **An image that wasn't fetched is never stored**, whatever the check before fetching said.
- **Each change carries the images it names**, in its `files` param as today, a copy included when an earlier change brought the image. Withdrawing or leaving out another change can't affect it.
- **Accepting adds every image of the accepted changes**, and never drops one as unused. An edit made while reviewing that moves an image to another note copies it there.
- **A taken name with other content fails the accept** with a message. With permanent names this only concerns proposals made on `main` before this change.

Removed: `withFilesOf`, `holdMedia`, `keepShown`, `settled`, and the renaming done while accepting.

Stored data keeps its shape. An app too old to know `files` still refuses the proposal.

## Rendering

One renderer in `packages/commands`, used by the image lookup, the card checks, the previews and the card queries:

- it renders a field once per request and remembers it;
- it stops building a card past 2,000,000 characters of HTML, and doesn't check one weighing more than 200,000 (a tenth of its length and four for each tag, which is what takes time): a proposed one is reported as too large to check, a query answers with the start of its text;
- it gives other work a turn after each field and each card of an agent's request, never during a screen's own read, which would miss what changes meanwhile, and holds the 5 second limit.

Callers can't reach the Markdown package directly; lint enforces it for `packages/commands`.

The field limit (50,000 characters, 500,000 in HTML) also applies to `note.type.set`, and a field already past it can be left alone or shortened, not lengthened.

## Approaches

- **Permanent names, a copy on each change (picked).** Each change is complete by itself, and stored data keeps its shape. Costs: longer file names, and a few repeated lines per proposal.
- **One list of images on the proposal.** Changes stored data for good. An older app would ignore the list and accept notes without their images.
- **Keep the names and improve the lookup.** Tried in #261, #262 and #264.
- **Render in a separate thread that can be stopped.** The only way to interrupt one field. Text written to be slow (thousands of nested or overlapping marks, one tag with thousands of attributes) still holds the server for seconds; the single renderer leaves room for it.

## Tests

Written first, and seen failing on today's code:

1. Random proposals, checking rules 1 and 2: notes, note types, templates and edits; images shared, replaced and repaired; accented, encoded, long and `_` names; changes left out, withdrawn and edited in review; a library that gains files meanwhile; accept, undo, accept again.
2. A name that leads to no file is reported when proposed (rule 3).
3. Oversized cards are reported and other work runs meanwhile (rule 4): images in every note, a field repeated 200 times, 20 full fields, 40 templates.
4. `note.type.set` can't carry a field past its limit.

Existing tests that expect an image to keep its plain name change, since the name is the point of this design.
