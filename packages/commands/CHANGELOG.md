# @keiko/commands

## 0.2.0

### Minor Changes

- Add account.passkey.rename, which renames one of the account's passkeys through Better Auth's update-passkey endpoint.

### Patch Changes

- Update zod to 4.6.7, KaTeX to 0.18 and Vite to 8.4, and force patched zod, KaTeX and glob in dependencies, clearing pnpm audit.

## 0.1.1

### Patch Changes

- A user's file on the server records its layout (SQLite's `user_version`), and Keiko's Postgres tables come from numbered migrations recorded in `keiko_migrations`; a newer one is refused. Frozen copies of v0.3.0's and layout 2's stores are opened by tests with the current code
