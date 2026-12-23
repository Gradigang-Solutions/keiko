# Keiko

Keiko is an offline-first spaced repetition app, compatible with Anki. It's a PWA, so it runs on any platform with a browser, and there is an Android app. With an account, the library syncs across devices.

[Host your own](#hosting) · [Documentation](docs/README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png">
  <img alt="Keiko's home page: cards due today, the next seven days, the streak and the decks" src="docs/images/home-light.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/stats-dark.png">
  <img alt="Keiko's stats page: reviews, retention, time studied, a year of review history, retention by week and the forecast" src="docs/images/stats-light.png">
</picture>

Keiko is in beta: stable for daily use, still being polished. For now keiko.sn.ls is invite-only, but it runs exactly the code in this repository, so you can [host the same version yourself](#hosting).

## Why Keiko

One app for every platform, with nothing to install: Keiko runs in the browser, and installing it, as a PWA or as the Android app, is optional.

The whole stack is open source, web app and server alike, so you can run your own instance and keep your data on your own server.

It stays compatible with Anki: any Anki deck should import with its note types and full review history and you can export back to Anki at any time. You can [open an issue](https://github.com/Gradigang-Solutions/keiko/issues) if your Anki deck fails to import. Support for extensions, in the spirit of Anki's add-ons, is planned.

## What it does

- **Review** the way Anki does it with support for FSRS or SM-2 scheduling.
- **Import from Anki**: `.apkg` and `.colpkg` packages from every Anki version.
- **Cards in Markdown**, with KaTeX for math and HTML where you need it, on Anki's note types or your own.
- **Topics**: your Anki tags become topics that hold reference material (documents, notes, links) next to their cards.
- **Stats**: reviews, retention, time studied, a year of history and the forecast.
- **Sync** across devices with an account (a passkey, or Google, GitHub or Discord), or use Keiko on one device without an account.
- **An optional AI assistant** with your own Anthropic or OpenAI key, called from your device: it explains cards and helps build decks, and every change it suggests is a proposal you accept or reject. The server also exposes the library over MCP.
- **Reminders**: a daily review reminder and a streak reminder, sent as push notifications by the server, or by the Android app itself, offline too.
- **Interface**: 10 languages (right-to-left included), themes, keyboard shortcuts and a command palette.

## Why a PWA

The web is the simplest way to reach every platform from one codebase, and spaced repetition asks little of a device. That codebase goes further than the interface: the domain model, the scheduler and every command and query are framework-free TypeScript, shared as-is by the web app's worker, the server and the MCP endpoint. The Android app is the same web app in a native shell. Keiko won't match a fully native app, but performance gets the same care: it's optimised as far as the JavaScript engine allows.

## How it works

Each library is a SQLite database (WASM) in the browser's origin private file system, run from a worker through `opfs-sahpool`. Keiko therefore needs a browser with OPFS, which every major browser has (Safari since 16.4), and runs in one tab at a time. The Android app carries the web app in its APK and opens it in a WebView at the address of the server you choose. Sync exchanges changed rows with the server, the newest write of each row winning, in the spirit of Anki's. On the server, each user's library is a SQLite file too, beside Postgres for accounts and Garage for files.

## Run it locally

You need Node 24 or later and pnpm 12, plus Docker for the server.

```sh
pnpm install
pnpm --filter @keiko/web dev
```

The app runs at http://localhost:5173. That's enough to use Keiko without an account. For accounts and sync, start the server with its Postgres and Garage (S3-compatible storage) as well:

```sh
docker compose --profile server up --build
```

The web app sends `/api` to it on port 3000. `pnpm test` runs the tests, and `pnpm test:server` the ones that need the server's database and storage (`docker compose up`).

## Hosting

A Keiko instance is four pieces: the web app (static files), the server (Node), Postgres for accounts, and Garage for files. Users' libraries live in a SQLite file each, on the server's disk. There are two supported ways to run them:

- **[Hosting with Docker](https://github.com/Gradigang-Solutions/keiko/wiki/Hosting-with-Docker)**: Docker Compose with the images published for each release.
- **[Hosting with Nix](https://github.com/Gradigang-Solutions/keiko/wiki/Hosting-with-Nix)**: a NixOS module from this repository's flake.

## Contributing

Bug reports, ideas and pull requests are welcome: open an [issue](https://github.com/Gradigang-Solutions/keiko/issues) to report a bug or discuss a change before working on it.

A pull request that changes a package carries a changeset describing it (`pnpm exec changeset add`), and CI runs the tests, the type check, lint and a Nix build of the server and web app. How the code is organised and the rules it follows are in [`docs/`](docs/README.md) and [`CLAUDE.md`](CLAUDE.md); [`docs/releases.md`](docs/releases.md) explains versions and releases.

## License

[AGPL-3.0-or-later](LICENSE).
