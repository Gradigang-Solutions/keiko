---
'@keiko/data': minor
'@keiko/server': minor
'@keiko/web': patch
'@keiko/i18n': patch
---

App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`
