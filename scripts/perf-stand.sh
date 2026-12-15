#!/bin/sh
# Отдельный стенд для замеров: свой проект compose, свои тома, порт 8090.
# Рабочая БД не затрагивается.
#   scripts/perf-stand.sh up      — поднять стенд и загрузить N анкет (по умолчанию 1 000 000)
#   scripts/perf-stand.sh down    — остановить и удалить стенд вместе с данными
set -eu
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME=employee-registry-perf
export WEB_PORT=8090
# Нагрузочный прогон идёт с одной машины: общий лимит запросов на адрес снимаем только здесь.
export RATE_LIMIT_PER_IP_PER_MINUTE=10000000
N="${N:-1000000}"

case "${1:-up}" in
  up)
    docker compose up --build -d --wait --wait-timeout 300
    echo "Загрузка $N анкет…"
    docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v n='"$N" < infra/perf/load-employees.sql
    echo "Стенд: http://localhost:$WEB_PORT"
    ;;
  down)
    docker compose down --volumes
    ;;
  *)
    echo "Использование: $0 up|down" >&2
    exit 2
    ;;
esac
