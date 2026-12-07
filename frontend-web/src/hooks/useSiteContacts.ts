import { useCallback, useEffect, useState } from 'react';

import { fetchSiteContacts } from '../api';
import type { SiteContactDto } from '../types/inventory';
import type { NotifyHandler } from '../types/uiTypes';

export function useSiteContacts({
  apiBaseUrl,
  siteId,
  onNotify,
}: {
  apiBaseUrl: string;
  siteId: number | null;
  onNotify?: NotifyHandler;
}) {
  const [contacts, setContacts] = useState<SiteContactDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!siteId) {
      setContacts([]);
      return;
    }
    setIsLoading(true);
    try {
      const list = await fetchSiteContacts(apiBaseUrl, siteId);
      setContacts(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '담당자 목록 로드 실패';
      onNotify?.(msg, 'error');
      setContacts([]);
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, siteId, onNotify]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { contacts, isLoading, reload, setContacts };
}
