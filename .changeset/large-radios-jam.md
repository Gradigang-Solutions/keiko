---
'@keiko/web': patch
---

Hooks whose effects call the latest callback (`useQueries`, `useAsync`, `useScreenKeys`, `useKeyRecorder`, `useCodeMirror`…) reach it through `useEffectEvent` instead of a ref written during render, which a render React abandons could leave wrong
