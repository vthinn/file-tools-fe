'use client';

import { captureIssue, readApiJson } from '../../i18n/api-errors';
import type { Issue } from '../../i18n/api-errors';

import { useLanguage } from '../../i18n/client';

import { useEffect, useRef, useState } from 'react';
import { PdfOfficeWorkspace } from '../pdf-office/workspace';
import { ensureJobSession } from '../job-runtime/session-client';
import { isPptxLayout, PPTX_LAYOUTS } from './contract';
import type { PptxLayout, PptxStatus } from './contract';
import { PDF_RESOURCE_DEFAULTS, pdfResourceText } from '../job-runtime/pdf-resources';
import type { PdfResourceLimits } from '../job-runtime/pdf-resources';

const labels = {
  queued: 'Đang chờ xử lý…', running: 'Đang tạo slide…', ready: 'Đã tạo PowerPoint.',
  failed: 'Không thể chuyển đổi.', expired: 'Tệp đã hết hạn.',
};

export default function PptxTool({ editableEnabled, initialMode = 'image', smartEnabled = false, limits = PDF_RESOURCE_DEFAULTS }: { editableEnabled: boolean; initialMode?: 'image' | 'editable'; smartEnabled?: boolean; limits?: PdfResourceLimits }) {
  const { m, t } = useLanguage();
  const [mode, setMode] = useState<'image' | 'editable'>(editableEnabled ? initialMode : 'image');
  const [file, setFile] = useState<File>();
  const [layout, setLayout] = useState<PptxLayout>('wide');
  const [status, setStatus] = useState<PptxStatus>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<Issue>('');
  const token = useRef('');
  const resource = limits[mode === 'editable' ? 'pptxEditable' : 'pptxImage'];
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
        const next = await readApiJson<PptxStatus>(await fetch('/api/pdf-to-pptx?mode=' + mode, {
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
  }, [pending, ready, expiresAt, mode]);

  async function submit() {
    if (!file || pending || busy) return;
    setBusy('Đang gửi PDF…'); setError(''); setStatus(undefined);
    token.current = Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('');
    try {
      await ensureJobSession();
      const { expiresAt } = await readApiJson<{ expiresAt: number }>(await fetch('/api/pdf-to-pptx?' + new URLSearchParams({ layout, mode }), {
        method: 'POST', body: file, headers: { 'X-Job-Token': token.current },
      }));
      setStatus({ state: 'queued', expiresAt });
    } catch (reason) { setError(captureIssue(reason, 'Không thể gửi PDF.')); }
    finally { setBusy(''); }
  }

  async function download() {
    setBusy('Đang chuẩn bị tệp…'); setError('');
    try {
      const response = await fetch('/api/pdf-to-pptx/result?mode=' + mode, { headers: { 'X-Job-Token': token.current } });
      if (!response.ok) await readApiJson(response);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'pdf-sang-powerpoint.pptx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (reason) { setError(captureIssue(reason, 'Không thể tải PPTX.')); }
    finally { setBusy(''); }
  }

  return <PdfOfficeWorkspace
    file={file} maxBytes={resource.maxBytes}
    onFile={(next, message) => {
      setFile(next); setStatus(undefined); setError(message ?? '');
    }}
    status={status} labels={labels} busy={busy} error={error}
    settings={<div className="grid gap-4">
      {editableEnabled && <label className="conversion-field">{m("Chế độ chuyển đổi")}<select value={mode} disabled={!!busy || pending} onChange={event => {
          setMode(event.target.value === 'editable' ? 'editable' : 'image');
          setStatus(undefined);
          setError('');
        }}>
          <option value="image">{m("Giữ bố cục bằng ảnh")}</option>
          <option value="editable">{m("Chỉnh sửa đối tượng (thử nghiệm)")}</option>
        </select>
      </label>}
      <label className="conversion-field">{m("Khổ slide")}<select value={layout} disabled={!!busy || pending} onChange={event => {
          if (isPptxLayout(event.target.value)) { setLayout(event.target.value); setStatus(undefined); }
        }}>
          {Object.entries(PPTX_LAYOUTS).map(([id, label]) => <option key={id} value={id}>{m(label)}</option>)}
        </select>
      </label>
    </div>}
    action={m("Tạo PowerPoint")} submit={submit} downloadLabel={m("Tải PPTX")} download={download}
    summary={ready ? t(`${status.slides} slide`, `${status.slides} slides`) +
      (status.editableSlides ? t(` · ${status.editableSlides} slide có đối tượng chỉnh sửa được`, ` · ${status.editableSlides} slides with editable objects`) : '') +
      (status.editableTables ? t(` · ${status.editableTables} bảng chỉnh sửa được`, ` · ${status.editableTables} editable tables`) : '') +
      (status.editableShapes ? t(` · ${status.editableShapes} hình vẽ chỉnh sửa được`, ` · ${status.editableShapes} editable shapes`) : '') +
      (status.fallbackPages ? t(` · ${status.fallbackPages} trang giữ bằng ảnh`, ` · ${status.fallbackPages} pages preserved as images`) : '') +
      (status.fallbackRegions ? t(` · ${status.fallbackRegions} vùng giữ bằng ảnh`, ` · ${status.fallbackRegions} regions preserved as images`) : '') : undefined}
    note={pdfResourceText(mode === 'editable'
      ? smartEnabled
        ? t('PDF được gửi lên máy chủ. Tối đa 30 MB và 15 trang. Chữ, bảng và hình đơn giản đủ tin cậy được dựng thành đối tượng chỉnh sửa được; vùng phức tạp hoặc trang chưa chắc giữ bằng ảnh. Font và bố cục có thể thay đổi; hãy đối chiếu với PDF gốc.', 'PDF files are uploaded to the server. Up to 30 MB and 15 pages. Reliable text, tables and simple shapes become editable objects; complex regions or uncertain pages are preserved as images. Fonts and layout may change; compare with the original PDF.')
        : m("PDF được gửi lên máy chủ. Tối đa 30 MB và 15 trang có lớp chữ. Font, hình vẽ và các lớp chồng nhau có thể thay đổi.")
      : m("PDF được gửi lên máy chủ. Tối đa 30 MB và 30 trang. Mỗi trang là một ảnh trên slide."), resource)}
  />;
}
