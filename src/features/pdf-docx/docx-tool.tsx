'use client';

import { captureIssue, readApiJson } from '../../i18n/api-errors';
import type { Issue } from '../../i18n/api-errors';

import { useLanguage } from '../../i18n/client';

import { useEffect, useRef, useState } from 'react';
import { PdfOfficeWorkspace } from '../pdf-office/workspace';
import { ensureJobSession } from '../job-runtime/session-client';
import { PDF_RESOURCE_DEFAULTS, pdfResourceText } from '../job-runtime/pdf-resources';
import type { PdfResourceLimit } from '../job-runtime/pdf-resources';
import type { DocxStatus } from './contract';

const labels = {
  queued: 'Đang chờ xử lý…', running: 'Đang trích nội dung…', ready: 'Đã tạo Word.',
  failed: 'Không thể chuyển đổi.', expired: 'Tệp đã hết hạn.',
};

export default function DocxTool({ limits = PDF_RESOURCE_DEFAULTS.docx }: { limits?: PdfResourceLimit }) {
  const { m, t } = useLanguage();
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState<DocxStatus>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<Issue>('');
  const token = useRef('');
  const pending = status?.state === 'queued' || status?.state === 'running';
  const expiresAt = status?.expiresAt;
  const ready = status?.state === 'ready';

  useEffect(() => {
    if (!expiresAt || (!pending && !ready)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const expiry = setTimeout(() => setStatus({ state: 'expired', expiresAt }), Math.max(0, expiresAt - Date.now()));
    async function poll() {
      try {
        const next = await readApiJson<DocxStatus>(await fetch('/api/pdf-to-docx', {
          headers: { 'X-Job-Token': token.current }, signal: controller.signal, cache: 'no-store',
        }));
        if (controller.signal.aborted) return;
        setStatus(current => current?.state === 'expired' ? current : next);
        setError('');
        if (next.state !== 'queued' && next.state !== 'running') return;
      } catch {
        if (controller.signal.aborted) return;
        setError('Chưa kiểm tra được trạng thái. Đang thử lại…');
      }
      timer = setTimeout(poll, 1100);
    }
    if (pending) void poll();
    return () => { controller.abort(); clearTimeout(timer); clearTimeout(expiry); };
  }, [pending, ready, expiresAt]);

  async function submit() {
    if (!file || pending || busy) return;
    setBusy('Đang gửi PDF…'); setError(''); setStatus(undefined);
    token.current = Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('');
    try {
      await ensureJobSession();
      const { expiresAt } = await readApiJson<{ expiresAt: number }>(await fetch('/api/pdf-to-docx', {
        method: 'POST', body: file, headers: { 'X-Job-Token': token.current },
      }));
      setStatus({ state: 'queued', expiresAt });
    } catch (reason) { setError(captureIssue(reason, 'Không thể gửi PDF.')); }
    finally { setBusy(''); }
  }

  async function download() {
    setBusy('Đang chuẩn bị tệp…'); setError('');
    try {
      const response = await fetch('/api/pdf-to-docx/result', { headers: { 'X-Job-Token': token.current } });
      if (!response.ok) await readApiJson(response);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'pdf-sang-word.docx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (reason) { setError(captureIssue(reason, 'Không thể tải DOCX.')); }
    finally { setBusy(''); }
  }

  return <PdfOfficeWorkspace
    file={file} maxBytes={limits.maxBytes}
    onFile={(next, message) => {
      setFile(next); setStatus(undefined); setError(message ?? '');
    }}
    status={status} labels={labels} busy={busy} error={error}
    action={m("Tạo Word")} submit={submit} downloadLabel={m("Tải DOCX")} download={download}
    summary={ready ? [
      t(`${status.pages} trang nguồn.`, `${status.pages} source pages.`),
      status.scanPages?.length ? t(`Đã OCR trang ${status.scanPages.join(', ')}. Hãy đối chiếu với bản gốc.`, `OCR was used on pages ${status.scanPages.join(', ')}. Compare the result with the original.`) : '',
      status.emptyPages?.length ? t(`Chưa đọc được chữ ở trang ${status.emptyPages.join(', ')}.`, `Could not read text on pages ${status.emptyPages.join(', ')}.`) : '',
      status.fallbackPages?.length ? t(`Giữ nội dung phức tạp bằng ảnh ở trang ${status.fallbackPages.join(', ')}.`, `Preserved complex content as images on pages ${status.fallbackPages.join(', ')}.`) : '',
      status.reviewPages?.length ? t(`Cần đối chiếu bản gốc ở trang ${status.reviewPages.join(', ')}.`, `Compare pages ${status.reviewPages.join(', ')} with the original.`) : '',
    ].filter(Boolean).join(' ') : undefined}
    note={pdfResourceText(m("PDF được gửi lên máy chủ. Tối đa 30 MB và 15 trang. Hỗ trợ tốt nhất PDF một cột và bảng có đường kẻ. Trang scan xuất chữ OCR."), limits)}
  />;
}
