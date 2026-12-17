# @keiko/web

## 0.2.5

### Patch Changes

- [#215](https://github.com/Gradigang-Solutions/keiko/pull/215) [`ebf00b4`](https://github.com/Gradigang-Solutions/keiko/commit/ebf00b48578ba323dc0335a32cb23b6d7ee0608f) Thanks [@sleiphir](https://github.com/sleiphir)! - `NewTopicForm` hides `PendingMaterials` on phone.

- [#214](https://github.com/Gradigang-Solutions/keiko/pull/214) [`da590c1`](https://github.com/Gradigang-Solutions/keiko/commit/da590c188867474cc63f79de9c0dbd7bcbb661e5) Thanks [@sleiphir](https://github.com/sleiphir)! - The media download skips files a batch leaves out instead of fetching each by URL, and stops when a batch fails.

- [#213](https://github.com/Gradigang-Solutions/keiko/pull/213) [`1f0bb88`](https://github.com/Gradigang-Solutions/keiko/commit/1f0bb88bd6df7ddc70d7fde52cbddd58eed3010f) Thanks [@sleiphir](https://github.com/sleiphir)! - On phone, `SyncScreens` skips the synced and offline toasts.
- Updated dependencies [[`ebf00b4`](https://github.com/Gradigang-Solutions/keiko/commit/ebf00b48578ba323dc0335a32cb23b6d7ee0608f)]:
  - @keiko/ui-web@0.1.2

## 0.2.4

### Patch Changes

- `AccountMenu` regroups its actions and opens Settings; `switcher.manage` is gone.
- `SignInDialog` hides recovery when adding and centres its offline link; shorter `switcher.addBody`.
- `TopicsHeader` is gone; `StatsHeader` and `SettingsFrame` lose their titles (`SettingsFrame` its `section` prop); `topics.subtitle`, `topics.topicsLabel` and `topics.countWithMaterial` are gone from the catalogs.
- `FormDialog` takes `phoneLayout: 'sheet'`: on phone a drawer with `SheetBar` (Cancel · title · action); `EditTopicDialog` uses it.
- `Greeting` uses the new `home.greetingNight` before 5 a.m.
- `PageHeader` takes `size: 'compact'` (`text-figure`); `Greeting` uses it on phone.
- `HomeBar` keeps only the sync button.
- More shows the version (`VersionLink`).
- Given `back`, `PhoneBar` shows an arrow and the title (or the back label) in place of `BackLink`; `TopicBackBar` takes the topic's actions.
- The phone bar's back arrow goes back in history, falling back to the parent; new `shell.back`.
- Browse's phone search row (`PhoneSearchBar`) hides the shell's bar; `AddFilter` can show as an icon and `FilterBar` can leave it out.
- `PhoneBar`'s `fullscreen` hides the tab bar; `PageHeader`'s title is optional.
- `DropdownMenu`, `ContextMenu` (on long press), `Select` and `Popover` render as a bottom sheet on phone, with larger `Command` rows; `usePhone` moves to `@keiko/ui-web`.
- `PhoneBar` takes a tab `title`, `actions` shown before the avatar, `fill` to replace the bar's content and `hidden`; `SyncButton` and `useAccountStatus` in the account feature, `AddButton` in `shared/ui`, `IconButton`'s `brand` tone and `Avatar`'s `bar` size.
- `TopicHeader` on phone: `TopicDot`, title, `PinToggle` and edit in one row, without `TopicMeta`; `TopicDot` takes a `size`.
- `ScopeSelects` grow to share the row on phone.
- The Stats header drops its subtitle; `stats.subtitle` and `stats.everything` are gone from the catalogs.

## 0.2.3

### Patch Changes

- `TopicStats` on phone: mastery spans the width with `MasteryStates`, the other figures in a two-column grid of boxed metrics.
- The phone Topics browser lists the top level only (`LibraryTopics`, replacing `TopicLevel` and its trail); `topics.openTopic` is gone from the catalogs.

## 0.2.2

### Patch Changes

- The images install and build on the build machine's platform and are published for amd64 and arm64; the web image's Caddy routes `/api` to the server and `/files` to Garage, and gets its own certificate given `KEIKO_DOMAIN`

## 0.2.1

### Patch Changes

- Updates hono to 4.13.27 and @hono/node-server to 2.1.13, and in the lockfile semver, seroval, terser, serialize-javascript, cross-spawn and fast-uri, for their security fixes

## 0.2.0

### Minor Changes

- The sidebar header shows the app's version, from `release/package.json` at build time, linking to its GitHub release (`shell.releaseNotes` labels it)

## 0.2.0-rc.0

### Minor Changes

- The sidebar header shows the app's version, from `release/package.json` at build time, linking to its GitHub release (`shell.releaseNotes` labels it)
