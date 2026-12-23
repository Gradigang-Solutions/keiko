# @keiko/web

## 0.4.0-rc.1

### Patch Changes

- One media download runs at a time, four batches at once; a sync during it makes it look again. The sidebar status shows a percentage, the account menu the whole line

## 0.4.0-rc.0

### Minor Changes

- Stats page cards kept as a synced layout, with their commands and the queries behind the new kinds.

### Patch Changes

- Startup asks for sessions and the reminders key only when an account can be signed in.
- Shrink the Android icon's cards again, under a new file name so installed apps pick it up.
- Stats figures sized to their longest value; durations of 100 hours and more without minutes.
- Sign-out runs on the page, where a session still to be ended can be remembered.

## 0.3.5

### Patch Changes

- Draw a fan of cards in empty states in place of their icons.
- Size the splash up from 640 px.
- Let a theme set the logo's colours, and turn the logo's back card to 40°.
- Draw today's tick on the streak, and count Due today down with its bar growing in.
- Show the first sync's progress on the splash, which covered its dialog.
- Work out a theme's logo so its cards are always lighter than the tile.
- Animate the logo's cards on the sidebar toggle in place of the panel icon.
- Centre the sidebar's logo and avatar on its icons, open or collapsed.
- Slide the sidebar's width, folding its content once it's closed.
- Animate the logo's cards on the splash and at the session's end.

## 0.3.4

### Patch Changes

- Home: the Due today legend skips empty kinds, the banner wraps its buttons below the text, and the streak and retention panels run `nav.stats.open`, with a phone arrangement for retention.
- `SearchSelect` ignores touch movement, which cmdk took for hovering a row.

## 0.3.3

### Patch Changes

- Shrink the maskable icon's cards to suit Android launchers, under a new file name so installed apps pick it up.

## 0.3.2

### Patch Changes

- Set the Keiko themes' accent to Sumi, add six accent themes, drop Keiko OLED, separate Keiko's themes from the others, draw the logo as shapes instead of a character, theme the tab icon, let a theme colour Home's due reviews, and add PNG, maskable and Apple touch icons.

## 0.3.1

No changes in this release.

## 0.3.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Sign-up gate for provider and passkey sign-ups, with invite links passed at sign-up.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- Sign-up methods in the server's sign-up gate.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.
- Keiko-Version on every server reply and GET /version; the web app checks it before syncing.

### Patch Changes

- Settings left out of the account menu in the sidebar.
- Clear deleted items left out of Settings.

## 0.3.0-rc.1

No changes in this release.

## 0.3.0-rc.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Sign-up gate for provider and passkey sign-ups, with invite links passed at sign-up.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- Sign-up methods in the server's sign-up gate.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.
- Keiko-Version on every server reply and GET /version; the web app checks it before syncing.

### Patch Changes

- Settings left out of the account menu in the sidebar.
- Clear deleted items left out of Settings.

## 0.2.6

### Patch Changes

- Rename passkeys from the sign-in methods list, whose actions move to a menu and whose rows show a passkey's name as the title.
- Update zod to 4.6.7, KaTeX to 0.18 and Vite to 8.4, and force patched zod, KaTeX and glob in dependencies, clearing pnpm audit.
- Keep the card face's inline SVG sizing off KaTeX's SVGs, which drew radicals, stretchy accents and braces out of place.

## 0.2.5

### Patch Changes

- `NewTopicForm` hides `PendingMaterials` on phone.
- The media download skips files a batch leaves out instead of fetching each by URL, and stops when a batch fails.
- On phone, `SyncScreens` skips the synced and offline toasts.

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
