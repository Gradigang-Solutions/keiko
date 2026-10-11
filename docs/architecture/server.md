# Server

> **Draft for approval.** Nothing here is built. Section 11 lists the decisions it asks for; section 10 the changes it implies to other docs.

The server is the backbone of sync: it holds each user's canonical history, accounts and devices, files, and backups. Today the sync engine only talks to an in-memory stand-in (`createMemorySyncServer`, tests only); nothing reaches a user until a real server exists, so it comes **before the web app**.

It implements what `data.md` and `sync.md` already describe on the server side (one Postgres, one event stream per user, fast-forward pushes, the rules of `sync.md` §9) and adds what they don't: identity, files, backups, hosting.

---

## 1. Principles

- **Don't build identity.** Sign-in, sessions, OAuth flows, passkeys and token handling come from a maintained auth system, not our code.
- **Managed infrastructure.** Postgres, object storage and hosting are services; we run one stateless server process.
- **The server runs Keiko's own code.** Projections, event schemas and validation come from `packages/core` and the bus from `packages/commands`, as on devices: one implementation of the rules.
- **The same contracts as devices.** The Postgres store passes the storage contract suite (`@keiko/data/contract`); the HTTP sync server passes the same sync tests the in-memory one does.
- **Every request is one user's.** The user comes from the session, never from the request body; every query is scoped to that user.

## 2. Pieces

