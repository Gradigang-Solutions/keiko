# @keiko/app

## 0.8.2

### 🌟 Enhancements

- Deck settings show where each value comes from (the preset, the parent deck or the default), what this deck changes and how many subdecks an edit reaches, and ask before you leave with unsaved changes by @sleiphir in #276
- A deck's daily limits now cover its subdecks too: together they give no more than the deck's own limit, so nested decks can give fewer cards a day than before. New cards follow the order of the deck list within each top-level deck by @sleiphir in #276
- Deck names stay readable on a phone however deep the subdecks: today's counts sit under the name, and nesting takes little width by @sleiphir in #276

### 🐛 Fixes

- Cards whose note type makes all their text very large show it at a size that suits the card's width, and the card text size setting applies to note types that set their own text size by @sleiphir in #276
- The Android app no longer restarts when the phone's dark mode or wallpaper colours change by @sleiphir in #275
- On Android, the scrollbar no longer takes width from cards and other screens, and on narrow cards a deck's own side margins give way, so large characters have more room to sit side by side by @sleiphir in #276

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.8.1...v0.8.2

## 0.8.1

### 🔒 Security

- Update dependencies with known vulnerabilities (Better Auth, parse5, es-toolkit) by @sleiphir in #273

### 🌟 Enhancements

- Recalculating many cards is lighter on slower phones by @sleiphir in #274
- Documents and images attached to topics download two at a time, not one after the other by @sleiphir in #274
- Opening a library file with many images and sounds is faster by @sleiphir in #274
- Exporting a library with a lot of media needs less memory by @sleiphir in #274

### 🐛 Fixes

- When Keiko follows your device's language, a change made while the app opens is no longer missed by @sleiphir in #274
- An image or sound that can't be loaded no longer keeps a card's other files from showing by @sleiphir in #274
- Pressing Enter to confirm Japanese, Chinese or Korean text no longer opens a search or command palette result, adds a topic, sends a follow-up question, renames a chat or saves a setting by @sleiphir in #274
- Screen readers name the field for a highlight's note, and say which result is highlighted in search, the command palette and the topics field, and which card is current in Browse by @sleiphir in #274
- The AI assistant and connected apps such as Claude can say which version of Keiko is running by @sleiphir in #272
- Keyboard shortcuts that include the + key now show it by @sleiphir in #274
- In Browse, Tab reaches the table of cards, and Enter opens the current one by @sleiphir in #274
- Changing the note type of a card made from a highlight keeps the highlighted text by @sleiphir in #274
- On a phone, you can show a card's answer with a screen reader or a keyboard by @sleiphir in #274
- Attaching a file or something from your library to a new chat now tells you when it fails by @sleiphir in #274
- The Admin button shows as soon as the app opens, instead of after the server answers by @sleiphir in #271
- In a narrow window, Ctrl-click or Cmd-click on a tab at the bottom opens it in a new browser tab by @sleiphir in #274

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.8.0...v0.8.1

## 0.8.0

### Highlights

Building decks with Claude and other connected apps is much faster and smoother. They add or correct hundreds of notes at once instead of a few at a time, put images on your cards, and look at the cards as Keiko draws them, so they can fix them before you review. As before, nothing reaches your library until you accept it.

Reviewing keeps up with them. A large proposal opens fast with its decks folded, you see the images as you review, and when you ask for a correction, it shows in the note it corrects.

Update Keiko on every device: older versions stop syncing with an updated server until they're updated. On Android, install the new APK from this page. If you run your own server, there's no going back to an earlier version once it's updated.

### 🚀 Features

- Claude and other connected apps can add images to a note type's templates, such as a blank map every card shows by @sleiphir in #250
- Claude and other connected apps can add images to your cards, from the web or from a script, and you see them while reviewing by @sleiphir in #248
- Claude and other connected apps can look at the cards they make, light and dark, and fix them before you review by @sleiphir in #249
- Claude and other connected apps can add and correct hundreds of notes at once, and you review them deck by deck by @sleiphir in #247

### 🌟 Enhancements

