# @keiko/anki

## 0.2.0

### Minor Changes

- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added

## 0.2.0-rc.0

### Minor Changes

- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added

## 0.1.2

### Patch Changes

- `holdsAnkiCollection` and `holdsLibrary` tell a file's kind from its zip directory

## 0.1.2-rc.0

### Patch Changes

- `holdsAnkiCollection` and `holdsLibrary` tell a file's kind from its zip directory

## 0.1.1

### Patch Changes

- Read legacy note type, deck and preset ids written as strings, falling back to their key.
