FROM node:22-alpine AS base

WORKDIR /app
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/domain/package.json ./packages/domain/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY apps/api/package.json ./apps/api/package.json
RUN pnpm install --frozen-lockfile

FROM base AS build

COPY tsconfig.base.json ./
COPY packages/domain/src ./packages/domain/src
COPY packages/contracts/src ./packages/contracts/src
COPY apps/api/src ./apps/api/src
COPY apps/api/vendor ./apps/api/vendor
COPY apps/api/tsconfig.json ./apps/api/tsconfig.json
COPY apps/api/tsup.config.ts ./apps/api/tsup.config.ts
RUN pnpm --filter @smartbank/api build
RUN pnpm --filter @smartbank/api deploy --legacy --prod deploy

FROM node:22-alpine AS production

ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=4000

WORKDIR /app
RUN addgroup -S smartbank \
    && adduser -S smartbank -G smartbank \
    && mkdir -p /app/data \
    && chown -R smartbank:smartbank /app

COPY --from=build --chown=smartbank:smartbank /app/deploy/ ./
# 实训引擎运行时按文件读取 apps/api/vendor（目录、判分、题库），必须随镜像带入。
COPY --from=build --chown=smartbank:smartbank /app/apps/api/vendor ./vendor

USER smartbank
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.API_PORT || 4000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main.js"]
