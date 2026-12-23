---
'@keiko/android': minor
---

Signing in goes through the browser: `openBrowser` shows the server's sign-in page and the app's own link (`keiko://`, `keiko-rc://`, or `keiko-dev://` in debug builds) brings its code back, read with `takeSignInLink`. Cookies are written to disk when the app leaves the screen, and the web app knows when the phone is offline
