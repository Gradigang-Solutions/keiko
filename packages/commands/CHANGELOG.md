# @keiko/commands

## 0.4.0

### Minor Changes

- The `appearance.systemColors` setting, kept on the device
- Stats page cards kept as a synced layout, with their commands and the queries behind the new kinds.
- `review.queue.get` takes a `day`, today or a later study day, and answers what that day's limits will hold if nothing is reviewed before it
- `background` marks a command the app starts by itself and can cut off without losing anything

### Patch Changes

- stats.layout.set puts back a whole Stats page

## 0.4.0-rc.2

No changes in this release.

## 0.4.0-rc.1

### Minor Changes

- `review.queue.get` takes a `day`, today or a later study day, and answers what that day's limits will hold if nothing is reviewed before it
- `background` marks a command the app starts by itself and can cut off without losing anything

### Patch Changes

- stats.layout.set puts back a whole Stats page

## 0.4.0-rc.0

### Minor Changes

- Stats page cards kept as a synced layout, with their commands and the queries behind the new kinds.

## 0.3.3

No changes in this release.

## 0.3.2

No changes in this release.

## 0.3.1

No changes in this release.

## 0.3.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.

## 0.3.0-rc.1

No changes in this release.

## 0.3.0-rc.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.
- library.compact, closed proposals keep only their cards' and schedule changes' rows, and the server compacts a library file a push left mostly free.

## 0.2.0

### Minor Changes

- Add account.passkey.rename, which renames one of the account's passkeys through Better Auth's update-passkey endpoint.

### Patch Changes

- Update zod to 4.6.7, KaTeX to 0.18 and Vite to 8.4, and force patched zod, KaTeX and glob in dependencies, clearing pnpm audit.

## 0.1.1

### Patch Changes

- A user's file on the server records its layout (SQLite's `user_version`), and Keiko's Postgres tables come from numbered migrations recorded in `keiko_migrations`; a newer one is refused. Frozen copies of v0.3.0's and layout 2's stores are opened by tests with the current code
