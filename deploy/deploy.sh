#!/usr/bin/env bash
# Развёртывание демо-стенда на VPS одной командой с машины разработчика (macOS или Linux).
#
#   ./deploy/deploy.sh root@203.0.113.10
#       → https://203-0-113-10.sslip.io (бесплатный адрес по IP, без покупки домена)
#   DOMAIN=kadry.example.uz ./deploy/deploy.sh root@203.0.113.10
#       → свой домен (A-запись домена должна указывать на IP сервера)
#
# Что делает:
#   1. собирает образы API и интерфейса под linux/amd64 на этой машине
#      (на сервере с 1 ГБ памяти сборка не помещается);
#   2. готовит сервер: swap, Docker, межсетевой экран (deploy/server-setup.sh);
#   3. загружает образы на сервер без реестра: docker save | ssh docker load;
#   4. копирует docker-compose.yml, deploy/ и скрипт инициализации БД;
#   5. при первом запуске создаёт на сервере .env со случайными паролями БД и Redis;
#   6. запускает стенд и проверяет, что сайт отвечает по HTTPS.
#
# Повторный запуск обновляет стенд до текущего кода; данные и .env на сервере сохраняются.
# Переменные: DOMAIN, PLATFORM (linux/amd64; для ARM-сервера linux/arm64),
#             SSH_PORT (если SSH на сервере не на 22), REMOTE_DIR (/opt/employee-registry),
#             SKIP_BUILD=1 — не пересобирать образы, SKIP_SETUP=1 — не готовить сервер заново.
set -euo pipefail

TARGET="${1:-}"
if [[ -z "$TARGET" || "$TARGET" == -h || "$TARGET" == --help ]]; then
  sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
fi

PLATFORM="${PLATFORM:-linux/amd64}"
REMOTE_DIR="${REMOTE_DIR:-/opt/employee-registry}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

