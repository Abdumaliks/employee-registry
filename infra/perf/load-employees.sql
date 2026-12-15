-- Генерация N анкет для замеров производительности (по умолчанию 1 000 000).
--   psql -v n=1000000 -f load-employees.sql
-- Данные проходят все ограничения БД (CHECK, UNIQUE, FOREIGN KEY), но создаются
-- в обход приложения — это нагрузочный набор, а не демо-данные. Все данные вымышлены.
\set ON_ERROR_STOP on
\if :{?n}
\else
  \set n 1000000
\endif
\timing on

BEGIN;

-- Справочники с порядковыми номерами: выбор «по кругу» без случайных обращений.
CREATE TEMP TABLE d_dist AS SELECT row_number() OVER (ORDER BY id) - 1 AS rn, id, region_id FROM ref_districts;
CREATE TEMP TABLE d_dep  AS SELECT row_number() OVER (ORDER BY id) - 1 AS rn, id FROM ref_departments;
CREATE TEMP TABLE d_pos  AS SELECT row_number() OVER (ORDER BY id) - 1 AS rn, id, salary_min, salary_max FROM ref_positions WHERE NOT is_executive;
SELECT count(*) AS dist_n FROM d_dist \gset
SELECT count(*) AS dep_n FROM d_dep \gset
SELECT count(*) AS pos_n FROM d_pos \gset

CREATE TEMP TABLE gen AS
SELECT i,
       (ARRAY['Каримов','Рахимов','Юсупов','Алиев','Мирзаев','Хасанов','Усманов','Абдуллаев','Исмаилов','Назаров',
              'Турсунов','Саидов','Эргашев','Холматов','Ахмедов','Султанов','Иванов','Петров','Смирнов','Ким'])[1 + i % 20]
         || CASE WHEN i % 2 = 0 THEN 'а' ELSE '' END AS last_name,
       CASE WHEN i % 2 = 0
            THEN (ARRAY['Нигора','Дильноза','Мадина','Гульнора','Шахноза','Камола','Севара','Малика','Зарина','Феруза'])[1 + (i / 2) % 10]
            ELSE (ARRAY['Азиз','Бобур','Жасур','Шерзод','Рустам','Улугбек','Тимур','Фаррух','Санжар','Акмал'])[1 + (i / 2) % 10]
       END AS first_name,
       CASE WHEN i % 2 = 0 THEN 'Рустамовна' ELSE 'Алишерович' END AS middle_name,
       (date '1965-01-01' + ((i::bigint * 7919) % 13500)::int) AS birth_date,
       CASE WHEN i % 2 = 0 THEN 'F' ELSE 'M' END AS gender
FROM generate_series(1, :n) AS i;

INSERT INTO employees (
  last_name, first_name, middle_name, birth_date, gender_id, citizenship_id, birth_country_id, birth_place,
  marital_status_id, children_count, pinfl, inn, mobile_phone, actual_same_as_registration,
  department_id, position_id, employment_type_id, contract_type_id, contract_number, contract_date, hire_date,
  probation_months, salary, work_rate_id, work_schedule_id, status_id, dismissal_date, dismissal_reason_id,
  military_status_id, bank_id, bank_account)
