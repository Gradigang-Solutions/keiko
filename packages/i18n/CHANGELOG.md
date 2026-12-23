# @keiko/i18n

## 0.3.3-rc.0

### Patch Changes

- Stats page cards kept as a synced layout, with their commands and the queries behind the new kinds.

## 0.3.2

### Patch Changes

- Show the first sync's progress on the splash, which covered its dialog.

## 0.3.1

### Patch Changes

- `home.resumeBody` only gives the session's progress, and `home.retention` leaves its period to `home.retentionPeriod`; `home.retentionEmpty` is new.

## 0.3.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.

### Patch Changes

- Clear deleted items left out of Settings.

## 0.3.0-rc.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.

### Patch Changes

- Clear deleted items left out of Settings.

## 0.2.3

### Patch Changes

- Rename passkeys from the sign-in methods list, whose actions move to a menu and whose rows show a passkey's name as the title.

## 0.2.2

### Patch Changes

- `AccountMenu` regroups its actions and opens Settings; `switcher.manage` is gone.
- `SignInDialog` hides recovery when adding and centres its offline link; shorter `switcher.addBody`.
- `TopicsHeader` is gone; `StatsHeader` and `SettingsFrame` lose their titles (`SettingsFrame` its `section` prop); `topics.subtitle`, `topics.topicsLabel` and `topics.countWithMaterial` are gone from the catalogs.
- `Greeting` uses the new `home.greetingNight` before 5 a.m.
- The phone bar's back arrow goes back in history, falling back to the parent; new `shell.back`.
- The Stats header drops its subtitle; `stats.subtitle` and `stats.everything` are gone from the catalogs.

## 0.2.1

### Patch Changes

- The phone Topics browser lists the top level only (`LibraryTopics`, replacing `TopicLevel` and its trail); `topics.openTopic` is gone from the catalogs.

## 0.2.0

### Minor Changes

- The sidebar header shows the app's version, from `release/package.json` at build time, linking to its GitHub release (`shell.releaseNotes` labels it)

## 0.2.0-rc.0

### Minor Changes

- The sidebar header shows the app's version, from `release/package.json` at build time, linking to its GitHub release (`shell.releaseNotes` labels it)
