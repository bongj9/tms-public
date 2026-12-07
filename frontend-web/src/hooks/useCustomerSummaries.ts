import { useCallback, useEffect, useState } from 'react';

import { fetchCustomerSummaries } from '../api';
import type { CustomerSummaryDto, PageResponse } from '../types/inventory';
import type { NotifyHandler } from '../types/uiTypes';

const DEFAULT_DEBOUNCE_MS = 250;

export function useCustomerSummaries({
  apiBaseUrl,
  page,
  size,
  query,
  onNotify,
  debounceMs = DEFAULT_DEBOUNCE_MS,
}: {
  apiBaseUrl: string;
  page: number;
  size: number;
  query: string;
  onNotify: NotifyHandler;
  debounceMs?: number;
}) {
  const [data, setData] = useState<PageResponse<CustomerSummaryDto> | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    async (overridePage?: number, overrideQuery?: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await fetchCustomerSummaries(apiBaseUrl, {
          q: overrideQuery ?? query,
          page: overridePage ?? page,
          size,
        });
        setData(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '고객사 요약을 불러오지 못했습니다.';
        setError(msg);
        onNotify(msg, 'error');
      } finally {
        setIsLoading(false);
      }
    },
    [apiBaseUrl, page, size, query, onNotify],
  );

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void reload();
    }, debounceMs);

    return () => window.clearTimeout(timeoutId);
  }, [reload, debounceMs]);

  return { data, isLoading, error, reload };
}