- Update Keiko on every device: a proposal can now hold images, which earlier versions can't apply, so they sync again once updated. This changes what is stored and can't be undone by going back to an earlier version by @sleiphir in #252
- Claude and other connected apps build decks with fewer refusals, and searches find cards by the names of their images and sounds by @sleiphir in #246
- AI assistants connected to Keiko build large decks with fewer calls: they withdraw a whole batch at once, change the cards a proposal makes, and see every note they ask for in a preview by @sleiphir in #254
- AI assistants connected to Keiko can propose notes with the decks they go in, all at once by @sleiphir in #255
- Reviewing a large proposal opens fast: its decks start folded, and the buttons stay in view by @sleiphir in #253
- A Markdown field of one paragraph shows on the line the note type puts it in, so "({{Hint}})" stays on one line by @sleiphir in #254
- Corrections an AI makes to its own pending proposal show in the notes they correct, not as more changes to review by @sleiphir in #259
- AI assistants connected to Keiko can search the cards they have proposed before you accept them, and preview the ones that differ by @sleiphir in #256
- AI assistants connected to Keiko can change a line of a note type's styling or templates without sending it whole by @sleiphir in #257

### 🐛 Fixes

- Decks you fold on the Decks page stay folded when you come back by @sleiphir in #268
- The server stops within seconds when it's updated, where a connected AI assistant could keep it down for up to 90 by @sleiphir in #258
- Reviewing a proposal shows note types and notes as they end up, and keeps every edit you make to them by @sleiphir in #263

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.7.0...v0.8.0

## 0.8.0-rc.1

### 🐛 Fixes

- Decks you fold on the Decks page stay folded when you come back by @sleiphir in #268

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.8.0-rc.0...v0.8.0-rc.1

## 0.8.0-rc.0

### 🚀 Features

- Claude and other connected apps can add images to a note type's templates, such as a blank map every card shows by @sleiphir in #250
- Claude and other connected apps can add images to your cards, from the web or from a script, and you see them while reviewing by @sleiphir in #248
- Claude and other connected apps can look at the cards they make, light and dark, and fix them before you review by @sleiphir in #249
- Claude and other connected apps can add and correct hundreds of notes at once, and you review them deck by deck by @sleiphir in #247

### 🌟 Enhancements

- Update Keiko on every device: a proposal can now hold images, which earlier versions can't apply, so they sync again once updated. This changes what is stored and can't be undone by going back to an earlier version by @sleiphir in #252
- Claude and other connected apps build decks with fewer refusals, and searches find cards by the names of their images and sounds by @sleiphir in #246
- AI assistants connected to Keiko build large decks with fewer calls: they withdraw a whole batch at once, change the cards a proposal makes, and see every note they ask for in a preview by @sleiphir in #254
- AI assistants connected to Keiko can propose notes with the decks they go in, all at once by @sleiphir in #255
- Reviewing a large proposal opens fast: its decks start folded, and the buttons stay in view by @sleiphir in #253
- A Markdown field of one paragraph shows on the line the note type puts it in, so "({{Hint}})" stays on one line by @sleiphir in #254
- Corrections an AI makes to its own pending proposal show in the notes they correct, not as more changes to review by @sleiphir in #259
- AI assistants connected to Keiko can search the cards they have proposed before you accept them, and preview the ones that differ by @sleiphir in #256
- AI assistants connected to Keiko can change a line of a note type's styling or templates without sending it whole by @sleiphir in #257

### 🐛 Fixes

- The server stops within seconds when it's updated, where a connected AI assistant could keep it down for up to 90 by @sleiphir in #258
- Reviewing a proposal shows note types and notes as they end up, and keeps every edit you make to them by @sleiphir in #263

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.7.0...v0.8.0-rc.0

## 0.7.0

### Highlights

Keiko is now an Android app too. Each release's page has its APK: it works offline from the first launch, its reminders arrive without a connection, and the system's bars and launch screen follow your theme. On Android 12 and later, it can take its colours from your wallpaper. It starts with keiko.sn.ls, and you can choose your own server when you sign in. With an account, it shares one library with the web app.

