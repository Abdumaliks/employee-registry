# syntax=docker/dockerfile:1
# Образ API. Собирается из корня репозитория:
#   docker build -f apps/api/Dockerfile .

ARG NODE_IMAGE=node:22.21.1-alpine3.22

# ---------- сборка ----------
FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm CI=true
RUN npm install -g pnpm@11.15.1 --no-fund --no-audit
WORKDIR /repo

# Сначала только манифесты: слой с зависимостями пересобирается,
# лишь когда меняются зависимости, а не код.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @employee-registry/api...

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @employee-registry/api... build \
 && pnpm --filter @employee-registry/api deploy --prod --legacy /out

# ---------- запуск ----------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Только собранный код и production-зависимости, без исходников и инструментов.
COPY --from=build --chown=node:node /out/package.json ./
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist

# Каталог ключей подписи JWT: при первом запуске их создаёт сервис migrate.
RUN mkdir -p /run/keys && chown node:node /run/keys

# Не от root.
USER node
EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health/live >/dev/null || exit 1

CMD ["node", "--enable-source-maps", "dist/main.js"]
