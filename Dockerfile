ARG NODE_IMAGE=node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get upgrade -y \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL=mysql://build:build@localhost:3306/build
ENV APP_URL=http://localhost:3000
COPY . .
RUN npm run db:generate && npm run build

FROM deps AS tools
WORKDIR /app
COPY . .
ENV DATABASE_URL=mysql://build:build@localhost:3306/build
RUN npm run db:generate \
  && groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs appuser \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY deploy/docker-entrypoint-secrets.sh /usr/local/bin/hau-soc-entrypoint
RUN chmod 0555 /usr/local/bin/hau-soc-entrypoint
ENTRYPOINT ["/usr/local/bin/hau-soc-entrypoint"]

# Runtime-only tools (migrate/seed/bootstrap, worker, signer) must resolve the
# server-only marker package as a server module. The integration-test image
# intentionally keeps the default resolution so Next/React client modules load.
FROM tools AS runtime-tools
ENV NODE_OPTIONS=--conditions=react-server

FROM runtime-tools AS worker
ENV NODE_ENV=production
USER appuser
CMD ["./node_modules/.bin/tsx", "src/worker.ts"]

FROM runtime-tools AS signer
ENV NODE_ENV=production
USER appuser
EXPOSE 3101
CMD ["./node_modules/.bin/tsx", "src/signer.ts"]

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
  && apt-get upgrade -y \
  && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
RUN mkdir -p /app/storage && chown nextjs:nodejs /app/storage
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY deploy/docker-entrypoint-secrets.sh /usr/local/bin/hau-soc-entrypoint
RUN chmod 0555 /usr/local/bin/hau-soc-entrypoint
USER nextjs
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
ENTRYPOINT ["/usr/local/bin/hau-soc-entrypoint"]
CMD ["node", "server.js"]
