import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Исходная схема БД.
 *
 * Соглашения:
 *  - справочники — таблицы ref_*: целочисленный id, устойчивый code, признак is_active;
 *    записи не удаляются, а деактивируются;
 *  - анкеты — uuid v7 (упорядочен по времени, не перебирается);
 *  - даты без времени — date, моменты времени — timestamptz, деньги — numeric(14,2);
 *  - все внешние ключи — ON DELETE RESTRICT (кроме дочерних строк анкеты);
 *  - правила контроля, которые можно выразить в БД, продублированы ограничениями CHECK,
 *    UNIQUE и FOREIGN KEY: некорректные данные не запишутся даже в обход приложения.
 *    Номера правил (L09 и т. п.) — см. docs/CONTROLS.md.
 */
export class InitSchema1765700000000 implements MigrationInterface {
  name = 'InitSchema1765700000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

    // ------------------------------------------------------------------
    // Справочники
    // ------------------------------------------------------------------
    await q.query(`
      CREATE TABLE ref_genders (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(1)   NOT NULL UNIQUE CHECK (code IN ('M', 'F')),
        name        varchar(50)  NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_genders IS 'Справочник: пол';

      CREATE TABLE ref_countries (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        char(2)      NOT NULL UNIQUE CHECK (code ~ '^[A-Z]{2}$'),
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_countries IS 'Справочник: страны (ISO 3166-1)';
      COMMENT ON COLUMN ref_countries.code IS 'Код страны ISO 3166-1 alpha-2';

      CREATE TABLE ref_regions (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_regions IS 'Справочник: регионы Узбекистана';
      COMMENT ON COLUMN ref_regions.code IS 'Код СОАТО';

      CREATE TABLE ref_districts (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        region_id   integer      NOT NULL REFERENCES ref_regions (id) ON DELETE RESTRICT,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0,
        -- Нужен для составного внешнего ключа (район, регион) в адресах: правило L09.
        CONSTRAINT ref_districts_id_region_uq UNIQUE (id, region_id)
      );
      CREATE INDEX ref_districts_region_idx ON ref_districts (region_id);
      COMMENT ON TABLE ref_districts IS 'Справочник: районы и города Узбекистана';

      CREATE TABLE ref_marital_statuses (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_marital_statuses IS 'Справочник: семейное положение';

      CREATE TABLE ref_document_types (
        id                integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code              varchar(30)  NOT NULL UNIQUE,
        name              varchar(150) NOT NULL,
        series_pattern    varchar(100) NOT NULL,
        series_hint       varchar(100) NOT NULL,
        number_pattern    varchar(100) NOT NULL,
        number_hint       varchar(100) NOT NULL,
        holder            varchar(10)  NOT NULL CHECK (holder IN ('citizen', 'foreigner', 'any')),
        min_age_at_issue  smallint     CHECK (min_age_at_issue BETWEEN 0 AND 100),
        is_active         boolean      NOT NULL DEFAULT true,
        sort_order        integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_document_types IS 'Справочник: документы, удостоверяющие личность';
      COMMENT ON COLUMN ref_document_types.series_pattern IS 'Регулярное выражение серии (правило L05)';
      COMMENT ON COLUMN ref_document_types.holder IS 'Кому выдаётся: citizen — гражданам РУз, foreigner — иностранцам (правило L06)';

      CREATE TABLE ref_address_types (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_address_types IS 'Справочник: виды адресов (регистрация, фактический)';

      CREATE TABLE ref_departments (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(200) NOT NULL,
        parent_id   integer      REFERENCES ref_departments (id) ON DELETE RESTRICT,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0,
        CONSTRAINT ref_departments_not_self_parent CHECK (parent_id IS NULL OR parent_id <> id)
      );
      CREATE INDEX ref_departments_parent_idx ON ref_departments (parent_id);
      COMMENT ON TABLE ref_departments IS 'Справочник: подразделения (иерархия)';

      CREATE TABLE ref_positions (
        id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code          varchar(30)   NOT NULL UNIQUE,
        name          varchar(200)  NOT NULL,
        is_executive  boolean       NOT NULL DEFAULT false,
        salary_min    numeric(14,2) NOT NULL,
        salary_max    numeric(14,2) NOT NULL,
        is_active     boolean       NOT NULL DEFAULT true,
        sort_order    integer       NOT NULL DEFAULT 0,
        CONSTRAINT ref_positions_salary_range CHECK (salary_min > 0 AND salary_min <= salary_max)
      );
      COMMENT ON TABLE ref_positions IS 'Справочник: должности (штатное расписание)';
      COMMENT ON COLUMN ref_positions.is_executive IS 'Руководитель, заместитель, главбух, руководитель обособленного подразделения: испытание до 6 месяцев (ст. 130 ТК)';
      COMMENT ON COLUMN ref_positions.salary_min IS 'Вилка оклада, сум (правило L17)';

      CREATE TABLE ref_employment_types (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        max_rate    numeric(3,2) NOT NULL CHECK (max_rate > 0 AND max_rate <= 1),
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_employment_types IS 'Справочник: виды занятости';
      COMMENT ON COLUMN ref_employment_types.max_rate IS 'Наибольшая ставка (правило L18, политика организации)';

      CREATE TABLE ref_contract_types (
        id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code           varchar(30)  NOT NULL UNIQUE,
        name           varchar(100) NOT NULL,
        is_fixed_term  boolean      NOT NULL,
        is_active      boolean      NOT NULL DEFAULT true,
        sort_order     integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_contract_types IS 'Справочник: типы трудовых договоров';

      CREATE TABLE ref_work_rates (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(50)  NOT NULL,
        value       numeric(3,2) NOT NULL UNIQUE CHECK (value > 0 AND value <= 1),
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_work_rates IS 'Справочник: ставки';

      CREATE TABLE ref_work_schedules (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_work_schedules IS 'Справочник: графики работы';

      CREATE TABLE ref_employee_statuses (
        id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code          varchar(30)  NOT NULL UNIQUE,
        name          varchar(100) NOT NULL,
        is_dismissed  boolean      NOT NULL DEFAULT false,
        is_active     boolean      NOT NULL DEFAULT true,
        sort_order    integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_employee_statuses IS 'Справочник: статусы сотрудников';

      CREATE TABLE ref_dismissal_reasons (
        id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code         varchar(30)  NOT NULL UNIQUE,
        name         varchar(200) NOT NULL,
        legal_basis  varchar(100),
        is_active    boolean      NOT NULL DEFAULT true,
        sort_order   integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_dismissal_reasons IS 'Справочник: основания прекращения трудового договора';

      CREATE TABLE ref_education_levels (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_education_levels IS 'Справочник: уровни образования';

      CREATE TABLE ref_languages (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(3)   NOT NULL UNIQUE CHECK (code ~ '^[a-z]{2,3}$'),
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_languages IS 'Справочник: языки (ISO 639-1)';

      CREATE TABLE ref_language_levels (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_language_levels IS 'Справочник: уровни владения языком';

      CREATE TABLE ref_military_statuses (
        id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code           varchar(30)  NOT NULL UNIQUE,
        name           varchar(150) NOT NULL,
        is_registered  boolean      NOT NULL,
        is_active      boolean      NOT NULL DEFAULT true,
        sort_order     integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_military_statuses IS 'Справочник: отношение к воинской обязанности';

      CREATE TABLE ref_military_ranks (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_military_ranks IS 'Справочник: воинские звания';

      CREATE TABLE ref_relation_types (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_relation_types IS 'Справочник: степени родства';

      CREATE TABLE ref_banks (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        char(5)      NOT NULL UNIQUE CHECK (code ~ '^[0-9]{5}$'),
        name        varchar(200) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_banks IS 'Справочник: банки';
      COMMENT ON COLUMN ref_banks.code IS 'МФО банка';

      CREATE TABLE ref_roles (
        id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code        varchar(30)  NOT NULL UNIQUE,
        name        varchar(100) NOT NULL,
        is_active   boolean      NOT NULL DEFAULT true,
        sort_order  integer      NOT NULL DEFAULT 0
      );
      COMMENT ON TABLE ref_roles IS 'Справочник: роли пользователей системы';
    `);

