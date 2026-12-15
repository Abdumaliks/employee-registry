import { useQuery } from '@tanstack/react-query';
import {
  createDictionaryLookup,
  type DictionaryLookup,
  type DictionarySet,
} from '@employee-registry/shared';
import { useMemo } from 'react';
import { api } from '../../shared/api/http.ts';

/**
 * Справочники анкеты. Почти не меняются: держим в кэше 10 минут,
 * сервер дополнительно отвечает 304 по ETag.
 */
export function useDictionaries() {
  const query = useQuery({
    queryKey: ['dictionaries'],
    queryFn: ({ signal }) => api.get<DictionarySet>('/dictionaries', { signal }),
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
  });
  const lookup = useMemo<DictionaryLookup | null>(
    () => (query.data ? createDictionaryLookup(query.data) : null),
    [query.data],
  );
  return { ...query, dictionaries: query.data, lookup };
}
