# @keiko/web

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
