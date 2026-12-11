'use client';

import { useLanguage } from '../../i18n/client';

import { useEffect, useRef, useState } from 'react';
import { ToolWorkspace } from '../../components/tool-workspace';
import { ensureJobSession, sessionHint } from '../job-runtime/session-client';
import { takePdfTransfer } from '../pdf/transfer';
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

export default function PdfServerTool({ operation, strongEnabled }: { operation: PdfOperation; strongEnabled: boolean }) {
  const { m, locale } = useLanguage();
  function formatSize(bytes: number) {
    const small = bytes < 1_000_000;
    const decimals = small ? 1 : 2;
    const number = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    return `${number.format(bytes / (small ? 1_000 : 1_000_000))} ${small ? 'KB' : 'MB'}`;
  }
  const [mounted, setMounted] = useState(false);
  const [preset, setPreset] = useState<PdfCompressionPreset>('quality');
  const [file, setFile] = useState<File>();
  const [transferred, setTransferred] = useState(false);
  const [status, setStatus] = useState<PdfStatus>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const token = useRef('');
  const [showPassword, setShowPassword] = useState(false);
  const [suggestLongerPassword, setSuggestLongerPassword] = useState(false);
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

  function select(next?: File, fromPreviousTool = false) {
    if (locked) return;
    token.current = '';
    setTransferred(false);
    setFile(undefined);
    setStatus(undefined);
    setError('');
    clearPasswordFields();
    if (!next) return;
    if (!/\.pdf$/i.test(next.name) || !next.size || next.size > MAX_PDF_BYTES) {
      setError('Chọn một PDF có dữ liệu, tối đa 30 MB.');
    } else {
      setFile(next);
      setTransferred(fromPreviousTool);
    }
  }

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (operation !== 'compress') return;
    const next = takePdfTransfer('compress');
    if (next) select(next, true);
  }, [operation]);

  function clearPasswordFields() {
    if (password.current) password.current.value = '';
    if (confirmation.current) confirmation.current.value = '';
    setShowPassword(false);
    setSuggestLongerPassword(false);
  }

  async function submit() {
    if (!file || locked || status?.state === 'ready') return;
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
      clearPasswordFields();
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
      if (response.status === 410 && status) {
        setStatus({ state: 'expired', expiresAt: status.expiresAt });
        return;
      }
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

  const compression = operation === 'compress';
  const protecting = operation === 'protect';
  const ready = status?.state === 'ready';
  const sizes = compression && status?.result;
  const summary = sizes
    ? m(`Trước ${formatSize(sizes.inputBytes)} · Sau ${formatSize(sizes.outputBytes)}`) +
      (sizes.outputBytes === sizes.inputBytes ? m(' · Đã giữ bản gốc vì dung lượng tối ưu không nhỏ hơn.') : '')
    : undefined;
  const progressLabel = busy || (status && !ready ? status.error ?? labels[status.state] : '');

  return (
    <form method="post" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <ToolWorkspace
        dropzone={{
          accept: '.pdf,application/pdf',
          inputLabel: m("Tệp PDF"),
          hint: m("Kéo thả một tệp PDF, tối đa 30 MB."),
          files: file ? [`${file.name} · ${formatSize(file.size)}`] : [],
          replaceLabel: m("Đổi PDF"),
          disabled: !mounted || locked,
          onFiles: (files) => {
            if (files.length > 1) setError('Chọn một PDF mỗi lượt.');
            else select(files[0]);
          },
        }}
        settings={compression ? (
          <fieldset disabled={locked} className="grid gap-2">
            {transferred && <p className="text-sm text-muted">{m("PDF đã đánh số được chuyển tiếp trong tab này. Bấm Nén PDF để gửi tệp lên máy chủ.")}</p>}
            {strongEnabled ? (
              <label className="conversion-field max-w-sm">{m("Mức nén")}<select value={preset} onChange={(event) => {
                  setPreset(event.target.value === 'strong' ? 'strong' : 'quality');
                  setStatus(undefined);
                  setError('');
                  token.current = '';
                }}>
                  <option value="quality">{m("Giữ chất lượng")}</option>
                  <option value="strong">{m("Nén mạnh")}</option>
                </select>
              </label>
            ) : <p className="text-sm font-semibold">{m("Mức nén giữ chất lượng")}</p>}
            <p className="text-sm text-muted">
              {preset === 'strong' ? m("Ảnh và chữ trong bản scan có thể kém sắc nét hơn.") : m("Giữ nguyên độ nét của chữ và ảnh.")}
            </p>
          </fieldset>
        ) : (
          <fieldset disabled={locked} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="conversion-field">{m("Mật khẩu mở tệp")}<input type={showPassword && !locked ? 'text' : 'password'}
                  autoComplete={protecting ? 'new-password' : 'off'} ref={password} onChange={(event) => {
                    if (!protecting) return;
                    const value = event.currentTarget.value;
                    setSuggestLongerPassword(!!value && (value.length < 12 || new Set(value).size < 4));
                  }} />
              </label>
              {protecting && <label className="conversion-field">{m("Xác nhận mật khẩu")}<input type={showPassword && !locked ? 'text' : 'password'} autoComplete="new-password" ref={confirmation} />
              </label>}
            </div>
            <button type="button" className="action secondary justify-self-start" onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? m("Ẩn mật khẩu") : m("Hiện mật khẩu")}
            </button>
            {suggestLongerPassword && <p className="text-sm text-muted">{m("Nên dùng ít nhất 12 ký tự và tránh lặp cùng một nhóm ký tự.")}</p>}
          </fieldset>
        )}
        action={{ label: action, submit: true, disabled: !mounted || !file || locked || ready }}
        progress={progressLabel ? {
          label: progressLabel, working: !!busy || pending,
          error: !busy && (status?.state === 'failed' || status?.state === 'expired'),
        } : undefined}
        result={ready ? {
          title: labels.ready, summary, expiresAt: status.expiresAt, downloadLabel: m("Tải PDF"),
          onDownload: () => void download(), onReset: () => select(), disabled: locked,
        } : undefined}
        error={error}
        note={<>{m("PDF được tải lên máy chủ để xử lý. Kết quả có thể tải trong một giờ.")}<br />{m(sessionHint)}</>}
      />
    </form>
  );
}
