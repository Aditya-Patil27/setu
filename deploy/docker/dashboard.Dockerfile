# ── Build stage ─────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json* ./
COPY apps/dashboard/package.json apps/dashboard/

RUN npm ci --include-workspace-root --workspace=@setu/dashboard

COPY apps/dashboard/ apps/dashboard/

RUN npm run build --workspace=@setu/dashboard

# ── Runtime stage ──────────────────────────────────────
# Next's standalone output is traced from the repository root, so the server
# lands at apps/dashboard/server.js with its own pruned node_modules.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=4100 \
    HOSTNAME=0.0.0.0

COPY --from=builder /app/apps/dashboard/.next/standalone ./
COPY --from=builder /app/apps/dashboard/.next/static apps/dashboard/.next/static/

USER node
EXPOSE 4100
# GATEWAY_URL, NATS_URL, PROMETHEUS_URL and SETU_KEY are read at request time.
CMD ["node", "apps/dashboard/server.js"]
