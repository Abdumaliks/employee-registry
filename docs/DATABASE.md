# База данных

PostgreSQL 18. Схема создаётся и изменяется только миграциями
(`apps/api/src/database/migrations`), написанными на SQL. `synchronize` выключен.

## Схема

```mermaid
erDiagram
    employees ||--|| employee_documents : "документ"
    employees ||--|{ employee_addresses : "адреса"
    employees ||--|{ employee_education : "образование"
    employees ||--o{ employee_languages : "языки"
    employees ||--|{ employee_emergency_contacts : "контактные лица"
    employees }o--o| employees : "руководитель"

    employees }o--|| ref_genders : ""
    employees }o--|| ref_countries : "гражданство, страна рождения"
    employees }o--|| ref_marital_statuses : ""
    employees }o--|| ref_departments : ""
    employees }o--|| ref_positions : ""
    employees }o--|| ref_employment_types : ""
    employees }o--|| ref_contract_types : ""
    employees }o--|| ref_work_rates : ""
    employees }o--|| ref_work_schedules : ""
    employees }o--|| ref_employee_statuses : ""
    employees }o--o| ref_dismissal_reasons : ""
    employees }o--o| ref_military_statuses : ""
    employees }o--o| ref_military_ranks : ""
    employees }o--o| ref_banks : ""

    employee_documents }o--|| ref_document_types : ""
    employee_addresses }o--|| ref_address_types : ""
    employee_addresses }o--|| ref_districts : "(район, регион)"
    ref_districts }o--|| ref_regions : ""
    employee_education }o--|| ref_education_levels : ""
    employee_languages }o--|| ref_languages : ""
    employee_languages }o--|| ref_language_levels : ""
    employee_emergency_contacts }o--|| ref_relation_types : ""
    ref_departments }o--o| ref_departments : "вышестоящее"

    users }o--|| ref_roles : ""
    users ||--o{ refresh_sessions : "сессии"
    employees }o--o| users : "создал, изменил"

    employees {
        uuid id PK "uuid v7"
        varchar personnel_number UK "табельный номер"
        varchar last_name
        varchar first_name
        varchar middle_name
        date birth_date
        char pinfl UK "14 цифр"
        char inn UK
        varchar mobile_phone UK "E.164"
        varchar contract_number UK
        date hire_date
        numeric salary "14,2"
        text search_name "вычисляемое, для поиска"
        integer version "оптимистичная блокировка"
    }
    employee_documents {
        integer id PK
        uuid employee_id FK,UK
        integer type_id FK
        varchar series "UK вместе с type_id и number"
        varchar number
        date issue_date
        date expiry_date
    }
    employee_addresses {
        integer id PK
        uuid employee_id FK
        integer address_type_id FK
        integer region_id FK
        integer district_id FK
    }
    audit_log {
        bigint id PK
        timestamptz occurred_at PK "ключ секционирования"
        uuid user_id
        varchar action
        varchar entity_type
        varchar entity_id
        jsonb changes
    }
```

## Соглашения

| Что                   | Как                                                                   | Почему                                                                        |
| --------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Ключи анкет           | `uuid`, генерирует БД функцией `uuidv7()`                             | Упорядочены по времени (вставка в конец индекса), не перебираются как 1, 2, 3 |
| Ключи справочников    | `integer` + устойчивый `code`                                         | Компактные внешние ключи; `code` не меняется при переименовании               |
| Даты без времени      | `date`                                                                | Дата рождения — день в календаре, а не момент; не зависит от часового пояса   |
| Моменты времени       | `timestamptz`                                                         | Хранится в UTC                                                                |
| Деньги                | `numeric(14,2)`                                                       | Без ошибок округления float                                                   |
| Удаление справочников | Запрещено (`ON DELETE RESTRICT`), запись деактивируется (`is_active`) | Старые анкеты ссылаются на старые значения                                    |
| Комментарии           | `COMMENT ON` к таблицам и важным колонкам, на русском                 | Схема понятна из самой БД                                                     |

## Справочники

23 таблицы `ref_*`. Каждое значение, выбираемое в анкете из списка, — запись справочника.

