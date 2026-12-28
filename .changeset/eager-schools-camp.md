---
'@keiko/ui-web': patch
---

The `::-webkit-scrollbar` fallback applies only with a fine pointer: Android's web view has no `scrollbar-color`, so it took the fallback and lost 10px to it
