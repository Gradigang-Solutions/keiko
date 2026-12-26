# @keiko/ai

## 0.2.0

### Minor Changes

- Proposed notes are refused only when they can't work; retries answer with what they first proposed; the AI reads images as marks; search matches file names
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass

### Patch Changes

- A file sent with a proposal is named after its content when it's proposed, in the texts that show it too, and each change holds every file it shows: applying adds them as they are, and never drops, renames or replaces one. A name is read as the note or template it's in shows it, by the name sent too. `note.create`, `note.update` and `noteType.template.add` tell the images they name that lead to nothing, and `renamedImages` is gone from the replies. A proposed field takes 50,000 characters, 500,000 in HTML. The card check shares its thread and stops after 5 seconds, and editing a proposed note saves only the fields typed in
- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added

## 0.2.0-rc.0

### Minor Changes

- Proposed notes are refused only when they can't work; retries answer with what they first proposed; the AI reads images as marks; search matches file names
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass

### Patch Changes

- A file sent with a proposal is named after its content when it's proposed, in the texts that show it too, and each change holds every file it shows: applying adds them as they are, and never drops, renames or replaces one. A name is read as the note or template it's in shows it, by the name sent too. `note.create`, `note.update` and `noteType.template.add` tell the images they name that lead to nothing, and `renamedImages` is gone from the replies. A proposed field takes 50,000 characters, 500,000 in HTML. The card check shares its thread and stops after 5 seconds, and editing a proposed note saves only the fields typed in
- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added
