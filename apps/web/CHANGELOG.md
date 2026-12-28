# @keiko/web

## 0.5.2

### Patch Changes

- The activity handles `assetsPaths` changes itself, so a new system palette doesn't recreate it: the shell sends the colours in a `systemColors` event and the page makes its system themes again
- A phone row for the deck list, study settings with their source, a save bar and a prompt on leaving
- A note type's `.card` side padding gives way on cards under 400px wide, unless the rule sets a background that is kept
- A font size set by a note type's `.card` rule follows the card text size setting, and past 28px it is fitted to the card's width

## 0.5.1

### Patch Changes

- The highlight's note field has an accessible name: "Add note" or "Edit note", as its button
- Links that run a command share `CommandLink`, and card faces, field previews and the palette's rows are computed again from what they read, the language included
- The interface language is read from the browser with `useSyncExternalStore` instead of a copy kept in state by an effect, so a `languagechange` between the first render and the subscription isn't missed
- `useMedia` keeps its value until a file loads, `CardFace` only takes sanitised HTML, and the browse table has a component per column
- Large files download two at a time, and so do materials, whose size isn't known
- Reads that don't need each other's answer are asked for together instead of one after the other: the pending proposals with the chats' titles, a review card's state with its history, and the study day, settings and account the phone's reminders are planned from
- A phone's review card has a button to reveal the answer, where only a click on the card's `div` did; the retention slider names itself and its figure is an `output`
- A library file's media are stored about 8 MB at a time, with one flush each, instead of one flush per file
- Search, the command palette, the topics field, a chat's name, an explanation's follow-up, a proposed deck's name, the library's name and the settings' parsed fields share one check for text still being composed (`isComposing`, and Safari's key code 229), so the Enter that confirms it doesn't act on the field; the account status reads the account once
- `LongChangesProvider` memoizes its context value, so the progress of a long recalculation redraws only its dialog, and no longer every component that calls `useLongChanges`
- A PDF's pages, an Anki export's files, the imports on this device and the clean-up of large files are read or removed several at a time, and a command's effects are asked for along with its run
- Split the hooks and components React Doctor found too complex, and settle state while rendering instead of in effects
- Adds the app.version.get query, which gives the versions of the app and its server
- Hooks whose effects call the latest callback (`useQueries`, `useAsync`, `useScreenKeys`, `useKeyRecorder`, `useCodeMirror`…) reach it through `useEffectEvent` instead of a ref written during render, which a render React abandons could leave wrong
- The edit profile and delete account dialogs keep their fields in a form mounted each time they open, and a deck's study settings are keyed by the deck, instead of effects that reset their state after a first render with the old one
- The chat composer reports a failure to create the chat or attach to it with a toast, where a new chat that could not be created left an unhandled rejection
- Autoplay plays a side's sounds in one async loop stopped by an `AbortSignal`, and sound buttons remove their listeners the same way
- The stats filter's context value is memoized, so the minute's refresh no longer redraws every stats card
- A file's upload takes its hash when the caller knows it, instead of computing it again
- Update Better Auth to 1.7.32, parse5 to 8.1.1 and es-toolkit to 1.54.0.
- The last answer to whether the account is a server admin is kept on the device and asked again once per start and sign-in
- The launcher inputs are comboboxes that name their active option with `aria-activedescendant`, as the topics field now does, and the browse table is a focusable `grid` with row and cell roles, where Enter opens the current card
- Lists are keyed by what they show (context items, select groups, days) instead of by index, and a bar's colour is part of its point instead of a parallel list
- A library file's bytes go to a `Blob` about every 8 MB as it's written, instead of staying in the worker until the end
- The sign-in dialog and page, and the new deck dialog, own the state they show, instead of copies their forms pushed up from effects; the PDF search looks for what was typed as the text arrives, without an effect
- The new card form derives its deck, note type and prefilled text, and the browse list, preset dialog, note type editor and parsed settings fields adjust their state while rendering, instead of effects that first drew, or read cards for, the old state
- `useMedia` looks up a card's files together, and one that fails is looked up again at a later render instead of leaving it and those after it pending

## 0.5.0

### Minor Changes

- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- `noteType.create` and `noteType.update` take the files their templates show, stored with the proposal's item. Over MCP they take images by web address, and an uploaded batch brings its note types' template images as an item of their own
- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass

### Patch Changes

