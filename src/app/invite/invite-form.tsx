'use client';

import { captureIssue, readApiJson, translateIssue } from '../../i18n/api-errors';
import type { Issue } from '../../i18n/api-errors';
import { useLanguage } from '../../i18n/client';
import { useRef, useState } from 'react';

export default function InviteForm({ destination }: { destination: string }) {
  const { t, locale } = useLanguage();
  const attempt = useRef<{ code: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Issue>('');

  return (
    <form method="post" action="/api/invite" className="mt-8 max-w-xl rounded-2xl border border-line bg-panel p-5 sm:p-7"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const code = String(new FormData(event.currentTarget).get('code') ?? '').trim();
        if (attempt.current?.code !== code) {
          const key = Array.from(crypto.getRandomValues(new Uint8Array(32)),
            (value) => value.toString(16).padStart(2, '0')).join('');
          attempt.current = { code, key };
        }
        setBusy(true);
        setError('');
        try {
          const response = await fetch('/api/invite', {
            method: 'POST', body: code, cache: 'no-store', headers: { 'Idempotency-Key': attempt.current.key },
          });
          await readApiJson(response);
          window.location.assign(destination);
        } catch (failure) {
          setError(captureIssue(failure, 'Không thể xác minh mã mời.'));
          setBusy(false);
        }
      }}>
      <label className="block font-semibold" htmlFor="code">{t('Mã mời', 'Invite code')}</label>
      <input id="code" name="code" type="password" required maxLength={80} autoComplete="off" spellCheck={false}
        autoCapitalize="none" className="mt-2 w-full rounded-lg border border-line bg-canvas px-3 py-2" />
      <button type="submit" className="action mt-5" disabled={busy}>{busy ? t('Đang kiểm tra…', 'Checking…') : t('Vào bản beta', 'Enter beta')}</button>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-danger">{translateIssue(locale, error)}</p>}
    </form>
  );
}
