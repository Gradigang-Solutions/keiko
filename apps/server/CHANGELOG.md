# @keiko/server

## 0.1.3

### Patch Changes

- The images install and build on the build machine's platform and are published for amd64 and arm64; the web image's Caddy routes `/api` to the server and `/files` to Garage, and gets its own certificate given `KEIKO_DOMAIN`

## 0.1.2

### Patch Changes

- Updates hono to 4.13.27 and @hono/node-server to 2.1.13, and in the lockfile semver, seroval, terser, serialize-javascript, cross-spawn and fast-uri, for their security fixes

## 0.1.1

No changes in this release.

## 0.1.1-rc.0

No changes in this release.
