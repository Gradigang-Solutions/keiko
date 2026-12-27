FROM --platform=$BUILDPLATFORM node:24-slim AS install

RUN npm install --global pnpm@12.31.0
WORKDIR /app
COPY . .
RUN pnpm install --prod --frozen-lockfile --filter @keiko/server...

FROM node:24-slim

ENV NODE_ENV=production
WORKDIR /app
COPY --from=install /app /app
RUN mkdir -p /data && chown node:node /data

USER node
EXPOSE 3000
CMD ["node", "--conditions=@keiko/source", "apps/server/src/main.ts"]
