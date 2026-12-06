FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS build
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
COPY database/ /app/database/
RUN NODE_OPTIONS=--max-old-space-size=1024 npm run build

# This image carries the migration CLI and sources needed to validate and
# upgrade both the legacy public schema and the Nest-owned backend schema.
FROM build AS migrate
CMD ["node", "dist/cli.js", "migrate-and-seed-ticket-statuses"]

FROM base AS production-deps
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

FROM base AS app
WORKDIR /app/backend
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3002
COPY --from=production-deps --chown=node:node /app/backend/node_modules ./node_modules
COPY --from=production-deps --chown=node:node /app/backend/package.json ./package.json
COPY --from=build --chown=node:node /app/backend/dist ./dist
COPY --chown=node:node backend/assets ./assets
USER node
EXPOSE 3002
CMD ["node", "dist/main.js"]
