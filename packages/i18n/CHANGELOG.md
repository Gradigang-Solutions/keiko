# @keiko/i18n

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
