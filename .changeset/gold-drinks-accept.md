---
'@keiko/web': patch
---

`LongChangesProvider` memoizes its context value, so the progress of a long recalculation redraws only its dialog, and no longer every component that calls `useLongChanges`
