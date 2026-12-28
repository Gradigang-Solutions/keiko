---
'@keiko/android': patch
'@keiko/web': patch
---

The activity handles `assetsPaths` changes itself, so a new system palette doesn't recreate it: the shell sends the colours in a `systemColors` event and the page makes its system themes again
