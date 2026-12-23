# Android app

## Intent

Keiko as an Android app, an APK attached to each release. The installed web app can't do two things the owner wants: remind someone whose phone is offline, and match the system's bars and launch splash to the theme they picked. The web has no way to do either; an app does. It is the same Keiko, not a second one: the web app inside a thin native shell.

A throwaway spike (branch `android-spike`, on an Android 17 phone, 2026-12-23) showed that it works. Its code is a reference, not a base.

## Goals

- **Reminders without a connection**, with the app closed, and for libraries without an account.
- **The system follows the theme**: status bar, navigation bar and launch splash take the chosen theme's colours, whatever the phone's own light or dark mode.
- **Any server**: the first screen lets a self-hoster choose their server, as Bitwarden's app does. One APK works for all.
- **An app that changes only when it's updated** (owner's decision): the APK carries its own copy of the web app and never replaces it from the server.
- **An APK in every release**, built and signed by the Release workflow.

## Non-goals

- iPhone, the Play Store, F-Droid.
- Passkey dialogs inside the app. Signing in goes through the browser (owner's decision); this can come later.
- Moving a library to another server automatically (owner: later). Exporting and importing a library file does it by hand, so both must work in the app.
- An app icon that follows the theme.
- Faster screens. The spike missed the budgets of `storage.md` with 10,000 cards (start at least 2 s, screens 40–230 ms, a review tap 80–90 ms). The engine is the web app's, so that work is a project of its own and helps both.

## Anti-goals

- A second interface or a fork of the web app: a feature added to the web app is in the next APK with no extra work.
- Business logic in native code.
- A reminder about nothing, or one for reviews already done on this phone.
- An update that loses a library, or an app that stops syncing without saying what to do.

## Approaches

- **The web app bundled, at the server's address (picked).** The WebView opens the chosen server's address, the shell answers with the APK's files, and only the server's own paths reach the network. Cookies, relative addresses and file links work as on the web. Each server address has its own storage on the phone.
- **The web app bundled, at the app's own address** (`https://localhost`). One storage for all servers, but token sessions, cross-origin rules and absolute addresses throughout the web app and the server.
- **The hosted web app in a shell.** The least work, and no APK for most releases. Turned down by the owner: an installed offline-first app shouldn't change by itself.
- **React Native.** Turned down in November: Hermes is too slow for the engine.

## How it works

Decided with the owner unless marked *(my call)*.

### Shell

- Capacitor, in `apps/android`. The web app detects the shell and uses it through one module; everything else in the web app is unaware of it.
- The app's paths come from the APK. `/api`, `/files` and `/.well-known` go to the server. No service worker: the APK is the cache.
- The system's back gesture goes back in the app, closing what's open first, and leaves from Home *(my call)*. Links to other sites open in the browser.
- Saving a file (exports, a new recovery key) opens Android's save dialog. Choosing files works as on the web.
- Android 8 or later. A WebView too old for the database gets a screen that says to update it *(my call)*.
- Only `woff2` fonts are packaged: the spike's APK was 92 MB, 46 MB of it duplicate `woff` files.

### Choosing a server

- The first screen shows **Server: keiko.sn.ls**, changed there before signing in or using Keiko offline. The app checks that a Keiko server answers (`GET /api/version`) and says why when none does. HTTPS only, trusting the certificate authorities the user installed on the phone too *(my call)*: home servers often have their own.
- keiko.sn.ls is chosen until then, and "Use offline" works on the very first launch with no connection.
- Settings shows the server and can change it *(my call)*. That opens the other server's libraries; the confirmation says that this one stays on the phone, isn't moved, and stops reminding *(my call)*.
- Android 17 asks permission to reach local networks. The app asks for it only when the chosen server needs it. Not yet tried against a Tailscale address.

### Signing in

- One button, **Sign in**, opens the server's sign-in page in a browser tab: passkeys, Google, GitHub, Discord, creating an account (its recovery key is shown there) and recovering one. It is the web app's own sign-in, on a page of its own like `/connect`.
- The page returns through a `keiko://` link with a code. The code lasts a minute, works once, and only with the secret kept by the app that asked. The app exchanges it for its own session, and the web app's existing sign-in takes over from there: attaching the offline library, several accounts, switching.
- The page always asks for a real sign-in, even when the browser is signed in already, and returns only from a button *(my call)*: another app could claim `keiko://` links, and this keeps it from collecting a session silently.
- This sign-in is kept apart from the sessions the browser already holds, and its own session is ended once the app has its own *(my call)*. Someone signed in to Keiko in that browser, or in the installed web app, stays signed in. This needs care: Better Auth's multi-session plugin replaces the same account's earlier session in a browser that signs in again.
- What needs a recent sign-in (deleting the account, a new recovery key) uses the same trip. Adding a passkey or a provider opens Settings on the web instead *(my call)*.

### Reminders

- The settings are the existing two. In the app, the phone schedules them itself and never registers for the server's push.
- It schedules the next 14 days *(my call)* and does so again after a review, a sync, a change of settings, language or time zone, and at each start. Someone who doesn't open Keiko for two weeks stops being reminded.
- **Daily**: how many reviews that day's limits will hold if nothing is reviewed before then, the figure Home would show that day; none on a day with nothing due. **Streak**: only while that study day has no review.
- A review on another device counts once this phone has synced. Until then a reminder can be out of date: accepted.
- Turning a reminder on asks for notifications, then for Android's "Alarms & reminders", which makes it punctual *(my call)*. Refused, the reminder can come up to an hour late, and Settings says so.
- Each library's reminders are its own. Tapping one opens that library and starts its review. Signing out, removing the library or changing server cancels them.
- They survive a restart of the phone.
- Someone with both the installed web app and the Android app is reminded by each: they are two devices.

### Theme

- The bars are transparent over the page, their icons light or dark with the theme. The launch splash has a style for each theme, generated from `packages/tokens`, and changes from the next launch. Before Android 12 the splash follows the phone's light or dark mode.

### Compatibility and updates

Today an app refuses to sync with any server older than itself, though most releases change nothing between the two. A bundled app and self-hosted servers update at different times, so each side states the range it works with instead (owner's decision, after Immich's app, which works with the current and the previous major server version).

- **Version ranges, as in npm** (owner's decision): `release/package.json` states, beside the version, which servers the app works with and which apps the server accepts: `"compatibility": { "server": ">=0.7.0-rc.1", "app": ">=0.7.0-rc.1" }`. Each side is checked against the other's range, whichever is newer. A candidate counts as a version like any other.
- **`next`** stands for the release being prepared, whose number isn't known yet: a breaking change writes `>=next`, and the release replaces it with its version.
- **A server that states no range** predates this and accepts every app; its version still has to be in the app's range.
- **What counts as breaking**: a new table or a new value of a known field (an older server refuses such rows), an endpoint the app can't do without, and changing or removing anything the other side uses. A new optional field, or an endpoint the app can do without, doesn't count.
- **Outside the range**, Keiko works offline, keeps its changes, and says which side to update: "Server needs an update" or "Update Keiko to sync". A server that's too old can still be chosen, with that warning (owner's decision).
- **Data the app can't read**: an older app syncs until it meets a row of a kind it doesn't know, then says "Update Keiko to sync" (owner's decision).
- The web app follows the same rule.
- The app has `@keiko/app`'s version. The update it offers is the version its server runs, linking to that version's GitHub Release *(my call)*: a final version for the app, a candidate for Keiko RC.
- **Versions are told on the profile picture and in its menu, not in toasts** (owner's decision), on the web too, where the button is Reload instead of Download:
  - *Can't sync* (app too old, server too old, or data this app can't read): an amber outline until it's fixed, and a warning in the menu saying which side to update.
  - *A newer compatible version*: an outline in the theme's colour until the menu has been opened once for that version, and an information line in the menu that stays. Nobody is reminded again until a newer one comes.
  - *An app newer than its server, still compatible*: nothing, since the user has nothing to update.
  - Asking for a sync by hand still answers with a toast when the versions stop it.
- **Without an account**, the app asks its server for its version at most once a day, when online (owner's decision). The request carries nothing about the user or the library.

### Releases

- The Release workflow builds the APK for each version, signs it and attaches it to the GitHub Release with its SHA-256. The version code comes from the version, and always grows.
- The app is `ls.sn.keiko` *(my call; it can never change)*. Candidates are a separate app, **Keiko RC** (`ls.sn.keiko.rc`) *(my call)*, installed beside the real one, so rehearsing a candidate never touches the owner's library. It is built for candidates only, offers only candidates as updates, has its own link scheme, and starts by asking for a server, since a candidate is rehearsed away from production.
- **Each kind of build has its own icon** (owner's decision), so they're told apart at a glance: Keiko's own; Keiko RC's, the same cards on the logo's red *(my call)*; and that of builds made while developing (**Keiko dev**, never released), the same cards on a light ground *(my call)*. The launch splash uses the same icon. Android's themed icons drop the colours, so RC and dev also differ from Keiko in shape. The logo inside the app is the build's too (owner's decision): in Keiko it follows the theme as on the web, in RC and dev it keeps that build's colours in every theme *(my call)*.
- CI builds the APK on pull requests, unsigned.
- The signing key is the owner's: made once, kept in GitHub's secrets and in a backup outside GitHub. Lost, no installed app can be updated.
- Android will require a verified developer worldwide in 2027 (it does in four countries today). The owner registers; it doesn't block the first release.

## Constraints

- Commands stay the only way state changes, and no command id is added without asking.
- `core` and `commands` stay free of framework and platform code.
- Every new string in all launch languages; sizes and components from the design system.
- No stored data changes: neither the device layout, row shapes nor Postgres tables.
- `docs/releases.md` will need changes, and in `docs/architecture/` (the owner agreed): `server.md` (reminders, sessions, versions), `sync.md` (what a newer server offers) and `storage.md` (it still describes a mobile app on `expo-sqlite`).
- No tests of native code or end-to-end tests. The sign-in exchange is tested through the server, reminder counts through the bus, and the ranges on their own. A short manual checklist on a phone covers the rest before each release.

## Done when

On a phone, with an APK from the Release workflow:

1. On a first launch in airplane mode, "Use offline" leads to Home.
2. A self-hosted server is chosen, and signing in with a passkey and with Google both work through the browser.
3. A reminder arrives on time in airplane mode with the app closed, and again after a restart; its count is the one Home shows.
4. A light theme on a phone in dark mode has matching bars and splash.
5. A library file is exported, saved and imported again.
6. The next version installs over it and the library is intact.

## Left to the builder

- How native code is split, which Capacitor plugins are used and which are our own.
- How a query answers for a coming day.
- The sign-in page's address and how it shares the sign-in components.
- How the ranges are sent and checked.
- The version code's formula, and how the two apps are built from one project.
- The wording and look of the server row, the update notice and the permission notices, within the design system.
