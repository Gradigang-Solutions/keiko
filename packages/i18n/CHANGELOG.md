# @keiko/i18n

## 0.5.1

### Patch Changes

- A phone row for the deck list, study settings with their source, a save bar and a prompt on leaving

## 0.5.0

### Minor Changes

- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- A proposal of more than 10 changes shows its decks and other changes folded, their notes and images drawn once opened; a folded one tells what can't be applied and the cards it removes
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass
- `proposal.apply` fails with `newerVersion` when an item has a command or a param this version doesn't know, and the app says to update

### Patch Changes

- `card_preview` shows the widest, tallest and smallest of the images sent, its page says what a card's edge cuts off, and the template reference covers clipping, `{{FrontSide}}` and large images

## 0.5.0-rc.0

### Minor Changes

- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- A proposal of more than 10 changes shows its decks and other changes folded, their notes and images drawn once opened; a folded one tells what can't be applied and the cards it removes
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass
- `proposal.apply` fails with `newerVersion` when an item has a command or a param this version doesn't know, and the app says to update

### Patch Changes

- `card_preview` shows the widest, tallest and smallest of the images sent, its page says what a card's edge cuts off, and the template reference covers clipping, `{{FrontSide}}` and large images

## 0.4.0

### Minor Changes

- In the Android app, reminders are worked out on the device for the next 14 study days and handed to the phone instead of the server; signing out and removing a library withdraw them first. A tapped reminder closes every window that holds nothing before it shows the review, and offers it from a message when something could be lost

### Patch Changes

- The texts of Use system colours
- Strings of the Android app's sign-in page (`appSignIn.*`)
- Stats page cards kept as a synced layout, with their commands and the queries behind the new kinds.
- Strings for choosing a server (`server.*`, `settings.server`)
- Messages for a file that isn't a Keiko library or an Anki package
- Strings for signing in from the Android app (`signIn.*`, `fresh.bodyBrowser`, `settings.addSignInBrowser`)
- Strings for updates (`app.updateBody`, `app.download`); `sync.blocked` is gone, `sync.appBehind` says the same
- stats.layout.set puts back a whole Stats page
- App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`

## 0.4.0-rc.1

### Minor Changes

- In the Android app, reminders are worked out on the device for the next 14 study days and handed to the phone instead of the server; signing out and removing a library withdraw them first. A tapped reminder closes every window that holds nothing before it shows the review, and offers it from a message when something could be lost

### Patch Changes

- Strings of the Android app's sign-in page (`appSignIn.*`)
- Strings for choosing a server (`server.*`, `settings.server`)
- Messages for a file that isn't a Keiko library or an Anki package
- Strings for signing in from the Android app (`signIn.*`, `fresh.bodyBrowser`, `settings.addSignInBrowser`)
- Strings for updates (`app.updateBody`, `app.download`); `sync.blocked` is gone, `sync.appBehind` says the same
- stats.layout.set puts back a whole Stats page
- App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`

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