    // ------------------------------------------------------------------
    // Пользователи системы и сессии
    // ------------------------------------------------------------------
    await q.query(`
      CREATE TABLE users (
        id                    uuid         PRIMARY KEY DEFAULT uuidv7(),
        username              varchar(50)  NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9._-]{3,50}$'),
        full_name             varchar(150) NOT NULL,
        password_hash         varchar(255) NOT NULL,
        role_id               integer      NOT NULL REFERENCES ref_roles (id) ON DELETE RESTRICT,
        is_active             boolean      NOT NULL DEFAULT true,
        must_change_password  boolean      NOT NULL DEFAULT true,
        failed_login_count    smallint     NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
        locked_until          timestamptz,
        password_changed_at   timestamptz,
        last_login_at         timestamptz,
        created_at            timestamptz  NOT NULL DEFAULT now(),
        updated_at            timestamptz  NOT NULL DEFAULT now()
      );
      CREATE INDEX users_role_idx ON users (role_id);
      COMMENT ON TABLE users IS 'Пользователи системы';
      COMMENT ON COLUMN users.password_hash IS 'Хеш пароля (scrypt), сам пароль не хранится';

      CREATE TABLE refresh_sessions (
        id                   uuid         PRIMARY KEY DEFAULT uuidv7(),
        user_id              uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        family_id            uuid         NOT NULL,
        token_hash           char(64)     NOT NULL UNIQUE,
        expires_at           timestamptz  NOT NULL,
        absolute_expires_at  timestamptz  NOT NULL,
        last_used_at         timestamptz,
        revoked_at           timestamptz,
        revoke_reason        varchar(30),
        replaced_by          uuid         REFERENCES refresh_sessions (id) ON DELETE SET NULL,
        user_agent           varchar(300),
        ip                   inet,
        created_at           timestamptz  NOT NULL DEFAULT now(),
        CONSTRAINT refresh_sessions_expiry CHECK (expires_at <= absolute_expires_at)
      );
      CREATE INDEX refresh_sessions_user_idx ON refresh_sessions (user_id);
      CREATE INDEX refresh_sessions_family_idx ON refresh_sessions (family_id);
      COMMENT ON TABLE refresh_sessions IS 'Сессии: хеши refresh-токенов, ротация и отзыв цепочки';
      COMMENT ON COLUMN refresh_sessions.token_hash IS 'SHA-256 токена; сам токен не хранится';
    `);

