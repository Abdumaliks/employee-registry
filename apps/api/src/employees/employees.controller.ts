import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import {
  checkUniqueRequestSchema,
  EMPLOYEE_EXPORT_LIMIT,
  employeeBaseSchema,
  employeeExportQuerySchema,
  employeeSearchQuerySchema,
  type CheckUniqueRequest,
  type CheckUniqueResponse,
  type EmployeeExportQuery,
  type EmployeeExportResult,
  type EmployeeHistoryEntry,
  type EmployeeSaveResult,
  type EmployeeSearchQuery,
  type EmployeeSearchResult,
  type EmployeeView,
} from '@employee-registry/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ApiException } from '../common/errors/api.exception.js';
import { CurrentUser, RequirePermission } from '../common/security/decorators.js';
import type { RequestUser } from '../common/security/request-user.js';
import { EmployeesService, type RequestContext } from './employees.service.js';

const idSchema = z.uuid({ error: 'Некорректный идентификатор анкеты' });
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9-]{8,64}$/;

/** Описание тела анкеты для документации: строится из той же Zod-схемы, что проверяет данные. */
const EMPLOYEE_BODY_SCHEMA = z.toJSONSchema(employeeBaseSchema, {
  io: 'input',
  target: 'openapi-3.0',
  unrepresentable: 'any',
}) as Record<string, unknown>;

function context(user: RequestUser, req: Request): RequestContext {
  return { user, requestId: typeof req.id === 'string' ? req.id : null, ip: req.ip ?? null };
}

/** If-Match: "3" или 3 -> 3. */
function parseVersion(header: string | undefined): number {
  if (!header) throw new ApiException(428, 'PRECONDITION_REQUIRED');
  const match = /^(?:W\/)?"?(\d{1,9})"?$/.exec(header.trim());
  if (!match)
    throw new ApiException(400, 'VALIDATION_FAILED', 'Некорректная версия в заголовке If-Match');
  return Number(match[1]);
}

/**
 * Анкеты сотрудников. Тело запросов создания и изменения проверяется в сервисе
 * полной проверкой анкеты (validateEmployee), а не только схемой: логическим
 * правилам нужны справочники и текущая дата.
 */
@ApiTags('Анкеты')
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  @RequirePermission('employees:read')
  @ApiOperation({
    summary: 'Поиск анкет',
    description:
      'Быстрый поиск `q` (ФИО, табельный номер, ПИНФЛ, телефон) и фильтр по любому полю анкеты. ' +
      'Пагинация по ключу: `nextCursor` из ответа передаётся в параметре `cursor`. ' +
      'Фильтры по защищённым данным доступны только с правом на них.',
  })
  search(
    @Query({ schema: employeeSearchQuerySchema }) query: EmployeeSearchQuery,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
  ): Promise<EmployeeSearchResult> {
    return this.employees.search(query, context(user, req));
  }

  // Объявлен раньше `GET :id`: иначе «export» разбирался бы как идентификатор анкеты.
  @Get('export')
  @RequirePermission('employees:read')
  // Тяжелее поиска (до 5 000 строк за раз) — своя, более строгая частота.
  @Throttle({ default: { limit: 20, ttl: minutes(1) } })
  @ApiOperation({
    summary: 'Выгрузка найденных анкет',
    description:
      `Те же параметры, что у поиска, без \`limit\` и \`cursor\`: всё найденное в порядке сортировки, ` +
      `не больше ${EMPLOYEE_EXPORT_LIMIT} строк (\`truncated\` — найдено больше). ` +
      'Одна запись EMPLOYEE_EXPORT в журнале аудита. Файл Excel собирает браузер.',
  })
  export(
    @Query({ schema: employeeExportQuerySchema }) query: EmployeeExportQuery,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
  ): Promise<EmployeeExportResult> {
    return this.employees.export(query, context(user, req));
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('employees:write')
  @ApiOperation({ summary: 'Создание анкеты' })
  @ApiBody({ schema: EMPLOYEE_BODY_SCHEMA })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Ключ повтора: повторный запрос с тем же ключом вернёт уже созданную анкету',
  })
  async create(
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EmployeeSaveResult> {
    if (idempotencyKey !== undefined && !IDEMPOTENCY_KEY_RE.test(idempotencyKey)) {
      throw new ApiException(400, 'VALIDATION_FAILED', 'Некорректный Idempotency-Key');
    }
    const result = await this.employees.create(body, context(user, req), idempotencyKey);
    res.setHeader('Location', `/api/v1/employees/${result.id}`);
    res.setHeader('ETag', `"${result.version}"`);
    return result;
  }

  @Post('check-unique')
  @HttpCode(200)
  @RequirePermission('employees:write')
  // Ответ говорит, есть ли человек в базе: ограничиваем частоту и пишем в журнал.
  @Throttle({ default: { limit: 60, ttl: minutes(1) } })
  @ApiOperation({ summary: 'Проверка уникальности значения при вводе (ПИНФЛ, телефон, документ…)' })
  checkUnique(
    @Body({ schema: checkUniqueRequestSchema }) body: CheckUniqueRequest,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
  ): Promise<CheckUniqueResponse> {
    return this.employees.checkUnique(body, context(user, req));
  }

  @Get(':id')
  @RequirePermission('employees:read')
  @ApiOperation({
    summary: 'Анкета',
    description: 'Без права на защищённые данные они маскируются сервером.',
  })
  async get(
    @Param('id', { schema: idSchema }) id: string,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EmployeeView> {
    const view = await this.employees.get(id, context(user, req));
    res.setHeader('ETag', `"${view.version}"`);
    return view;
  }

  @Put(':id')
  @RequirePermission('employees:write')
  @ApiOperation({
    summary: 'Изменение анкеты',
    description:
      'Заголовок If-Match — версия, с которой начато изменение. Если анкету уже изменили — 409.',
  })
  @ApiHeader({ name: 'If-Match', required: true, description: 'Версия анкеты, например "3"' })
  @ApiBody({ schema: EMPLOYEE_BODY_SCHEMA })
  async update(
    @Param('id', { schema: idSchema }) id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body() body: unknown,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EmployeeSaveResult> {
    const result = await this.employees.update(id, parseVersion(ifMatch), body, context(user, req));
    res.setHeader('ETag', `"${result.version}"`);
    return result;
  }

  @Get(':id/history')
  @RequirePermission('employees:history')
  @ApiOperation({ summary: 'История изменений анкеты' })
  history(@Param('id', { schema: idSchema }) id: string): Promise<EmployeeHistoryEntry[]> {
    return this.employees.history(id);
  }
}
