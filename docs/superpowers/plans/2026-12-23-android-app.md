# Android App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keiko as an Android app attached to each release, with offline reminders, themed system bars and a choice of server.

**Architecture:** A Capacitor shell in `apps/android` serves the bundled web app at the chosen server's address and lets only `/api`, `/files` and `/.well-known` reach the network. The web app reaches native code through one module, `shared/lib/native/shell.ts`. Sign-in happens on a web page in the browser and comes back as a one-time code. Version ranges in `release/package.json`, one for servers and one for apps, replace the comparison of release numbers.

**Tech Stack:** Capacitor 9.2 (core, android, cli, app), Java, Gradle, JDK 21, Better Auth, Hono, React, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-23-android-app-design.md`

## Global Constraints

- App ids `ls.sn.keiko` (Keiko, `keiko://`) and `ls.sn.keiko.rc` (Keiko RC, `keiko-rc://`). minSdk 26, compileSdk and targetSdk 37.
- No comments in code. No new command id. No stored data change.
- Every new string in the ten catalogs of `packages/i18n`; sizes and components from the design system.
- The spike (`git show android-spike:<path>`) is a reference: don't copy its debugging, its key, its HTTP allowance, `spike-seed.ts` or `assetlinks.json`.
- Commits follow 50/72. Each pull request has its changesets; a new `pnpm-lock.yaml` needs the new hash in `flake.nix`.
- Three pull requests, in order, each merged by the owner: **A** Task 1, **B** Tasks 2 and 3, **C** Tasks 4 to 9.
- Before each pull request: `pnpm typecheck && pnpm lint && pnpm test && pnpm test:server && pnpm check:catalog`.

**Tests planned: five** (approving this plan approves them): the ranges (Task 1), the sign-in exchange, its refusals and the provider's return (Task 2), a coming day's queue (Task 7). Nothing in native code or end to end.

## Review Focus

1. **Android kills Keiko while the browser is open:** the code still signs in when Keiko starts again (Task 5, on the phone).
2. **The browser is already signed in to the same account:** it stays signed in (Task 2, test).
3. **The phone changes time zone or restarts:** reminders keep their local time, and one already shown doesn't come back (Task 7, on the phone).
4. **The user cancels the browser, the save dialog or a permission:** the screen is usable again, with no error (Tasks 5, 6, 7, on the phone).
5. **An address that isn't a Keiko server but answers 200 with a page:** refused with a reason (Task 4, on the phone).

---

## Pull request A: compatibility ranges

### Task 1: Ranges instead of a comparison

**Files:**
- Create: `packages/data/src/sync/compatibility.ts`, `packages/data/test/compatibility.test.ts`
- Modify: `release/package.json`, `scripts/release.ts`, `apps/server/src/{main,server}.ts`, `apps/web/vite.config.ts`, `apps/web/src/worker/serverVersion.ts`, `apps/web/src/shared/lib/sync/{versions,failure,view,runner,status}.ts`, `SyncScreens.tsx`, `packages/i18n/src/messages/*.ts`, `flake.nix` (the hash)
- Docs: `docs/architecture/server.md` §4, `docs/architecture/sync.md` §7, `docs/releases.md`

**Interfaces (produced):**

```ts
export interface Release { version: string; compatibility: { server: string; app: string } }
export interface ServerRelease { version: string | null; app: string | null }
export type Compatibility = 'compatible' | 'serverTooOld' | 'appTooOld'
export function readRelease(manifest: Release): Release
export function serverRelease(headers: { get(name: string): string | null }): ServerRelease
export function compatibility(server: ServerRelease, app: Release): Compatibility
export function compareVersions(a: string, b: string): number
```

