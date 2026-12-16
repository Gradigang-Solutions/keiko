# Keiko

Keiko is a spaced repetition app: Anki with a modern interface, running on the web. It installs from the browser on any phone, tablet or computer, works offline, and syncs your library across devices.

**[Use it at keiko.sn.ls](https://keiko.sn.ls)** · [Host your own](#hosting) · [Documentation](docs/README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png">
  <img alt="Keiko's home page: cards due today, the next seven days, the streak and the decks" src="docs/images/home-light.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/stats-dark.png">
  <img alt="Keiko's stats page: reviews, retention, time studied, a year of review history, retention by week and the forecast" src="docs/images/stats-light.png">
</picture>

Keiko is in beta: it's used every day and covers everyday studying, and it's still being polished.

## Why Keiko

Keiko is Anki with a more modern interface. It tries to be as compatible with Anki as it can: your decks, note types and full review history come across when you import a collection, and you can export back to Anki. Support for extensions, in the spirit of Anki's add-ons, is planned.

What it changes is where it runs. Keiko is a web app you can install from the browser on any device, with nothing to download from a store. And unlike most web apps, it's offline first: your library is stored on the device, reviewing never waits for the network, and changes sync once you're back online. For an Anki-like app, anything less would be a deal breaker.

## What it does

- **Review** with FSRS or SM-2, Anki's schedulers, and see the next interval on each grade button.
- **Import from Anki**: `.apkg` and `.colpkg` packages from any Anki version, with their review history. Export your library, a deck or a topic as a Keiko file or an Anki package.
- **Cards in Markdown**, with KaTeX for math and HTML where you need it, on Anki's note types or your own.
- **Topics**: your Anki tags become topics that hold reference material (documents, notes, links) next to their cards.
- **Stats**: reviews, retention, time studied, a year of history and the forecast.
- **Sync** across devices with an account (a passkey, or Google, GitHub or Discord), or use Keiko on one device without an account.
- **An optional AI assistant** with your own Anthropic or OpenAI key, called from your device: it explains cards and helps build decks, and every change it suggests is a proposal you accept or reject. AI apps can reach your library too, through MCP.
- **Reminders**, 10 languages (right-to-left included), themes, keyboard shortcuts and a command palette.

## Run it locally

You need Node 24 or later, pnpm 12, and Docker for the server's database and storage.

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

[AGPL-3.0-or-later](LICENSE): anyone can use, change and host Keiko, and a modified version offered to others over a network stays open source.