- The deck table's folds are a remembered view
- A file sent with a proposal is named after its content when it's proposed, in the texts that show it too, and each change holds every file it shows: applying adds them as they are, and never drops, renames or replaces one. A name is read as the note or template it's in shows it, by the name sent too. `note.create`, `note.update` and `noteType.template.add` tell the images they name that lead to nothing, and `renamedImages` is gone from the replies. A proposed field takes 50,000 characters, 500,000 in HTML. The card check shares its thread and stops after 5 seconds, and editing a proposed note saves only the fields typed in
- A proposal of more than 10 changes shows its decks and other changes folded, their notes and images drawn once opened; a folded one tells what can't be applied and the cards it removes
- `proposal.apply` fails with `newerVersion` when an item has a command or a param this version doesn't know, and the app says to update
- `card_preview` shows the widest, tallest and smallest of the images sent, its page says what a card's edge cuts off, and the template reference covers clipping, `{{FrontSide}}` and large images
- `noteType.update` stores its `edits` as given, so one left out stays out; `proposal.impact.get` gives a note's `fields` with the change each was last written in, counts the cards left, and folds only what the proposal makes; a batch past what a proposal holds stops early, long ones let other work run, and a deck the user left out isn't made again by its path
- `proposal.impact.get` folds what corrects a note or note type of the same proposal into its item (`merged`); the MCP instructions and the upload link say how to revise a pending proposal, and `proposal.withdraw` returns what it withdrew

## 0.5.0-rc.1

### Patch Changes

- The deck table's folds are a remembered view

## 0.5.0-rc.0

### Minor Changes

- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- `noteType.create` and `noteType.update` take the files their templates show, stored with the proposal's item. Over MCP they take images by web address, and an uploaded batch brings its note types' template images as an item of their own
- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added
- `note.batch.write` adds and corrects many notes in one proposed change; `proposal.item.accept` and `reject` take several items; `proposal.impact.get` groups notes by deck; reading a proposal costs one pass

### Patch Changes

- A file sent with a proposal is named after its content when it's proposed, in the texts that show it too, and each change holds every file it shows: applying adds them as they are, and never drops, renames or replaces one. A name is read as the note or template it's in shows it, by the name sent too. `note.create`, `note.update` and `noteType.template.add` tell the images they name that lead to nothing, and `renamedImages` is gone from the replies. A proposed field takes 50,000 characters, 500,000 in HTML. The card check shares its thread and stops after 5 seconds, and editing a proposed note saves only the fields typed in
- A proposal of more than 10 changes shows its decks and other changes folded, their notes and images drawn once opened; a folded one tells what can't be applied and the cards it removes
- `proposal.apply` fails with `newerVersion` when an item has a command or a param this version doesn't know, and the app says to update
- `card_preview` shows the widest, tallest and smallest of the images sent, its page says what a card's edge cuts off, and the template reference covers clipping, `{{FrontSide}}` and large images
- `noteType.update` stores its `edits` as given, so one left out stays out; `proposal.impact.get` gives a note's `fields` with the change each was last written in, counts the cards left, and folds only what the proposal makes; a batch past what a proposal holds stops early, long ones let other work run, and a deck the user left out isn't made again by its path
- `proposal.impact.get` folds what corrects a note or note type of the same proposal into its item (`merged`); the MCP instructions and the upload link say how to revise a pending proposal, and `proposal.withdraw` returns what it withdrew

## 0.4.0

### Minor Changes

- Use system colours, shown when the page finds `KeikoSystemColors`: it replaces the chosen themes, in settings and in the command palette
- The `/app-sign-in` page signs someone in for the Android app, apart from the browser's sessions, and returns through its link with a one-time code. `signInApart` marks every auth and account request with `x-keiko-app-sign-in`; `SignInForm` is `SignInPanel` without the device
- Every file is saved through `saveBlob`: a link on the web, the shell's dialog in the Android app, where a cancelled save shows no message. In the app, back leaves the focused field, closes what's open (`pressBack`), then does what the screen set with `useBack`, then goes back in the history; an edited preset asks before it closes. The shell is told of each theme applied
- Version notices are worked out by `versionNotice` and shown on the profile picture and in its menu instead of toasts; a refusal by version shows a toast only for a sync the user asked for, and is kept on the device (`keptRefusal`) until the server answers otherwise or the app is updated. In the Android app without an account, the server is asked for its version once a day (`dailyVersion`). Full-screen windows keep clear of the system bars
- Stats page cards kept as a synced layout, with their commands and the queries behind the new kinds.
- In the Android app, reminders are worked out on the device for the next 14 study days and handed to the phone instead of the server; signing out and removing a library withdraw them first. A tapped reminder closes every window that holds nothing before it shows the review, and offers it from a message when something could be lost
- In the Android app, signing in opens `/app-sign-in` in the browser and exchanges the code its link brings back, before the device starts or while it runs (`shared/lib/native/browserSignIn.ts`); a sign-in that finishes late is recorded without a reload. The link also carries the challenge, so a code only reaches the sign-in and the server it was made for, and the page accepts `keiko-dev`
- In the Android app, the sign-in page and Settings show the server and change it, through `shared/lib/native/shell.ts`; `KEIKO_NATIVE=1` builds without the service worker and the duplicate fonts

