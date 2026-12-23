---
'@keiko/server': patch
---

Requests to the file store open a new connection each: on loopback a reused one waited about 40 ms for a delayed ACK on every file read
