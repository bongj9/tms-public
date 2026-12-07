import { useEffect, useState } from 'react';

import { useDebouncedValue } from './useDebouncedValue';

/**
 * 자동완성 전용 훅.
 *
 * 동작:
 *  1) `query`가 바뀔 때마다 `delay`만큼 대기 후 한 번만 fetcher 호출
 *  2) 도중에 새 입력이 들어오면 이전 fetch는 AbortSignal로 취소되어 stale 결과를 덮지 않음
 *  3) `minLength` 이하면 호출하지 않고 결과를 비움
 *
 * setTimeout 기반이므로 lodash 의존성 없이 React 라이프사이클(useEffect cleanup)에 자연스럽게 정렬됨.
 */
export function useAutocomplete<T>({
  query,
  fetcher,
  delay = 250,
  minLength = 1,
  onError,
}: {
  query: string;
  fetcher: (query: string, signal: AbortSignal) => Promise<T[]>;
  delay?: number;
  minLength?: number;
  onError?: (error: unknown) => void;
}) {
  const [results, setResults] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const debouncedQuery = useDebouncedValue(query, delay);

  useEffect(() => {
    const trimmed = debouncedQuery.trim();
    if (trimmed.length < minLength) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    fetcher(trimmed, controller.signal)
      .then(items => {
        if (!controller.signal.aborted) {
          setResults(items);
        }
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        onError?.(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, fetcher, minLength, onError]);

  return { results, isLoading, setResults };
}
