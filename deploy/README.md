# Hosting with Docker

[`compose.yaml`](compose.yaml) runs a Keiko instance from the images each release publishes, with Postgres and Garage: copy it next to [`.env.example`](.env.example) saved as `.env`, fill in the values and run `docker compose up -d`. The guide, with what each value is and how to update: [Hosting with Docker](https://github.com/Gradigang-Solutions/keiko/wiki/Hosting-with-Docker).

`garage.toml` configures the Garage of the local development stack (`docker-compose.yml` at the repository root).
