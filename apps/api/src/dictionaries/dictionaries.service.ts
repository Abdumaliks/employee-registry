import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DictionarySet } from '@employee-registry/shared';
import type { DataSource } from 'typeorm';
import { CacheService } from '../redis/cache.service.js';
import { loadDictionaries } from './load-dictionaries.js';

/** Версия формата в ключе: при изменении структуры старый кэш просто не читается. */
const CACHE_KEY = 'dict:v1:all';
const CACHE_TTL_SECONDS = 3_600;

export interface DictionariesSnapshot {
  data: DictionarySet;
  /** Отпечаток содержимого для HTTP ETag. */
  etag: string;
}

/**
 * Справочники читаются при каждом открытии формы и почти не меняются —
 * идеальный кандидат для кэша. Храним их в Redis целиком на час;
 * при недоступности Redis читаем из БД.
 */
@Injectable()
export class DictionariesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly cache: CacheService,
  ) {}

  async getAll(): Promise<DictionariesSnapshot> {
    return this.cache.getOrLoad(CACHE_KEY, CACHE_TTL_SECONDS, async () => {
      const data = await loadDictionaries(this.db);
      const etag = `"${createHash('sha256').update(JSON.stringify(data)).digest('base64url').slice(0, 27)}"`;
      return { data, etag };
    });
  }

  /** Сброс кэша — при изменении справочников. */
  async invalidate(): Promise<void> {
    await this.cache.delete(CACHE_KEY);
  }
}
