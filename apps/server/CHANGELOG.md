# @keiko/server

## 0.4.2

No changes in this release.

## 0.4.1

### Patch Changes

- Adds the app.version.get query, which gives the versions of the app and its server
- Update Better Auth to 1.7.32, parse5 to 8.1.1 and es-toolkit to 1.54.0.

## 0.4.0

### Minor Changes

- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added

### Patch Changes

- A stop ends the `subscriptions/listen` streams of MCP clients, and cuts what is still running after 8 seconds before closing the libraries

## 0.4.0-rc.1

No changes in this release.

## 0.4.0-rc.0

### Minor Changes

- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added

### Patch Changes

- A stop ends the `subscriptions/listen` streams of MCP clients, and cuts what is still running after 8 seconds before closing the libraries

## 0.3.0

### Minor Changes

- Browser sign-ins for the Android app: requests with `x-keiko-app-sign-in` are kept apart from the browser's sessions, `POST /app/code` turns one into a one-time code and `POST /auth/app/redeem` turns the code into the app's session
- App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`

### Patch Changes

- `GET /app/sign-in` is where the Android app's sign-in starts: a page no service worker of the web app answers, which updates the kept web app before it opens `/app-sign-in`
- Requests to the file store open a new connection each: on loopback a reused one waited about 40 ms for a delayed ACK on every file read

## 0.3.0-rc.4

No changes in this release.

## 0.3.0-rc.3

### Patch Changes

- `GET /app/sign-in` is where the Android app's sign-in starts: a page no service worker of the web app answers, which updates the kept web app before it opens `/app-sign-in`

## 0.3.0-rc.2

### Minor Changes

- Browser sign-ins for the Android app: requests with `x-keiko-app-sign-in` are kept apart from the browser's sessions, `POST /app/code` turns one into a one-time code and `POST /auth/app/redeem` turns the code into the app's session
- App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`

## 0.2.5-rc.1

### Patch Changes

- Requests to the file store open a new connection each: on loopback a reused one waited about 40 ms for a delayed ACK on every file read

## 0.2.5-rc.0

No changes in this release.

## 0.2.4

No changes in this release.

## 0.2.3

No changes in this release.

## 0.2.2

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Sign-up gate for provider and passkey sign-ups, with invite links passed at sign-up.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- Sign-up methods in the server's sign-up gate.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.
- Keiko-Version on every server reply and GET /version; the web app checks it before syncing.

## 0.2.0-rc.1

No changes in this release.

## 0.2.0-rc.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Sign-up gate for provider and passkey sign-ups, with invite links passed at sign-up.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- Sign-up methods in the server's sign-up gate.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.
- Keiko-Version on every server reply and GET /version; the web app checks it before syncing.

## 0.1.6

### Patch Changes

- Update zod to 4.6.7, KaTeX to 0.18 and Vite to 8.4, and force patched zod, KaTeX and glob in dependencies, clearing pnpm audit.

## 0.1.5

No changes in this release.

## 0.1.4

### Patch Changes

- A user's file on the server records its layout (SQLite's `user_version`), and Keiko's Postgres tables come from numbered migrations recorded in `keiko_migrations`; a newer one is refused. Frozen copies of v0.3.0's and layout 2's stores are opened by tests with the current code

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