### Patch Changes

- One media download runs at a time, four batches at once; a sync during it makes it look again. The sidebar status shows a percentage, the account menu the whole line
- In the Android app, signing in opens `/api/app/sign-in` in the browser instead of `/app-sign-in`
- Compact searches card orders for the fewest rows, after filling gaps
- The sign-in page takes a server that doesn't answer within five seconds, or answers with something other than JSON, for one that can't be reached
- Startup asks for sessions and the reminders key only when an account can be signed in.
- The connect page doesn't follow an address that would run or show content in the page (`javascript:`, `data:`, `file:`…); custom schemes and http://localhost still work
- A picked file's kind is read from its zip directory (`fileKind`) before it's opened
- Shrink the Android icon's cards again, under a new file name so installed apps pick it up.
- `iconLogos` holds the logo's colours for Keiko, Keiko RC and Keiko dev, beside the cards' geometry (`logoCards`): the Android icons are drawn from them, and with `KEIKO_BUILD` set to `rc` or `dev` the web app's logo keeps them in every theme
- Stats figures sized to their longest value; durations of 100 hours and more without minutes.
- A sync the user asks for runs again on a library stopped by rows the app can't read. In the Android app, a server on a local network that Android keeps closed is told in the account menu, which asks for the permission or opens Android's settings (`shared/lib/native/localNetwork.ts`)
- Sign-out runs on the page, where a session still to be ended can be remembered.
- A request the worker can't send is told apart from a fault by name (`serverFetch`), so an unreachable server counts as offline
- stats.layout.set puts back a whole Stats page
- App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`

## 0.4.0-rc.4

No changes in this release.

## 0.4.0-rc.3

### Patch Changes

- In the Android app, signing in opens `/api/app/sign-in` in the browser instead of `/app-sign-in`

## 0.4.0-rc.2

### Minor Changes

- The `/app-sign-in` page signs someone in for the Android app, apart from the browser's sessions, and returns through its link with a one-time code. `signInApart` marks every auth and account request with `x-keiko-app-sign-in`; `SignInForm` is `SignInPanel` without the device
- Every file is saved through `saveBlob`: a link on the web, the shell's dialog in the Android app, where a cancelled save shows no message. In the app, back leaves the focused field, closes what's open (`pressBack`), then does what the screen set with `useBack`, then goes back in the history; an edited preset asks before it closes. The shell is told of each theme applied
- Version notices are worked out by `versionNotice` and shown on the profile picture and in its menu instead of toasts; a refusal by version shows a toast only for a sync the user asked for, and is kept on the device (`keptRefusal`) until the server answers otherwise or the app is updated. In the Android app without an account, the server is asked for its version once a day (`dailyVersion`). Full-screen windows keep clear of the system bars
- In the Android app, reminders are worked out on the device for the next 14 study days and handed to the phone instead of the server; signing out and removing a library withdraw them first. A tapped reminder closes every window that holds nothing before it shows the review, and offers it from a message when something could be lost
- In the Android app, signing in opens `/app-sign-in` in the browser and exchanges the code its link brings back, before the device starts or while it runs (`shared/lib/native/browserSignIn.ts`); a sign-in that finishes late is recorded without a reload. The link also carries the challenge, so a code only reaches the sign-in and the server it was made for, and the page accepts `keiko-dev`
- In the Android app, the sign-in page and Settings show the server and change it, through `shared/lib/native/shell.ts`; `KEIKO_NATIVE=1` builds without the service worker and the duplicate fonts

### Patch Changes

- Compact searches card orders for the fewest rows, after filling gaps
- The sign-in page takes a server that doesn't answer within five seconds, or answers with something other than JSON, for one that can't be reached
- The connect page doesn't follow an address that would run or show content in the page (`javascript:`, `data:`, `file:`…); custom schemes and http://localhost still work
- A picked file's kind is read from its zip directory (`fileKind`) before it's opened
- `iconLogos` holds the logo's colours for Keiko, Keiko RC and Keiko dev, beside the cards' geometry (`logoCards`): the Android icons are drawn from them, and with `KEIKO_BUILD` set to `rc` or `dev` the web app's logo keeps them in every theme
- A sync the user asks for runs again on a library stopped by rows the app can't read. In the Android app, a server on a local network that Android keeps closed is told in the account menu, which asks for the permission or opens Android's settings (`shared/lib/native/localNetwork.ts`)
- A request the worker can't send is told apart from a fault by name (`serverFetch`), so an unreachable server counts as offline
- stats.layout.set puts back a whole Stats page
- App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`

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
