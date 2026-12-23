---
'@keiko/android': patch
---

`localNetworkAccess` and `askLocalNetwork` tell and ask for the permission a server on a local network needs, a `.local` name included. The browser's tab has a task of its own, so leaving it doesn't close it. The first server is written down at the first start, nothing is copied to a backup or another phone, and the page can't read the phone's files
