---
'@keiko/web': minor
---

In the Android app, signing in opens `/app-sign-in` in the browser and exchanges the code its link brings back, before the device starts or while it runs (`shared/lib/native/browserSignIn.ts`); a sign-in that finishes late is recorded without a reload. The link also carries the challenge, so a code only reaches the sign-in and the server it was made for, and the page accepts `keiko-dev`
