# @keiko/store-sqlite

## 0.3.2

No changes in this release.

## 0.3.1

No changes in this release.

## 0.3.0

### Minor Changes

- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass

## 0.3.0-rc.0

### Minor Changes

- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass

## 0.2.2

### Patch Changes

- `holdsAnkiCollection` and `holdsLibrary` tell a file's kind from its zip directory

## 0.2.2-rc.1

No changes in this release.

## 0.2.2-rc.0

### Patch Changes

- `holdsAnkiCollection` and `holdsLibrary` tell a file's kind from its zip directory

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- Admin routes, `admin.*` commands and queries, and the Admin screens.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.

### Patch Changes

- Server library files use 16 KB pages, an older one moving to them at its next compaction.

## 0.2.0-rc.1

### Patch Changes

- Server library files use 16 KB pages, an older one moving to them at its next compaction.

## 0.2.0-rc.0

### Minor Changes

- Admin routes, `admin.*` commands and queries, and the Admin screens.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.

## 0.1.2

No changes in this release.

## 0.1.1

### Patch Changes

- A user's file on the server records its layout (SQLite's `user_version`), and Keiko's Postgres tables come from numbered migrations recorded in `keiko_migrations`; a newer one is refused. Frozen copies of v0.3.0's and layout 2's stores are opened by tests with the current code
