import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  collectRefKeys,
  createDictionaryLookup,
  EMPLOYEE_EXPORT_LIMIT,
  maskValue,
  normalizeExactFilter,
  roleHasPermission,
  SEARCH_COUNT_LIMIT,
  SEARCH_DEFAULT_LIMIT,
  SENSITIVE_FILTERS,
  SENSITIVE_SORTS,
  todayIn,
  validateEmployee,
  type CheckUniqueRequest,
  type CheckUniqueResponse,
  type EmployeeData,
  type EmployeeExportQuery,
  type EmployeeExportResult,
  type EmployeeHistoryEntry,
  type EmployeeListItem,
  type EmployeeSaveResult,
  type EmployeeSearchQuery,
  type EmployeeSearchResult,
  type EmployeeView,
  type FieldIssue,
  type RuleContext,
} from '@employee-registry/shared';
import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/errors/api.exception.js';
import type { RequestUser } from '../common/security/request-user.js';
import { queryRows } from '../database/sql.js';
import { DictionariesService } from '../dictionaries/dictionaries.service.js';
import type { Queryable } from '../dictionaries/load-dictionaries.js';
import { REDIS } from '../redis/redis.token.js';
import { diffEmployees } from './employee-diff.js';
import { insertEmployee, updateEmployee } from './employee.persistence.js';
import { loadEmployee, type StoredEmployee } from './employee.read.js';
import {
  cursorCondition,
  cursorSelect,
  decodeCursor,
  encodeCursor,
  filterConditions,
  orderBy,
  quickSearchCondition,
  quickSearchKind,
  sortAliasSelect,
  sortColumnList,
  orderByAlias,
  SqlParams,
} from './employee-search.sql.js';
import { transactionWithRetry } from '../database/transaction.js';

export interface RequestContext {
  user: RequestUser;
  requestId: string | null;
  ip: string | null;
}

const IDEMPOTENCY_TTL_SECONDS = 24 * 3_600;

@Injectable()
export class EmployeesService {
  private readonly logger = new Logger('Анкеты');

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly dictionaries: DictionariesService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Создание ----------

  /**
   * Создаёт анкету: реквизитный и логический контроль (тот же код, что в форме),
   * затем проверки, которым нужна БД (уникальность, руководитель), и запись
   * анкеты вместе с журналом аудита в одной транзакции.
   *
   * Idempotency-Key: повтор того же запроса (например, после обрыва сети) вернёт
   * уже созданную анкету, а не создаст вторую.
   */
  async create(
    input: unknown,
    ctx: RequestContext,
    idempotencyKey?: string,
  ): Promise<EmployeeSaveResult> {
    const idemKey = idempotencyKey ? `idem:employee:${ctx.user.id}:${idempotencyKey}` : null;
    if (idemKey) {
      const previous = await this.idempotencyClaim(idemKey);
      if (previous) return previous;
    }
    try {
      const { data, warnings } = await this.validate(input, { employeeId: null });
      const result = await transactionWithRetry(this.db, async (tx) => {
        await this.checkServerRules(tx, data, null);
        const created = await insertEmployee(tx, data, ctx.user.id);
        await this.audit.record(
          {
            action: 'EMPLOYEE_CREATE',
            entityType: 'employee',
            entityId: created.id,
            userId: ctx.user.id,
            changes: diffEmployees(null, data),
            requestId: ctx.requestId,
            ip: ctx.ip,
          },
          tx,
        );
        return { id: created.id, personnelNumber: created.personnelNumber, version: 1, warnings };
      });
      if (idemKey) await this.idempotencyStore(idemKey, result);
      return result;
    } catch (error) {
      if (idemKey) await this.redis.del(idemKey).catch(() => undefined);
      throw error;
    }
  }

  // ---------- Изменение ----------

