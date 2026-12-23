# Server

The server is the backbone of sync: it holds each user's library (the newest version of each synced row), accounts and devices, and files.

It implements what `data.md` and `sync.md` describe on the server side (the user's rows in a SQLite file of their own, the rules of [Server rules](sync.md#5-server-rules)) and adds what they don't: identity, files, backups, hosting.

---

## 1. Principles

- **Don't build identity.** Sign-in, sessions, OAuth flows, passkeys and token handling come from a maintained auth system, not our code.
- **Self-hosted.** Everything runs on our own server: the server, Postgres and object storage ([Deployment](#11-deployment)). No hosted service holds user data.
- **Open source, so anyone can run it.** Keiko is meant to be open source: the same stack must run for anyone, with Docker or on NixOS, with nothing specific to our instance (domains, keys and providers come from configuration). AI features stay optional and switch off globally (`ai.enabled`), so a Keiko without any AI provider is complete.
- **The server runs Keiko's own code.** Row shapes and the HLC come from `packages/core`, the sync rules from `packages/data`, as on devices: one implementation of the rules. The sync server keeps rows; it computes nothing from them. The MCP endpoint ([Sessions and devices](#33-sessions-and-devices)) is apart: a device of each user's, held by the server.
- **The same tests as devices.** The HTTP sync server passes the same sync tests devices run against the service directly.
- **Every request is one user's.** The user comes from the session, never from the request body; every query is scoped to that user.

## 2. Pieces

| Piece | What | Choice |
|---|---|---|
| Server | One TypeScript process (Node 24): HTTP API for auth, sync, files | `apps/server`, [Hono](https://hono.dev), in a container built from the repo |
| Auth | Accounts, sign-in, sessions, devices, OAuth for MCP clients | [Better Auth](https://better-auth.com), a library inside the server, users in our Postgres |
| Libraries | Each user's rows and generation | A SQLite file per user on the server's volume (`DATA_DIR/libraries/<id>.sqlite`, [The server on SQLite](storage.md#3-the-server-on-sqlite)) |
| Database | Auth tables, devices: what spans users | Postgres 18, a container |
| Files | Media, documents, profile pictures | [Garage](https://garagehq.deuxfleurs.fr) (S3-compatible, single node to start), a container |
| Hosting | Domains, TLS, deploys | Docker Compose with the published images, or the NixOS module; keiko.sn.ls runs on NixOS |
| Store | The users' files | `packages/store-sqlite` (`/node`: the users' rows) |
| MCP | The endpoint MCP clients call, and a library per user they read and propose in | `apps/mcp` (the official MCP SDK), mounted by the server at `/mcp` |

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
- **Android app**: a session cookie of its own, as on the web. The app opens `GET /app/sign-in` in the phone's browser, a page that updates the web app this browser keeps, then goes to its `/app-sign-in`. Signing in there is apart from the sessions the browser holds: requests carrying the app's challenge (`x-keiko-app-sign-in`), and a provider's return to them, never see those, and the session they make has its own cookies for 10 minutes. `POST /app/code` ends it for a code, which the app redeems once, within a minute and with the challenge's verifier, for its session (`POST /auth/app/redeem`).
- **Devices**: each device registers once signed in (`device.register`, `POST /devices`; its id is the device id in its HLCs); a device row holds its name, platform, last sync (moved on by each sync request from its session) and session. `device.remove` (`DELETE /devices/:id`) revokes its session; its next request is refused and it signs in again (its pending changes stay, and push then).
- **Adding a passkey** to a signed-in account needs a fresh sign-in, as deleting the account does (a session under 10 minutes old).
- **MCP clients** (Claude and other apps that speak MCP): a remote MCP server at `<PUBLIC_URL>/mcp` (Streamable HTTP, stateless), so any client can use it, on the web, desktop or a phone.
  - **Sign-in**: OAuth 2.1 with the server as authorization server (Better Auth's MCP plugin, with the JWT plugin and Client ID Metadata Documents; clients may also register themselves). The client sends the user to the app's connect page (`/connect`, screen 17), which signs them in if needed and asks them to allow it. Scopes: `read` (queries) and `propose` (commands become proposals the user accepts), always both, in one approval (owner's choice). Access tokens are JWTs for the MCP endpoint, an hour each, refreshed by the client.
  - **Disconnecting** (Settings › Connected apps, `connection.remove`): the consent and the client's tokens go. Each request checks the consent is still there, so a disconnected client is refused at once, its token valid or not.
  - **Discovery**: the 401 points to the resource's metadata (RFC 9728), which names Better Auth as its server (RFC 8414). Clients look for both at the domain's root (`/.well-known/oauth-protected-resource/api/mcp`, `/.well-known/oauth-authorization-server/api/auth`): the web app's container forwards `/.well-known/oauth-*` to the server, which answers them.
  - **The library it works on**: a device of the user's, held by the server (`DATA_DIR/mcp/<userId>.sqlite`): the same store, bus and derived tables as every device, synced with the user's library in process, through the sync service, before every tool call, and after a proposal so it reaches the user's devices at once. It's never the only copy of anything: a file of an older layout, or a library replaced by Upload, is made again from the server. Its device id is its own, kept in it, and it records its account as a device does once signed in (`account.signIn`: the name, email and picture the server holds), so `account.get` says whose library it is. Its time zone is the user's setting for connected apps (`connectedApps.timeZone`, synced; UTC while unset): the server has none of its own.
  - **What the client is told** (the server's instructions): whose account it's connected to (name and email), that the tools are the only way to the user's Keiko and nothing is to be looked for elsewhere (files, databases, containers: a client run beside the source, with a shell, went looking there when asked which account it was connected to), how proposals work, and the card rules.
  - **Tools**: the registry's queries and `propose` commands (`mcpTools`, beside the AI's), described by their titles and schemas, with the AI's views of query results, up to 100,000 characters a result (the in-app assistant reads 20,000: it runs on the user's API key, each result sent again with every later request). Changes become proposals (`data.md`), as the AI's; the client groups them (each proposing tool takes the pending proposal to add to) and its proposals carry its name. Chats stay the in-app assistant's; a document's text isn't read on the server (no PDF reader there).
  - **Cost**: a user's first call downloads their library into it (seconds for a large one, the process busy meanwhile); the most recently used libraries stay open (8). Few users (the server's scale), so this is accepted.

### 3.4 Offline-first accounts

- A device keeps a library per account that signs in on it, and libraries without an account: made by the user ("Use offline", on the first screen or with Add an account) or kept after their account was deleted. Several accounts can be signed in at once (at most twenty per browser: one more is refused until one signs out), with one library open; switching makes another session active and opens its library.
- "Use without an account" keeps everything on the device, with no server (onboarding O1).
- An account that signs in on a library without an account attaches it (when the account has no library on the device yet):
  - **The account is new or empty**: the library's rows push as any changes do, keeping their ids and HLCs.
  - **The account has data** (another device synced): the user chooses: keep the account's and drop this device's (a download, the device's library kept as an earlier version), or merge: an ordinary sync, the newest version of each row winning ([A library made without an account](sync.md#41-a-library-made-without-an-account)).
- Signing in with any other account opens that account's library on the device, made and synced down the first time. Nothing is merged across accounts.
- Signing out keeps that account's library until the user removes it (Settings), so signing back in is a sync, not a download.
- **Which account a request is for**: the browser sends its active session with every request, whichever library is open, and switching works offline, when the active session can't change (setting it is a server call). So the device names the open library's account in each request (`X-Keiko-Account`), and the server refuses a request whose session is another account's (403, `anotherAccount`); the device then makes the library's account the active one (on its own after a switch made offline, which was the user's choice; otherwise it asks), or opens the active account's library. Authentication stays the session; requests that name no account (MCP) aren't checked.

### 3.5 Deleting an account

`account.delete` (confirmed by a fresh sign-in: a session under 10 minutes old): Better Auth's deletion, whose `beforeDelete` hook first signs every device out (revoking the user's sessions), then removes the user's library file (their rows and backups) and its snapshot copy ([Deployment](#11-deployment)), files and devices (a request under way can't make the file again: the process refuses a user's file while it's deleted, and after that while the account is gone); then the auth records go, and `afterDelete` clears the server's records and the file again (one a request made between the hook and the auth records going). A request already under way, or an upload URL signed before, can still leave a stray file or row for the deleted user: accepted, as it needs a device busy during its own account's deletion (garbage collection of unreferenced files, later, removes stray files). If the auth deletion failed after the hook, the account would remain, empty, and deleting it again finishes. Files in object storage are deleted by prefix (`users/<id>/`). Copies in the host's own backups go when those age out ([Disaster recovery (out of scope)](#72-disaster-recovery-out-of-scope)).

On the device that deletes it, the user chooses: keep the library there, without an account (`library.detach`: every row is pushed wherever it syncs next), or remove it from the browser.

An admin deletes an account the same way ([Administration](#36-administration)): the hook's steps, the auth records, then the clean-up, with no fresh sign-in of the account's owner. There's no suspended or soft-deleted state: a deleted account is gone.

### 3.6 Administration

A server has one admin: the first account made on it (claimed in the same transaction as the account, so two first sign-ups can't both be). A server that already had accounts when this came takes its oldest. The admin is a setting of the server's (`firstAdmin`), not a field of Better Auth's user, and there's no other: the admin's account can't be deleted, from the admin pages or from Settings, which doesn't offer it. The app shows Admin in the sidebar to an admin only, and every `/admin/*` route refuses anyone else (`notAdmin`).

- **Sign-ups**: anyone may create an account (`open`, the default, as self-hosted services usually are), only with an invite link (`invite`), or no one (`closed`). Existing accounts sign in, and link providers or passkeys, whatever the mode. The admin sets it in the app (`admin.registration.mode.set`), unless the server's `REGISTRATION` sets it, which wins and locks it. Until the server has an admin, sign-ups are open whatever the mode, so a new server can make its admin, as self-hosted apps usually do. The gate is the server's: a provider sign-in that would make an account is refused in Better Auth's user validation (`registration_closed`, `invite_invalid`, sent back to the app's page as `?error=`); a passkey sign-up is refused when it asks for its grant, and admitted again when the passkey is verified. Neither makes an account when refused.
- **Invite links**: `/join/<code>`, each for one account, with a label and an expiry (or none). The app keeps the code from the link and sends it with the sign-up: the provider's `additionalData`, or the passkey grant, which carries it to verification. An account made uses the link, counted atomically, so a link makes one account. Links are kept after they're used or expire, until an admin deletes them, one at a time or all such links at once.
- **Sign-up methods**: which methods may make an account (any of Google, GitHub, Discord and a passkey; existing accounts sign in with every method they have). They're checked with the mode, before an invite is used.
- **Storage limits**: a limit for every account (10 GB on a new server; a server that had accounts when this came starts with none), and one of an account's own (a size, or unlimited). An account's storage is its library file and its files, each file at full size, even one other accounts hold too; the connected apps' copies never count. A file counts while the account's library uses it, as `library.deleted.purge` decides: a live note or note type names it, or a material holds it (and the account's picture). Both are kept as they change: the server records each file an account uploads with its size (`keiko_files`), and after a push that writes cards, notes, note types, media or materials, which files the library uses (`keiko_files_used`); an account's total is summed when it's read. Sync is never refused for storage: a file upload that wouldn't fit is (`storageFull`). The device keeps the files it couldn't send and sends them at a later sync, once there's room; meanwhile it says storage is full, and its other devices show those media missing.
- **What admins see**: accounts, devices, and accounts that synced today; storage, split into libraries (each user's SQLite file), files (Garage) and the connected apps' copies of libraries (a cache the MCP endpoint rebuilds, never counted against an account); the disk the data directory is on; accounts made each week; the largest accounts; and each account's devices, sign-in methods and library counts. Library sizes are read from the files; files are summed from the server's record of them ([Files](#5-files)).
- **What admins do**: sign an account out everywhere (its devices sign in again and keep their changes), delete an account (not their own). No content of a library is shown, only counts.

## 4. Sync API

HTTP endpoints matching the `SyncServer` interface (`packages/data/src/sync/types.ts`), authenticated, JSON:

| Endpoint | Does |
|---|---|
| `GET /sync/pull?after=<seq>&generation=<id>` | The rows stored after `seq`, in `seq` order, about 4 MB, whether more follow, the head and the generation; from 0, saying so, when the generation isn't the server's ([Server rules](sync.md#5-server-rules)). |
| `POST /sync/push` | `{ generation, after, rows }`: each row kept if it's newer than the server's version, with the next `seq`. Refused whole when a row is invalid, or when the generation isn't the server's (`replaced`). |
| `POST /sync/upload` | Upload, in parts; the last one replaces the library as a new generation. |
| `GET /sync/status` | Head, generation, server time (for the device's clock checks). |

- **A push is one SQLite transaction on the user's file**: it waits its turn behind the user's other writes (one server process: [Storage: a file per user](#6-storage-a-file-per-user)), checks the generation and every row (its table's shape, its id, an HLC not more than a day ahead), keeps the newer ones, commits, and returns the head. Two devices pushing at once take turns, and both are kept. A pull reads the file on a connection of its own (WAL), in a snapshot, never waiting on a push.
- **A lost reply** changes nothing: the rows push again, and the server keeps only versions newer than its own.
- **Limits**: request size (devices send about 8 MB at most, the server takes 32 MB), sync requests per minute per user. Over a limit, a clear refusal the device shows; nothing is half-stored.
- **Live sync**: `GET /sync/events` tells a user's open devices when their library changed ([Live channel](#41-live-channel)).
- **Its version**: every reply carries the server's Keiko version in `Keiko-Version` and the range of app versions it accepts in `Keiko-Compatible-App` (both also from `GET /version`, public). The app syncs when the server's version is in the app's range and its own is in the server's, and offers to reload when the server is newer ([Limits & edge cases](sync.md#7-limits--edge-cases)).

### 4.1 Live channel

`GET /sync/events`: server-sent events, an HTTP response that stays open (`text/event-stream`), for live sync ([Live sync](sync.md#22-live-sync)). Not a WebSocket: the server only ever tells, and an open response goes through proxies and HTTP/2 like any other request.

- **Same sign-in as the other sync routes**, counting once against the rate limit, whatever time it stays open.
- **What it sends.** `data: { "head": n }` after a push that stored rows (`ok`, the head moved) and after the last part of an upload (the library replaced); `: ping` every 25 s so proxies keep it open; `: open` at once, so a proxy passes the response on.
- **Never back to the session that pushed.** Each stream is tagged with its session; a push from that session isn't sent to it, its device knowing already. MCP clients' pushes (their library syncs in process, [Sessions and devices](#33-sessions-and-devices)) come from no session: every device hears of them.
- **In memory.** The server is one process with a file per user ([Storage: a file per user](#6-storage-a-file-per-user)), so every write passes through it: a channel per user, in memory, told by the sync rules once a write is stored. Nothing is kept for a device that isn't listening; it catches up by syncing when it reconnects.
- **Ending.** A stream ends when the device closes it, and its subscription goes. A stopping server ends every stream first (they would otherwise hold the stop), and devices reconnect to the next one. The answer carries `Connection: close`, so its connection isn't kept for other requests, and `X-Accel-Buffering: no`, so no proxy buffers it; no compression runs on the API.

### 4.2 Reminders

The daily and streak reminders (`general.dailyReminder`, `general.streakReminder`: device settings, a switch and a time each) come from the server in a browser, and from the phone itself in the Android app. The web can't schedule a notification on the device: a browser that's offline at the time gets nothing, and there a library without an account has none. The app needs neither a connection nor an account. Settings says which applies. Someone who uses both is reminded by each: they are two devices.

**In a browser**

- **What a device hands over.** `device.reminders.set` (`PUT /devices/:id/reminders`, a device of the signed-in account): its push subscription, both times (null when off), its time zone and its interface language, or no subscription when it takes none. The device sends it again at each start, sync and change of the settings, one at a time, each reading the settings afresh, so a laptop that travels is reminded at local time. The switch is the user's wish: the AI, MCP, the palette and undo can turn it on; the device subscribes when it can push (permission granted) and otherwise shows "Allow notifications", and nothing is sent until then. A subscription made with keys the server no longer has is made again.
- **What the server keeps.** A row per device (`keiko_reminders`, Postgres, beside `keiko_devices`), removed with the device (`device.remove`), with the account, when the device's session is gone (signed out or expired) or when the push service no longer takes the subscription (403, 404, 410).
- **When it sends.** Every minute the server looks for reminders whose time has come on the device's wall clock (its zone, so the days clocks change keep the time). Each is sent at most once a local day, and only within the hour after its time: a server down at 9:00 sends it on its way back up, not hours late.
- **What it says.** From the user's library on the server (the MCP library, [Sessions and devices](#33-sessions-and-devices)), synced first, read in the device's zone (queries take a zone: `QueryOptions.timeZone`): the daily reminder the number of reviews today's limits hold (`review.queue.get`), and nothing when there are none; the streak reminder only when no review was done that study day. A review on a device that hasn't synced yet doesn't count: a device that receives a push is online, and was probably online for the review too. Texts in the device's language (`packages/i18n`).
- **On the device.** The service worker (`reminders-sw.js`, imported by the generated one) shows it, one per account and kind, a newer one replacing the one still showing; a tap opens `/?reminder=<account>`, which switches to that account's library if another is open and starts a review.
- **Keys.** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` ([Deployment](#11-deployment)); without them reminders are off (`device.pushKey.get` answers null) and Settings says so. On iPhone and iPad, push only reaches the web app added to the Home Screen (iOS 16.4+).

**In the Android app**

- **What is scheduled.** The open library's next 14 study days, as local times without a zone, worked out again after a change to what they were read from (a review, a sync, the settings), a new language, time zone or study day, and at each start. The daily reminder says what `review.queue.get` answers for that day, and there is none on a day with nothing due; the streak reminder is left out once the study day has a review. A time before `general.dayStart` belongs to the study day that began the evening before. Nothing is counted during a review: its first grade withdraws today's reminders, one on screen included, and the count waits until the review is left or the app is. Someone who doesn't open the app for two weeks stops being reminded.
- **What the phone keeps.** Each library's list, by server, and an alarm for each reminder of the chosen server. A reminder leaves the list as it's shown. The alarms are set again after a restart, an update of the app and a change of clock or time zone; one that is overdue by up to two hours is shown then, an older one dropped. A time that the clocks skip is moved to the moment they change, and one that comes twice counts once.
- **Punctuality.** Exact alarms when the user allows them ("Alarms & reminders"), otherwise Android may deliver one up to an hour late, and Settings says so. An inexact alarm backs up the next reminder, since Android removes exact ones when the permission is withdrawn.
- **When it ends.** Signing out and removing the library withdraw its reminders before anything else; choosing another server silences the previous one's until it's chosen again.
- **On a tap.** `/?library=<id>` switches to that library if another is open and shows its review, the one in progress or a new one. While a dialog or an editor that could lose something is open, or a change is running, the tap leaves everything as it is and a message offers the review. The app registers itself as a device of the account and never sends `device.reminders.set`.

## 5. Files

- **Content-addressed, per user**: key `users/<userId>/blobs/<sha256>` in Garage's `keiko` bucket; a file's id is the SHA-256 of its bytes, in lowercase hex, and the server takes nothing else as one. The same file twice is stored once.
- **Upload before use**: the device asks for a signed upload URL (`POST /files`, with the hash and size; at most 200 MB by default, `FILES_MAX_SIZE`: a request limit, not an account total), uploads directly to Garage at its public address, then pushes rows that reference the hash. The URL signs the size and the SHA-256 (`x-amz-checksum-sha256`), so Garage refuses any other bytes and a file's name stays its hash. When the file is stored already (Garage answers it's there), the server says so and there's nothing to upload. Garage deduplicates, and the rows hold the references, as Anki's media folder. The server records each file an account uploads, with its size, for admins and storage limits ([Administration](#36-administration)); a file that wouldn't fit in the account's limit is refused. A better way to moderate what people upload comes later.
- **Small files in batches**: files of 1 MB or less go through the server, many per request, so an import's hundreds of pictures take a few requests rather than one each. `POST /files/batch` takes up to 100 of them (8 MB together) in one body: a header listing each file's hash and size, then their bytes. The server checks each file against its hash and writes them to Garage inside the stack (one stored already is written again, the same bytes). `POST /files/fetch` takes the files the device wants with their sizes, as its `media` rows record them, and answers with the small ones Garage holds, up to a batch's size; the device fetches those left out by signed URL, or asks again. Larger files (and documents, whose size the device doesn't record) keep signed URLs both ways.
- **No check on push**: a push doesn't check that the files its rows name are uploaded. A device uploads them before it pushes ([The sync cycle](sync.md#2-the-sync-cycle)); one that fetches a file not there yet shows it missing until it arrives, as Anki does.
- **Download**: signed URLs, short-lived (5 minutes), signed without asking Garage whether each file is there (one that isn't answers 404): `POST /files/urls` signs many at once (a device fetching an import's media), and `GET /files/:hash` redirects to one, for image and audio elements loading with the session cookie. Devices cache what they show.
- **Garage's public address** (`S3_PUBLIC_ENDPOINT`) is a path of the app's domain (`/files`) or a domain of its own. Under a path the proxy strips, URLs are signed for the domain alone and the path is added after, since Garage checks a signature against the path it receives. On a domain of its own the browser calls it cross-origin, so its bucket allows the app's origins (`APP_URL`, `TRUSTED_ORIGINS`) for `GET`, `PUT` and `HEAD`; the server sets those CORS rules at start (an S3 `PutBucketCors`, the same every time).
- **What's stored**: media (images, audio from imports and the editor), documents (topic material), profile pictures. A profile picture is a file like the others, set as the account's picture by `account.profile.update`: its address is `/pictures/<userId>/<hash>`, which anyone may load (the account switcher shows other accounts' pictures, and an image element sends no session) and which redirects to a signed download only for the file that is the account's picture. Not an import's package: it stays on the device that runs the import (an interrupted import resumes there), and no other device needs it.
- **Garbage collection**: once a day (at start, then every 24 hours), account by account, the server deletes the stored files that nothing refers to: not the library's rows (its `media` and `materials`), an unfinished upload's parts, or the account's picture, though no row names it. Only files stored more than a day before go: a device uploads a file before it pushes the rows that use it. One deleted that was still wanted comes back with the next push that needs it. It also checks the record of each account's files against what Garage holds: a file stored before the record existed is added, and one recorded but never uploaded (more than a day before) or deleted is removed. An account that fails is logged and skipped. This is what frees the space after a deletion for good (`deck.purge`, `library.deleted.purge`).

## 6. Storage: a file per user

What is one user's is in their SQLite file (`DATA_DIR/libraries/<userId>.sqlite`, [The server on SQLite](storage.md#3-the-server-on-sqlite)); what spans users stays in Postgres (Better Auth's tables, `keiko_devices`).

- **The user's file** holds `library` (the generation and the head), `rows` (table, id, HLC, the row as JSON or null for a removal, and the `seq` it was stored with), and `upload_parts` (an upload's parts, held aside until the last one). AI chats aren't here: they stay on the device ([Chats](ai.md#7-chats)).
- **One server process** serves the files: a user's writes (pushes, uploads) take turns in a queue, each one SQLite transaction; reads open the file again, read-only, in a snapshot. The most recently used files stay open (64 by default); opening one takes about a millisecond.
- **Isolation** comes from the file: a request's user comes from its session, and only that user's file is opened for it. Jobs across users (snapshots, file clean-up) go through the files one by one.
- **MCP libraries** ([Sessions and devices](#33-sessions-and-devices)) are files of their own beside the users' (`DATA_DIR/mcp/`), copies a user's devices never see: deleting the account deletes them, and nothing backs them up (they're made again from the server).
- **Scaling**: one host serves every user. More than one machine later means routing each user to the machine holding their file ([The server on SQLite](storage.md#3-the-server-on-sqlite)).

## 7. Backups

The server keeps no copies of a user's library beyond the library itself. Two other things protect it:

### 7.1 Earlier versions on each device

- Before a library is replaced on a device (a Download, a new library coming down after another device's upload, a library file, a restore), the device keeps a copy of its database (`VACUUM INTO`, the last three), with when it was kept and what replaced it; none when the library holds nothing (a new library opened from a file), which would restore to nothing. Settings → Import & export lists them as **Earlier versions on this device**.
- Restoring one (`library.version.restore`, typed confirmation) replaces the library as a library file does: on an account, the server's too, as a new generation every device follows ([Upload and Download](sync.md#4-upload-and-download)); the library replaced is kept first, as an earlier version in turn.
- So a wrong Upload from one device leaves the library as it was on the others, which can restore it. Exports (an Anki package, a library file) are the copies a user keeps themselves.

### 7.2 Disaster recovery (out of scope)

The machine is backed up daily by its host, containers and volumes included. Recovering from that is an operator's task outside this design: the server has no mechanism of its own for it. Account deletion is final once those backups age out (stated in the privacy policy).

## 8. Security

- **One database role**, the owner, used by the server (the owner's decision: a second role costs more setup than it's worth here). The guards are the per-user store ([Storage: a file per user](#6-storage-a-file-per-user)) and parameterised queries only, never SQL built from input.
- TLS everywhere; secure cookies; CSRF protection on cookie-authenticated endpoints (same-site plus an origin check).
- **The app's origin is configuration** (`APP_URL`, more with `TRUSTED_ORIGINS`), apart from the API's own URL (`PUBLIC_URL`): it's what the browser runs, so it's the passkeys' relying party (its domain), Better Auth's trusted origins and the CSRF origin check.
- **No CORS on the API**: the app reaches it on its own origin (`/api`, a path the proxy strips; Vite's proxy in development), and so does the Android app, whose WebView is at the server's address. The API sends no CORS headers, so browsers keep other sites from reading it or sending it custom headers.
- Rate limits, counted in memory (one server process): Better Auth's on `/auth`; sign-up and recovery grants per client address (10 a minute); sync requests per user (1200 a minute: a first sync pulls page after page). The client's address is the `X-Real-Ip` header the proxy in front sets (Caddy in the web image, or nginx), overwriting any a client sent.
- Secrets (database, object storage, OAuth client secrets) in the host's secret store; nothing in the repo.
- Row checks ([Server rules](sync.md#5-server-rules)) mean one bad client can't store a row other devices can't read.
- Logs carry user and device ids and request ids, never row content.

## 9. Testing

- The sync suites run on users' files directly (`pnpm test`, in memory) and through the HTTP server (`pnpm test:server`, which needs Postgres and Garage for accounts, devices and files), the convergence property included: devices talk to it over HTTP with a test session.
- Auth flows are the auth system's; we test our parts through it: a session maps to its user, a removed device is refused, one user can never read another's library.

## 10. Decisions

| # | Decision | Chosen |
|---|---|---|
| D1 | Hosting | Self-hosted: published Docker images with Compose, or the NixOS module; keiko.sn.ls on a NixOS server |
| D2 | Auth system | Better Auth, inside the server (hosted identity services are ruled out by self-hosting) |
| D3 | Object storage | Garage, single node to start |
| D4 | Disaster recovery | Out of scope: the host's daily backup ([Disaster recovery (out of scope)](#72-disaster-recovery-out-of-scope)) |
| D5 | API framework | Hono |
| D6 | Passkey-only accounts | Yes, with no email at all: passkey-first registration, a recovery key shown once at sign-up |
| D7 | Offline library meeting an account with data | Ask: keep the account's, or merge (an ordinary sync: the newest version of each row wins) |
| D8 | User backups | None on the server: each device's earlier versions (the last three, kept before the library is replaced, restorable) and exports (revised 2026-10-17: server backups removed, as exports and the devices' copies cover them without the server's storage and code) |
| D9 | Realtime "head moved" channel | Later (server-sent events), after the first release |
| D10 | Environments | Production, and a preview on Tailscale only that follows `main` ([Deploying](../releases.md#deploying)) |
| D11 | License | AGPL-3.0-or-later: a hosted modification of Keiko stays open, as Anki's |

All taken with the owner on 2026-10-11.

## 11. Deployment

Keiko runs in two supported ways, each checked in CI on every pull request:

- **Docker**: each release publishes `ghcr.io/gradigang-solutions/keiko-server` and `keiko-web` (amd64 and arm64), and [`deploy/compose.yaml`](../../deploy/compose.yaml) runs them with Postgres and Garage. The web image's Caddy serves the app and routes the domain: `/api` to the server and `/files` to Garage, their prefixes stripped, and the OAuth discovery documents to the server. Given a domain (`KEIKO_DOMAIN`), it gets its own TLS certificate. CI's `docker` job builds the images and checks the stack's routes. Guide: [Hosting with Docker](https://github.com/Gradigang-Solutions/keiko/wiki/Hosting-with-Docker).
- **NixOS**: the flake's module, `services.keiko.instances.<name>` ([`nix/module.nix`](../../nix/module.nix)), runs the server as its own system user, with a local Postgres database, a bucket in a single-node Garage, and an nginx site routing the domain the same way; TLS and backups stay the host's. A NixOS VM test (`checks.<system>.nixos`) boots it in CI. Guide: [Hosting with Nix](https://github.com/Gradigang-Solutions/keiko/wiki/Hosting-with-Nix).

keiko.sn.ls and its preview run on a NixOS server, configured in the `nix-conf` repository ([Deploying](../releases.md#deploying)).

| Piece | What | Data |
|---|---|---|
| Web app | The app's static files (`pnpm --filter @keiko/web build`), on the domain's root | None |
| Server | `apps/server`'s TypeScript run by Node (type stripping), the workspace installed as is | `DATA_DIR`: the users' libraries |
| Postgres | Version 18: accounts, sessions, devices, the admin, sign-up settings and invites, storage limits, each account's files | Its database |
| Garage | S3-compatible object storage, single node, path-style URLs under `/files` | Its metadata and data directories |

- **Secrets** come from the environment, never the repository: `BETTER_AUTH_SECRET`, Garage's keys, the OAuth clients and the push keys for reminders (`VAPID_*`, made once and kept: [Reminders](#42-reminders)).
- **One origin**: the app at the domain's root, the API under `/api` and files under `/files`, so the app needs no CORS. The app's origin (`APP_URL`) is set too: passkeys belong to its domain.
- **Migrations** (the server's and Better Auth's tables in Postgres) run when the server starts, before it accepts requests; a failed migration stops it. A user's file brings itself up to date when it's opened.
- **Host backups**: a live SQLite file copied as it is can be torn, so the server copies every user's file each hour into `SNAPSHOT_DIR` (`node:sqlite`'s online backup, while the files stay in use), and the host backs up that directory, with Postgres and Garage. A copy whose file is gone (a deleted account) goes at the next run. Litestream is the alternative if hourly copies aren't frequent enough.
- **Health**: the server's `/health` checks the database and Garage; Docker's restart policy or systemd restarts what fails. A stop (a deploy) lets requests under way finish.
- **Scaling later**: one server process holds the users' files; more machines would route each user to the one holding their file ([Storage: a file per user](#6-storage-a-file-per-user)). Garage grows to several nodes; Postgres moves to a replicated setup when needed.