    // ------------------------------------------------------------------
    // Анкеты сотрудников
    // ------------------------------------------------------------------
    await q.query(`
      CREATE SEQUENCE employee_personnel_number_seq START 1;

      CREATE TABLE employees (
        id                          uuid          PRIMARY KEY DEFAULT uuidv7(),
        personnel_number            varchar(10)   NOT NULL UNIQUE
                                    DEFAULT lpad(nextval('employee_personnel_number_seq')::text, 6, '0'),

        -- А. Личные данные
        last_name                   varchar(50)   NOT NULL CHECK (length(last_name) >= 2),
        first_name                  varchar(50)   NOT NULL CHECK (length(first_name) >= 2),
        middle_name                 varchar(50),
        no_middle_name              boolean       NOT NULL DEFAULT false,
        birth_date                  date          NOT NULL CHECK (birth_date >= DATE '1900-01-01'),
        gender_id                   integer       NOT NULL REFERENCES ref_genders (id) ON DELETE RESTRICT,
        citizenship_id              integer       NOT NULL REFERENCES ref_countries (id) ON DELETE RESTRICT,
        birth_country_id            integer       NOT NULL REFERENCES ref_countries (id) ON DELETE RESTRICT,
        birth_place                 varchar(150)  NOT NULL,
        marital_status_id           integer       NOT NULL REFERENCES ref_marital_statuses (id) ON DELETE RESTRICT,
        children_count              smallint      NOT NULL CHECK (children_count BETWEEN 0 AND 20),

        -- Б. Идентификаторы
        pinfl                       char(14)      NOT NULL UNIQUE CHECK (pinfl ~ '^[1-6][0-9]{13}$'),
        inn                         char(9)       UNIQUE CHECK (inn ~ '^[0-9]{9}$'),

        -- В. Контакты
        mobile_phone                varchar(13)   NOT NULL UNIQUE CHECK (mobile_phone ~ '^\\+998[1-9][0-9]{8}$'),
        extra_phone                 varchar(13)   CHECK (extra_phone ~ '^\\+998[1-9][0-9]{8}$'),
        personal_email              varchar(254)  UNIQUE CHECK (personal_email = lower(personal_email)),
        work_email                  varchar(254)  UNIQUE CHECK (work_email = lower(work_email)),
        actual_same_as_registration boolean       NOT NULL,

        -- Г. Трудоустройство
        department_id               integer       NOT NULL REFERENCES ref_departments (id) ON DELETE RESTRICT,
        position_id                 integer       NOT NULL REFERENCES ref_positions (id) ON DELETE RESTRICT,
        employment_type_id          integer       NOT NULL REFERENCES ref_employment_types (id) ON DELETE RESTRICT,
        contract_type_id            integer       NOT NULL REFERENCES ref_contract_types (id) ON DELETE RESTRICT,
        contract_number             varchar(30)   NOT NULL UNIQUE,
        contract_date               date          NOT NULL,
        hire_date                   date          NOT NULL,
        contract_end_date           date,
        probation_months            smallint      NOT NULL CHECK (probation_months BETWEEN 0 AND 6),
        salary                      numeric(14,2) NOT NULL CHECK (salary > 0),
        work_rate_id                integer       NOT NULL REFERENCES ref_work_rates (id) ON DELETE RESTRICT,
        work_schedule_id            integer       NOT NULL REFERENCES ref_work_schedules (id) ON DELETE RESTRICT,
        manager_id                  uuid          REFERENCES employees (id) ON DELETE RESTRICT,
        status_id                   integer       NOT NULL REFERENCES ref_employee_statuses (id) ON DELETE RESTRICT,
        dismissal_date              date,
        dismissal_reason_id         integer       REFERENCES ref_dismissal_reasons (id) ON DELETE RESTRICT,

        -- Ж. Воинский учёт
        military_status_id          integer       REFERENCES ref_military_statuses (id) ON DELETE RESTRICT,
        military_rank_id            integer       REFERENCES ref_military_ranks (id) ON DELETE RESTRICT,
        military_ticket_number      varchar(20),

        -- И. Банковские реквизиты
        bank_id                     integer       REFERENCES ref_banks (id) ON DELETE RESTRICT,
        bank_account                char(20)      CHECK (bank_account ~ '^[0-9]{20}$'),

        -- К. Прочее
        note                        varchar(1000),

        -- Поиск по ФИО: нижний регистр, «ё» = «е». Вычисляется самой БД.
        search_name                 text GENERATED ALWAYS AS (
                                      lower(translate(
                                        last_name || ' ' || first_name || ' ' || coalesce(middle_name, ''),
                                        'Ёё', 'Ее'))
                                    ) STORED,

        -- Служебные поля
        version                     integer       NOT NULL DEFAULT 1 CHECK (version >= 1),
        created_at                  timestamptz   NOT NULL DEFAULT now(),
        updated_at                  timestamptz   NOT NULL DEFAULT now(),
        created_by                  uuid          REFERENCES users (id) ON DELETE RESTRICT,
        updated_by                  uuid          REFERENCES users (id) ON DELETE RESTRICT,

        -- Логический контроль на уровне БД (номера правил — docs/CONTROLS.md)
        CONSTRAINT employees_middle_name_l04 CHECK (
          (no_middle_name AND middle_name IS NULL) OR (NOT no_middle_name AND middle_name IS NOT NULL)),
        CONSTRAINT employees_extra_phone_l11 CHECK (extra_phone IS NULL OR extra_phone <> mobile_phone),
        CONSTRAINT employees_contract_date_l13 CHECK (contract_date <= hire_date),
        CONSTRAINT employees_contract_end_l14 CHECK (contract_end_date IS NULL OR contract_end_date > hire_date),
        CONSTRAINT employees_dismissal_pair_l19 CHECK ((dismissal_date IS NULL) = (dismissal_reason_id IS NULL)),
        CONSTRAINT employees_dismissal_date_l20 CHECK (dismissal_date IS NULL OR dismissal_date >= hire_date),
        CONSTRAINT employees_manager_l21 CHECK (manager_id IS NULL OR manager_id <> id),
        CONSTRAINT employees_bank_pair_l27 CHECK ((bank_id IS NULL) = (bank_account IS NULL)),
        CONSTRAINT employees_military_l25 CHECK (
          military_status_id IS NOT NULL OR (military_rank_id IS NULL AND military_ticket_number IS NULL))
      );
      COMMENT ON TABLE employees IS 'Анкеты сотрудников';
      COMMENT ON COLUMN employees.personnel_number IS 'Табельный номер, присваивается системой';
      COMMENT ON COLUMN employees.pinfl IS 'ПИНФЛ: 14 цифр';
      COMMENT ON COLUMN employees.version IS 'Версия для оптимистичной блокировки (правило S08)';
      COMMENT ON COLUMN employees.search_name IS 'ФИО для поиска: нижний регистр, ё = е';

      -- Внешние ключи: индексы для соединений и для проверки при изменении справочников.
      CREATE INDEX employees_gender_idx            ON employees (gender_id);
      CREATE INDEX employees_citizenship_idx       ON employees (citizenship_id);
      CREATE INDEX employees_birth_country_idx     ON employees (birth_country_id);
      CREATE INDEX employees_marital_status_idx    ON employees (marital_status_id);
      CREATE INDEX employees_position_idx          ON employees (position_id);
      CREATE INDEX employees_employment_type_idx   ON employees (employment_type_id);
      CREATE INDEX employees_contract_type_idx     ON employees (contract_type_id);
      CREATE INDEX employees_work_rate_idx         ON employees (work_rate_id);
      CREATE INDEX employees_work_schedule_idx     ON employees (work_schedule_id);
      CREATE INDEX employees_manager_idx           ON employees (manager_id) WHERE manager_id IS NOT NULL;
      CREATE INDEX employees_dismissal_reason_idx  ON employees (dismissal_reason_id) WHERE dismissal_reason_id IS NOT NULL;
      CREATE INDEX employees_military_status_idx   ON employees (military_status_id) WHERE military_status_id IS NOT NULL;
      CREATE INDEX employees_military_rank_idx     ON employees (military_rank_id) WHERE military_rank_id IS NOT NULL;
      CREATE INDEX employees_bank_idx              ON employees (bank_id) WHERE bank_id IS NOT NULL;
      CREATE INDEX employees_created_by_idx        ON employees (created_by);
      CREATE INDEX employees_updated_by_idx        ON employees (updated_by);

      -- Частые фильтры списка: подразделение и статус вместе.
      CREATE INDEX employees_department_status_idx ON employees (department_id, status_id);
      CREATE INDEX employees_status_idx            ON employees (status_id);

      -- Сортировка списка и пагинация по ключу: (поле сортировки, id).
      CREATE INDEX employees_name_sort_idx         ON employees (last_name, first_name, id);
      CREATE INDEX employees_hire_date_sort_idx    ON employees (hire_date, id);
      CREATE INDEX employees_birth_date_idx        ON employees (birth_date, id);
      CREATE INDEX employees_salary_idx            ON employees (salary, id);
      CREATE INDEX employees_created_at_idx        ON employees (created_at, id);

      -- Поиск «содержит» по ФИО: триграммный индекс.
      CREATE INDEX employees_search_name_trgm_idx  ON employees USING gin (search_name gin_trgm_ops);
    `);

