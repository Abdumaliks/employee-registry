-- Планы типовых запросов API на большом объёме данных.
--   psql -f explain.sql
-- Запросы повторяют те, что строит API (employee-search.sql.ts, employee.read.ts).
\set ON_ERROR_STOP on
\pset pager off

\echo '=== 1. Поиск по части ФИО, редкое значение (триграммный индекс)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT e.id, e.last_name, e.first_name FROM employees e
 WHERE e.search_name LIKE '%шухратовна%'
 ORDER BY e.last_name, e.first_name, e.id LIMIT 21;

\echo '=== 1а. Поиск по части ФИО, частое значение (совпадает 5% таблицы — худший случай для синтетических данных)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT e.id, e.last_name, e.first_name FROM employees e
 WHERE e.search_name LIKE '%каримова нигора%'
 ORDER BY e.last_name, e.first_name, e.id LIMIT 21;

\echo '=== 2. Фильтр: подразделение с вложенными + статус, сортировка по дате приёма (убыв.)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT e.id FROM employees e
 WHERE e.department_id IN (WITH RECURSIVE tree AS (
         SELECT id FROM ref_departments WHERE id = ANY('{2}'::int[])
         UNION SELECT c.id FROM ref_departments c JOIN tree ON c.parent_id = tree.id) SELECT id FROM tree)
   AND e.status_id = ANY('{1}'::int[])
 ORDER BY e.hire_date DESC, e.id DESC LIMIT 21;

\echo '=== 3. Глубокая страница по курсору (после 500 000 записей): так же быстро, как первая'
SELECT last_name AS c0, first_name AS c1, id AS c2 FROM employees ORDER BY last_name, first_name, id OFFSET 500000 LIMIT 1 \gset
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT e.id FROM employees e
 WHERE (e.last_name, e.first_name, e.id) > (:'c0', :'c1', :'c2'::uuid)
 ORDER BY e.last_name, e.first_name, e.id LIMIT 21;

\echo '=== 3а. Для сравнения: та же страница через OFFSET'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT e.id FROM employees e ORDER BY e.last_name, e.first_name, e.id OFFSET 500000 LIMIT 21;

\echo '=== 4. Количество найденных с потолком 10 001 (вместо точного COUNT по миллиону)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT count(*) FROM (SELECT 1 FROM employees e WHERE e.status_id = ANY('{1}'::int[]) LIMIT 10001) t;

\echo '=== 4а. Для сравнения: точный COUNT'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT count(*) FROM employees e WHERE e.status_id = ANY('{1}'::int[]);

\echo '=== 5. Точный поиск: ПИНФЛ и табельный номер'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT id FROM employees WHERE pinfl = '30000000500001';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT id FROM employees WHERE personnel_number = '500000';

\echo '=== 6. Фильтр по дочерней таблице: район в любом адресе'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT e.id FROM employees e
 WHERE EXISTS (SELECT 1 FROM employee_addresses a WHERE a.employee_id = e.id AND a.district_id = ANY('{100}'::int[]))
 ORDER BY e.last_name, e.first_name, e.id LIMIT 21;

\echo '=== 7. Диапазон оклада + сортировка по окладу'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT e.id FROM employees e WHERE e.salary BETWEEN 20000000 AND 21000000 ORDER BY e.salary, e.id LIMIT 21;

\echo '=== Размеры'
SELECT relname AS "таблица", pg_size_pretty(pg_total_relation_size(relid)) AS "с индексами"
  FROM pg_catalog.pg_statio_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 6;
