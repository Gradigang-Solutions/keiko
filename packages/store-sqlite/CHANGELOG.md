# @keiko/store-sqlite

## 0.1.2

No changes in this release.

## 0.1.1

### Patch Changes

- A user's file on the server records its layout (SQLite's `user_version`), and Keiko's Postgres tables come from numbered migrations recorded in `keiko_migrations`; a newer one is refused. Frozen copies of v0.3.0's and layout 2's stores are opened by tests with the current code
