#!/bin/sh
# Офлайн-пакет для запуска в закрытом контуре (без доступа в интернет).
# На машине с интернетом:
#   scripts/make-offline-bundle.sh            -> offline/employee-registry-offline.tar.gz
# На машине без интернета:
#   tar -xzf employee-registry-offline.tar.gz && cd employee-registry-offline
#   docker load -i images.tar
#   cp .env.example .env    # задать свои пароли
#   docker compose up -d
set -eu
cd "$(dirname "$0")/.."

OUT=offline/employee-registry-offline
rm -rf "$OUT" && mkdir -p "$OUT/infra/postgres"

echo "Сборка образов приложения…"
docker compose build
for image in postgres:18-alpine redis:8-alpine; do
  docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
done

echo "Сохранение образов…"
docker save -o "$OUT/images.tar" \
  employee-registry/api:local employee-registry/web:local postgres:18-alpine redis:8-alpine

cp docker-compose.yml .env.example "$OUT/"
cp -R infra/postgres/init "$OUT/infra/postgres/"
cat > "$OUT/README.txt" <<'TXT'
Кадровая программа — запуск без доступа в интернет

1. docker load -i images.tar
2. cp .env.example .env   и задайте свои пароли (POSTGRES_PASSWORD, DB_APP_PASSWORD, REDIS_PASSWORD, DEMO_*).
   Для работы за HTTPS: COOKIE_SECURE=true.
3. docker compose up -d
4. Откройте http://<адрес сервера>:8080

Интерфейс и API не обращаются к внешним адресам: шрифты системные, документация API отдаётся самим сервером.
Ключи подписи JWT создаются при первом запуске в томе jwtkeys. Схема БД и справочники — сервисом migrate.
TXT

tar -czf offline/employee-registry-offline.tar.gz -C offline employee-registry-offline
rm -rf "$OUT"
ls -lh offline/employee-registry-offline.tar.gz
