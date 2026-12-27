---
'@keiko/web': patch
---

A library file's bytes go to a `Blob` about every 8 MB as it's written, instead of staying in the worker until the end
