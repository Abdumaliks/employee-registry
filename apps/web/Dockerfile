# syntax=docker/dockerfile:1
# Образ интерфейса: статическая сборка React за nginx, который также
# проксирует /api на сервис API — фронт и API на одном origin.
#   docker build -f apps/web/Dockerfile .

ARG NODE_IMAGE=node:22.21.1-alpine3.22
ARG NGINX_IMAGE=nginx:1.29-alpine

# ---------- сборка ----------
FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm CI=true
RUN npm install -g pnpm@11.15.1 --no-fund --no-audit
WORKDIR /repo

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @employee-registry/web...

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @employee-registry/web... build

# ---------- раздача ----------
FROM ${NGINX_IMAGE} AS runtime
COPY apps/web/nginx/nginx.conf /etc/nginx/nginx.conf
COPY apps/web/nginx/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html

# nginx работает от непривилегированного пользователя на порту 8080.
USER nginx
EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
