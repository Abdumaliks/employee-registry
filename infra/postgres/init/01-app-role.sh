#!/bin/sh
# Выполняется один раз при создании пустой БД (docker-entrypoint-initdb.d).
# Создаёт пользователя приложения registry_app с минимальными правами:
#   - не суперпользователь, не может создавать БД и роли;
#   - не может создавать объекты в схеме public (DDL — только у владельца схемы).
# Права на таблицы выдаёт миграция init-schema.
set -eu

: "${DB_APP_PASSWORD:?задайте DB_APP_PASSWORD}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v db_name="$POSTGRES_DB" -v app_password="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE registry_app LOGIN PASSWORD :'app_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT 100;
REVOKE ALL ON DATABASE :"db_name" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db_name" TO registry_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
-- Время в БД — UTC; даты без времени от часового пояса не зависят.
ALTER DATABASE :"db_name" SET timezone TO 'UTC';
SQL
