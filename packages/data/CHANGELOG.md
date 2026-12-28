# @keiko/data

## 0.5.2

No changes in this release.

## 0.5.1

### Patch Changes

- A file's upload takes its hash when the caller knows it, instead of computing it again

## 0.5.0

### Minor Changes

- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added

## 0.5.0-rc.0

### Minor Changes

- `note.create` and `note.update` take the files a note brings; the MCP server fetches images by address and takes batches by upload link; a proposal's files are kept while it waits and for 30 days once closed; undoing a run leaves the files it added

## 0.4.0

### Minor Changes

- App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`

### Patch Changes

- The sync engine saves the files waiting for room before it marks the rows that refer to them as pushed
- `NEWER_APP`, the reason a sync stops on rows from a newer Keiko, is exported

## 0.4.0-rc.1

### Patch Changes

- The sync engine saves the files waiting for room before it marks the rows that refer to them as pushed

## 0.4.0-rc.0

### Minor Changes

- App and server sync while each one's version is in the other's range, set in `release/package.json`: `compatibility` in `@keiko/data`, and `Keiko-Version` and `Keiko-Compatible-App` on every server reply and on `GET /version`

### Patch Changes

- `NEWER_APP`, the reason a sync stops on rows from a newer Keiko, is exported

## 0.3.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.

### Patch Changes

- Keiko-Version on every server reply and GET /version; the web app checks it before syncing.

## 0.3.0-rc.0

### Minor Changes

- GET /account/storage and account.storage.get, with the storage bar shared by Settings and the admin account page.
- Storage limits per account checked on file uploads, counting the files a library uses as it syncs; refused files wait on the device.
- Admin routes, `admin.*` commands and queries, and the Admin screens.

### Patch Changes

- Keiko-Version on every server reply and GET /version; the web app checks it before syncing.

## 0.2.0

### Minor Changes

- Add account.passkey.rename, which renames one of the account's passkeys through Better Auth's update-passkey endpoint.

### Patch Changes

- Update zod to 4.6.7, KaTeX to 0.18 and Vite to 8.4, and force patched zod, KaTeX and glob in dependencies, clearing pnpm audit.
