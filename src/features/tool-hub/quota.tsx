'use client';

import { useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../i18n/client';
import { ensureJobSession } from '../job-runtime/session-client';

type Quota = { activeUsed: number; activeLimit: number; hourlyRemaining: number; hourlyLimit: number };

export function QuotaCard() {
  const { t } = useLanguage();
  const [state, setState] = useState<Quota | 'loading' | 'unavailable'>('loading');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    async function read() {
      if (document.hidden || inFlight || controller.signal.aborted) return;
      inFlight = true;
      try {
        await ensureJobSession();
        if (controller.signal.aborted) return;
        const response = await fetch('/api/quota', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Quota unavailable');
        const quota = await response.json() as Quota;
        if (!controller.signal.aborted) setState(quota);
      } catch {
        if (!controller.signal.aborted) setState('unavailable');
      } finally {
        inFlight = false;
      }
    }
    void read();
    const timer = window.setInterval(read, 30_000);
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [refresh]);

  return (
    <aside className="quota-card" aria-label={t('Quota phiên', 'Session quota')}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-semibold"><Activity size={16} aria-hidden /> {t('Quota phiên', 'Session quota')}</span>
        <button className="icon-button" type="button" aria-label={t('Làm mới quota', 'Refresh quota')} disabled={state === 'loading'}
          onClick={() => { setState('loading'); setRefresh(value => value + 1); }}>
          <RefreshCw size={15} aria-hidden />
        </button>
      </div>
      {typeof state === 'object' ? (
        <dl className="quota-metrics">
          <div><dt>{t('Lượt còn lại trong giờ', 'Requests left this hour')}</dt><dd>{state.hourlyRemaining}<span> / {state.hourlyLimit}</span></dd></div>
          <div><dt>{t('Job đang hoạt động', 'Active jobs')}</dt><dd>{state.activeUsed}<span> / {state.activeLimit}</span></dd></div>
        </dl>
      ) : <p role="status" className="quota-message">{state === 'loading' ? t('Đang kiểm tra phiên…', 'Checking session…') : t('Chưa đọc được quota phiên.', 'Session quota unavailable.')}</p>}
    </aside>
  );
}