    await q.query(`
      CREATE TABLE employee_documents (
        id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        employee_id  uuid          NOT NULL UNIQUE REFERENCES employees (id) ON DELETE CASCADE,
        type_id      integer       NOT NULL REFERENCES ref_document_types (id) ON DELETE RESTRICT,
        series       varchar(10)   NOT NULL CHECK (series ~ '^[A-Z0-9]*$'),
        number       varchar(20)   NOT NULL CHECK (number ~ '^[A-Z0-9]+$'),
        issue_date   date          NOT NULL,
        expiry_date  date          NOT NULL,
        issued_by    varchar(200)  NOT NULL,
        CONSTRAINT employee_documents_unique_s03 UNIQUE (type_id, series, number),
        CONSTRAINT employee_documents_expiry_l08 CHECK (expiry_date > issue_date)
      );
      CREATE INDEX employee_documents_number_idx ON employee_documents (number);
      COMMENT ON TABLE employee_documents IS 'Документ, удостоверяющий личность';

      CREATE TABLE employee_addresses (
        id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        employee_id      uuid          NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
        address_type_id  integer       NOT NULL REFERENCES ref_address_types (id) ON DELETE RESTRICT,
        region_id        integer       NOT NULL REFERENCES ref_regions (id) ON DELETE RESTRICT,
        district_id      integer       NOT NULL,
        street           varchar(200)  NOT NULL,
        house            varchar(20)   NOT NULL,
        apartment        varchar(20),
        postal_code      char(6)       CHECK (postal_code ~ '^[0-9]{6}$'),
        CONSTRAINT employee_addresses_one_per_type UNIQUE (employee_id, address_type_id),
        -- Правило L09: район обязан принадлежать указанному региону.
        CONSTRAINT employee_addresses_district_l09 FOREIGN KEY (district_id, region_id)
          REFERENCES ref_districts (id, region_id) ON DELETE RESTRICT
      );
      CREATE INDEX employee_addresses_region_idx   ON employee_addresses (region_id);
      CREATE INDEX employee_addresses_district_idx ON employee_addresses (district_id, region_id);
      COMMENT ON TABLE employee_addresses IS 'Адреса сотрудника: регистрации и фактический';

      CREATE TABLE employee_education (
        id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        employee_id      uuid          NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
        level_id         integer       NOT NULL REFERENCES ref_education_levels (id) ON DELETE RESTRICT,
        institution      varchar(200)  NOT NULL,
        specialty        varchar(200),
        graduation_year  smallint      NOT NULL CHECK (graduation_year BETWEEN 1900 AND 2100),
        diploma_number   varchar(30),
        sort_order       smallint      NOT NULL DEFAULT 0
      );
      CREATE INDEX employee_education_employee_idx ON employee_education (employee_id);
      CREATE INDEX employee_education_level_idx    ON employee_education (level_id);
      COMMENT ON TABLE employee_education IS 'Образование сотрудника';

      CREATE TABLE employee_languages (
        employee_id  uuid     NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
        language_id  integer  NOT NULL REFERENCES ref_languages (id) ON DELETE RESTRICT,
        level_id     integer  NOT NULL REFERENCES ref_language_levels (id) ON DELETE RESTRICT,
        -- Правило L23: один язык — одна запись.
        PRIMARY KEY (employee_id, language_id)
      );
      CREATE INDEX employee_languages_language_idx ON employee_languages (language_id);
      CREATE INDEX employee_languages_level_idx    ON employee_languages (level_id);
      COMMENT ON TABLE employee_languages IS 'Владение языками';

      CREATE TABLE employee_emergency_contacts (
        id                integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        employee_id       uuid          NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
        full_name         varchar(150)  NOT NULL,
        relation_type_id  integer       NOT NULL REFERENCES ref_relation_types (id) ON DELETE RESTRICT,
        phone             varchar(13)   NOT NULL CHECK (phone ~ '^\\+998[1-9][0-9]{8}$'),
        sort_order        smallint      NOT NULL DEFAULT 0
      );
      CREATE INDEX employee_emergency_contacts_employee_idx ON employee_emergency_contacts (employee_id);
      CREATE INDEX employee_emergency_contacts_relation_idx ON employee_emergency_contacts (relation_type_id);
      COMMENT ON TABLE employee_emergency_contacts IS 'Контактные лица на экстренный случай';
    `);