- `release/package.json` holds `"compatibility": { "server": ">=0.7.0-rc.1", "app": ">=0.7.0-rc.1" }`: nothing between app and server has broken since that release.
- Ranges are npm's, read with the `semver` package, candidates included (`includePrerelease`). `readRelease` puts the manifest's own version in place of `next`. `compareVersions` is semver's.
- Every reply has `Keiko-Version` and `Keiko-Compatible-App` (the range). `GET /version` answers `{ version, app }`.
- `SyncView.newer` is `string | null` (the server's version). `SyncView.outdated: boolean` is new.

- [ ] Tests: app and server sync while each is in the other's range, both ways and with either newer; a candidate is in `>=` its own final's predecessor and `>=0.8.0-rc.0` includes `0.8.0`; a hotfix in `0.7.3 || >=0.8.0`; no version is too old; no range, or an unreadable one, accepts the app; `next` is the manifest's version.
- [ ] `watchServerVersion` throws `SERVER_BEHIND` or `APP_BEHIND`; status and toast say which side to update.
- [ ] `scripts/release.ts` replaces `next` in `release/package.json` with the version it releases, in the same commit. A manifest with an unreadable range fails `pnpm check:changesets`.
- [ ] Docs: `docs/releases.md` says when to write `>=next`:

| The release | `server` | `app` |
|---|---|---|
| Adds an optional field, or an endpoint the app can do without | same | same |
| Adds a table or a value of a known field, or an endpoint the app needs | `>=next` | same |
| Changes or removes something older apps use | `>=next`, if the app can't use the old way | `>=next` |

- [ ] Changesets, every check, commit, pull request.

---

## Pull request B: signing in through the browser

### Task 2: The server's side

**Files:**
- Create: `apps/server/src/auth/apart.ts`, `apps/server/src/auth/appSignIn.ts`, `apps/server/test/appSignIn.test.ts`
- Modify: `apps/server/src/server.ts`, `apps/server/src/auth/auth.ts`, `docs/architecture/server.md` §3.3

**Interfaces (produced):**
- `apart(): MiddlewareHandler`, first in the app. It acts on requests whose header `x-keiko-app-sign-in` holds a challenge (`^[A-Za-z0-9_-]{43}$`), and on provider callbacks it recognises.
- `POST /app/code` (with that header) → `{ code }`; 401 without a session made apart in the last 10 minutes.
- `POST /auth/app/redeem` `{ code, verifier }` → sets a new session's cookies; 401 otherwise.

How `apart` works:
- Session cookies are those whose name ends in `session_token` or `session_data` or contains `_multi-`. The browser's own, and `authorization`, are dropped from the request. Cookies named `keiko-app.<first 16 characters of the challenge>.<name>` are passed on as `<name>`.
- Session cookies in the reply are renamed the same way, with `Max-Age=600`. Every other cookie is left alone.
- When `/auth/sign-in/social` answers a `url`, its `state` is kept in the cookie `keiko-app.state` as `<state>.<challenge>` (HttpOnly, Lax, 600 s). A `/auth/callback/*` request whose `state` matches is handled apart, for that challenge.

- [ ] Write three tests, with `testServer({ google: true })`:
  - `a browser sign-in gives the app its own session and leaves the browser’s alone`: sign the subject up and keep the cookies; sign the same subject in again with those cookies and the header; ask for a code; redeem it. Expect: the redeemed cookies read as that user and include a `_multi-` one, the first cookies still read as that user, and the session made apart is gone.
  - `a code works once, with its verifier, after a sign-in made for it`: a wrong verifier gives 401, the right one 200, again 401; `/app/code` gives 401 with only the browser's own cookies, and with another challenge.
  - `a provider’s return is kept apart too`: start `/auth/sign-in/social` with the header; expect the `keiko-app.state` cookie to match the `state` in the answer's `url`. Then request the callback with that state and an `error=access_denied` query, sending the browser's own cookies: expect a redirect and those cookies still valid.
- [ ] Run `pnpm test:server appSignIn`: fails with 404s.
- [ ] Implement `apart` and `appSignIn` (the spike's `appHandoff.ts` has the code and the redeem endpoint: 60 s, single use, SHA-256 challenge). `/app/code` deletes the apart session and expires its cookies once the code is made. No HTML from the server. The tests pass.
- [ ] Rewrite `server.md` §3.3's mobile sentence. Commit `Hand browser sign-ins to the Android app`.

### Task 3: The sign-in page

**Files:**
- Create: `apps/web/src/pages/appSignIn/AppSignInPage.tsx`, `components/AppSignInFlow.tsx`, `hooks/useAppSignIn.ts`
- Modify: `apps/web/src/app/App.tsx`, `apps/web/src/app/startup/boot.ts`, `apps/web/src/shared/lib/account/auth/authClient.ts`, `packages/i18n/src/messages/*.ts`

**Interfaces:**
- Consumes: Task 2's header and `POST /app/code`.
- Produces: `/app-sign-in?challenge=<43 characters>&app=keiko|keiko-rc`, which ends on `<app>://signed-in?code=<code>`. `signInApart(challenge: string): void` in `authClient.ts` adds the header to every later request of `client` and `post`.

- [ ] Like `/connect`, the page opens no library. A missing challenge or another `app` value shows the invalid state.
- [ ] It offers `SignInButtons`, "Create an account with a passkey" when sign-ups allow it, and recovery (`RecoverForm`). It calls `passkeyAccount.ts` and `signInWithProvider(provider, { returnTo: location.href })`, never `finishSignIn`, which needs a device.
- [ ] A new recovery key is shown with `RecoveryKeyDialog` before anything else.
- [ ] Signed in, it shows the account and one button, **Open Keiko**: it gets the code on the click, then opens the link. Afterwards it says the tab can be closed.
- [ ] Strings: `appSignIn.title` "Sign in to the Keiko app", `appSignIn.ready` "You’re signed in as {name}", `appSignIn.open` "Open Keiko", `appSignIn.done` "You can close this tab.", `appSignIn.invalid` "This sign-in link isn’t valid. Start again from the app."
- [ ] Check in a separate browser context with a virtual authenticator: sign-up, recovery and passkey sign-in each reach `keiko://signed-in?code=…`, while another tab signed in to the same account stays signed in.
- [ ] Changesets: `--empty` for the app's notes (nothing visible until C), packages as touched. Checks, commit `Add the app's sign-in page`, pull request.

---

## Pull request C: the app

### Task 4: The shell and the choice of server

**Files:**
- Create: `apps/android/` (`package.json`, `capacitor.config.json`, `build.ts`, `themes.ts`, the Gradle project, `MainActivity.java`, `KeikoShell.java`, `KeikoWebViewClient.java`, `Server.java`), `apps/web/src/shared/lib/native/shell.ts`, `apps/web/src/features/account/components/ServerDialog.tsx`, `apps/web/src/features/account/components/settings/ServerRow.tsx`, `apps/web/src/pages/signIn/components/ServerLine.tsx`
- Modify: `apps/web/vite.config.ts`, `apps/web/src/pages/signIn/SignInPage.tsx`, `AccountGroup.tsx`, `SignedOutGroup.tsx`, `knip.jsonc`, `.prettierignore`, `flake.nix`, `packages/i18n/src/messages/*.ts`

**Interfaces (produced):**

```ts
export interface ShellInfo { server: string | null; app: 'keiko' | 'keiko-rc'; version: string }
export interface Shell {
  info(): Promise<ShellInfo>
  checkServer(o: { url: string }): Promise<{ url: string; version: string | null; app: string | null }>
  useServer(o: { url: string }): Promise<void>
  openBrowser(o: { url: string }): Promise<void>
}
export const shell: () => Shell | null
```

- [ ] Gradle: product flavors `keiko` and `rc` with the ids, names and link schemes above. Default server: `https://keiko.sn.ls` for `keiko`, none for `rc`. No signing yet. Java package `ls.sn.keiko`.
- [ ] Launcher and splash icons per build, from the logo's own geometry: `keiko` as the web app's icon, `rc` with the cards on the logo's red, `debug` ("Keiko dev") with the cards on a light ground. Each has an adaptive icon whose cards stay inside the safe zone and a monochrome layer; the RC monochrome layer has a dot in the bottom corner, the dev one an outlined front card. Colours (ground, front, middle, back): keiko `#1A1A1F` `#FFFFFF` `#CFCFD3` `#E8492C`; rc `#E8492C` `#FFFFFF` `#F9CDC4` `#1A1A1F`; dev `#F1F0EC` `#1A1A1F` `#8E8E96` `#E8492C`.
- [ ] The logo inside the app (`LogoMark`, the start-up screen) takes the same colours in rc and dev builds, whatever the theme. The build kind is set at build time beside `KEIKO_NATIVE`, so the first frame is right.
- [ ] `build.ts` (`pnpm --filter @keiko/android run build`): reads `release/package.json`; picks the flavor `rc` when the version has a `-`; writes the splash styles; builds the web app into `www/` with `KEIKO_NATIVE=1`; runs `cap sync`; runs Gradle's `assemble<Flavor>Release` with the version name and code. Version code: `((x * 1000 + y) * 1000 + z) * 100 + (rc number, or 99 for a final)`, so `0.7.0-rc.1` is 700001 and `0.7.0` is 700099.
- [ ] `KEIKO_NATIVE=1` leaves VitePWA out and drops emitted `.woff` and `.ttf` files that have a `woff2` twin.
- [ ] The WebView opens the server's address, or `https://keiko.invalid` while none is chosen. Paths under `/api/`, `/files/` and `/.well-known/` go to the network; everything else comes from the APK. Other sites open in the browser. Debugging is on in debug builds only.
- [ ] `checkServer`: adds `https://` when no scheme is given, refuses `http://`, asks `/api/version`, follows no redirect, and rejects with code `unreachable`, `notKeiko` (not JSON with a `version` key) or `insecure`. The network security config trusts system and user certificates and allows no cleartext.
- [ ] Before the check, on Android 17, an address that resolves to a private, link-local, unique-local or 100.64.0.0/10 one asks for `ACCESS_LOCAL_NETWORK`. Refused, it goes on and reports `unreachable`.
- [ ] `useServer` stores the address and recreates the activity there.
- [ ] A WebView older than Chromium 111 (Tailwind 4's floor, above OPFS's 108) shows a native screen, "Update Android System WebView to use Keiko", in the ten languages.
- [ ] Sign-in page: "Server: keiko.sn.ls" with **Change** opening `ServerDialog`. With no server, only that dialog's form shows. A server outside the range (Task 1's `compatibility`) can be chosen after its warning. Settings has the same row, with the confirmation the spec describes.
- [ ] On the phone, with the owner's agreement to install: first launch in airplane mode reaches Home through "Use offline"; `example.com` and `http://` addresses are refused with a reason; a second server opens its own empty library and going back finds the first one intact; the preview works over Tailscale. The APK is under 50 MB.
- [ ] Commit `Add the Android shell`.

### Task 5: Signing in from the app

**Files:**
- Create: `apps/web/src/shared/lib/native/browserSignIn.ts`
- Modify: `KeikoShell.java`, `AndroidManifest.xml`, `shell.ts`, `apps/web/src/app/startup/boot.ts`, `SignInPanel.tsx`, `useFreshSignIn.tsx`, `AddSignInRow.tsx`, catalogs

**Interfaces:**
- Consumes: Tasks 2 and 3.
- Produces: `Shell.onSignIn(listener: (code: string) => void)`, retained until read; `signInWithBrowser(): Promise<void>`; `finishBrowserSignIn(code: string): Promise<void>`.

- [ ] `signInWithBrowser` calls `beginSignIn`, keeps a 32-byte verifier in `localStorage` and opens the page in a Custom Tab. `finishBrowserSignIn` calls `noteSignIn`, redeems, drops the verifier and reloads. The next start then records it exactly like a provider's return; `noteSignIn` belongs here because `sessionStorage` doesn't survive Android closing the app.
- [ ] `boot.ts` waits for a retained code before starting the device. A refused code shows the usual sign-in error.
- [ ] In the shell, `SignInPanel` is one button, "Sign in"; `useFreshSignIn` offers the same button and, as with a provider, the action is tried again by hand; `AddSignInRow` opens the server's Settings page in the browser.
- [ ] On the phone: sign in with a passkey and with Google; attach an offline library; add a second account; make a new recovery key after a fresh sign-in; close the tab without signing in; force-stop Keiko while the browser is open, then finish.
- [ ] Commit `Sign in to the Android app through the browser`.

### Task 6: Theme, back and files

**Files:**
- Create: `apps/web/src/shared/lib/native/saveBlob.ts`, `apps/web/src/app/startup/backButton.ts`
- Modify: `KeikoShell.java`, `shell.ts`, `apps/web/src/theme/theme.ts`, `apps/web/src/shared/lib/saveFile.ts`, `useRecoveryKey.ts`

**Interfaces (produced):** `Shell.setTheme({ id, paper, dark })`; `saveBlob(blob: Blob, name: string): Promise<void>`, used by `saveFile` and `downloadRecoveryKey` (a link on the web, the save dialog in the shell).

- [ ] `applyTheme` calls `setTheme`: bar icons light or dark, window background, and from Android 12 the splash style `Splash_<id>`. The window background is restored before the page loads.
- [ ] `saveBlob` sends 768 KB pieces to a file in the cache directory, then opens `ACTION_CREATE_DOCUMENT`. Cancelled, it resolves and removes the file.
- [ ] Back (`@capacitor/app`'s `backButton`): an open dialog, menu or sheet gets Escape; otherwise Home sends the app to the background and any other screen goes back in the router's history, or to Home when there's none.
- [ ] On the phone: a light theme with the phone in dark mode, and the reverse; a library exported, saved and imported again; a cancelled save; back from a dialog, a deck and Home.
- [ ] Commit `Match the system to the theme on Android`.

### Task 7: Reminders

**Files:**
- Create: `apps/android/.../Reminders.java` (scheduling, alarm and boot receivers), `apps/web/src/features/reminders/lib/phoneReminders.ts`
- Modify: `packages/commands/src/review/queries.ts`, `packages/commands/test/reviewQueries.test.ts`, `KeikoShell.java`, `AndroidManifest.xml`, `shell.ts`, `useReminders.ts`, `ReminderLauncher.tsx`, `RemindersGroup.tsx`, `RemindersNotice.tsx`, catalogs, `docs/commands/queries.md`, `docs/architecture/server.md` §4.2

**Interfaces (produced):**

```ts
review.queue.get({ scope?, day?: 'YYYY-MM-DD' })
interface PhoneReminder { kind: 'daily' | 'streak'; at: string; title: string; body: string }
Shell.setReminders(o: { library: string; reminders: PhoneReminder[] }): Promise<void>
Shell.reminderAccess(): Promise<{ notifications: 'granted' | 'ask' | 'denied'; exact: boolean }>
Shell.askNotifications(): Promise<void>
Shell.askExact(): Promise<void>
```

`at` is a local date and time without a zone (`2026-12-24T09:00`). Alarms are our own rather than Capacitor's plugin, which kept shown reminders in its list during the spike.

- [ ] Write the test: `a coming day’s queue is the one that day will show`. In a seeded library with cards due over three days and a daily limit reached on one of them, read `review.queue.get` with `day` for today and the next three; then advance the clock to each day and expect the same `total` without `day`. A past day is refused as invalid.
- [ ] Run it: fails, unknown param. Implement: `todayQueues` takes the time to read at, which is now for today and the study day's start for a later one. It passes.
- [ ] `phoneReminders`: 14 study days from today. A reminder set earlier than `general.dayStart` falls on the calendar day after its study day. Daily: skipped when the day's `total` is 0. Streak: skipped today once `review.streak.get` has a review. Times already past are skipped. A library whose account is signed out sends an empty list.
- [ ] `useKeepReminders`: in the shell, only `phoneReminders` runs, 2 s after a change to the tables it reads, and on start, sync, settings and language changes. It never calls `device.reminders.set` with a subscription.
- [ ] `Reminders.java` keeps each library's list and sets one alarm per reminder: exact when allowed, otherwise `setAndAllowWhileIdle`. Showing one removes it from the list. `BOOT_COMPLETED`, `MY_PACKAGE_REPLACED`, `TIMEZONE_CHANGED`, `TIME_SET` and the exact-alarm permission change set the coming ones again and drop past ones.
- [ ] Removing or signing out of a library, and changing server, send an empty list. A tap opens `/?library=<id>`, and `ReminderLauncher` switches to that library and starts its review.
- [ ] Settings: the caption says the phone sends them, with or without a connection. States: notifications not asked, denied, and "Reminders may be up to an hour late" with **Allow exact times**. The account and server states don't show in the shell.
- [ ] On the phone: a reminder in airplane mode with Keiko closed, then after a restart; its count against Home's; a time zone change; a refused permission; a tap from a closed app with two libraries; a shown reminder doesn't return after a restart.
- [ ] Update the two docs. Commit `Remind on the phone without a connection`.

### Task 8: Updates and releases

**Files:**
- Create: `apps/web/src/shared/lib/sync/versionNotice.ts` and its test, `apps/web/src/features/account/components/status/VersionNotice.tsx`, `apps/web/src/shared/lib/sync/dailyVersion.ts`
- Modify: `SyncScreens.tsx`, `runner.ts`, `useAccountStatus.ts`, `StatusTrigger.tsx`, `AccountMenu.tsx`, `AccountStatus.tsx`, `apps/web/src/shared/lib/sync/versions.ts`, `docs/architecture/sync.md` §7, `.github/workflows/release.yml`, `.github/workflows/ci.yml`, `apps/android/build.ts`, `app/build.gradle`, `docs/releases.md`, catalogs

**Interfaces (produced):**

```ts
export function updateFor(server: string, app: string): string | null
export type VersionNotice =
  | { kind: 'appTooOld'; version: string | null }
  | { kind: 'serverTooOld'; version: string | null }
  | { kind: 'update'; version: string; unseen: boolean }
export function versionNotice(view: SyncView, seen: string | null): VersionNotice | null
```

`updateFor` is the GitHub Release's address when the server is newer and both are candidates or both are finals.

- [ ] Tests for `updateFor` (newer final, newer candidate, a candidate for a final app, older, equal) and `versionNotice` (each kind; a refusal wins over an update; `unseen` only until that version is seen; nothing when the app is the newer one).
- [ ] `versionNotice`: `appTooOld` from `outdated` or the `blocked` state, `serverTooOld` from `behind`, `update` from `newer`. In the shell, `update` needs `updateFor` to have an address.
- [ ] `StatusTrigger` draws the outline around the picture in every variant: amber for the two refusals, the brand colour for an unseen update. The amber dot stays for other failures, and never shows with an outline. The accessible name says what the outline means.
- [ ] `AccountMenu` shows `VersionNotice` under the status line: title, one sentence and the button (Download in the shell, Reload on the web, none for `serverTooOld`). Opening the menu marks the update's version as seen, in `localStorage`, per device. `appTooOld` with no matching release opens the releases page.
- [ ] Remove the update toast. A refusal by version shows a toast only when the user asked for the sync, with the same button.
- [ ] `dailyVersion`, in the shell only: with no account signed in, at start and when back online, asks `/api/version` if the last answer is more than 24 hours old, and sets `newer`. A failure is silent and tried again at the next start.
- [ ] Look at every state on a phone, on the web's sidebar, rail and phone bar, in a light and a dark theme, and right to left.
- [ ] CI: an `android` job (JDK 21, SDK 37) builds the APK unsigned on pull requests.
- [ ] Release: an `android` job after `release`, on the tag. It does nothing when the release already has the APK. Otherwise it builds, signs with `ANDROID_KEYSTORE` (base64) and `ANDROID_KEYSTORE_PASSWORD`, checks with `apksigner verify`, and uploads `keiko-<version>.apk` and its `.sha256`. The Docker images don't wait for it. The job fails when the key is missing.
- [ ] `docs/releases.md`: the APK, the key (how it's made, where it's kept, what losing it means), Keiko RC, and the checklist on a phone, which is the spec's "Done when".
- [ ] **Owner:** make the key, back it up outside GitHub, add both secrets. The command, for the owner's own terminal: `keytool -genkeypair -keystore keiko.jks -alias keiko -keyalg RSA -keysize 4096 -validity 36500`.
- [ ] Commit `Attach the Android app to releases`.

### Task 9: The remaining docs, and a full check

- [ ] `docs/architecture/storage.md`: the mobile rows and sentences describe the WebView's OPFS store in a worker, as on the web. `docs/README.md`, the root `README.md` and `CLAUDE.md`'s tree gain `apps/android`.
- [ ] Changesets: `@keiko/app` "feature: Keiko for Android, with reminders that need no connection", plus the packages touched.
- [ ] Every check, then the spec's "Done when" list on the phone with a locally signed build. Points 1 to 5 must pass here. Point 6 needs two builds with rising version codes. The Release workflow's own APK is checked at the owner's first candidate.
- [ ] Open the pull request, listing what was checked on the phone and what wasn't.
