#!/bin/sh
# Postgres runs this once, on an empty data directory (server.md §6): the role the server's
# requests use. Not a superuser, owns no table and can't bypass row-level security, so the
# policies hold it. Its table grants come with the server's migrations, run as the owner.
set -e
psql -v ON_ERROR_STOP=1 -v password="$APP_DB_PASSWORD" \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE keiko_app LOGIN PASSWORD :'password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT CONNECT ON DATABASE keiko TO keiko_app;
SQL
