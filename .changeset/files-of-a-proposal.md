---
'@keiko/core': patch
'@keiko/commands': patch
'@keiko/web': patch
'@keiko/mcp': patch
'@keiko/ai': patch
---

A file sent with a proposal is named after its content when it's proposed, in the texts that show it too, and each change holds every file it shows: applying adds them as they are, and never drops, renames or replaces one. A name is read as the note or template it's in shows it, by the name sent too. `note.create`, `note.update` and `noteType.template.add` tell the images they name that lead to nothing, and `renamedImages` is gone from the replies. A proposed field takes 50,000 characters, 500,000 in HTML. The card check shares its thread and stops after 5 seconds, and editing a proposed note saves only the fields typed in
