---
'@keiko/web': minor
---

Every file is saved through `saveBlob`: a link on the web, the shell's dialog in the Android app, where a cancelled save shows no message. In the app, back leaves the focused field, closes what's open (`closeForBack`), then does what the screen set with `useBack`, then goes back in the history; an edited preset asks before it closes. The shell is told of each theme applied
