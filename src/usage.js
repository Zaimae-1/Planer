import { useEffect } from 'react';
import { api } from './ui.jsx';

const periodMs = 5 * 60 * 1000;

export function useUsage(accountId) {
  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    let recorded = -1;
    function record() {
      if (document.hidden) return;
      const period = Math.floor(Date.now() / periodMs);
      if (recorded === period) return;
      recorded = period;
      api('/usage', 'POST', undefined, { signal: controller.signal }).catch(() => {
        if (recorded === period) recorded = -1;
      });
    }
    record();
    document.addEventListener('visibilitychange', record);
    window.addEventListener('pointerdown', record, { passive: true });
    window.addEventListener('keydown', record);
    window.addEventListener('scroll', record, { capture: true, passive: true });
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', record);
      window.removeEventListener('pointerdown', record);
      window.removeEventListener('keydown', record);
      window.removeEventListener('scroll', record, true);
    };
  }, [accountId]);
}
