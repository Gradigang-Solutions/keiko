# Deploying the server

Keiko is meant to be open source: this stack runs anywhere Docker Compose does. Coolify is what we use; the notes below say what it fills in, and what you set by hand elsewhere.

Draft, with `compose.yaml`: the server image comes with `apps/server` (the server milestone). Design: [`docs/architecture/server.md`](../docs/architecture/server.md) §13.

## Resources

One Coolify resource per environment (staging, production), each a **Docker Compose** application from this repository:

- Docker Compose location: `deploy/compose.yaml`.
- Domains: the `server` service (the API, e.g. `api.keiko.app`) and the `garage` service (files, e.g. `files.keiko.app`). Coolify issues their TLS certificates.

## Variables to set

Coolify generates the database password and the auth secret. Set these yourself:

| Variable                                                             | How                                                                                              |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GARAGE_RPC_SECRET`                                                  | `openssl rand -hex 32`                                                                           |
| `GARAGE_ADMIN_TOKEN`                                                 | `openssl rand -base64 32`                                                                        |
| `GARAGE_ACCESS_KEY`                                                  | `echo GK$(openssl rand -hex 12)` (Garage's format: `GK` and 24 hex digits)                       |
| `GARAGE_SECRET_KEY`                                                  | `openssl rand -hex 32`                                                                           |
| `GOOGLE_CLIENT_ID` / `_SECRET`, `APPLE_…`, `GITHUB_…`, `MICROSOFT_…` | From each provider's console. Redirect URI: `https://<api domain>/api/auth/callback/<provider>`. |
| `SMTP_URL`, `MAIL_FROM`                                              | An SMTP relay, for the one-time codes of passkey-only sign-up.                                   |

Each environment gets its own values; never reuse production's elsewhere.

## Backups

- **The host**: back up the machine (containers and volumes) daily. A restore loses at most a day on the server, and devices that synced in that day upload it again on their next sync (server.md §7.3).
- **Library backups** (what users restore from Settings) are the server's own (server.md §7.1): nothing to set up.