The Stats page is yours to arrange. Edit it to move, resize, add or remove cards, and it looks the same on all your devices. Compact closes the gaps, Reset takes back the changes you're making, and the default layout is one button away.

If you run your own server, update it before you install the Android app: this version doesn't sync with an older server. Devices still on 0.6 keep syncing with the new one.

### 🚀 Features

- In the Android app, Use system colours gives Keiko the colours of your phone's wallpaper (Material You), light and dark. It's in Settings → Appearance, on Android 12 and later by @sleiphir in #245
- Arrange the Stats page your way: move, resize, edit, add and remove its cards, synced across your devices (those on 0.6.3 or earlier keep the standard page) by @sleiphir in #234
- Keiko for Android: an APK on each release's GitHub page. It works offline, its reminders need no connection, the system's bars and launch screen follow your theme, and it connects to the server you choose by @sleiphir in #241

### 🌟 Enhancements

- The account menu shows the full sync status and media download progress by @sleiphir in #237
- A new version no longer shows a message: your profile picture is outlined until you open its menu, where the update waits. An amber outline means Keiko can't sync until Keiko or the server is updated by @sleiphir in #241
- Keiko syncs with a slightly older or newer server when nothing between them has changed by @sleiphir in #238
- Keiko no longer asks the server about sessions and reminders at startup when no account is signed in by @sleiphir in #235

### 🐛 Fixes

- Choosing a file that isn't a Keiko library or an Anki package says so, in your language, before anything else is asked by @sleiphir in #241
- Signing out while the server can't be reached no longer signs you back in later by @sleiphir in #235
- Long study times on the Stats page stay on one line, in whole hours from 100 by @sleiphir in #234
- When Keiko's server can't be reached, sync says so instead of that it failed by @sleiphir in #241
- The cards on the installed app's Android icon no longer crowd its edges by @sleiphir in #233
- Files that wait for room in a full account are still sent when Keiko closes in the middle of a sync by @sleiphir in #243
- "Use offline" shows on the sign-in page when the server hangs or something else answers in its place, such as a Wi-Fi login page by @sleiphir in #241
- A message's button, such as Undo, can be pressed while a dialog or a sheet is open by @sleiphir in #241
- Sync now tries again after your account held something this version of Keiko couldn't read, without a restart by @sleiphir in #241
- Media downloads much faster after a sync, and its progress no longer jumps back by @sleiphir in #237

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.6.3...v0.7.0

## 0.7.0-rc.4

### 🐛 Fixes

- Files that wait for room in a full account are still sent when Keiko closes in the middle of a sync by @sleiphir in #243

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.7.0-rc.3...v0.7.0-rc.4

## 0.7.0-rc.3

### 🐛 Fixes

- Signing in from the Android app no longer ends in the browser when that browser still holds an older Keiko by @sleiphir in #242

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.7.0-rc.2...v0.7.0-rc.3

## 0.7.0-rc.2

### 🚀 Features

- Keiko for Android: an APK on each release's GitHub page. It works offline, its reminders need no connection, the system's bars and launch screen follow your theme, and it connects to the server you choose by @sleiphir in #241

### 🌟 Enhancements

- A new version no longer shows a message: your profile picture is outlined until you open its menu, where the update waits. An amber outline means Keiko can't sync until Keiko or the server is updated by @sleiphir in #241
- Compact on the Stats page finds tighter layouts, moving cards aside when that lets others fit by @sleiphir in #240
- Reset on the Stats page goes back to how it was before you started editing; the default layout has its own button, which asks first by @sleiphir in #240
- Keiko syncs with a slightly older or newer server when nothing between them has changed by @sleiphir in #238

### 🐛 Fixes

