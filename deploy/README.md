# Deploying Keiko

Keiko is meant to be open source: this stack runs anywhere Docker Compose does. Coolify is what we use; the notes below say what it fills in, and what you set by hand elsewhere. Design: [Deployment on Coolify](../docs/architecture/server.md#11-deployment-on-coolify).

The stack is four containers: the web app (static files served by Caddy, built from [`apps/web/Dockerfile`](../apps/web/Dockerfile)), the server (built from [`apps/server/Dockerfile`](../apps/server/Dockerfile)), Postgres 18 and Garage (S3-compatible object storage). The web app and the API share one origin: the app at its root, the API under `/api`.

## Locally

- `docker compose up` at the repository root runs Postgres (`127.0.0.1:5432`, user and password `keiko`; `POSTGRES_PORT` moves it) and Garage (S3 on `127.0.0.1:3900`, bucket `keiko`), with development values only. That's what `pnpm test:server` needs.
- `docker compose --profile server up --build` adds the server on `127.0.0.1:3000` (`/health` says whether it reaches both).
- `pnpm --filter @keiko/web dev` runs the web app on `http://localhost:5173`, sending `/api` to that server, as the proxy does in production.
- `docker compose down -v` removes their data.

Without a proxy in front, Better Auth warns that it can't tell clients apart for its rate limits: expected locally.

## Self-hosting with Docker Compose

Start from `docker-compose.yml` and replace every development value:

1. Put a reverse proxy with TLS in front of two names: the app (its root to the web container's port 80, and `/api` to the server's port 3000, the prefix stripped) and files (to Garage's port 3900). The proxy must set `X-Real-Ip` to the client's address, overwriting any a client sends: rate limits count by it.
2. Set the variables below; the server refuses to start without the required ones.
3. `docker compose --profile server up -d --build`. The server migrates the database and sets the bucket's CORS when it starts; a failed migration stops it.

## Variables

| Variable                                                             | Required | What                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                       | yes      | Postgres, e.g. `postgres://keiko:<password>@postgres:5432/keiko`.                                                                                                                                                                                                                                                               |
| `DATA_DIR`                                                           | no       | Where each user's library is, a SQLite file per user (`users/<id>.sqlite`): `/data` by default. A volume: it holds every library. Postgres keeps accounts, sessions and devices.                                                                                                                                                |
| `SNAPSHOT_DIR`                                                       | no       | Where the server copies every library file each hour (an online SQLite backup), for the host to back up: a live file copied as it is can be torn. Without it, no copies are made.                                                                                                                                               |
| `PUBLIC_URL`                                                         | yes      | The API's own URL: its own domain (`https://api.keiko.app`) or a path the proxy strips (`https://keiko.sn.ls/api`). Sign-in lives under `<PUBLIC_URL>/auth`.                                                                                                                                                                    |
| `APP_URL`                                                            | yes      | The web app's origin, e.g. `https://keiko.app`: passkeys belong to its domain, and it's the trusted origin for sign-in, CSRF checks and CORS (the API's and the bucket's).                                                                                                                                                      |
| `TRUSTED_ORIGINS`                                                    | no       | More app origins, comma-separated.                                                                                                                                                                                                                                                                                              |
| `BETTER_AUTH_SECRET`                                                 | yes      | Signs sessions and sign-up grants: `openssl rand -base64 32`.                                                                                                                                                                                                                                                                   |
| `PORT`                                                               | no       | The server's port, 3000 by default.                                                                                                                                                                                                                                                                                             |
| `S3_ENDPOINT`                                                        | yes      | Garage as the server reaches it, e.g. `http://garage:3900`.                                                                                                                                                                                                                                                                     |
| `S3_PUBLIC_ENDPOINT`                                                 | yes      | Garage as browsers reach it (signed upload and download URLs), a path the proxy strips (`https://keiko.sn.ls/files`: no CORS) or its own domain (`https://files.keiko.app`).                                                                                                                                                    |
| `S3_REGION`, `S3_BUCKET`                                             | yes      | `garage` and `keiko` with the stack's Garage.                                                                                                                                                                                                                                                                                   |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                           | yes      | Garage's key (its `GARAGE_DEFAULT_ACCESS_KEY` / `_SECRET_KEY`).                                                                                                                                                                                                                                                                 |
| `FILES_MAX_SIZE`                                                     | no       | The largest file in bytes, 209715200 (200 MB) by default.                                                                                                                                                                                                                                                                       |
| `GOOGLE_…`, `GITHUB_…`, `DISCORD_…` (`_CLIENT_ID`, `_CLIENT_SECRET`) | no       | From each provider's console. Redirect URI: `<PUBLIC_URL>/auth/callback/<provider>`, e.g. `https://keiko.sn.ls/api/auth/callback/google`. A provider without its client id is left off; passkeys work without any. GitHub needs the `user:email` scope (an OAuth app has it; a GitHub App needs "Email addresses: read").       |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`             | no       | Review reminders, sent as web push. Make the pair once with `npx web-push generate-vapid-keys` and keep it: devices subscribed with an older pair get no more reminders. The subject is a contact for the push services, `mailto:you@example.com` or the site's URL. Without all three, reminders are off and Settings says so. |

Garage's own: `GARAGE_RPC_SECRET` (`openssl rand -hex 32`), `GARAGE_ADMIN_TOKEN` (`openssl rand -base64 32`), and its key, `GARAGE_ACCESS_KEY` (`echo GK$(openssl rand -hex 12)`: `GK` and 24 hex digits) and `GARAGE_SECRET_KEY` (`openssl rand -hex 32`).

## On Coolify

One resource, production (preview deployments come later), a **Docker Compose** application from this repository:

- Docker Compose location: `/docker-compose.coolify.yml` (independent of the local `docker-compose.yml`; keep the two in step).
- Domains: the `web` service (the app, e.g. `https://keiko.app`), the `server` service (the same origin with `/api`, e.g. `https://keiko.app/api`: Coolify's proxy routes the longer path to it and strips the prefix) and the `garage` service (files: the same origin with `/files`, e.g. `https://keiko.app/files`, or a domain of its own, e.g. `files.keiko.app`). Coolify issues their TLS certificates, and its proxy (Traefik) sets `X-Real-Ip`. Traefik sends each domain to the port its container exposes; Garage's image exposes none, so the stack declares 3900 (without it, `/files` reaches the web app, and uploads fail with 405).
- Coolify generates the database password and `BETTER_AUTH_SECRET`, and fills `PUBLIC_URL` and `S3_PUBLIC_ENDPOINT` from the domains. Set `APP_URL` (the `web` domain), Garage's four values and the providers you use.

First deploy, then check:

1. The `server` container turns healthy (`/health` reaches Postgres and Garage).
2. `https://<app domain>/api/health` answers `{"ok":true}`, and `/api/sync/status` answers 401 (sign in first).
3. `https://<app domain>/` opens the sign-in screen, and a passkey account can be made there.
4. Each provider's redirect URI matches `<PUBLIC_URL>/auth/callback/<provider>`.

Keep production's values to production: a later preview environment gets its own.

## Backups

- **The host**: back up the machine (containers and volumes) daily. Recovering from it is outside Keiko's design ([Disaster recovery](../docs/architecture/server.md#72-disaster-recovery-out-of-scope)).
- **Library backups** (what users make and restore from Settings) are the server's own ([Earlier versions on each device](../docs/architecture/server.md#71-earlier-versions-on-each-device)): nothing to set up.