SELECT g.last_name, g.first_name, g.middle_name, g.birth_date,
       (SELECT id FROM ref_genders WHERE code = g.gender),
       (SELECT id FROM ref_countries WHERE code = 'UZ'),
       (SELECT id FROM ref_countries WHERE code = 'UZ'),
       'город Ташкент',
       (SELECT id FROM ref_marital_statuses ORDER BY id LIMIT 1 OFFSET g.i % 4),
       g.i % 5,
       -- ПИНФЛ уникален и проходит CHECK формата (контрольную цифру БД не проверяет).
       (CASE WHEN g.gender = 'M' THEN '3' ELSE '4' END) || lpad(g.i::text, 13, '0'),
       '6' || lpad(g.i::text, 8, '0'),
       '+99877' || lpad(g.i::text, 7, '0'),
       true,
       dep.id, pos.id,
       (SELECT id FROM ref_employment_types WHERE code = 'MAIN'),
       (SELECT id FROM ref_contract_types WHERE code = 'INDEFINITE'),
       'LOAD-' || g.i,
       hire.d, hire.d,
       g.i % 4,
       round(pos.salary_min + (pos.salary_max - pos.salary_min) * ((g.i % 100) / 100.0), -5),
       (SELECT id FROM ref_work_rates WHERE code = 'R100'),
       (SELECT id FROM ref_work_schedules WHERE code = 'FIVE_DAY'),
       CASE WHEN g.i % 12 = 0 THEN (SELECT id FROM ref_employee_statuses WHERE code = 'DISMISSED')
            ELSE (SELECT id FROM ref_employee_statuses WHERE code = 'ACTIVE') END,
       CASE WHEN g.i % 12 = 0 THEN hire.d + 30 ELSE NULL END,
       CASE WHEN g.i % 12 = 0 THEN (SELECT id FROM ref_dismissal_reasons ORDER BY id LIMIT 1) ELSE NULL END,
       CASE WHEN g.gender = 'M' THEN (SELECT id FROM ref_military_statuses WHERE code = 'NOT_LIABLE') ELSE NULL END,
       NULL, NULL
FROM gen g
JOIN d_dep dep ON dep.rn = g.i % :dep_n
JOIN d_pos pos ON pos.rn = g.i % :pos_n
CROSS JOIN LATERAL (SELECT least(g.birth_date + interval '22 years' + ((g.i % 4000) || ' days')::interval,
                                 current_date - 40)::date AS d) hire;

-- Дочерние строки: документ, адрес регистрации, образование, язык, контактное лицо.
INSERT INTO employee_documents (employee_id, type_id, series, number, issue_date, expiry_date, issued_by)
SELECT e.id, (SELECT id FROM ref_document_types WHERE code = 'UZ_ID_CARD'), 'LD',
       lpad(substr(e.contract_number, 6), 7, '0'),
       e.birth_date + interval '17 years', e.birth_date + interval '27 years', 'Отдел внутренних дел'
FROM employees e WHERE e.contract_number LIKE 'LOAD-%';

INSERT INTO employee_addresses (employee_id, address_type_id, region_id, district_id, street, house)
SELECT e.id, (SELECT id FROM ref_address_types WHERE code = 'REGISTRATION'), d.region_id, d.id,
       'улица Амира Темура', (1 + substr(e.contract_number, 6)::int % 120)::text
FROM employees e
JOIN d_dist d ON d.rn = substr(e.contract_number, 6)::int % :dist_n
WHERE e.contract_number LIKE 'LOAD-%';

INSERT INTO employee_education (employee_id, level_id, institution, graduation_year)
SELECT e.id, (SELECT id FROM ref_education_levels WHERE code = 'HIGHER_BACHELOR'),
       'Национальный университет Узбекистана', extract(year FROM e.birth_date)::int + 22
FROM employees e WHERE e.contract_number LIKE 'LOAD-%';

INSERT INTO employee_languages (employee_id, language_id, level_id)
SELECT e.id, (SELECT id FROM ref_languages WHERE code = 'uz'), (SELECT id FROM ref_language_levels WHERE code = 'NATIVE')
FROM employees e WHERE e.contract_number LIKE 'LOAD-%';

INSERT INTO employee_emergency_contacts (employee_id, full_name, relation_type_id, phone)
SELECT e.id, 'Контактное Лицо', (SELECT id FROM ref_relation_types WHERE code = 'SPOUSE'),
       '+99878' || lpad(substr(e.contract_number, 6), 7, '0')
FROM employees e WHERE e.contract_number LIKE 'LOAD-%';

COMMIT;

-- Свежая статистика для планировщика.
ANALYZE;
SELECT count(*) AS employees FROM employees;
SELECT pg_size_pretty(pg_database_size(current_database())) AS database_size;
