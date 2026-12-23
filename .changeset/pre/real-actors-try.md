---
'@keiko/server': minor
---

Browser sign-ins for the Android app: requests with `x-keiko-app-sign-in` are kept apart from the browser's sessions, `POST /app/code` turns one into a one-time code and `POST /auth/app/redeem` turns the code into the app's session
