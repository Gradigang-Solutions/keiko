FROM --platform=$BUILDPLATFORM node:24-slim AS build

RUN npm install --global pnpm@12.31.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter @keiko/web...
RUN pnpm --filter @keiko/web build

FROM caddy:2-alpine
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
EXPOSE 80 443