- Choosing a file that isn't a Keiko library or an Anki package says so, in your language, before anything else is asked by @sleiphir in #241
- When Keiko's server can't be reached, sync says so instead of that it failed by @sleiphir in #241
- "Use offline" shows on the sign-in page when the server hangs or something else answers in its place, such as a Wi-Fi login page by @sleiphir in #241
- A message's button, such as Undo, can be pressed while a dialog or a sheet is open by @sleiphir in #241
- Sync now tries again after your account held something this version of Keiko couldn't read, without a restart by @sleiphir in #241

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.7.0-rc.1...v0.7.0-rc.2

## 0.7.0-rc.1

### 🌟 Enhancements

- The account menu shows the full sync status and media download progress by @sleiphir in #237

### 🐛 Fixes

- Media downloads much faster after a sync, and its progress no longer jumps back by @sleiphir in #237

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.7.0-rc.0...v0.7.0-rc.1

## 0.7.0-rc.0

### 🚀 Features

- Arrange the Stats page your way: move, resize, edit, add and remove its cards, synced across your devices (those on 0.6.3 or earlier keep the standard page) by @sleiphir in #234

### 🌟 Enhancements

- Keiko no longer asks the server about sessions and reminders at startup when no account is signed in by @sleiphir in #235

### 🐛 Fixes

- Signing out while the server can't be reached no longer signs you back in later by @sleiphir in #235
- Long study times on the Stats page stay on one line, in whole hours from 100 by @sleiphir in #234
- the cards on the installed app's Android icon no longer crowd its edges by @sleiphir in #233

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.6.3...v0.7.0-rc.0

## 0.6.3

### 🌟 Enhancements

- the loading screen is larger on wide screens by @sleiphir in #232
- in every Keiko theme the logo is ink black with one coloured card, vermilion or a shade of the theme's accent by @sleiphir in #232
- the logo's cards gather or spread when you point at it to collapse or expand the sidebar by @sleiphir in #232
- empty screens show a fan of cards by @sleiphir in #232
- today's tick draws itself on the streak, and Home's Due today counts down to what's left after a review by @sleiphir in #232
- Keiko's icon is now ink black with a vermilion card by @sleiphir in #232
- the logo's cards fan out while Keiko opens, and gather into a stack when a session is complete by @sleiphir in #232
- the sidebar slides open and closed by @sleiphir in #232

### 🐛 Fixes

- the logo and the profile picture stay in place when the sidebar collapses by @sleiphir in #232
- themes with a pale accent no longer draw the logo with dark cards by @sleiphir in #232
- opening an account with a large library on a new device shows how far its download is by @sleiphir in #232

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.6.2...v0.6.3

## 0.6.2

### 🌟 Enhancements

- Home's Streak and Retention cards open Stats, and on a phone Retention shows its 30-day trend by @sleiphir in #231

### 🐛 Fixes

- on a phone, Home's open session and unfinished import notices no longer squeeze their text beside the buttons, and the open session one is down to how many cards are done by @sleiphir in #231
- swiping through the themes on a touch screen no longer previews the one under your finger by @sleiphir in #231
- Home's Due today legend leaves out kinds with no cards, so it fits on one line in more languages by @sleiphir in #231

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.6.1...v0.6.2

## 0.6.1

### 🐛 Fixes

- the cards on the installed app's Android icon no longer crowd its edges by @sleiphir in #230

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.6.0...v0.6.1

## 0.6.0

### Highlights

Keiko has a new look: a fan of flashcards replaces the 稽 logo, and the default themes trade violet for a soft ink. To keep the violet, pick Keiko Fuji in Settings → Appearance, next to five other new Keiko colours, each light and dark.

### 🌟 Enhancements

- Keiko has a new icon, a fan of flashcards, and its own themes trade violet for a soft ink. Six more colours join them, each light and dark: Ai, Onando, Enji, Shu, Sumi and Fuji, the violet Keiko had. Keiko Sumi Dark replaces Keiko OLED, on the same black. The browser tab's icon follows your theme, and the installed app has a proper icon on phones by @sleiphir in #229

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.5.1...v0.6.0

## 0.5.1

### 🐛 Fixes

- Anki 2.0 decks import their notes instead of none by @sleiphir in #227

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.5.0...v0.5.1

## 0.5.0

### Highlights

