# Permanent image names

## Intent

An image an agent sends reaches the user's library, whatever happens to the proposal on the way.

That failed because an image was stored under a name that could mean another file, so proposing, previewing, reviewing and accepting each worked out again which file it was, and accepting dropped those it thought unused.

## Rules that must hold

1. Every image the review shows for an accepted change is in the library after accepting, and is the same file.
2. Accepting never replaces a file the library holds.
3. An agent is told at once about a name that leads to no file. No later step guesses.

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

## Approaches

- **Permanent names, a copy on each change (picked).** Each change is complete by itself, and stored data keeps its shape. Costs: longer file names, and a few repeated lines per proposal.
- **One list of images on the proposal.** Changes stored data for good. An older app would ignore the list and accept notes without their images.
- **Keep the names and improve the lookup.** Tried in #261, #262 and #264.

## Tests

Written first, and seen failing on today's code:

1. Random proposals, checking rules 1 and 2: notes, note types, templates and edits; images shared, replaced and repaired; accented, encoded, long and `_` names; changes left out, withdrawn and edited in review; a library that gains files meanwhile; accept, undo, accept again.
2. A name that leads to no file is reported when proposed (rule 3).

Existing tests that expect an image to keep its plain name change, since the name is the point of this design.
