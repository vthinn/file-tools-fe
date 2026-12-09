'use client';

import { useState } from 'react';

export default function InviteForm({ destination }: { destination: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return (
    <form method="post" action="/api/invite" className="mt-8 max-w-xl rounded-2xl border border-line bg-panel p-5 sm:p-7"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const code = new FormData(event.currentTarget).get('code');
        setBusy(true);
        setError('');
        try {
          const response = await fetch('/api/invite', {
            method: 'POST', body: String(code ?? ''), cache: 'no-store',
          });
          if (!response.ok) {
            const result = await response.json();
            throw new Error(result.error);
          }
          window.location.assign(destination);
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : 'Không thể xác minh mã mời.');
          setBusy(false);
        }
      }}>
      <label className="block font-semibold" htmlFor="code">Mã mời</label>
      <input id="code" name="code" type="password" required maxLength={80} autoComplete="off" spellCheck={false}
        autoCapitalize="none" className="mt-2 w-full rounded-lg border border-line bg-[#0e1726] px-3 py-2" />
      <button type="submit" className="action mt-5" disabled={busy}>{busy ? 'Đang kiểm tra…' : 'Vào bản beta'}</button>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/50 bg-red-950/40 p-3 text-red-200">{error}</p>}
    </form>
  );
}
