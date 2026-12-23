---
'@keiko/web': patch
---

The phone's back button leaves the focused field first, so a setting saved on blur isn't lost, and closes Browse's docked editor before leaving. A picked file's kind is read from its zip directory (`fileKind`) before it's opened
