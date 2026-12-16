# Releases

Keiko is versioned with [changesets](https://github.com/changesets/changesets). Every package has its own version and `CHANGELOG.md`; the app as people use it has one more, `@keiko/app` in [`release/`](../release/), whose changelog is the one users read and whose `v<version>` tag is what gets deployed.

## Versions

- **Packages** (`apps/*`, `packages/*`) follow semver for what they offer the other packages. Their changelogs are for whoever works on the code: "layout 4 adds the `x` table".
- **`@keiko/app`** depends on the server, the web app and MCP, so it moves whenever anything they ship changes: a package's release bumps every package that depends on it. Its own entries say what users notice: "Themes fade in when you hover them". Before 1.0, a minor version brings features and a patch only fixes.
- **Tags**: a release tags each package that moved (`@keiko/web@0.2.0`) and the app (`v0.2.0`). A GitHub Release carries the app's changelog for that version.

## Changesets

A pull request that changes a package carries a changeset in `.changeset/`; CI fails one that doesn't (`changeset status`).

- Write them without the prompt: `pnpm exec changeset add -m "<note>" --minor @keiko/app` (`--major`, `--minor`, `--patch`, each taking a comma-separated list of packages).
- A change users notice gets one changeset for `@keiko/app` with the user-facing note, and one for the packages it touches with the technical note. One changeset gives every package it names the same note, so the two audiences get two files.
- Internal work (refactors, tests, tooling) gets an empty one: `pnpm exec changeset add --empty`.
- A change to stored data (the device layout, row shapes, the server's Postgres tables) says so in the app's note. Such a release can't be rolled back once devices have opened it, so it goes through a release candidate first.

## Releasing

Changesets wait on `main` and `next` until a release. The Release workflow (`.github/workflows/release.yml`, `scripts/release.ts`) runs by hand: Actions → Release → Run workflow, on `main` or `next` (`gh workflow run release.yml --ref main`).

- It applies the waiting changesets (`changeset version`) and pushes the new versions and changelogs to the branch as a **Version packages** commit, so one release gathers every change since the last.
- It creates the tags that don't exist yet and the GitHub Release for the app's version. Running it with nothing waiting changes nothing.
- A ruleset keeps `main` and `next` from being deleted or force-pushed; it requires no checks, since the version commit carries code that passed CI in its own pull request.

## Release candidates on `next`

1. Bring `next` up to `main` (create it the first time), enter pre-release mode with `pnpm exec changeset pre enter rc`, and push.
2. The preview follows `next` itself. Running the Release workflow on `next` releases what is there as `v0.3.0-rc.0`, `-rc.1`…, each a GitHub pre-release. Fixes for the candidate are pull requests to `next`.
3. To finish, run `pnpm exec changeset pre exit` on a branch from `next` and merge it into `main` with a merge commit, then run the Release workflow on `main`: it releases the final version, with every changeset from the candidates.
4. Bring `next` up to `main` with a merge commit, which ends pre-release mode there too.

## Deploying

The server, `ampere`, is configured in the `nix-conf` repository.

- **Production** (keiko.sn.ls) pins an app tag: `?ref=refs/tags/v0.3.0` on the `keiko` input. Deploying a release means changing that ref and updating the lock; rolling back means pinning the previous tag, which isn't possible across a release that changed stored data.
- **The preview** (preview.keiko.sn.ls, on Tailscale only) follows `next`, with its own database, files and accounts. A candidate is rehearsed there: the preview on the current release, a device that has used it, then the candidate and a reload, so the device's database upgrades the way users' will.