    // ------------------------------------------------------------------
    // Журнал аудита: только добавление, секции по месяцам
    // ------------------------------------------------------------------
    await q.query(`
      CREATE TABLE audit_log (
        id           bigint GENERATED ALWAYS AS IDENTITY,
        occurred_at  timestamptz  NOT NULL DEFAULT now(),
        user_id      uuid,
        action       varchar(30)  NOT NULL,
        entity_type  varchar(30)  NOT NULL,
        entity_id    varchar(64),
        changes      jsonb,
        request_id   varchar(64),
        ip           inet,
        PRIMARY KEY (id, occurred_at)
      ) PARTITION BY RANGE (occurred_at);
      COMMENT ON TABLE audit_log IS 'Журнал аудита: кто, когда, что сделал. Только добавление.';
      COMMENT ON COLUMN audit_log.user_id IS 'Без внешнего ключа намеренно: журнал независим от таблицы пользователей';

      CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id, occurred_at DESC);
      CREATE INDEX audit_log_user_idx   ON audit_log (user_id, occurred_at DESC);

      -- Секция для записей вне заранее созданных месяцев: запись никогда не теряется.
      CREATE TABLE audit_log_default PARTITION OF audit_log DEFAULT;

      -- Создаёт секцию журнала на месяц, если её ещё нет.
      CREATE FUNCTION audit_log_ensure_partition(month_start date) RETURNS void
      LANGUAGE plpgsql AS $fn$
      DECLARE
        from_ts date := date_trunc('month', month_start)::date;
        to_ts   date := (date_trunc('month', month_start) + interval '1 month')::date;
        part    text := format('audit_log_%s', to_char(from_ts, 'YYYY_MM'));
      BEGIN
        IF to_regclass(part) IS NULL THEN
          EXECUTE format(
            'CREATE TABLE %I PARTITION OF audit_log FOR VALUES FROM (%L) TO (%L)',
            part, from_ts, to_ts);
        END IF;
      END
      $fn$;

      SELECT audit_log_ensure_partition((date '2026-01-01' + make_interval(months => m))::date)
      FROM generate_series(0, 23) AS m;

      -- Изменять и удалять записи журнала запрещено — даже владельцу схемы.
      CREATE FUNCTION audit_log_forbid_change() RETURNS trigger
      LANGUAGE plpgsql AS $fn$
      BEGIN
        RAISE EXCEPTION 'Журнал аудита нельзя изменять или удалять'
          USING ERRCODE = 'insufficient_privilege';
      END
      $fn$;

      CREATE TRIGGER audit_log_no_update_delete
        BEFORE UPDATE OR DELETE ON audit_log
        FOR EACH ROW EXECUTE FUNCTION audit_log_forbid_change();
    `);

