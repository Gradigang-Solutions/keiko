# Deploying the server on Coolify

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

- **Postgres**: in Coolify, enable scheduled backups on the `postgres` service with an S3 destination **off this machine** (encrypted).
- **Files**: copy Garage's `keiko` bucket to the same off-host destination on a schedule (`rclone sync`), until Garage runs on several nodes.
- Practise a restore on staging before launch (server.md §7.3).