| Справочник                                       | Записей  | Источник                                                           |
| ------------------------------------------------ | -------- | ------------------------------------------------------------------ |
| Регионы, районы и города                         | 14 и 205 | Классификатор СОАТО (stat.uz), с учётом изменений по 2026 год      |
| Страны                                           | 250      | ISO 3166-1, названия — Unicode CLDR                                |
| Банки                                            | 35       | Перечень коммерческих банков ЦБ РУз (12.2026), МФО головных офисов |
| Языки                                            | 19       | ISO 639                                                            |
| Должности, подразделения                         | пример   | Настраиваются под организацию                                      |
| Остальные (пол, статусы, типы договоров и т. д.) | 2–13     | `reference-data/basic.ts`                                          |

Логический контроль опирается на признаки записей, а не на названия. Например,
`ref_contract_types.is_fixed_term` определяет, нужна ли дата окончания договора, а
`ref_positions.salary_min` и `salary_max` задают вилку оклада. Поведение меняется данными, без правки кода.

## Контроль данных на уровне БД

Последний рубеж: даже прямой `INSERT` или `UPDATE` в обход приложения не запишет некорректные данные.
Номера правил — в [CONTROLS.md](CONTROLS.md).

| Механизм      | Примеры                                                                                                                                                                            |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NOT NULL`    | Все обязательные реквизиты                                                                                                                                                         |
| `CHECK`       | Формат ПИНФЛ, телефона, счёта, индекса; дата договора не позже приёма (L13); дата увольнения не раньше приёма (L20); банк и счёт вместе (L27); руководитель не сам сотрудник (L21) |
| `UNIQUE`      | ПИНФЛ, ИНН, телефон, e-mail, номер договора, документ (тип + серия + номер)                                                                                                        |
| `FOREIGN KEY` | Все ссылки на справочники. Составной ключ `(district_id, region_id)` гарантирует, что район принадлежит региону (L09)                                                              |
| `PRIMARY KEY` | `employee_languages (employee_id, language_id)` — язык не повторяется (L23)                                                                                                        |

Каждое ограничение проверено интеграционным тестом: `apps/api/test/database.e2e-spec.ts`.

## Индексы

| Индекс                                                                 | Для чего                                                               |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| B-tree на каждом внешнем ключе                                         | Соединения со справочниками; проверка ссылок при изменении справочника |
| `(last_name, first_name, id)`, `(hire_date, id)`, `(salary, id)` и др. | Сортировка списка и пагинация по ключу                                 |
| `(department_id, status_id)`                                           | Частый фильтр: сотрудники подразделения с заданным статусом            |
| GIN `pg_trgm` по `search_name`                                         | Поиск «содержит» по ФИО без полного просмотра таблицы                  |
| Частичные `WHERE … IS NOT NULL`                                        | Для необязательных ссылок: индекс меньше и быстрее                     |

Замеры планов запросов на миллионе анкет — в `PERFORMANCE.md`.

## Пользователи БД и права

| Пользователь                     | Права                                                                               | Используется                       |
| -------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------- |
| Владелец схемы (`POSTGRES_USER`) | DDL                                                                                 | Только миграции (сервис `migrate`) |
| `registry_app`                   | Чтение всех таблиц; запись анкет, пользователей, сессий; только добавление в журнал | API                                |

Пользователь приложения не может создавать, изменять и удалять таблицы, изменять справочники,
изменять и удалять записи журнала. Если в API найдётся уязвимость, схема и журнал останутся целы.

## Журнал аудита

- Только добавление: `UPDATE` и `DELETE` запрещены правами и триггером. Изменить запись не может даже владелец схемы.
- Секционирован по месяцам (`PARTITION BY RANGE (occurred_at)`): старые месяцы отключаются и архивируются
  целиком, без `DELETE` по миллионам строк. Секции создаёт функция `audit_log_ensure_partition`;
  на непредусмотренный месяц есть секция по умолчанию — запись не теряется.

## Миграции и данные

```bash
# В Docker Compose миграции применяются автоматически сервисом migrate.
# Локально:
pnpm infra:up
pnpm --filter @employee-registry/api build
node apps/api/dist/database/migrate.js
```

При `SEED_DEMO=true` пустая БД заполняется 200 демо-анкетами. Все данные вымышлены, а каждая анкета
проходит ту же проверку, что и ввод пользователя.
