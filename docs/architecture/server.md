# Server

> **Approved design** (2026-10-11), not built yet. Section 11 records the decisions; section 10 the changes it implies to other docs, made as the milestone builds each part.

The server is the backbone of sync: it holds each user's canonical history, accounts and devices, files, and backups. Today the sync engine only talks to an in-memory stand-in (`createMemorySyncServer`, tests only); nothing reaches a user until a real server exists, so it comes **before the web app**.

It implements what `data.md` and `sync.md` already describe on the server side (one Postgres, one event stream per user, fast-forward pushes, the rules of `sync.md` §9) and adds what they don't: identity, files, backups, hosting.

---

## 1. Principles

- **Don't build identity.** Sign-in, sessions, OAuth flows, passkeys and token handling come from a maintained auth system, not our code.
- **Self-hosted, on Coolify.** Everything runs as containers on our own [Coolify](https://coolify.io) instance: the server, Postgres and object storage, deployed from Docker Compose (§13). No hosted service holds user data.
- **Open source, so anyone can run it.** Keiko is meant to be open source: the same stack must run for anyone, on Coolify or plain Docker Compose, with nothing specific to our instance (domains, keys and providers come from configuration). AI features stay optional and switch off globally (`ai.enabled`), so a Keiko without any AI provider is complete.
- **The server runs Keiko's own code.** Projections, event schemas and validation come from `packages/core` and the bus from `packages/commands`, as on devices: one implementation of the rules.
- **The same contracts as devices.** The Postgres store passes the storage contract suite (`@keiko/data/contract`); the HTTP sync server passes the same sync tests the in-memory one does.
- **Every request is one user's.** The user comes from the session, never from the request body; every query is scoped to that user.

## 2. Pieces

| Piece | What | Choice |
|---|---|---|
| Server | One TypeScript process (Node 24): HTTP API for auth, sync, files, backups | `apps/server`, [Hono](https://hono.dev), in a container built from the repo |
| Auth | Accounts, sign-in, sessions, devices, OAuth for MCP clients | [Better Auth](https://better-auth.com), a library inside the server, users in our Postgres |
| Database | Event streams, projections, auth tables, backups index | Postgres 18, a container |
| Files | Media, documents, uploaded packages, backups | [Garage](https://garagehq.deuxfleurs.fr) (S3-compatible, single node to start), a container |
| Hosting | Containers, domains, TLS, deploys | Our Coolify instance: its proxy serves the server's and the files' domains with TLS |
| Store | `Store` on Postgres | `packages/store-postgres` (alongside the planned `store-dexie` / `store-sqlite`) |

MinIO, the usual self-hosted S3, is out: its open-source edition stopped publishing images in October 2025 and was archived in 2026. Garage is built for small self-hosted deployments and grows to several nodes later.

## 3. Accounts and sign-in

### 3.1 Methods

- **OAuth providers**: Google, GitHub and Discord, and no others. Each says whether the email it reports is verified (GitHub: the account's primary email). A sign-in with an unverified email is refused, with no account made ("verify your email with Google / GitHub / Discord first"), whichever the provider. So every email an account holds is verified. Providers whose "verified" is only an administrator's say-so are left out (Pocket-ID, multi-tenant Microsoft): it can't back linking.
- **Passkey-only accounts**: sign up with a passkey and nothing else: no email, no provider, nothing that identifies the person. The passkey lives in their password manager or their platform's keychain and syncs to their other devices, so each device signs in with the same passkey (as Tailscale's passkey sign-in). Better Auth's passkey-first registration does this: a passkey registers without a session, and the account is made when it's verified. The app first asks the server for a sign-up grant (`POST /account/passkey-signup`): a short-lived token the server signs, carrying the new account's id, passed as the registration's `context`; the server makes the account only once the passkey is verified.
- **Passkeys on any account**: an account made with a provider can add passkeys too, and sign in with them (WebAuthn: the browser's or the phone's passkey UI, autofill included).
- **No passwords.** Nothing to leak, reset or rate-limit.
- **Recovery**: an account with a provider recovers through it. A passkey-only account has nothing else to recover through: at sign-up, Keiko shows a **recovery key** once (the server keeps only its hash) that can register a new passkey; the screen says plainly that without it, a lost passkey is a lost account. The app asks for it right after sign-up (`POST /account/recovery-key`, which replaces any earlier key and needs a fresh sign-in, as adding a passkey does). Recovering (`POST /account/recover`) exchanges the key for a grant to register a new passkey on its account, and the app shows a new key after. A registration with a grant (sign-up or recovery) signs in at once, so Better Auth stores the passkey and the session in one transaction; making the account and using up the key happen in it too, so a failed registration leaves neither an account without a passkey nor a lost key. The key's hash lives on the user (never sent out). More passkeys, or a provider, can be added at any time.
- **Linking**: a sign-in whose email matches an existing account links to it. Our own check decides, not Better Auth's defaults (its `trustedProviders` stays empty): both the incoming email and the account's must be verified. With the rules above they always are when a link is attempted, so a link is never refused and no one holds an address they don't control. A passkey-only account has no email (a placeholder that is never verified and matches no one: `<id>@passkey.invalid`); it links a provider from Settings.
- No email is needed by the server for any of this: it sends none.

### 3.2 Why Better Auth

Self-hosting rules out hosted identity services (Auth0, WorkOS, Clerk). Better Auth is an open-source library that runs inside our server and keeps users in our Postgres, and it handles the hard parts: OAuth and OIDC flows (PKCE, state, account linking), WebAuthn ceremonies for passkeys, sessions and their rotation, a plugin for Expo apps (passkeys there through a community package today), and an OAuth 2.1 authorization server for MCP clients. Account deletion, backups and sync then share one database and one transaction model, with no per-user cost. We deploy its updates ourselves, like any dependency; a self-hosted identity server ([Keycloak](https://www.keycloak.org), [Zitadel](https://zitadel.com)) is the heavier alternative if it's ever outgrown.

### 3.3 Sessions and devices

- **Web**: an HTTP-only, secure, same-site session cookie set by the auth endpoints.
- **Mobile and desktop**: a session token kept in the platform's secure storage (Better Auth's Expo plugin), sent as a bearer token.
- **Devices**: each device registers once signed in (`device.register`, `POST /devices`; its id is the device id events already carry); a device row holds its name, platform, last sync (moved on by each sync request from its session) and session. `device.remove` (`DELETE /devices/:id`) revokes its session; its next request is refused and it signs in again (pending changes stay in its outbox).
- **Adding a passkey** to a signed-in account needs a fresh sign-in, as deleting the account does (a session under 10 minutes old).
- **MCP and other AI clients**: OAuth 2.1 with the server as authorization server (Better Auth's MCP plugin): the user approves a client once, and it gets a scoped, revocable token. Scopes: `read` (queries) and `propose` (commands become proposals the user accepts, as today; `data.md`).

### 3.4 Offline-first accounts

- A device keeps a library per account that signs in on it, and one made without an account. Several accounts can be signed in at once (at most twenty per browser: one more is refused until one signs out), with one library open; switching makes another session active and opens its library.
- "Use without an account" keeps everything on the device, with no server (onboarding O1).
- The first account that signs in attaches the library made without an account:
  - **The account is new or empty**: the library becomes the account's first epoch (an upload, as a force push into an empty stream; the device's events keep their ids and HLCs).
  - **The account has data** (another device synced): the user chooses: keep the account's and drop this device's, or merge (this device's pending commands rebase onto the account's history, as any sync: `sync.md`). A device used offline for long has a long outbox; the rebase handles it in pages.
- Signing in with any other account opens that account's library on the device, made and synced down the first time. Nothing is merged across accounts.
- Signing out keeps that account's library until the user removes it (Settings), so signing back in is a sync, not a download.
- **Which account a request is for**: the browser sends its active session with every request, whichever library is open, and switching works offline, when the active session can't change (setting it is a server call). So the device names the open library's account in each request (`X-Keiko-Account`), and the server refuses a request whose session is another account's (403, `anotherAccount`); the device then makes the library's account the active one (on its own after a switch made offline, which was the user's choice; otherwise it asks), or opens the active account's library. Authentication stays the session; requests that name no account (mobile, MCP) aren't checked.

### 3.5 Deleting an account

`account.delete` (confirmed by a fresh sign-in: a session under 10 minutes old): Better Auth's deletion, whose `beforeDelete` hook first signs every device out (revoking the user's sessions), then removes the user's stream, projections, snapshots, backups, files and devices; then the auth records go, and `afterDelete` clears the server's records again. A request already under way, or an upload URL signed before, can still leave a stray file or row for the deleted user: accepted, as it needs a device busy during its own account's deletion (garbage collection of unreferenced files, later, removes stray files). If the auth deletion failed after the hook, the account would remain, empty, and deleting it again finishes. Files in object storage are deleted by prefix (`users/<id>/`). Copies in the host's own backups go when those age out (§7.3).

## 4. Sync API

HTTP endpoints matching the `SyncServer` interface (`packages/data/src/sync/types.ts`), authenticated, JSON:

| Endpoint | Does |
|---|---|
| `GET /sync/pull?after=<seq>&epoch=<id>` | One page of events after `seq` in `seq` order, and whether more follow (`sync.md` §9). |
| `POST /sync/push` | `{ epoch, basedOn, events, runs }`: fast-forward only. Accepted → the new head; rejected → the current head. |
| `POST /sync/overwrite` | A force push, in parts; the new epoch starts with the last part. |
| `GET /sync/status` | Head, epoch, server time (for the device's clock checks). |

- **A push is one Postgres transaction**: take the user's lock (the per-user advisory lock every `store-postgres` transaction holds, so it serialises across server processes), check `basedOn` and the epoch, validate every event (envelope, ids not stored yet, HLC not more than a day ahead, the referenced files present: §5), append with the next `seq`s, apply the projections (`packages/core`, on `store-postgres`), store the runs, commit, return the head. Two devices pushing at once serialise on the lock; the second is rejected with the new head and rebases.
- **A lost reply** changes nothing: event ids are unique per stream, and the device's next pull brings its own events back (the engine already counts them as pushed).
- **Limits**: request size (a page of events, a batch of runs), pushes per minute per user, total stream size per plan (to decide later). Over a limit, a clear refusal the device shows; nothing is half-stored.
- **Realtime (later)**: a server-sent-events channel that says "head moved" so other open devices sync soon after; until then, the triggers of `sync.md` §2.2.
- **Server-side command re-execution** (`sync.md` §9, optional) stays off at first: the server validates events against its projection; re-running commands needs the services commands use (AI, files) server-side.

## 5. Files

- **Content-addressed, per user**: key `users/<userId>/blobs/<sha256>` in Garage's `keiko` bucket; a file's id is the SHA-256 of its bytes, in lowercase hex, and the server takes nothing else as one. The same file twice is stored once.
- **Upload before use**: the device asks for a signed upload URL (`POST /files`, with the hash and size; at most 200 MB by default, `FILES_MAX_SIZE`), uploads directly to Garage at its public address, then pushes events that reference the hash. The URL signs the size and the SHA-256 (`x-amz-checksum-sha256`), so Garage refuses any other bytes. When the file is stored already, the server says so and there's nothing to upload. A user may store 5 GB by default (`FILES_QUOTA`): an upload that would take them over it is refused (413). The quota counts what `keiko_files` records and the uploads granted since (`keiko_file_grants`): a grant counts at the largest size asked for, until its file is known to be stored (recorded, the grant removed) or, an hour after its URL expired (an upload started just before may still be landing; clocks differ a little), the store says it never landed. The grant records the expiry of the URL it was signed with. One user's checks and grants run in a transaction holding the user's advisory lock, so parallel uploads can't share the same room, whichever server process takes them.
- **Small files in batches**: files of 1 MB or less go through the server, many per request, so an import's hundreds of pictures take a few requests rather than one each. `POST /files/batch` takes up to 100 of them (8 MB together) in one body: a header listing each file's hash and size, then their bytes. The server checks each file against its hash, skips those stored already, grants the room for the others under the user's lock as for a signed upload (refused whole with 413 when it would take the user over the quota), writes them to Garage inside the stack, and records them. `POST /files/fetch` answers the same way with the small files of the hashes asked for that are recorded, up to a batch's size; the device fetches those left out by signed URL, or asks again. Larger files keep signed URLs both ways.
- **The check on push**: a push or force push whose events reference a file the server doesn't have is refused (`invalid`: the device uploads, then pushes again). The events checked are those whose files other devices show: media (`MediaAdded`) and topic material (`MaterialAdded`, `MaterialRestored`). `keiko_files` records the files known to be stored, so most checks are a database read; a file not recorded yet is looked up in Garage, and recorded when found.
- **Download**: signed URLs, short-lived (5 minutes): `POST /files/urls` signs many at once (a device fetching an import's media), and `GET /files/:hash` redirects to one, for image and audio elements loading with the session cookie. Devices cache what they show.
- **Garage's public address** (`S3_PUBLIC_ENDPOINT`) is a path of the app's domain (`/files`) or a domain of its own. Under a path the proxy strips, URLs are signed for the domain alone and the path is added after, since Garage checks a signature against the path it receives. On a domain of its own the browser calls it cross-origin, so its bucket allows the app's origins (`APP_URL`, `TRUSTED_ORIGINS`) for `GET`, `PUT` and `HEAD`; the server sets those CORS rules at start (an S3 `PutBucketCors`, the same every time).
- **Usage**: `GET /files/usage` gives what the user stores, their quota and the largest file, in bytes (Settings' storage bar; the editor refuses a pasted file the server wouldn't take).
- **What's stored**: media (images, audio from imports and the editor), documents (topic material), profile pictures, backups (§7). A profile picture is a file like the others, set as the account's picture by `account.profile.update`: its address is `/pictures/<userId>/<hash>`, which anyone may load (the account switcher shows other accounts' pictures, and an image element sends no session) and which redirects to a signed download only for the file that is the account's picture. Not an import's package: it stays on the device that runs the import (an interrupted import resumes there), and no other device needs it.
- **Garbage collection (later)**: files no event references, after a grace period; the account's picture is kept, though no event references it.

## 6. Storage on Postgres

- `keiko_streams (user_id, epoch, head)`: one row per user, the stream's current epoch and head.
- `keiko_events (user_id, position, id, hlc, seq, event jsonb)`: the current epoch's events, each whole as JSON (its data as written, `data.md` §5; jsonb keeps values, not key order, which no code relies on); unique (user_id, id); indexed by (user_id, seq) for pulls.
- `keiko_runs (user_id, run_id, run jsonb)`: the command runs pushed with events.
- `keiko_upload_parts`: a force push's parts, held aside until the last one.
- `keiko_archived_events (user_id, epoch, seq, event)`: a replaced epoch's events (force push, restore), kept while a backup points into the epoch (§7).
- `keiko_backups (user_id, id, kind, epoch, head, created_at)`: library backups, each a point in a stream's history (§7.1).
- Projection tables from `packages/core`'s table definitions: each row whole as JSON, plus the columns its indexes read (string sort keys in JavaScript's order, which no collation gives), `user_id` first in every key and index. `store-postgres` implements `Store`; its build-aside rebuild (`data.md` §7) writes a table's next generation and switches the generation in one transaction.
- **A force push replaces in place**: one transaction moves the current epoch's events to the archive, clears the projection and the runs, and projects the new history; readers see the old epoch until it commits.
- Auth tables (Better Auth's schema), `devices`, `backups`.
- **Isolation**: every request's user comes from its session, and the server reaches the database through a `store-postgres` store bound to that user: every query it builds includes `user_id`, so no request reads or writes another user's rows. Jobs across users (backups, expiry, file clean-up) take each user's store in turn. One database role; no row-level security (its roles and policies cost more than they guard against parameterised queries).
- **Snapshots** (`data.md` §3) come with scale: a server rebuild then starts from the latest one.

## 7. Backups

Three different things:

### 7.1 Library backups (user-facing)

- **A backup is a pointer**: an epoch and a head (`keiko_backups`). History within an epoch is append-only, and a replaced epoch's events are archived (`keiko_archived_events`, §6), so the point is all a restore needs; files are content-addressed and stay. **One backup per point**: Back up now where a backup already points returns that one. A compacted copy of the events in object storage can come when histories grow long; Postgres keeps every backup restorable until then.
- **Manual only** (`backup.create`, Back up now, Settings 08h). No automatic backups: a server round pruning while a restore read a backup is a race not worth having.
- **Restore** (`backup.restore`): starts a **new epoch** whose history is the backup's events (`sync.md` §8), as a force push the server makes itself. The backup and its events are read in one snapshot, and a history that isn't whole (`head` events) is refused rather than half-restored. Devices see the epoch change and offer their pending changes as a review list. The history replaced becomes a `replaced` backup saying what replaced it (a restore of the backup of a given time), unless a backup already points at that place. Restoring the backup the history is at changes nothing: no new epoch, no backup. The history is at a backup's place when it's at its epoch and head, or when its epoch restored that backup and nothing came since (the stream records the place its epoch was restored from); Back up now and the backup a restore or force push keeps go by the same rule.
- **Force push** keeps the replaced epoch the same way, as a `replaced` backup naming the device that pushed (`sync.md` §5.1).
- **No limit, deleted only by the user** (`backup.delete`): a backup is a pointer, so keeping many costs nothing but the archived events they hold; nothing is ever deleted on its own. Deleting a backup deletes the archived events of its epoch when no other backup points into it.
- Endpoints: `GET /backups`, `POST /backups`, `DELETE /backups/:id`, `POST /backups/:id/restore`.

### 7.2 Device backups

- The backup a device takes of its pending changes before "Discard local changes" (built, in the device's store).
- Export to a file (`.apkg` later; a Keiko archive) for a copy the user holds.

### 7.3 Disaster recovery (out of scope)

The machine is backed up daily by its host, containers and volumes included. Recovering from that is an operator's task outside this design: the server has no mechanism of its own for it. Account deletion is final once those backups age out (stated in the privacy policy).

## 8. Security

- **One database role**, the owner, used by the server (the owner's decision: a second role costs more setup than it's worth here). The guards are the per-user store (§6) and parameterised queries only, never SQL built from input.
- TLS everywhere; secure cookies; CSRF protection on cookie-authenticated endpoints (same-site plus an origin check).
- **The app's origin is configuration** (`APP_URL`, more with `TRUSTED_ORIGINS`), apart from the API's own URL (`PUBLIC_URL`): it's what the browser runs, so it's the passkeys' relying party (its domain), Better Auth's trusted origins and the CSRF origin check.
- **No CORS on the API**: the app reaches it on its own origin (`/api`, a path the proxy strips; Vite's proxy in development), and native apps aren't browsers. The API sends no CORS headers, so browsers keep other sites from reading it or sending it custom headers.
- Rate limits, counted in memory (one server process): Better Auth's on `/auth`; sign-up and recovery grants per client address (10 a minute); sync requests per user (1200 a minute: a first sync pulls page after page). The client's address is the `X-Real-Ip` header the proxy in front sets (Coolify's Traefik), overwriting any a client sent.
- Secrets (database, object storage, OAuth client secrets) in the host's secret store; nothing in the repo.
- Event validation (`sync.md` §9) means one bad client can't corrupt a stream or stop other devices reading it.
- Logs carry user and device ids and request ids, never event content.

## 9. Testing

- `store-postgres` passes the storage contract suite against a real Postgres (the local `docker-compose.yml`'s, and a Postgres container in CI).
- The HTTP sync server passes the sync tests that run against the in-memory server today, the convergence property included: devices talk to it over HTTP with a test session. The in-memory server stays for fast unit tests.
- Auth flows are the auth system's; we test our parts through it: a session maps to its user, a removed device is refused, one user can never read another's stream.

## 10. Changes this implies

- **CLAUDE.md**: `apps/server`, `packages/store-postgres` and `deploy/` in the repository layout.
- **data.md** §3: the Postgres layout (§6), files per user (§5), stores bound to one user; §6: account deletion as in §3.5.
- **sync.md**: the HTTP endpoints (§4) and the file check on push; §8: restore and force push keep the replaced epoch as a backup (one per point, no limit, deleted only by the user).
- **Command catalog**: `account.signIn` takes a method (provider or passkey); `account.signUp` with a passkey alone; `account.passkey.add` / `account.passkey.remove`; `account.recovery.use` (recovery key → a new passkey); `account.provider.link`; `device.register`; `backup.create` / `backup.restore` server-side; `account.attach` for the offline-first case (§3.4).
- **Screens**: O1 sign-in (providers, passkey), 08g Sync & account (devices, passkeys, linked providers, delete account), 08h Backups (list, restore), the attach choice when an offline library meets an account with data.
- **progress.md**: the server milestone comes before the web app.

## 11. Decisions

| # | Decision | Chosen |
|---|---|---|
| D1 | Hosting | Self-hosted on Coolify, from `docker-compose.coolify.yml` |
| D2 | Auth system | Better Auth, inside the server (hosted identity services are ruled out by self-hosting) |
| D3 | Object storage | Garage, single node to start |
| D4 | Disaster recovery | Out of scope: the host's daily backup (§7.3) |
| D5 | API framework | Hono |
| D6 | Passkey-only accounts | Yes, with no email at all: passkey-first registration, a recovery key shown once at sign-up |
| D7 | Offline library meeting an account with data | Ask: keep the account's, or merge (rebase this device's changes onto it) |
| D8 | User backups | Back up now only, one per point, no limit, deleted only by the user (revised: no daily backups, no automatic deletion, no cap of 30); restore as a new epoch, nothing when already there |
| D9 | Realtime "head moved" channel | Later (server-sent events), after the first release |
| D10 | Environments | Production only for now; preview deployments (per pull request) to work out later |
| D11 | License | AGPL-3.0-or-later: a hosted modification of Keiko stays open, as Anki's |

All taken with the owner on 2026-10-11.

## 12. Order of work (the server milestone)

1. `packages/store-postgres` passing the storage contract suite.
2. `apps/server`: the sync API on it, passing the sync tests over HTTP (convergence included).
3. Auth: Better Auth, OAuth providers and passkeys, sessions, devices; the sync API behind it.
4. Files: pre-signed uploads and downloads, the file check on push.
5. Backups: automatic and on demand, restore as a new epoch.
6. Deployment: the server's image, `docker-compose.coolify.yml` on Coolify (production), migrations on start, secrets, CI against a real Postgres; self-hosting instructions for anyone running Keiko.

The web app (milestone after) then talks to this server from day one.

## 13. Deployment on Coolify

Two independent Compose files describe the same stack, kept in step:

- **`docker-compose.yml`** runs it locally as is (`docker compose up`): Postgres and Garage with development values, ports on `127.0.0.1`; the server joins with `--profile server` once `apps/server` exists. It's also what anyone self-hosting starts from.
- **`docker-compose.coolify.yml`** is the one Coolify deploys: Coolify's domains and generated secrets, nothing published on the host.

| Service | Image | Exposed (Coolify) | Data |
|---|---|---|---|
| `web` | Built from `apps/web/Dockerfile`: the app's static files served by Caddy | The app's domain (`APP_URL`) | None |
| `server` | Built from `apps/server/Dockerfile`: the workspace installed as is, `apps/server`'s TypeScript run by Node (type stripping), as in tests | `/api` on the app's domain, stripped (Coolify's proxy, TLS) | None: stateless |
| `postgres` | `postgres:18` | Internal only | `postgres-data` volume |
| `garage` | `dxflrs/garage:v2.4.1` | `/files` on the app's domain, stripped, for pre-signed URLs (S3 API, path-style) | `garage-meta`, `garage-data` volumes |

- **Secrets** come from Coolify: generated ones (`SERVICE_PASSWORD_*`) for the database and the auth secret, set ones for the OAuth clients and Garage's keys; none in the repo.
- **Domains**: Coolify assigns them through `SERVICE_FQDN_*` (the app, and the API and files under it); the server reads its public URL from them for OAuth callbacks. The app's origin (`APP_URL`) is set too: passkeys belong to its domain.
- **Migrations** (Postgres schema, projection tables, Better Auth's tables) run when the server starts, before it accepts requests; a failed migration stops the deploy.
- **Health**: the server's `/health` checks the database and Garage; Coolify restarts what fails. A stop (redeploy) lets requests under way finish.
- **Scaling later**: the server is stateless (more replicas behind the proxy; the push lock is in Postgres); Garage grows to several nodes; Postgres moves to a replicated setup when needed.