  /**
   * Изменяет анкету при совпадении версии (оптимистичная блокировка): если её
   * успел изменить кто-то другой, сохранение отклоняется с 409, а не затирает
   * чужие изменения. Строка блокируется до конца транзакции.
   */
  async update(
    id: string,
    expectedVersion: number,
    input: unknown,
    ctx: RequestContext,
  ): Promise<EmployeeSaveResult> {
    const current = await loadEmployee(this.db, id);
    if (!current) throw new ApiException(404, 'NOT_FOUND', 'Анкета не найдена');
    if (current.version !== expectedVersion) throw this.versionConflict();

    const { data, warnings } = await this.validate(input, {
      employeeId: id,
      previousRefIds: collectRefKeys(current.data),
    });

    return transactionWithRetry(this.db, async (tx) => {
      const locked = await loadEmployee(tx, id, true);
      if (!locked) throw new ApiException(404, 'NOT_FOUND', 'Анкета не найдена');
      if (locked.version !== expectedVersion) throw this.versionConflict();
      await this.checkServerRules(tx, data, id);

      const updated = await updateEmployee(tx, id, expectedVersion, data, ctx.user.id);
      if (!updated) throw this.versionConflict();
      const changes = diffEmployees(locked.data, data);
      await this.audit.record(
        {
          action: 'EMPLOYEE_UPDATE',
          entityType: 'employee',
          entityId: id,
          userId: ctx.user.id,
          changes,
          requestId: ctx.requestId,
          ip: ctx.ip,
        },
        tx,
      );
      return { id, personnelNumber: updated.personnelNumber, version: updated.version, warnings };
    });
  }

  // ---------- Просмотр ----------

  /** Анкета для просмотра. Без права на защищённые данные — с маскированием. Просмотр пишется в журнал. */
  async get(id: string, ctx: RequestContext): Promise<EmployeeView> {
    const stored = await loadEmployee(this.db, id);
    if (!stored) throw new ApiException(404, 'NOT_FOUND', 'Анкета не найдена');
    await this.audit.recordSafely({
      action: 'EMPLOYEE_VIEW',
      entityType: 'employee',
      entityId: id,
      userId: ctx.user.id,
      requestId: ctx.requestId,
      ip: ctx.ip,
    });
    return this.toView(stored, roleHasPermission(ctx.user.role, 'employees:read-sensitive'));
  }

  private toView(stored: StoredEmployee, sensitiveAllowed: boolean): EmployeeView {
    const { data } = stored;
    const view: EmployeeView = {
      id: stored.id,
      personnelNumber: stored.personnelNumber,
      version: stored.version,
      createdAt: stored.createdAt.toISOString(),
      updatedAt: stored.updatedAt.toISOString(),
      createdBy: stored.createdBy,
      updatedBy: stored.updatedBy,
      masked: !sensitiveAllowed,
      data,
    };
    if (sensitiveAllowed) return view;
    return {
      ...view,
      data: {
        ...data,
        pinfl: maskValue(data.pinfl, 4, 4),
        inn: data.inn === null ? null : maskValue(data.inn, 0, 3),
        document: { ...data.document, number: maskValue(data.document.number, 0, 3) },
        salary: null,
        bank: {
          ...data.bank,
          accountNumber:
            data.bank.accountNumber === null ? null : maskValue(data.bank.accountNumber, 0, 4),
        },
      },
    };
  }

  // ---------- Поиск ----------

  /**
   * Фильтры и сортировка по защищённым данным — только с правом на них: иначе наблюдатель подобрал бы
   * скрытое значение серией поисков. Общая проверка поиска и выгрузки.
   */
  private assertSearchAllowed(query: EmployeeExportQuery, ctx: RequestContext): boolean {
    const sensitiveAllowed = roleHasPermission(ctx.user.role, 'employees:read-sensitive');
    if (sensitiveAllowed) return true;
    const params = query as Record<string, unknown>;
    const used = Object.keys(params).filter(
      (key) =>
        params[key] !== undefined &&
        SENSITIVE_FILTERS.has(key.replace(/(From|To|Min|Max|Op)$/, '')),
    );
    if (used.length > 0 || (query.sort && SENSITIVE_SORTS.has(query.sort))) {
      throw new ApiException(
        403,
        'FORBIDDEN',
        'Недостаточно прав для поиска и сортировки по защищённым данным',
      );
    }
    return false;
  }

