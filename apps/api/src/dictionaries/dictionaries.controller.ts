import { Controller, Get, Param, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  DICTIONARY_NAMES,
  type DictionaryName,
  type DictionarySet,
} from '@employee-registry/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { RequirePermission } from '../common/security/decorators.js';
import { DictionariesService } from './dictionaries.service.js';

const dictionaryNameSchema = z.enum(DICTIONARY_NAMES, { error: 'Неизвестный справочник' });

@ApiTags('Справочники')
@Controller('dictionaries')
export class DictionariesController {
  constructor(private readonly dictionaries: DictionariesService) {}

  @Get()
  @RequirePermission('dictionaries:read')
  @ApiOperation({
    summary: 'Все справочники анкеты',
    description: 'Поддерживает ETag: если данные не изменились, ответ — 304 без тела.',
  })
  async getAll(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DictionarySet | undefined> {
    const { data, etag } = await this.dictionaries.getAll();
    return this.withEtag(req, res, etag, data);
  }

  @Get(':name')
  @RequirePermission('dictionaries:read')
  @ApiOperation({ summary: 'Один справочник' })
  @ApiParam({ name: 'name', enum: DICTIONARY_NAMES })
  async getOne(
    @Param('name', { schema: dictionaryNameSchema }) name: DictionaryName,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DictionarySet[DictionaryName] | undefined> {
    const { data, etag } = await this.dictionaries.getAll();
    return this.withEtag(req, res, `${etag.slice(0, -1)}-${name}"`, data[name]);
  }

  /**
   * Браузер хранит ответ и при следующем запросе присылает If-None-Match:
   * если справочники не менялись, сервер отвечает 304 без тела.
   */
  private withEtag<T>(req: Request, res: Response, etag: string, body: T): T | undefined {
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.status(304);
      return undefined;
    }
    return body;
  }
}
