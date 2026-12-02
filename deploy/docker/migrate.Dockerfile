# Migration runner for the Helm pre/post-install hook Job.
# Build from the repo root: docker build -f deploy/docker/migrate.Dockerfile -t setu-migrate .
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

# scripts/migrate.mjs imports only `pg` and `postgres-migrations`.
RUN npm install --no-save --no-audit --no-fund pg@8.23.0 postgres-migrations@5.3.0

COPY scripts/migrate.mjs scripts/
COPY packages/db/migrations packages/db/migrations/

USER node
CMD ["node", "scripts/migrate.mjs"]