| Piece | What | Recommended |
|---|---|---|
| Server | One TypeScript process (Node 24): HTTP API for auth, sync, files, backups | `apps/server`, [Hono](https://hono.dev) |
| Auth | Accounts, sign-in, sessions, devices, OAuth for MCP clients | [Better Auth](https://better-auth.com), in the server, users in our Postgres |
| Database | Event streams, projections, auth tables, backups index | Managed Postgres ([Neon](https://neon.tech)) |
| Files | Media, documents, uploaded packages, backups | S3-compatible object storage ([Cloudflare R2](https://developers.cloudflare.com/r2/): no egress fees) |
| Hosting | The server process, close to the database | A container host ([Fly.io](https://fly.io) or [Railway](https://railway.com)) in the database's region |
| Store | `Store` on Postgres | `packages/store-postgres` (alongside the planned `store-dexie` / `store-sqlite`) |

## 3. Accounts and sign-in

### 3.1 Methods

- **OAuth providers**: Google, Apple, GitHub and Microsoft at launch (more are configuration).
- **Passkeys**: sign in with a passkey alone (WebAuthn, the browser's or the phone's passkey UI, autofill included).
- **No passwords.** Nothing to leak, reset or rate-limit; recovery goes through a linked provider or another passkey.
- An account has a verified email (from the provider). A passkey is added to an account: right after a first OAuth sign-up, or from Settings. Signing up with a passkey alone (an email confirmed by a one-time code first) is decision D6.
- Linking: signing in with another provider that gives the same verified email links to the same account.

### 3.2 Why Better Auth (decision D1)

| | Better Auth | WorkOS AuthKit | Auth0 |
|---|---|---|---|
| Kind | Open-source library in our server | Hosted service | Hosted service |
| Users live in | Our Postgres | WorkOS | Auth0 |
| Passkeys | Plugin | Built in | Built in |
| OAuth providers | Built in | Built in | Built in |
| Mobile (Expo) | Plugin (passkeys through a community package today) | SDKs / hosted pages | SDKs / hosted pages |
| MCP (OAuth 2.1 for AI clients) | Plugin: our server becomes the authorization server | Supported | Supported |
| Cost | None per user | Free to 1M monthly active users | Free to 25k monthly active users |

Better Auth handles the hard parts (OAuth and OIDC flows, PKCE, WebAuthn ceremonies, sessions, token rotation, account linking) while keeping users in our database: account deletion, backups and sync share one store and one transaction model, there's no per-user bill, and no vendor holds the account list. The cost is that we deploy its updates ourselves (it's a dependency, kept current like any other). A hosted service (WorkOS AuthKit) is the alternative if we'd rather not hold identity data at all.

### 3.3 Sessions and devices

- **Web**: an HTTP-only, secure, same-site session cookie set by the auth endpoints.
- **Mobile and desktop**: a session token kept in the platform's secure storage (Better Auth's Expo plugin), sent as a bearer token.
- **Devices**: each device registers once signed in (`device.register`, its id is the device id events already carry); a device row holds its name, platform, last sync and session. `device.remove` revokes its session; its next request is refused and it signs in again (pending changes stay in its outbox).
- **MCP and other AI clients**: OAuth 2.1 with the server as authorization server (Better Auth's MCP plugin): the user approves a client once, and it gets a scoped, revocable token. Scopes: `read` (queries) and `propose` (commands become proposals the user accepts, as today; `data.md`).

### 3.4 Offline-first accounts

- "Use without an account" keeps everything on the device, with no server (onboarding O1).
- Signing in later attaches the device's library to the account:
  - **The account is new or empty**: the device's history becomes the account's first epoch (an upload, as a force push into an empty stream; the device's events keep their ids and HLCs).
  - **The account has data** (another device synced): the user chooses: keep the account's and drop this device's, or merge (this device's pending commands rebase onto the account's history, as any sync: `sync.md`). A device used offline for long has a long outbox; the rebase handles it in pages.
- Signing out keeps the device's data until the user removes it (Settings), so signing back in is a sync, not a download.

### 3.5 Deleting an account

`account.delete` (confirmed by a fresh sign-in): the user's stream, projections, snapshots, backups, files and auth records go in one operation; devices are signed out on their next request. Files in object storage are deleted by prefix (`users/<id>/`). Provider-level database backups expire on their own schedule (§7.3).

## 4. Sync API

HTTP endpoints matching the `SyncServer` interface (`packages/data/src/sync/types.ts`), authenticated, JSON:

| Endpoint | Does |
|---|---|
| `GET /sync/pull?after=<seq>&epoch=<id>` | One page of events after `seq` in `seq` order, and whether more follow (`sync.md` §9). |
| `POST /sync/push` | `{ epoch, basedOn, events, runs }`: fast-forward only. Accepted → the new head; rejected → the current head. |
| `POST /sync/overwrite` | A force push, in parts; the new epoch starts with the last part. |
| `GET /sync/status` | Head, epoch, server time (for the device's clock checks). |

- **A push is one Postgres transaction**: lock the user's stream row (`SELECT … FOR UPDATE`), check `basedOn` and the epoch, validate every event (envelope, ids not stored yet, HLC not more than a day ahead, the referenced files present: §5), append with the next `seq`s, apply the projections (`packages/core`, on `store-postgres`), store the runs, commit, return the head. Two devices pushing at once serialise on the lock; the second is rejected with the new head and rebases.
- **A lost reply** changes nothing: event ids are unique per stream, and the device's next pull brings its own events back (the engine already counts them as pushed).
- **Limits**: request size (a page of events, a batch of runs), pushes per minute per user, total stream size per plan (to decide later). Over a limit, a clear refusal the device shows; nothing is half-stored.
- **Realtime (later)**: a server-sent-events channel that says "head moved" so other open devices sync soon after; until then, the triggers of `sync.md` §2.2.
- **Server-side command re-execution** (`sync.md` §9, optional) stays off at first: the server validates events against its projection; re-running commands needs the services commands use (AI, files) server-side.

## 5. Files

- **Content-addressed, per user**: key `users/<userId>/blobs/<sha256>`. The same file twice is stored once.
- **Upload before use**: the device asks for a pre-signed upload URL (`POST /files`, with the hash and size), uploads directly to object storage, then pushes events that reference the hash. A push referencing a file the server doesn't have is refused (the device uploads, then pushes again).
- **Download**: pre-signed URLs, short-lived; devices cache what they show.
- **What's stored**: media (images, audio from imports and the editor), documents (topic material), uploaded import packages (kept while an import runs on that device; not needed after it finishes), backups (§7).
- **Garbage collection (later)**: files no event references, after a grace period.

## 6. Storage on Postgres

- `streams (user_id, epoch, head, …)`: one row per user; the push lock.
- `events (user_id, seq, epoch, id, type, version, entity, data jsonb, meta jsonb)`: primary key (user_id, seq); unique (user_id, id); stored exactly as written (`data.md` §5).
- `runs (user_id, run_id, …)`: the command runs pushed with events.
- Projection tables from `packages/core`'s table definitions, each with `user_id` first in every key and index. `store-postgres` implements `Store` (and the build-aside rebuild: new tables, then a rename, `data.md` §7).
- Auth tables (Better Auth's schema), `devices`, `backups`.
- **Isolation**: every query takes the user id from the session; Postgres row-level security on `user_id` as a second guard.
- **Snapshots** (`data.md` §3) come with scale: a server rebuild then starts from the latest one.

## 7. Backups

Three different things:

### 7.1 Library backups (user-facing)

- **Automatic**: daily, server-side, keep 30 (Settings 08h). A backup records the epoch and head (the history up to that point is immutable, so a backup is a pointer plus the files it needs), and a compacted copy of the events in object storage once the history is long, so restoring never depends on the live table.
- **Back up now** (`backup.create`): the same, on demand.
- **Restore** (`backup.restore`): starts a **new epoch** whose history is the backup's events (`sync.md` §8). Devices see the epoch change and offer their pending changes as a review list. The epoch replaced stays restorable for 30 days.
- **Force push** keeps the replaced epoch 30 days the same way (`sync.md` §5.1).

### 7.2 Device backups

- The backup a device takes of its pending changes before "Discard local changes" (built, in the device's store).
- Export to a file (`.apkg` later; a Keiko archive) for a copy the user holds.

### 7.3 Disaster recovery (not user-facing)

The database provider's point-in-time recovery and object storage's durability; backups of the database are the provider's, with its retention. Account deletion is final once those expire (stated in the privacy policy).

## 8. Security

- TLS everywhere; secure cookies; CSRF protection on cookie-authenticated endpoints (same-site plus an origin check).
- Rate limits on sign-in and sync endpoints.
- Secrets (database, object storage, OAuth client secrets) in the host's secret store; nothing in the repo.
- Event validation (`sync.md` §9) means one bad client can't corrupt a stream or stop other devices reading it.
- Logs carry user and device ids and request ids, never event content.

## 9. Testing

- `store-postgres` passes the storage contract suite against a real Postgres (a container in CI, a branch on the managed provider for staging).
- The HTTP sync server passes the sync tests that run against the in-memory server today, the convergence property included: devices talk to it over HTTP with a test session. The in-memory server stays for fast unit tests.
- Auth flows are the auth system's; we test our parts through it: a session maps to its user, a removed device is refused, one user can never read another's stream.

## 10. Changes this implies

- **CLAUDE.md**: `apps/server` and `packages/store-postgres` in the repository layout.
- **data.md** §3: the Postgres layout (§6), files per user (§5), row-level security; §6: account deletion as in §3.5.
- **sync.md**: the HTTP endpoints (§4) and the file check on push; §8: restore and force push keep the replaced epoch 30 days.
- **Command catalog**: `account.signIn` takes a method (provider or passkey); `account.passkey.add` / `account.passkey.remove`; `device.register`; `backup.create` / `backup.restore` server-side; `account.attach` for the offline-first case (§3.4).
- **Screens**: O1 sign-in (providers, passkey), 08g Sync & account (devices, passkeys, linked providers, delete account), 08h Backups (list, restore), the attach choice when an offline library meets an account with data.
- **progress.md**: the server milestone comes before the web app.

## 11. Decisions

| # | Decision | Recommended |
|---|---|---|
| D1 | Auth system | Better Auth (users in our Postgres, passkeys, OAuth providers, Expo, MCP OAuth); WorkOS AuthKit if identity data should live elsewhere |
| D2 | Postgres provider | Neon (managed, branches for staging and tests) |
| D3 | Object storage | Cloudflare R2 (S3 API, no egress fees) |
| D4 | Hosting | Fly.io or Railway, one region next to the database to start |
| D5 | API framework | Hono (small, typed, runs on Node and edge runtimes) |
| D6 | Passkey-only sign-up (no OAuth provider) | Yes, with an email confirmed by a one-time code first, so every account can be recovered |
| D7 | Offline library meeting an account with data | Ask: keep the account's, or merge (rebase this device's changes onto it) |
| D8 | User backups | Daily server-side, keep 30, plus Back up now; restore as a new epoch |
| D9 | Realtime "head moved" channel | Later (server-sent events), after the first release |

## 12. Order of work (the server milestone)

1. `packages/store-postgres` passing the storage contract suite.
2. `apps/server`: the sync API on it, passing the sync tests over HTTP (convergence included).
3. Auth: Better Auth, OAuth providers and passkeys, sessions, devices; the sync API behind it.
4. Files: pre-signed uploads and downloads, the file check on push.
5. Backups: automatic and on demand, restore as a new epoch.
6. Deployment: environments (staging, production), migrations, secrets, CI against a real Postgres.

The web app (milestone after) then talks to this server from day one.