  async search(query: EmployeeSearchQuery, ctx: RequestContext): Promise<EmployeeSearchResult> {
    const sensitiveAllowed = this.assertSearchAllowed(query, ctx);
    const params = query as Record<string, unknown>;

    const sort = query.sort ?? 'lastName';
    const order = query.order ?? 'asc';
    const limit = query.limit ?? SEARCH_DEFAULT_LIMIT;

    const p = new SqlParams();
    const where = filterConditions(query, p);
    if (query.q) where.push(quickSearchCondition(query.q, p, sensitiveAllowed));
    const filterSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const filterParams = [...p.values];

    let cursorSql: string | null = null;
    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      if (!cursor || cursor.s !== sort || cursor.o !== order) {
        throw new ApiException(
          400,
          'VALIDATION_FAILED',
          'Некорректная позиция страницы: начните поиск заново',
        );
      }
      cursorSql = cursorCondition(cursor, p);
    }
    const pageConditions = cursorSql ? [...where, cursorSql] : where;
    const pageWhere = pageConditions.length > 0 ? `WHERE ${pageConditions.join(' AND ')}` : '';

    const listColumns = `${LIST_COLUMNS}, ${cursorSelect(sort)}`;
    const listJoins = LIST_JOINS;

    const pageSql = `
      SELECT ${listColumns}
        FROM employees e ${listJoins}
        ${pageWhere}
       ORDER BY ${orderBy(sort, order)}
       LIMIT ${limit + 1}`;
    // Точный COUNT(*) по миллиону строк дороже самого поиска: считаем до предела.
    const countSql = `SELECT count(*)::int AS n FROM (SELECT 1 FROM employees e ${filterSql} LIMIT ${SEARCH_COUNT_LIMIT + 1}) t`;

    let rows: ListRow[];
    let n: number;
    if (query.q && quickSearchKind(query.q, sensitiveAllowed) === 'name') {
      // Поиск по части ФИО. Совпадения с фамилией лежат в индексе сортировки одним куском,
      // и обход этого индекса «с начала» отбрасывает сотни тысяч строк (найдено на миллионе анкет).
      // Поэтому сначала собираем совпадения триграммным индексом (не больше предела подсчёта),
      // сортируем только их и заодно получаем количество — одним запросом.
      const foundSql = `
        WITH found AS MATERIALIZED (
          SELECT ${sortColumnList(sort)} FROM employees e ${filterSql} LIMIT ${SEARCH_COUNT_LIMIT + 1}
        ),
        page AS (
          SELECT e.id FROM found e ${cursorSql ? `WHERE ${cursorSql}` : ''}
           ORDER BY ${orderBy(sort, order)} LIMIT ${limit + 1}
        )
        SELECT t.total::text AS "foundTotal", r.*
          FROM (SELECT count(*) AS total FROM found) t
          LEFT JOIN LATERAL (
            SELECT ${listColumns}, ${sortAliasSelect(sort)}
              FROM page JOIN employees e ON e.id = page.id ${listJoins}
          ) r ON true
         ORDER BY ${orderByAlias(sort, order, 'r')}`;
      const found = await this.db.query<Record<string, unknown>[]>(foundSql, p.values);
      n = Number(found[0]?.foundTotal ?? 0);
      // Если совпадений больше предела, они плотные — обычный обход индекса сортировки быстр.
      rows =
        n <= SEARCH_COUNT_LIMIT
          ? found.filter(isListRow)
          : await this.db.query<ListRow[]>(pageSql, p.values);
    } else {
      const [pageRows, countRows] = await Promise.all([
        this.db.query<ListRow[]>(pageSql, p.values),
        this.db.query<{ n: number }[]>(countSql, filterParams),
      ]);
      rows = pageRows;
      n = countRows[0]?.n ?? 0;
    }

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const nextCursor =
      hasMore && last
        ? encodeCursor({
            s: sort,
            o: order,
            v: Object.keys(last)
              .filter((k) => k.startsWith('_c'))
              .map((k) => last[k] ?? ''),
          })
        : null;

