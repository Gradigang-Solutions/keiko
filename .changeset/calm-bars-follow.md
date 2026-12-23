---
'@keiko/android': minor
---

The bars, the window and the launch screen follow the theme (`setTheme`, a splash style for each theme), the back gesture reaches the web app or sends Keiko to the background (`back`, `leave`), and files are saved with Android's dialog, sent in pieces to the cache first (`startSave`, `addToSave`, `finishSave`, `dropSave`). Anki packages can be chosen: a file type Android doesn't know no longer empties the file picker
