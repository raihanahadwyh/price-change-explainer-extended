# Production image (PR-1). Node.js 22 LTS. Build: docker compose build   Run: docker compose up -d
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data PCE_APP_ROOT=/app
WORKDIR /app
COPY --from=build /app/.output ./.output
COPY --from=build /app/sample_data ./sample_data
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/package.json ./package.json
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
# SIGTERM from "docker compose down" stops the server cleanly
CMD ["node", "--disable-warning=ExperimentalWarning", ".output/server/index.mjs"]
