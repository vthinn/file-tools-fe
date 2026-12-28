'use client';

import { captureIssue, readApiJson } from '../../i18n/api-errors';
import type { Issue } from '../../i18n/api-errors';

import { useLanguage } from '../../i18n/client';

import { useEffect, useRef, useState } from 'react';
import { ToolWorkspace } from '../../components/tool-workspace';
import { LanguageField, SourcePreview } from './source-preview';
import { ensureJobSession } from '../job-runtime/session-client';
import { OCR_NAMES } from './contract';
import type { OcrLanguage, OcrStatus } from './contract';
import { PDF_RESOURCE_DEFAULTS, pdfResourceText } from '../job-runtime/pdf-resources';
import type { PdfResourceLimit } from '../job-runtime/pdf-resources';

export default function OcrTool({ limits = PDF_RESOURCE_DEFAULTS.ocr }: { limits?: PdfResourceLimit }) {
  const { m, t } = useLanguage();
  const [file, setFile] = useState<File>();
  const [language, setLanguage] = useState<OcrLanguage>('vie');
  const [status, setStatus] = useState<OcrStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Issue>('');
  const token = useRef('');
  const pdf = !!file && /\.pdf$/i.test(file.name);
  const pending = status?.state === 'queued' || status?.state === 'running';

  useEffect(() => {
    if (!pending && status?.state !== 'ready') return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const expiry = setTimeout(() => setStatus({ state: 'expired', expiresAt: status.expiresAt }),
      Math.max(0, status.expiresAt - Date.now()));
    async function poll() {
      try {
        const next = await readApiJson<OcrStatus>(await fetch('/api/ocr', {
          headers: { 'X-Job-Token': token.current }, signal: controller.signal, cache: 'no-store',
        }));
        if (controller.signal.aborted) return;
        setStatus(current => current?.state === 'cancelled' || current?.state === 'expired' ? current : next);
      } catch {
        // Retry transient connection failures until expiry.
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 1100);
    }
    if (pending) void poll();
    return () => { controller.abort(); clearTimeout(timer); clearTimeout(expiry); };
  }, [pending, status?.state === 'ready', status?.expiresAt]);

  async function start() {
    if (!file || busy || pending) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('');
    token.current = id;
    setBusy(true); setError(''); setStatus(undefined);
    try {
      await ensureJobSession();
      const params = new URLSearchParams({ kind: pdf ? 'pdf' : 'image', language });
      const value = await readApiJson<{ expiresAt: number }>(await fetch('/api/ocr?' + params, {
        method: 'POST', body: file, headers: { 'X-Job-Token': id },
      }));
      setStatus({ ...value, state: 'queued' });
    } catch (reason) { setError(captureIssue(reason, 'Không thể gửi tệp.')); }
    finally { setBusy(false); }
  }

  async function cancel() {
    setBusy(true);
    try {
      setStatus(await readApiJson<OcrStatus>(await fetch('/api/ocr', {
        method: 'DELETE', headers: { 'X-Job-Token': token.current },
      })));
    } catch (reason) { setError(captureIssue(reason, 'Không thể hủy OCR.')); }
    finally { setBusy(false); }
  }

  async function download(format: keyof typeof OCR_NAMES) {
    setBusy(true); setError('');
    try {
      const result = await fetch('/api/ocr/result?format=' + format, { headers: { 'X-Job-Token': token.current } });
      if (!result.ok) await readApiJson(result);
      const url = URL.createObjectURL(await result.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = OCR_NAMES[format];
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (reason) { setError(captureIssue(reason, 'Không thể tải kết quả.')); }
    finally { setBusy(false); }
  }

  const labels = {
    queued: 'Đang chờ xử lý…', running: 'Đang nhận dạng chữ…', ready: 'Đã nhận dạng xong.',
    failed: 'Không thể nhận dạng.', expired: 'Tệp đã hết hạn.', cancelled: 'Đã hủy OCR.',
  };

  const locked = busy || pending;
  const ready = status?.state === 'ready';
  function choose(files: File[]) {
    setStatus(undefined);
    const next = files[0];
    if (files.length !== 1 || !next || !/\.(jpe?g|png|pdf)$/i.test(next.name) || !next.size || next.size > limits.maxBytes) {
      setFile(undefined);
      setError(t(`Chọn một ảnh JPG/PNG hoặc PDF tối đa ${limits.maxBytes / 1_000_000} MB.`, `Choose one JPG/PNG image or PDF up to ${limits.maxBytes / 1_000_000} MB.`));
      return;
    }
    setFile(next);
    setError('');
  }

  return <ToolWorkspace
    dropzone={{ accept: '.jpg,.jpeg,.png,.pdf', inputLabel: m("Tệp OCR"), pasteImages: true,
      files: file ? [file.name] : [], hint: pdfResourceText(m("Kéo thả một ảnh JPG/PNG hoặc một PDF, tối đa 20 MB."), limits),
      onFiles: choose, disabled: locked }}
    preview={file && <SourcePreview file={file} page={pdf ? '1' : undefined} />}
    settings={<LanguageField value={language} disabled={locked} onChange={value => {
      setLanguage(value); setStatus(undefined); setError('');
    }} />}
    action={{ label: m("Nhận dạng"), disabled: !file || locked, onClick: () => void start() }}
    progress={busy || (status && !ready) ? {
      label: busy && !pending ? (ready ? m("Đang chuẩn bị tải…") : m("Đang gửi tệp…")) : (status ? (status.error ? status : labels[status.state]) : ""),
      working: locked, percent: status?.state === 'running' ? status.progress : undefined, error: status?.state === 'failed' || status?.state === 'expired',
      onCancel: pending ? () => void cancel() : undefined, cancelDisabled: busy,
    } : undefined}
    result={ready ? {
      title: labels.ready, expiresAt: status.expiresAt, disabled: busy,
      summary: [
        status.textPages?.length ? t(`Giữ lớp chữ gốc ở trang ${status.textPages.join(', ')}.`, `Kept original text on pages ${status.textPages.join(', ')}.`) : '',
        status.emptyPages?.length ? t(`Chưa nhận dạng được chữ ở trang ${status.emptyPages.join(', ')}.`, `Could not recognize text on pages ${status.emptyPages.join(', ')}.`) : '',
        status.ocrPages?.length ? t(`Đã OCR trang ${status.ocrPages.join(', ')}.`, `OCR was used on pages ${status.ocrPages.join(', ')}.`) : '',
        status.regionPages?.length ? t(`Đã hợp nhất chữ OCR theo vùng ở trang ${status.regionPages.join(', ')}.`, `Merged region OCR text on pages ${status.regionPages.join(', ')}.`) : '',
        status.deferredPages?.length ? t(`Giữ bản gốc ở trang hỗn hợp ${status.deferredPages.join(', ')}.`, `Kept the original mixed-content pages ${status.deferredPages.join(', ')}.`) : '',
        status.reviewPages?.length ? t(`Cần đối chiếu bản gốc ở trang ${status.reviewPages.join(', ')}.`, `Compare pages ${status.reviewPages.join(', ')} with the original.`) : '',
      ].filter(Boolean).join(' '),
      downloadLabel: m("Tải TXT"), onDownload: () => void download('txt'),
      nextAction: pdf ? { label: m("Tải PDF tìm kiếm"), onClick: () => void download('pdf') } : undefined,
      onReset: () => { setFile(undefined); setStatus(undefined); setError(''); },
    } : undefined}
    error={error}
    note={pdfResourceText(m("Tệp chỉ được gửi lên máy chủ khi bấm Nhận dạng. Tối đa 16 MP mỗi ảnh hoặc 15 trang PDF."), limits)}
  />;
}
