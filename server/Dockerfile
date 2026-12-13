# Multi-stage production container for @keram/server (Node 22 LTS)
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json .npmrc* ./
COPY packages/constants/package.json packages/constants/package.json
COPY packages/shared-types/package.json packages/shared-types/package.json
COPY packages/validation/package.json packages/validation/package.json
COPY packages/api-client/package.json packages/api-client/package.json
COPY server/package.json server/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/business/package.json apps/business/package.json
COPY apps/admin/package.json apps/admin/package.json
COPY apps/mobile/package.json apps/mobile/package.json

RUN npm ci --ignore-scripts

COPY tsconfig.base.json ./
COPY packages ./packages
COPY server ./server

RUN npm run build:packages && npm run build:server

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json .npmrc* ./
COPY packages/constants/package.json packages/constants/package.json
COPY packages/shared-types/package.json packages/shared-types/package.json
COPY packages/validation/package.json packages/validation/package.json
COPY server/package.json server/package.json

RUN npm ci --omit=dev --workspace=@keram/server --workspace=@keram/constants --workspace=@keram/shared-types --workspace=@keram/validation --ignore-scripts \
  && npm cache clean --force

COPY --from=builder /app/packages/constants/dist ./packages/constants/dist
COPY --from=builder /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=builder /app/packages/validation/dist ./packages/validation/dist
COPY --from=builder /app/server/dist ./server/dist

USER node
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/v1/health/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/dist/src/index.js"]
