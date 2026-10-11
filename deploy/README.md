# Deploying the server

Keiko is meant to be open source: this stack runs anywhere Docker Compose does. Coolify is what we use; the notes below say what it fills in, and what you set by hand elsewhere.

Draft: the server image comes with `apps/server` (the server milestone). Design: [`docs/architecture/server.md`](../docs/architecture/server.md) §13.

## Locally

`docker compose up` at the repository root runs Postgres (`127.0.0.1:5432`, user and password `keiko`; `POSTGRES_PORT` moves it) and Garage (S3 on `127.0.0.1:3900`, bucket `keiko`), with development values only. `docker compose down -v` removes their data. The server joins with `--profile server` once `apps/server` exists.

## Coolify resources

One Coolify resource, production (preview deployments come later), a **Docker Compose** application from this repository:

- Docker Compose location: `/docker-compose.coolify.yml` (independent of the local `docker-compose.yml`; keep the two in step).
- Domains: the `server` service (the API, e.g. `api.keiko.app`) and the `garage` service (files, e.g. `files.keiko.app`). Coolify issues their TLS certificates.

## Variables to set

Coolify generates the database passwords (the owner's and the requests' role's) and the auth secret. Set these yourself:

| Variable                                                             | How                                                                                                                                                                                          |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`                                                            | The web app's origin, e.g. `https://keiko.app`: passkeys belong to its domain, and it's the trusted origin for sign-in, CSRF checks and CORS (`TRUSTED_ORIGINS` adds more, comma-separated). |
| `GARAGE_RPC_SECRET`                                                  | `openssl rand -hex 32`                                                                                                                                                                       |
| `GARAGE_ADMIN_TOKEN`                                                 | `openssl rand -base64 32`                                                                                                                                                                    |
| `GARAGE_ACCESS_KEY`                                                  | `echo GK$(openssl rand -hex 12)` (Garage's format: `GK` and 24 hex digits)                                                                                                                   |
| `GARAGE_SECRET_KEY`                                                  | `openssl rand -hex 32`                                                                                                                                                                       |
| `GOOGLE_CLIENT_ID` / `_SECRET`, `APPLE_…`, `GITHUB_…`, `MICROSOFT_…` | From each provider's console. Redirect URI: `https://<api domain>/api/auth/callback/<provider>`.                                                                                             |

Keep production's values to production: a later preview environment gets its own.

## Database roles

On its first start (an empty volume), Postgres runs `deploy/postgres-init.sh`: it makes `keiko_app`, the role the server's requests use (not a superuser, so row-level security holds it). The server's migrations run as the owner, `keiko`, and grant `keiko_app` what it needs.

## Backups

- **The host**: back up the machine (containers and volumes) daily. Recovering from it is outside Keiko's design (server.md §7.3).
- **Library backups** (what users restore from Settings) are the server's own (server.md §7.1): nothing to set up.
