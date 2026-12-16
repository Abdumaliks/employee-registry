# Как вносить типовые изменения

Шпаргалка для сопровождения: что и где менять. Каждый пункт заканчивается тестом.

## Добавить реквизит анкеты

Пример: «Номер СНИЛС» (необязательный, 11 цифр).

1. **Миграция** — новый файл в `apps/api/src/database/migrations/`, затем строка в `migrations/index.ts`:
   ```sql
   ALTER TABLE employees ADD COLUMN snils char(11) UNIQUE CHECK (snils ~ '^[0-9]{11}$');
   COMMENT ON COLUMN employees.snils IS 'СНИЛС';
   ```
   Применённые миграции не изменяются — только новая.
2. **Схема анкеты** — `packages/shared/src/employee/schema.ts`: поле в `employeeBaseSchema`
   (готовые строители — в `fields.ts`).
3. **Запись и чтение** — `apps/api/src/employees/employee.persistence.ts` (`employeeColumns`)
   и `employee.read.ts` (колонка в `SELECT_EMPLOYEE` и в объекте `data`).
4. **Поиск** — фильтр в `EMPLOYEE_FILTERS` (`shared/employee/search.ts`) и его SQL в `FILTER_SQL`
   (`employee-search.sql.ts`). Пока SQL не добавлен, проект не скомпилируется.
5. **Форма и просмотр** — поле в нужном разделе `apps/web/src/features/employees/form/sections.tsx`,
   подпись в `features/employees/field-labels.ts`, строка в `pages/EmployeeViewPage.tsx`.
6. **Тесты** — `makeValidEmployee` в `shared/src/testing/fixtures.ts`; e2e-тест поиска сам потребует значение
   для нового фильтра (`matching` в `apps/api/test/employees.e2e-spec.ts`).

## Добавить справочник

1. Миграция: таблица `ref_<имя>` по образцу соседних (id, code, name, is_active, sort_order) и данные.
2. Тип записи и имя — `packages/shared/src/dictionaries.ts` (`DictionaryMap`, `DICTIONARY_NAMES`, `DICTIONARY_TITLES`).
3. Таблица и колонки — `apps/api/src/dictionaries/dictionary-tables.ts`; загрузка — `load-dictionaries.ts`.
4. Права на чтение выдаются миграцией (`GRANT SELECT ON ALL TABLES` выполняется заново в новой миграции).
5. Тест: `database.e2e-spec.ts` — количество записей.

## Добавить правило логического контроля

1. Код — `packages/shared/src/employee/rules.ts`, следующий свободный номер (`L29`), комментарий с сутью и основанием.
2. Каталог — `employee/catalog.ts`; тест каталога не даст забыть.
3. Тесты «нарушено / соблюдено» — `employee/rules.spec.ts`.
4. Если правило выражается в БД — ограничение `CHECK` новой миграцией и тест в `database.e2e-spec.ts`.
5. `pnpm docs:controls` — обновить `docs/CONTROLS.md`.

Форма и API получат правило автоматически: это один и тот же код.

## Добавить роль или право

1. Право — `PERMISSIONS` и `PERMISSION_LIST` в `packages/shared/src/auth.ts`.
2. Роль — справочник `ref_roles` (миграция) и `ROLE_CODES`.
3. Маршрут — декоратор `@RequirePermission('...')`. Без него маршрут закрыт (тест перебирает все маршруты).

## Добавить воронку в колонку таблицы

Воронка — меню колонки «как в Excel» (`apps/web/src/shared/ui/funnel/`). Колонке Ant Design её даёт `withFunnel(column, config)`.

- **Таблица, которую листает сервер** (список анкет): воронка пишет параметры поиска API.
  Колонка → запись в `features/employees/search/list-funnels.ts`: текст — `textFunnel` (параметр `<имя>`
  и условие `<имя>Op`), дата — `dateFunnel` (`<имя>From` / `<имя>To`), справочник — `listFunnel`
  (список идентификаторов). Новое условие для фильтра API не нужно: у всех текстовых и точных фильтров оно уже есть.
- **Таблица, где загружены все строки** (пользователи): колонка → строка в массиве `ClientColumn`
  для `useClientFunnels` — вид (`text`, `date`, `number`), значения строки и порядок.

Проверка: `apps/web/e2e/employee-flow.spec.ts` — «Воронки колонок»; логика — `funnel-logic.spec.ts`.

## Изменить норму закона

Нормы Трудового кодекса — в `packages/shared/src/labor-law.ts` со ссылками на статьи. Правила и подсказки формы
берут значения оттуда.
