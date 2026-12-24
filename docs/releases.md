# Releases

Keiko is versioned with [changesets](https://github.com/changesets/changesets). Every package has its own version and `CHANGELOG.md`; the app as people use it has one more, `@keiko/app` in [`release/`](../release/), whose changelog is the one users read and whose `v<version>` tag is what gets deployed.

## Versions

- **Packages** (`apps/*`, `packages/*`) follow semver for what they offer the other packages. Their changelogs are for whoever works on the code: "layout 4 adds the `x` table".
- **`@keiko/app`** depends on the server, the web app, MCP and the Android app, so it moves whenever anything they ship changes: a package's release bumps every package that depends on it. Its own entries say what users notice: "Themes fade in when you hover them". Before 1.0, a `feature:` is a minor and an `enhancement:`, `fix:` or `security:` a patch, unless it changes stored data or makes older versions update: that is a minor too.
- **Tags**: a release tags each package that moved (`@keiko/web@0.2.0`) and the app (`v0.2.0`). A GitHub Release carries the app's changelog for that version.

## Changesets

A pull request that changes a package carries a changeset in `.changeset/`; CI fails one that doesn't (`changeset status`).

- Write them without the prompt: `pnpm exec changeset add -m "<note>" --minor @keiko/app` (`--major`, `--minor`, `--patch`, each taking a comma-separated list of packages).
- A change users notice gets one changeset for `@keiko/app` with the user-facing note, and one for the packages it touches with the technical note. One changeset gives every package it names the same note, so the two audiences get two files.
- The app's note starts with its kind, which picks its group in the release notes: `feature:` (something new), `enhancement:` (something that works better), `fix:` or `security:`. CI fails an app changeset without one (`pnpm run check:changesets`).
- Internal work (refactors, tests, tooling) gets an empty one: `pnpm exec changeset add --empty`.
- A change to stored data (the device layout, row shapes, the server's Postgres tables) says so in the app's note. Such a release can't be rolled back once devices have opened it, so it goes through a release candidate first.
- A change that breaks app or server for the other writes `>=next` in `release/package.json` ([Breaking changes between app and server](#breaking-changes-between-app-and-server)).

## Breaking changes between app and server

App and server sync when each one's version is in the range the other states, whichever is newer. The ranges are in [`release/package.json`](../release/package.json), beside the version: `compatibility.server` is the servers the app works with, `compatibility.app` the apps the server accepts. They are [npm ranges](https://github.com/npm/node-semver#ranges), in which a candidate counts as a version like any other.

`next` in a range stands for the release being prepared, whose number isn't known yet. A pull request that changes what app and server exchange sets the ranges in the same change:

| The release | `server` | `app` |
|---|---|---|
| Adds an optional field, or an endpoint the app can do without | same | same |
| Adds a table or a value of a known field, or an endpoint the app needs | `>=next` | same |
| Adds a command the AI or MCP can propose, or a param to one | same | `>=next` |
| Changes or removes something older apps use | `>=next`, if the app can't use the old way | `>=next` |

## Releasing

Changesets wait on `main` until a release. The Release workflow (`.github/workflows/release.yml`, `scripts/release.ts`) runs by hand: Actions → Release → Run workflow (`gh workflow run release.yml --ref main`).

- It applies the waiting changesets (`changeset version`), writes the version it releases in place of `next` in `release/package.json`, and pushes the new versions and changelogs to `main` as a **Release x.y.z** commit, so one release gathers every change since the last.
- It creates the tags that don't exist yet and the GitHub Release for the app's version, publishes the Docker images, then builds the [Android app](#android-app) from the tag. Running it with nothing waiting only adds what the release is missing.
- A ruleset keeps `main` from being deleted or force-pushed; it requires no checks, since the version commit carries code that passed CI in its own pull request.

## Release notes

The app's changelog entry, which is also its GitHub Release, opens with the highlights, then lists the notes by kind (🔒 Security, 🚀 Features, 🌟 Enhancements, 🐛 Fixes), each ending `by @author in #pull`, and closes with a link comparing the release to the one before. GitHub shows everyone mentioned as the release's contributors.

The highlights come from `release/HIGHLIGHTS.md`: a short introduction to the next release, which pull requests edit as features land. A release puts it at the top of its entry and removes the file; a candidate keeps it for the final version. Without the file, the release has no highlights.

## Release candidates

A release that changes stored data is rehearsed as a candidate first:

1. A pull request enters pre-release mode (`pnpm exec changeset pre enter rc`). From then on, releases from `main` are `v0.3.0-rc.0`, `-rc.1`…, each a GitHub pre-release, while production stays on its tag.
2. Changes keep reaching `main` as usual, and the preview follows them. On a phone, a candidate is [Keiko RC](#android-app).
3. To finish, a pull request exits pre-release mode (`pnpm exec changeset pre exit`), and the next release is the final version, with every changeset from the candidates.

A candidate puts its own version in place of `next` (`>=0.8.0-rc.0`), which the final version satisfies too. The preview reads `next` as the current version of `main`, so a break is only detected there from the next candidate on.

A fix production needs during a candidate can't come from `main`. It goes on a branch named `release/<version>` from the production tag (`git switch -c release/0.2 v0.2.1`), with a changeset, and the Release workflow runs on that branch (`--ref release/0.2`) to release `v0.2.2` from there. A pull request then brings the fix to `main`, with the same changeset; if the fix breaks app or server for the other, its range on `main` is `0.2.2 || >=next`.

## Android app

Every GitHub Release carries `keiko-<version>.apk` and its SHA-256 (`keiko-<version>.apk.sha256`). The app's version is `@keiko/app`'s, and its version code is worked out from it, so it always grows.

- A final version is **Keiko** (`ls.sn.keiko`). A candidate is **Keiko RC** (`ls.sn.keiko.rc`), a separate app with its own icon and libraries, installed beside Keiko. It asks for a server first: give it the preview's.
- Once the release and its images are out, the Release workflow's `android` job builds the APK and `android-sign` signs and uploads it, so a failure in either leaves them as they are. Run the failed job again to finish: only the files the release lacks are added.
- Pull requests build the APK without signing it. On your machine, `pnpm --filter @keiko/android run build` does the same (JDK 21, Android SDK 37); `--debug` makes Keiko dev, `--flavor keiko` or `rc` picks the app.

### Signing key

Android installs an update only when it's signed with the same key as the app it replaces. Keiko and Keiko RC share one key, made once:

```sh
keytool -genkeypair -keystore keiko.jks -alias keiko -keyalg RSA -keysize 4096 -validity 36500
```

The Release workflow reads it from two secrets of the repository's `android` environment, which only `main` and `release/*` can use: `ANDROID_KEYSTORE`, the file in base64, and `ANDROID_KEYSTORE_PASSWORD`. Only the `android-sign` job reads them, and it runs none of the repository's code. The workflow holds the SHA-256 of the key's certificate, which every APK shows, and uploads nothing signed with another key; without the secrets it fails and says so.

GitHub never gives a secret back, so an encrypted backup of the file and its password is kept outside this repository. If both are lost, no installed app can be updated: people would have to export their library, uninstall Keiko and install one signed with a new key. If the key leaks, anyone can sign an app that Android takes for an update of Keiko.

### Checking an APK on a phone

Before each release, with its candidate's APK from the Release workflow:

1. In airplane mode, on a first launch, "Use offline" leads to Home. Keiko RC has no server of its own to start from: choose one first.
2. A self-hosted server can be chosen, and signing in with a passkey and with Google both work through the browser.
3. A reminder arrives on time in airplane mode with the app closed, and again after a restart, with the count Home shows.
4. With a light theme on a phone in dark mode, the bars and the launch screen match the theme.
5. A library file can be exported, saved and imported again.
6. The next version installs over it and the library is intact.

## Deploying

The server, `ampere`, is configured in the `nix-conf` repository.

- **Production** (keiko.sn.ls) pins an app tag: `?ref=refs/tags/v0.3.0` on the `keiko` input. Deploying a release means changing that ref and updating the lock; rolling back means pinning the previous tag, which isn't possible across a release that changed stored data.
- **The preview** (preview.keiko.sn.ls, on Tailscale only) follows `main`, with its own database, files and accounts. A candidate is rehearsed there: the preview on the current release, a device that has used it, then the candidate and a reload, so the device's database upgrades the way users' will.
