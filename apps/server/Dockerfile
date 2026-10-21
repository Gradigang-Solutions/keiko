# Built from the repository root: docker build -f apps/server/Dockerfile .
# Runs the TypeScript sources with Node's type stripping: the workspace keeps its layout (our
# packages linked, not copied into node_modules, where Node won't strip types).
FROM node:24-slim

ENV NODE_ENV=production
RUN npm install --global pnpm@12.6.0

WORKDIR /app
COPY . .
RUN pnpm install --prod --frozen-lockfile --filter @keiko/server...

# Users' libraries (DATA_DIR): a volume mounted here starts with this directory's owner.
RUN mkdir -p /data && chown node:node /data

USER node
EXPOSE 3000
CMD ["node", "--conditions=@keiko/source", "apps/server/src/main.ts"]