HOST="${TARGET#*@}"
if [[ -z "${DOMAIN:-}" ]]; then
  if [[ "$HOST" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    DOMAIN="${HOST//./-}.sslip.io"
  else
    echo "Сервер указан не по IP: задайте адрес сайта, например DOMAIN=kadry.example.uz" >&2
    exit 1
  fi
fi

step() { printf '\n\033[1m[%s] %s\033[0m\n' "$1" "$2"; }

# Одно SSH-соединение на весь запуск: пароль (если вход по паролю) спрашивается один раз.
SSH_CTL="${TMPDIR:-/tmp}/er-deploy-ssh-%r@%h:%p"
SSH=(ssh -o ControlMaster=auto -o "ControlPath=$SSH_CTL" -o ControlPersist=10m
  -o ServerAliveInterval=30 -o StrictHostKeyChecking=accept-new -p "${SSH_PORT:-22}"
  # Локаль этой машины (ru_RU) на сервере обычно не установлена — задаём универсальную.
  -o "SetEnv=LC_ALL=C.UTF-8 LANG=C.UTF-8")
# shellcheck disable=SC2329  # вызывается через trap
cleanup() { "${SSH[@]}" -O exit "$TARGET" 2>/dev/null || true; }
trap cleanup EXIT

command -v docker >/dev/null || { echo "Нужен Docker на этой машине." >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker не запущен: откройте Docker Desktop." >&2; exit 1; }

step 1/6 "Сборка образов под $PLATFORM"
if [[ "${SKIP_BUILD:-}" == 1 ]]; then
  echo "Пропущено (SKIP_BUILD=1)"
else
  # Свой тег :vps — локальные образы :local для docker compose up на этой машине не трогаем.
  docker buildx build --platform "$PLATFORM" -f apps/api/Dockerfile -t employee-registry/api:vps --load .
  docker buildx build --platform "$PLATFORM" -f apps/web/Dockerfile -t employee-registry/web:vps --load .
fi

step 2/6 "Подготовка сервера $HOST"
if [[ "${SKIP_SETUP:-}" == 1 ]]; then
  echo "Пропущено (SKIP_SETUP=1)"
else
  "${SSH[@]}" "$TARGET" 'bash -s' <deploy/server-setup.sh
fi

step 3/6 "Загрузка образов на сервер"
docker save employee-registry/api:vps employee-registry/web:vps | gzip -1 |
  "${SSH[@]}" "$TARGET" 'gunzip | docker load'

step 4/6 "Файлы конфигурации → $REMOTE_DIR"
TAR_OPTS=()
# tar в macOS иначе добавляет служебные файлы ._* и расширенные атрибуты.
if [[ "$(tar --version 2>/dev/null)" == *bsdtar* ]]; then TAR_OPTS=(--no-mac-metadata --no-xattrs); fi
COPYFILE_DISABLE=1 tar -c "${TAR_OPTS[@]}" -f - \
  docker-compose.yml deploy/docker-compose.vps.yml deploy/Caddyfile infra/postgres/init |
  "${SSH[@]}" "$TARGET" "mkdir -p '$REMOTE_DIR' && tar -x --no-same-owner -f - -C '$REMOTE_DIR'"

step 5/6 "Настройки стенда (.env)"
if "${SSH[@]}" "$TARGET" "test -f '$REMOTE_DIR/.env'"; then
  echo "На сервере уже есть .env — оставляю как есть (пароли и данные сохраняются)."
  DOMAIN="$("${SSH[@]}" "$TARGET" "sed -n 's/^SITE_ADDRESS=//p' '$REMOTE_DIR/.env'")"
else
  # Пароли демо-пользователей — те же, что в .env.example и README: их вводят проверяющие.
  demo() { sed -n "s/^$1=//p" .env.example; }
  secret() { openssl rand -hex 24; }
  "${SSH[@]}" "$TARGET" "umask 077 && cat >'$REMOTE_DIR/.env'" <<EOF
# Создано deploy/deploy.sh $(date '+%Y-%m-%d %H:%M'). Файл только для root.
# Подключает дополнение для VPS: на сервере достаточно 'docker compose ps / logs / up -d'.
COMPOSE_FILE=docker-compose.yml:deploy/docker-compose.vps.yml

# Адрес сайта: по нему Caddy получает сертификат HTTPS.
SITE_ADDRESS=$DOMAIN
# nginx доступен только с самого сервера; снаружи — через Caddy по HTTPS.
WEB_PORT=127.0.0.1:8080
COOKIE_SECURE=true

POSTGRES_DB=employee_registry
POSTGRES_USER=registry_owner
POSTGRES_PASSWORD=$(secret)
DB_APP_PASSWORD=$(secret)
REDIS_PASSWORD=$(secret)

# Демо-анкеты и демо-пользователи для проверяющих. Все данные вымышлены.
SEED_DEMO=true
DEMO_ADMIN_PASSWORD=$(demo DEMO_ADMIN_PASSWORD)
DEMO_HR_PASSWORD=$(demo DEMO_HR_PASSWORD)
DEMO_VIEWER_PASSWORD=$(demo DEMO_VIEWER_PASSWORD)
DEMO_FORCE_PASSWORD_CHANGE=false

# Память PostgreSQL для сервера с 1 ГБ. Для 2 ГБ: 256MB и 1GB, для 4 ГБ: 512MB и 2GB.
PG_SHARED_BUFFERS=128MB
PG_EFFECTIVE_CACHE_SIZE=384MB
EOF
  echo "Создан $REMOTE_DIR/.env со случайными паролями БД и Redis."
fi

step 6/6 "Запуск"
"${SSH[@]}" "$TARGET" "cd '$REMOTE_DIR' && docker compose up -d --no-build --remove-orphans --wait --wait-timeout 300 && docker image prune -f >/dev/null && docker compose ps --format 'table {{.Service}}\t{{.Status}}'"

URL="https://$DOMAIN"
printf '\nПроверяю %s (первый выпуск сертификата — до минуты)…\n' "$URL"
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 "$URL/api/v1/health/live" >/dev/null 2>&1; then
    printf '\n\033[1;32mГотово: %s\033[0m\n' "$URL"
    echo "Вход: admin / kadrovik / viewer — пароли как в README."
    echo "Swagger: $URL/api/docs"
    exit 0
  fi
  sleep 3
done

cat >&2 <<EOF

Стенд запущен, но $URL пока не отвечает по HTTPS. Проверьте:
  - домен указывает на IP сервера (для sslip.io — всегда);
  - журнал Caddy:  ssh $TARGET 'cd $REMOTE_DIR && docker compose logs caddy --tail 50'
  - порты 80 и 443 не закрыты межсетевым экраном в панели хостинга.
EOF
exit 1
