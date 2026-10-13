# The Keiko web app: static files served by Caddy. Built from the repository root:
#   docker build -f apps/web/Dockerfile .
#
# The API isn't served here: the proxy in front sends `/api` to the server (deploy/README.md).
FROM node:24-slim AS build

RUN npm install --global pnpm@12.6.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter @keiko/web...
RUN pnpm --filter @keiko/web build

FROM caddy:2-alpine
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
EXPOSE 80