    // ------------------------------------------------------------------
    // Права пользователя приложения (роль создаётся при инициализации БД)
    // ------------------------------------------------------------------
    await q.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'registry_app') THEN
          GRANT USAGE ON SCHEMA public TO registry_app;
          -- Справочники и всё остальное: чтение.
          GRANT SELECT ON ALL TABLES IN SCHEMA public TO registry_app;
          -- Данные анкет и пользователей: запись.
          GRANT INSERT, UPDATE, DELETE ON
            employees, employee_documents, employee_addresses, employee_education,
            employee_languages, employee_emergency_contacts, users, refresh_sessions
            TO registry_app;
          -- Журнал: только добавление (изменение и удаление запрещены и правами, и триггером).
          GRANT INSERT ON audit_log TO registry_app;
          GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO registry_app;
          GRANT EXECUTE ON FUNCTION audit_log_ensure_partition(date) TO registry_app;
        END IF;
      END
      $$;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE IF EXISTS audit_log CASCADE;
      DROP FUNCTION IF EXISTS audit_log_forbid_change();
      DROP FUNCTION IF EXISTS audit_log_ensure_partition(date);
      DROP TABLE IF EXISTS employee_emergency_contacts, employee_languages, employee_education,
        employee_addresses, employee_documents, employees CASCADE;
      DROP SEQUENCE IF EXISTS employee_personnel_number_seq;
      DROP TABLE IF EXISTS refresh_sessions, users CASCADE;
      DROP TABLE IF EXISTS ref_roles, ref_banks, ref_relation_types, ref_military_ranks,
        ref_military_statuses, ref_language_levels, ref_languages, ref_education_levels,
        ref_dismissal_reasons, ref_employee_statuses, ref_work_schedules, ref_work_rates,
        ref_contract_types, ref_employment_types, ref_positions, ref_departments,
        ref_address_types, ref_document_types, ref_marital_statuses, ref_districts,
        ref_regions, ref_countries, ref_genders CASCADE;
    `);
  }
}
