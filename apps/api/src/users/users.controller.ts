import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createUserRequestSchema,
  updateUserRequestSchema,
  type CreateUserRequest,
  type UpdateUserRequest,
  type UserListItem,
} from '@employee-registry/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentUser, RequirePermission } from '../common/security/decorators.js';
import type { RequestUser } from '../common/security/request-user.js';
import { UsersService, type UsersContext } from './users.service.js';

const idSchema = z.uuid({ error: 'Некорректный идентификатор пользователя' });

function context(user: RequestUser, req: Request): UsersContext {
  return { user, requestId: typeof req.id === 'string' ? req.id : null, ip: req.ip ?? null };
}

/** Пользователи системы — только администратор (право users:manage). */
@ApiTags('Пользователи')
@RequirePermission('users:manage')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Список пользователей' })
  list(): Promise<UserListItem[]> {
    return this.users.list();
  }

  @Post()
  @ApiOperation({
    summary: 'Создать пользователя',
    description: 'Пароль временный: при первом входе пользователь обязан его сменить.',
  })
  create(
    @Body({ schema: createUserRequestSchema }) body: CreateUserRequest,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
  ): Promise<UserListItem> {
    return this.users.create(body, context(user, req));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Изменить пользователя',
    description:
      'ФИО, роль, блокировка, снятие временной блокировки, новый временный пароль. ' +
      'Блокировка, смена роли и новый пароль сразу отзывают все сеансы пользователя.',
  })
  update(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateUserRequestSchema }) body: UpdateUserRequest,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
  ): Promise<UserListItem> {
    return this.users.update(id, body, context(user, req));
  }
}
