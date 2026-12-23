---
'@keiko/web': minor
---

The `/app-sign-in` page signs someone in for the Android app, apart from the browser's sessions, and returns through its link with a one-time code. `signInApart` marks every auth and account request with `x-keiko-app-sign-in`; `SignInForm` is `SignInPanel` without the device
