---
'@keiko/web': patch
---

The interface language is read from the browser with `useSyncExternalStore` instead of a copy kept in state by an effect, so a `languagechange` between the first render and the subscription isn't missed
