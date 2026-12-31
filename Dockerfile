FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 JOBPILOT_CATALOG_SCHEDULER=0 JOBPILOT_DATA_DIR=/tmp/jobpilot-build
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json next.config.mjs ./
COPY src ./src
COPY prisma ./prisma
COPY scripts ./scripts
COPY config/job-feeds.example.json ./config/
RUN npm run db:push && npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 JOBPILOT_DATA_DIR=/var/lib/jobpilot/db JOBPILOT_UPLOAD_DIR=/var/lib/jobpilot/uploads
ARG RELEASE_SHA=unknown
ENV JOBPILOT_RELEASE_SHA=$RELEASE_SHA
COPY --from=builder /app/.next-build ./.next-build
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json /app/next.config.mjs ./
COPY --from=builder /app/config ./config
COPY --from=builder /app/scripts/preflight.mjs /app/scripts/release-status.mjs ./scripts/
COPY --from=builder /app/src/infrastructure/merchant.mjs /app/src/infrastructure/gate-format.mjs ./src/infrastructure/
RUN mkdir -p /var/lib/jobpilot /app/.next-build/cache && chown -R node:node /var/lib/jobpilot /app/.next-build/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=6s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(4500)}).then(async r=>{if(!r.ok||(await r.json()).status!=='ok')process.exit(1)}).catch(()=>process.exit(1))"
CMD ["npm","run","start"]
