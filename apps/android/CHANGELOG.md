# @keiko/android

## 0.1.1

### Patch Changes

- The activity handles `assetsPaths` changes itself, so a new system palette doesn't recreate it: the shell sends the colours in a `systemColors` event and the page makes its system themes again

## 0.1.0

### Minor Changes

- The page starts with the system's colours in `KeikoSystemColors` (Android 12 and later), and the launch screen uses them with Use system colours
- Reminders the phone shows by itself (`setReminders`, `reminderAccess`, `askNotifications`, `askExact`): each library's list is kept by server, with an alarm for each reminder of the chosen one. `hideReminders` takes those on screen away once a card is graded. Alarms are exact when the user allows it and set again after a restart, an update or a change of clock or time zone. A tap opens `/?library=<id>`, from an entry other apps can't start
- Signing in goes through the browser: `openBrowser` shows the server's sign-in page and the app's own link (`keiko://`, `keiko-rc://`, or `keiko-dev://` in debug builds) brings its code back, read with `takeSignInLink`. Cookies are written to disk when the app leaves the screen, and the web app knows when the phone is offline
- The bars, the window and the launch screen follow the theme (`setTheme`, a splash style for each theme), the back gesture reaches the web app or sends Keiko to the background (`back`, `leave`), files are chosen with Android's picker and saved with its dialog, one at a time, sent in pieces to the cache first (`startSave`, `addToSave`, `finishSave`, `dropSave`)
- The Android shell: the bundled web app at the chosen server's address, with `checkServer` and `useServer` for choosing it, built as Keiko or Keiko RC by `build.ts`

### Patch Changes

- `localNetworkAccess` and `askLocalNetwork` tell and ask for the permission a server on a local network needs, a `.local` name included. The browser's tab has a task of its own, so leaving it doesn't close it. The first server is written down at the first start, nothing is copied to a backup or another phone, and the page can't read the phone's files

## 0.1.0-rc.0

### Minor Changes

- Reminders the phone shows by itself (`setReminders`, `reminderAccess`, `askNotifications`, `askExact`): each library's list is kept by server, with an alarm for each reminder of the chosen one. `hideReminders` takes those on screen away once a card is graded. Alarms are exact when the user allows it and set again after a restart, an update or a change of clock or time zone. A tap opens `/?library=<id>`, from an entry other apps can't start
- Signing in goes through the browser: `openBrowser` shows the server's sign-in page and the app's own link (`keiko://`, `keiko-rc://`, or `keiko-dev://` in debug builds) brings its code back, read with `takeSignInLink`. Cookies are written to disk when the app leaves the screen, and the web app knows when the phone is offline
- The bars, the window and the launch screen follow the theme (`setTheme`, a splash style for each theme), the back gesture reaches the web app or sends Keiko to the background (`back`, `leave`), files are chosen with Android's picker and saved with its dialog, one at a time, sent in pieces to the cache first (`startSave`, `addToSave`, `finishSave`, `dropSave`)
- The Android shell: the bundled web app at the chosen server's address, with `checkServer` and `useServer` for choosing it, built as Keiko or Keiko RC by `build.ts`

### Patch Changes

- `localNetworkAccess` and `askLocalNetwork` tell and ask for the permission a server on a local network needs, a `.local` name included. The browser's tab has a task of its own, so leaving it doesn't close it. The first server is written down at the first start, nothing is copied to a backup or another phone, and the page can't read the phone's files
