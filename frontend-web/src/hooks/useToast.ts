import { useCallback, useEffect, useState } from 'react';

import type { AppToast, NotifyHandler, ToastTone } from '../types/uiTypes';

const TOAST_AUTO_DISMISS_MS = 2400;

export function useToast() {
  const [toast, setToast] = useState<AppToast | null>(null);

  const showToast: NotifyHandler = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({
      id: Date.now(),
      message,
      tone,
    });
  }, []);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setToast(current => (current?.id === toast.id ? null : current));
    }, TOAST_AUTO_DISMISS_MS);

    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  return { toast, showToast };
}