Keiko now has an Admin screen for running your own server. The first account is its admin: it sees the server's accounts, storage and devices, chooses whether sign-ups are open, by invite link or closed, and sets a storage limit per account, 10 GB on a new server. An account past its limit keeps syncing; only its new media wait on the device until there's room.

Settings → Sync & account shows how much storage your library and files take, and can compact the library, freeing the space applied and rejected AI proposals take. The server also stores libraries more tightly, in up to a third less space.

This release adds tables to the server's database, so a server can't go back to 0.4 once it has run it.

### 🚀 Features

- sign-ups can be open, by invite link or closed, set by the admin or the `REGISTRATION` setting by @sleiphir in #220
- Settings → Sync & account shows your storage and its limit by @sleiphir in #220
- the app stops syncing with a server that runs an older Keiko, and offers to reload when the server is newer by @sleiphir in #220
- Settings → Sync & account can compact the library, freeing the space applied and rejected AI proposals take by @sleiphir in #223
- admins choose the ways to create an account by @sleiphir in #220
- an Admin screen for the server's accounts, storage and devices, where the first account is the only admin and can't be deleted. Adds Postgres tables, which can't be undone by @sleiphir in #220
- admins set a storage limit per account, 10 GB on a new server; past it, media wait on the device until there's room. Adds Postgres tables, which can't be undone by @sleiphir in #220

### 🌟 Enhancements

- Settings no longer has a Clear deleted items button by @sleiphir in #220
- the desktop account menu no longer lists Settings, which the sidebar already shows by @sleiphir in #220
- a library takes up to a third less of the account's storage on the server by @sleiphir in #225

### 🐛 Fixes

- buttons and clickable rows show the pointer cursor by @sleiphir in #220

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.4.0...v0.5.0

## 0.5.0-rc.1

### 🌟 Enhancements

- a library takes up to a third less of the account's storage on the server by @sleiphir in #225

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.5.0-rc.0...v0.5.0-rc.1

## 0.5.0-rc.0

### 🚀 Features

- sign-ups can be open, by invite link or closed, set by the admin or the `REGISTRATION` setting by @sleiphir in #220
- Settings → Sync & account shows your storage and its limit by @sleiphir in #220
- the app stops syncing with a server that runs an older Keiko, and offers to reload when the server is newer by @sleiphir in #220
- Settings → Sync & account can compact the library, freeing the space applied and rejected AI proposals take by @sleiphir in #223
- admins choose the ways to create an account by @sleiphir in #220
- an Admin screen for the server's accounts, storage and devices, where the first account is the only admin and can't be deleted. Adds Postgres tables, which can't be undone by @sleiphir in #220
- admins set a storage limit per account, 10 GB on a new server; past it, media wait on the device until there's room. Adds Postgres tables, which can't be undone by @sleiphir in #220

### 🌟 Enhancements

- Settings no longer has a Clear deleted items button by @sleiphir in #220
- the desktop account menu no longer lists Settings, which the sidebar already shows by @sleiphir in #220

### 🐛 Fixes

- buttons and clickable rows show the pointer cursor by @sleiphir in #220

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.4.0...v0.5.0-rc.0

## 0.4.0

### Highlights

You can now rename your passkeys, so you can tell them apart. In Settings → Sync & account, each way to sign in shows its name first, with Rename and Remove in its ⋯ menu.

This release also fixes square roots, arrows and braces in maths on cards, which drew out of place, and updates dependencies with known vulnerabilities.

### 🔒 Security

- Update dependencies with known vulnerabilities (zod, KaTeX, Vite) by @sleiphir in #217

### 🚀 Features

- Rename your passkeys in Settings → Sync & account, so you can tell them apart. Each sign-in method now shows its name first, with its actions in a menu by @sleiphir in #219

### 🐛 Fixes

- Square roots, arrows and braces in maths on cards no longer draw out of place by @sleiphir in #218

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.3.3...v0.4.0

## 0.3.3

### 🌟 Enhancements