    await this.audit.recordSafely({
      action: 'EMPLOYEE_SEARCH',
      entityType: 'employee',
      userId: ctx.user.id,
      // Только имена параметров: значения (например, ПИНФЛ) в журнал поиска не пишем.
      changes: {
        params: Object.keys(params).filter((k) => params[k] !== undefined && k !== 'cursor'),
      },
      requestId: ctx.requestId,
      ip: ctx.ip,
    });

    return {
      items: page.map(toListItem),
      nextCursor,
      total: { value: Math.min(n, SEARCH_COUNT_LIMIT), exact: n <= SEARCH_COUNT_LIMIT },
    };
  }

  // ---------- Выгрузка ----------

  /**
   * Всё найденное по тем же фильтрам и в том же порядке, что поиск, — одним запросом, до
   * EMPLOYEE_EXPORT_LIMIT строк. Раньше браузер обходил страницы поиска: 50 запросов на файл, каждый —
   * отдельная запись «поиск» в журнале и расход общего ограничения частоты запросов.
   */
  async export(query: EmployeeExportQuery, ctx: RequestContext): Promise<EmployeeExportResult> {
    const sensitiveAllowed = this.assertSearchAllowed(query, ctx);
    const params = query as Record<string, unknown>;
    const sort = query.sort ?? 'lastName';
    const order = query.order ?? 'asc';

    const p = new SqlParams();
    const where = filterConditions(query, p);
    if (query.q) where.push(quickSearchCondition(query.q, p, sensitiveAllowed));
    const filterSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const [rows, countRows] = await Promise.all([
      this.db.query<ListRow[]>(
        `SELECT ${LIST_COLUMNS}
           FROM employees e ${LIST_JOINS}
           ${filterSql}
          ORDER BY ${orderBy(sort, order)}
          LIMIT ${EMPLOYEE_EXPORT_LIMIT + 1}`,
        p.values,
      ),
      this.db.query<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM (SELECT 1 FROM employees e ${filterSql} LIMIT ${SEARCH_COUNT_LIMIT + 1}) t`,
        p.values,
      ),
    ]);
    const n = countRows[0]?.n ?? 0;
    const items = rows.slice(0, EMPLOYEE_EXPORT_LIMIT).map(toListItem);

    await this.audit.recordSafely({
      action: 'EMPLOYEE_EXPORT',
      entityType: 'employee',
      userId: ctx.user.id,
      // Как у поиска: имена параметров, без значений; и сколько строк ушло в файл.
      changes: {
        params: Object.keys(params).filter((k) => params[k] !== undefined),
        rows: items.length,
      },
      requestId: ctx.requestId,
      ip: ctx.ip,
    });

    return {
      items,
      total: { value: Math.min(n, SEARCH_COUNT_LIMIT), exact: n <= SEARCH_COUNT_LIMIT },
      truncated: rows.length > EMPLOYEE_EXPORT_LIMIT,
    };
  }

  // ---------- История ----------

  async history(id: string): Promise<EmployeeHistoryEntry[]> {
    const exists = await this.db.query<{ id: string }[]>(`SELECT id FROM employees WHERE id = $1`, [
      id,
    ]);
    if (exists.length === 0) throw new ApiException(404, 'NOT_FOUND', 'Анкета не найдена');
    const rows = await this.db.query<
      {
        occurredAt: Date;
        action: EmployeeHistoryEntry['action'];
        userId: string | null;
        fullName: string | null;
        changes: EmployeeHistoryEntry['changes'] | null;
      }[]
    >(
      `SELECT a.occurred_at AS "occurredAt", a.action, u.id AS "userId", u.full_name AS "fullName", a.changes
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
        WHERE a.entity_type = 'employee' AND a.entity_id = $1
          AND a.action IN ('EMPLOYEE_CREATE', 'EMPLOYEE_UPDATE')
        ORDER BY a.occurred_at DESC, a.id DESC
        LIMIT 200`,
      [id],
    );
    return rows.map((r) => ({
      occurredAt: r.occurredAt.toISOString(),
      action: r.action,
      user: r.userId ? { id: r.userId, fullName: r.fullName ?? '' } : null,
      changes: r.changes ?? {},
    }));
  }

  // ---------- Проверка уникальности при вводе ----------

  async checkUnique(req: CheckUniqueRequest, ctx: RequestContext): Promise<CheckUniqueResponse> {
    const p = new SqlParams();
    const exclude = req.excludeId ? ` AND e.id <> ${p.add(req.excludeId)}::uuid` : '';
    let condition: string;
    switch (req.field) {
      case 'document':
        if (!req.documentTypeId) {
          throw new ApiException(400, 'VALIDATION_FAILED', undefined, [
            { field: 'documentTypeId', code: 'invalid', message: 'Укажите тип документа' },
          ]);
        }
        condition = `EXISTS (SELECT 1 FROM employee_documents d WHERE d.employee_id = e.id
          AND d.type_id = ${p.add(req.documentTypeId)} AND d.series = ${p.add((req.documentSeries ?? '').replace(/\s/g, '').toUpperCase())}
          AND d.number = ${p.add(req.value.replace(/\s/g, '').toUpperCase())})`;
        break;
      case 'personalEmail':
      case 'workEmail': {
        const v = p.add(req.value.toLowerCase());
        condition = `(e.personal_email = ${v} OR e.work_email = ${v})`;
        break;
      }
      case 'mobilePhone':
        condition = `e.mobile_phone = ${p.add(normalizeExactFilter('mobilePhone', req.value))}`;
        break;
      case 'pinfl':
        condition = `e.pinfl = ${p.add(req.value.replace(/\D/g, ''))}`;
        break;
      case 'inn':
        condition = `e.inn = ${p.add(req.value.replace(/\D/g, ''))}`;
        break;
      case 'contractNumber':
        condition = `e.contract_number = ${p.add(req.value.replace(/\s+/g, ' ').trim())}`;
        break;
    }
    const rows = await this.db.query<{ id: string; personnelNumber: string; fullName: string }[]>(
      `SELECT e.id, e.personnel_number AS "personnelNumber",
              e.last_name || ' ' || e.first_name || coalesce(' ' || e.middle_name, '') AS "fullName"
         FROM employees e WHERE ${condition}${exclude} LIMIT 1`,
      p.values,
    );
    await this.audit.recordSafely({
      action: 'EMPLOYEE_CHECK_UNIQUE',
      entityType: 'employee',
      userId: ctx.user.id,
      changes: { field: req.field, found: rows.length > 0 },
      requestId: ctx.requestId,
      ip: ctx.ip,
    });
    const found = rows[0];
    return found ? { unique: false, employee: found } : { unique: true };
  }

  // ---------- Внутреннее ----------

  /** Реквизитный и логический контроль: тот же код, что выполняет форма. */
  private async validate(
    input: unknown,
    extra: Pick<RuleContext, 'employeeId' | 'previousRefIds'>,
  ): Promise<{ data: EmployeeData; warnings: FieldIssue[] }> {
    const { data: dictionaries } = await this.dictionaries.getAll();
    const result = validateEmployee(input, {
      today: todayIn(),
      dictionaries: createDictionaryLookup(dictionaries),
      ...extra,
    });
    if (!result.ok) throw new ApiException(400, 'VALIDATION_FAILED', undefined, result.errors);
    return { data: result.data, warnings: result.warnings };
  }

  /**
   * Правила, которым нужна БД (S01–S07): уникальность реквизитов и руководитель.
   * Проверяются до записи, чтобы показать все конфликты сразу; ограничения UNIQUE
   * в БД остаются последним рубежом на случай одновременных запросов.
   */
  private async checkServerRules(
    db: Queryable,
    e: EmployeeData,
    selfId: string | null,
  ): Promise<void> {
    const issues: FieldIssue[] = [];
    const emails = [e.personalEmail, e.workEmail].filter((v): v is string => v !== null);
    const rows = await queryRows<{
      pinfl: boolean;
      inn: boolean;
      phone: boolean;
      personalEmail: boolean;
      workEmail: boolean;
      contract: boolean;
    }>(
      db,
      `SELECT e.pinfl = $1 AS pinfl, coalesce(e.inn = $2, false) AS inn, e.mobile_phone = $3 AS phone,
              coalesce($4::text IS NOT NULL AND $4 IN (e.personal_email, e.work_email), false) AS "personalEmail",
              coalesce($5::text IS NOT NULL AND $5 IN (e.personal_email, e.work_email), false) AS "workEmail",
              e.contract_number = $6 AS contract
         FROM employees e
        WHERE (e.pinfl = $1 OR e.inn = $2 OR e.mobile_phone = $3 OR e.contract_number = $6
               OR e.personal_email = ANY($7::text[]) OR e.work_email = ANY($7::text[]))
          AND ($8::uuid IS NULL OR e.id <> $8::uuid)
        LIMIT 20`,
      [
        e.pinfl,
        e.inn,
        e.mobilePhone,
        e.personalEmail,
        e.workEmail,
        e.contractNumber,
        emails,
        selfId,
      ],
    );
    const any = (key: keyof (typeof rows)[number]) => rows.some((r) => r[key]);
    if (any('pinfl'))
      issues.push({
        field: 'pinfl',
        code: 'S01',
        message: 'Сотрудник с таким ПИНФЛ уже зарегистрирован',
      });
    if (any('inn'))
      issues.push({
        field: 'inn',
        code: 'S02',
        message: 'Сотрудник с таким ИНН уже зарегистрирован',
      });
    if (any('phone'))
      issues.push({
        field: 'mobilePhone',
        code: 'S04',
        message: 'Этот номер телефона уже указан в другой анкете',
      });
    if (any('personalEmail'))
      issues.push({
        field: 'personalEmail',
        code: 'S05',
        message: 'Этот адрес электронной почты уже указан в другой анкете',
      });
    if (any('workEmail'))
      issues.push({
        field: 'workEmail',
        code: 'S05',
        message: 'Этот адрес электронной почты уже указан в другой анкете',
      });
    if (any('contract'))
      issues.push({
        field: 'contractNumber',
        code: 'S06',
        message: 'Трудовой договор с таким номером уже зарегистрирован',
      });

    const docs = await db.query<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM employee_documents
        WHERE type_id = $1 AND series = $2 AND number = $3 AND ($4::uuid IS NULL OR employee_id <> $4::uuid)`,
      [e.document.typeId, e.document.series, e.document.number, selfId],
    );
    if ((docs[0]?.n ?? 0) > 0) {
      issues.push({
        field: 'document.number',
        code: 'S03',
        message: 'Документ с такими серией и номером уже указан в другой анкете',
      });
    }

    if (e.managerId !== null) {
      const managerIssue = await this.checkManager(db, e.managerId, selfId);
      if (managerIssue) issues.push(managerIssue);
    }

    if (issues.length > 0) {
      const onlyDuplicates = issues.every((i) => /^S0[1-6]$/.test(i.code));
      throw new ApiException(
        onlyDuplicates ? 409 : 422,
        onlyDuplicates ? 'DUPLICATE' : 'VALIDATION_FAILED',
        undefined,
        issues,
      );
    }
  }

  /** S07: руководитель существует, не уволен и не подчинён самому сотруднику (нет цикла). */
  private async checkManager(
    db: Queryable,
    managerId: string,
    selfId: string | null,
  ): Promise<FieldIssue | null> {
    const rows = await db.query<{ isDismissed: boolean }[]>(
      `SELECT s.is_dismissed AS "isDismissed" FROM employees e
         JOIN ref_employee_statuses s ON s.id = e.status_id WHERE e.id = $1`,
      [managerId],
    );
    const manager = rows[0];
    if (!manager) return { field: 'managerId', code: 'S07', message: 'Руководитель не найден' };
    if (manager.isDismissed)
      return { field: 'managerId', code: 'S07', message: 'Руководитель уволен — выберите другого' };
    if (selfId) {
      const cycle = await db.query<{ found: boolean }[]>(
        `WITH RECURSIVE chain AS (
           SELECT id, manager_id, 1 AS depth FROM employees WHERE id = $1
           UNION ALL
           SELECT e.id, e.manager_id, chain.depth + 1 FROM employees e
             JOIN chain ON e.id = chain.manager_id WHERE chain.depth < 50
         ) SELECT EXISTS (SELECT 1 FROM chain WHERE id = $2) AS found`,
        [managerId, selfId],
      );
      if (cycle[0]?.found) {
        return {
          field: 'managerId',
          code: 'S07',
          message: 'Выбранный руководитель подчинён этому сотруднику',
        };
      }
    }
    return null;
  }

  private versionConflict(): ApiException {
    return new ApiException(
      409,
      'VERSION_CONFLICT',
      'Анкета изменена другим пользователем. Обновите данные и повторите',
    );
  }

  /** Занимает ключ идемпотентности или возвращает результат первого запроса. */
  private async idempotencyClaim(key: string): Promise<EmployeeSaveResult | null> {
    try {
      const claimed = await this.redis.set(key, 'pending', 'EX', IDEMPOTENCY_TTL_SECONDS, 'NX');
      if (claimed === 'OK') return null;
      const stored = await this.redis.get(key);
      if (!stored || stored === 'pending') {
        throw new ApiException(409, 'DUPLICATE', 'Этот запрос уже обрабатывается');
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- значение записал этот же сервис
      return JSON.parse(stored) as EmployeeSaveResult;
    } catch (error) {
      if (error instanceof ApiException) throw error;
      // Redis недоступен: работаем без идемпотентности, от дублей защищают UNIQUE в БД.
      this.logger.warn(`Проверка Idempotency-Key пропущена: ${String(error)}`);
      return null;
    }
  }

  private async idempotencyStore(key: string, result: EmployeeSaveResult): Promise<void> {
    await this.redis
      .set(key, JSON.stringify(result), 'EX', IDEMPOTENCY_TTL_SECONDS)
      .catch(() => undefined);
  }
}

type ListRow = EmployeeListItem & Record<string, string>;

/** Колонки строки списка — общие для поиска и выгрузки (поиск добавляет к ним колонки курсора). */
const LIST_COLUMNS = `
  e.id, e.personnel_number AS "personnelNumber", e.last_name AS "lastName",
  e.first_name AS "firstName", e.middle_name AS "middleName", e.birth_date AS "birthDate",
  dep.name AS "departmentName", pos.name AS "positionName", st.name AS "statusName",
  st.is_dismissed AS "isDismissed", e.hire_date AS "hireDate", e.mobile_phone AS "mobilePhone"`;
const LIST_JOINS = `
  JOIN ref_departments dep ON dep.id = e.department_id
  JOIN ref_positions pos ON pos.id = e.position_id
  JOIN ref_employee_statuses st ON st.id = e.status_id`;

/** Строка ответа: только поля списка, без служебных колонок курсора. */
function toListItem(row: ListRow): EmployeeListItem {
  return {
    id: row.id,
    personnelNumber: row.personnelNumber,
    lastName: row.lastName,
    firstName: row.firstName,
    middleName: row.middleName,
    birthDate: row.birthDate,
    departmentName: row.departmentName,
    positionName: row.positionName,
    statusName: row.statusName,
    isDismissed: row.isDismissed,
    hireDate: row.hireDate,
    mobilePhone: row.mobilePhone,
  };
}

/** Строка страницы; при пустой странице LEFT JOIN даёт одну строку без анкеты. */
function isListRow(row: Record<string, unknown>): row is ListRow {
  return typeof row.id === 'string';
}
