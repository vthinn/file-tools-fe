'use client';

import { useEffect, useRef, useState } from 'react';
import { ensureJobSession, sessionHint } from '../job-runtime/session-client';
import { MAX_PDF_BYTES, serverPdfTools, validPassword } from './contract';
import type { PdfCompressionPreset, PdfOperation, PdfStatus } from './contract';

const labels = {
  queued: 'Đang chờ xử lý…',
  running: 'Đang xử lý PDF…',
  ready: 'PDF đã sẵn sàng.',
  failed: 'Không thể xử lý PDF.',
  expired: 'Phiên xử lý đã hết hạn.',
};

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Không thể xử lý PDF.');
  return data;
}

function formatSize(bytes: number) {
  return bytes < 1_000_000 ? (bytes / 1_000).toFixed(1) + ' KB' : (bytes / 1_000_000).toFixed(2) + ' MB';
}

export default function PdfServerTool({ operation, strongEnabled }: { operation: PdfOperation; strongEnabled: boolean }) {
  const [preset, setPreset] = useState<PdfCompressionPreset>('quality');
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState<PdfStatus>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const token = useRef('');
  const picker = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const pending = status?.state === 'queued' || status?.state === 'running';
  const locked = !!busy || pending;
  const action = serverPdfTools[operation].title;

  useEffect(() => {
    if (!pending) return;
    const abort = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const update = await readJson<PdfStatus>(await fetch('/api/pdf', {
          headers: { 'X-Job-Token': token.current }, signal: abort.signal, cache: 'no-store',
        }));
        if (abort.signal.aborted) return;
        setStatus(update);
        setError('');
        if (update.state !== 'queued' && update.state !== 'running') return;
      } catch {
        if (abort.signal.aborted) return;
        setError('Mất kết nối khi kiểm tra trạng thái. Đang thử lại…');
      }
      timer = window.setTimeout(poll, 1250);
    }
    void poll();
    return () => { abort.abort(); window.clearTimeout(timer); };
  }, [pending]);

  useEffect(() => {
    if (status?.state !== 'ready') return;
    const timer = window.setTimeout(() => setStatus({ state: 'expired', expiresAt: status.expiresAt }),
      Math.max(0, status.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [status]);

  function select(next?: File) {
    if (!next || locked) return;
    token.current = '';
    setFile(undefined);
    setStatus(undefined);
    setError('');
    if (password.current) password.current.value = '';
    if (confirmation.current) confirmation.current.value = '';
    if (!/\.pdf$/i.test(next.name) || !next.size || next.size > MAX_PDF_BYTES) {
      setError('Chọn một PDF có dữ liệu, tối đa 30 MB.');
    } else setFile(next);
  }

  async function submit() {
    if (!file || locked) return;
    let body: BodyInit = file;
    if (operation !== 'compress') {
      const value = password.current?.value;
      if (!validPassword(value)) {
        setError('Nhập mật khẩu tối đa 127 byte, không có ký tự xuống dòng.');
        return;
      }
      if (operation === 'protect' && value !== confirmation.current?.value) {
        setError('Mật khẩu xác nhận chưa khớp.');
        return;
      }
      const form = new FormData();
      form.set('file', file);
      form.set('password', value);
      body = form;
    }

    if (!token.current || status) {
      token.current = Array.from(crypto.getRandomValues(new Uint8Array(32)),
        (value) => value.toString(16).padStart(2, '0')).join('');
    }
    setError('');
    setBusy('Đang tải PDF lên…');
    setStatus(undefined);
    try {
      await ensureJobSession();
      const options = new URLSearchParams({ operation });
      if (operation === 'compress') options.set('preset', preset);
      const response = await fetch(`/api/pdf?${options}`, {
        method: 'POST', headers: { 'X-Job-Token': token.current }, body,
      });
      if ([400, 408, 413, 422].includes(response.status)) token.current = '';
      const { expiresAt } = await readJson<{ expiresAt: number }>(response);
      if (password.current) password.current.value = '';
      if (confirmation.current) confirmation.current.value = '';
      setStatus({ state: 'queued', expiresAt });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tải PDF lên.');
    } finally {
      setBusy('');
    }
  }

  async function download() {
    setBusy('Đang chuẩn bị tải…');
    setError('');
    try {
      const response = await fetch('/api/pdf/result', { headers: { 'X-Job-Token': token.current } });
      if (!response.ok) await readJson(response);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = serverPdfTools[operation].name;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tải PDF.');
    } finally {
      setBusy('');
    }
  }

  return (
    <form method="post" className="mt-8 rounded-2xl border border-line bg-panel p-4 sm:p-7"
      onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className="rounded-xl border border-dashed border-line p-6 text-center"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (locked) return;
          if (event.dataTransfer.files.length > 1) setError('Chọn một PDF mỗi lượt.');
          else select(event.dataTransfer.files[0]);
        }}>
        <input hidden type="file" accept=".pdf,application/pdf" ref={picker} onChange={(event) => {
          select(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }} />
        <button className="action" type="button" disabled={locked} onClick={() => picker.current?.click()}>
          {file ? 'Đổi PDF' : 'Chọn PDF'}
        </button>
        <p className="mt-3 break-all text-muted">{file ? `${file.name} · ${formatSize(file.size)}` : 'Kéo và thả một tệp PDF, tối đa 30 MB.'}</p>
      </div>
      {operation === 'compress' && strongEnabled && (
        <fieldset disabled={locked} className="mt-5">
          <label className="conversion-field">Mức nén
            <select value={preset} onChange={(event) => {
              setPreset(event.target.value === 'strong' ? 'strong' : 'quality');
              setStatus(undefined);
              setError('');
              token.current = '';
            }}>
              <option value="quality">Giữ chất lượng</option>
              <option value="strong">Nén mạnh</option>
            </select>
          </label>
          <p className="mt-2 text-sm text-muted">
            {preset === 'strong' ? 'Ảnh và chữ trong bản scan có thể kém sắc nét hơn.' : 'Giữ nguyên độ nét của chữ và ảnh.'}
          </p>
        </fieldset>
      )}
      {operation !== 'compress' && (
        <fieldset disabled={locked} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="conversion-field">Mật khẩu mở tệp
            <input type="password" autoComplete={operation === 'protect' ? 'new-password' : 'off'} ref={password} />
          </label>
          {operation === 'protect' && <label className="conversion-field">Xác nhận mật khẩu
            <input type="password" autoComplete="new-password" ref={confirmation} />
          </label>}
        </fieldset>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className="action" disabled={!file || locked || status?.state === 'ready'}>{action}</button>
        {status?.state === 'ready' && <button type="button" className="action secondary" disabled={locked}
          onClick={() => void download()}>Tải PDF</button>}
        <span role="status">{busy || (status ? status.error ?? labels[status.state] : '')}</span>
      </div>
      {operation === 'compress' && status?.result && (
        <p className="mt-4 text-muted">
          Trước {formatSize(status.result.inputBytes)} · Sau {formatSize(status.result.outputBytes)}
          {status.result.outputBytes === status.result.inputBytes && ' · Đã giữ bản gốc vì dung lượng tối ưu không nhỏ hơn.'}
        </p>
      )}
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/50 bg-red-950/40 p-3 text-red-200">{error}</p>}
      <p className="mt-5 text-sm text-muted">PDF được tải lên máy chủ để xử lý. Kết quả có thể tải trong một giờ.</p>
      <p className="mt-2 text-sm text-muted">{sessionHint}</p>
    </form>
  );
}