- On phones, the new topic sheet no longer asks for material; add it from the topic once it exists by @sleiphir in #215
- Syncing no longer sends a request for each picture the server doesn't have by @sleiphir in #214
- On phones, syncing no longer shows a toast when it goes well by @sleiphir in #213

### 🐛 Fixes

- On phones, a bottom sheet opened after the keyboard was shown sits at the bottom of the screen again instead of rising past the top by @sleiphir in #215

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.3.2...v0.3.3

## 0.3.2

### 🚀 Features

- On phones, More shows Keiko's version, linked to its release notes by @sleiphir in #211
- On phones, a screen inside a tab (a topic, a deck, a chat, a document) shows a back arrow and where it leads in the top bar, with its own buttons: a deck's new card button, a topic's tree and menu by @sleiphir in #210
- On phones, each tab has its own top bar: Keiko's mark, the tab's name, its own button and your avatar. Home has a sync button showing the sync state and search, Decks a new deck button, Topics a new topic button and AI a new chat button by @sleiphir in #210

### 🌟 Enhancements

- The account menu puts Add an account with your accounts, and ends with a Settings shortcut by @sleiphir in #211
- Add an account is shorter: a one-line note, no passkey recovery, and a centred offline option by @sleiphir in #211
- On wide screens, Topics, Stats and Settings no longer repeat their name above the page; Topics starts with its filters, which already count its topics by @sleiphir in #210
- On phones, editing a topic's title and description opens as a bottom sheet, like creating a topic or a deck by @sleiphir in #210
- Home says good morning from 5 a.m. instead of from midnight, and between midnight and 5 a.m. asks if you're burning the midnight oil by @sleiphir in #210
- On phones, Home's greeting is smaller by @sleiphir in #210
- On phones, Home's bar drops its search button by @sleiphir in #211
- On phones, Browse puts its search field where the top bar was, with a button for filters beside it by @sleiphir in #210
- On phones, Stats and Settings take the whole screen, without the tabs, with a back arrow and their name in place of the large heading by @sleiphir in #210
- On phones, menus and pickers open as a sheet from the bottom of the screen, and a long press on a topic opens its menu there by @sleiphir in #211
- On phones, a topic's colour, name, pin and edit button share one line at the top of its page by @sleiphir in #210
- On phones, the Stats deck and topic pickers share the width of the page by @sleiphir in #210
- Stats no longer repeats its range and scope in a line under its title by @sleiphir in #210

### 🐛 Fixes

- On phones, the back arrow returns to the screen you came from by @sleiphir in #211

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.3.1...v0.3.2

## 0.3.1

### 🌟 Enhancements

- On phones, the topic page shows mastery with its Mature / Young / Learning / New bar, and the other figures in a grid instead of a sideways scroll by @sleiphir in #208
- On phones, tapping a topic in the Topics list opens its page, which lists its subtopics, instead of a list of them with an "Open" link by @sleiphir in #208

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.3.0...v0.3.1

## 0.3.0

### 🚀 Features

- Keiko can be self-hosted with Docker: each release publishes server and web images, and `deploy/compose.yaml` runs them by @sleiphir in #205
- Keiko can be hosted on NixOS with the module in its flake (`services.keiko`) by @sleiphir in #204

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.2.1...v0.3.0

## 0.2.1

### 🔒 Security

- Security updates to the server's and the web app's dependencies by @sleiphir in #197

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.2.0...v0.2.1

## 0.2.0

### 🚀 Features

- The sidebar shows which version of Keiko you're running, next to the logo, with a link to its release notes by @sleiphir in #183

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.2.0-rc.0...v0.2.0

## 0.2.0-rc.0

### 🚀 Features

- The sidebar shows which version of Keiko you're running, next to the logo, with a link to its release notes by @sleiphir in #183

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.1.1...v0.2.0-rc.0

## 0.1.1

### 🐛 Fixes

- Keiko builds with Nix again, so this release can be deployed by @sleiphir in #180

**Full Changelog**: https://github.com/Gradigang-Solutions/keiko/compare/v0.1.0...v0.1.1

## 0.1.0

First versioned release.
