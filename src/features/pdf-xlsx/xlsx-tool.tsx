'use client';

import { captureIssue, readApiJson } from '../../i18n/api-errors';
import type { Issue } from '../../i18n/api-errors';

import { useLanguage } from '../../i18n/client';

import { useEffect, useRef, useState } from 'react';
import { LanguageField } from '../ocr/source-preview';
import type { OcrLanguage } from '../ocr/contract';
import { PdfOfficeWorkspace } from '../pdf-office/workspace';
import { ensureJobSession } from '../job-runtime/session-client';
import { PDF_RESOURCE_DEFAULTS, pdfResourceText } from '../job-runtime/pdf-resources';
import type { PdfResourceLimit } from '../job-runtime/pdf-resources';
import type { XlsxStatus } from './contract';

const labels = {
  queued: 'Đang chờ xử lý…', running: 'Đang trích nội dung…', ready: 'Đã tạo Excel.',
  failed: 'Không thể chuyển đổi.', expired: 'Tệp đã hết hạn.',
};

export default function XlsxTool({ scan = false, smartEnabled = false, structuredEnabled = false, dataEnabled = false, limits }: { scan?: boolean; smartEnabled?: boolean; structuredEnabled?: boolean; dataEnabled?: boolean; limits?: PdfResourceLimit }) {
  const { m, t } = useLanguage();
  const resource = limits ?? PDF_RESOURCE_DEFAULTS[scan ? 'scanXlsx' : 'xlsx'];
  const [language, setLanguage] = useState<OcrLanguage>('vie');
  const [pages, setPages] = useState('');
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState<XlsxStatus>();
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
        const next = await readApiJson<XlsxStatus>(await fetch(scan ? '/api/pdf-to-xlsx?mode=scan' : '/api/pdf-to-xlsx', {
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
  }, [pending, ready, expiresAt, scan]);

  async function submit() {
    if (!file || pending || busy) return;
    setBusy('Đang gửi PDF…'); setError(''); setStatus(undefined);
    token.current = Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('');
    try {
      await ensureJobSession();
      const query = new URLSearchParams({ pages });
      if (scan) { query.set('mode', 'scan'); query.set('language', language); }
      const { expiresAt } = await readApiJson<{ expiresAt: number }>(await fetch('/api/pdf-to-xlsx?' + query, {
        method: 'POST', body: file, headers: { 'X-Job-Token': token.current },
      }));
      setStatus({ state: 'queued', expiresAt });
    } catch (reason) { setError(captureIssue(reason, 'Không thể gửi PDF.')); }
    finally { setBusy(''); }
  }

  async function download() {
    setBusy('Đang chuẩn bị tệp…'); setError('');
    try {
      const response = await fetch(scan ? '/api/pdf-to-xlsx/result?mode=scan' : '/api/pdf-to-xlsx/result', { headers: { 'X-Job-Token': token.current } });
      if (!response.ok) await readApiJson(response);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'pdf-sang-excel.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (reason) { setError(captureIssue(reason, 'Không thể tải XLSX.')); }
    finally { setBusy(''); }
  }

  return <PdfOfficeWorkspace
    file={file} maxBytes={resource.maxBytes}
    onFile={(next, message) => {
      setFile(next); setStatus(undefined); setError(message ?? '');
      if (!next) setPages('');
    }}
    status={status} labels={labels} busy={busy} error={error}
    previewPage={pages.trim().match(/^[1-9]\d*/)?.[0] ?? '1'}
    settings={<div className="grid gap-4">
      {scan && <LanguageField value={language} disabled={!!busy || pending} onChange={value => {
        setLanguage(value); setStatus(undefined); setError('');
      }} />}
      <label className="conversion-field">{m("Phạm vi trang")}<input value={pages} disabled={!!busy || pending} placeholder={m("Tất cả, hoặc ví dụ 2-5")}
          onChange={event => { setPages(event.target.value); setStatus(undefined); setError(''); }} />
      </label>
    </div>}
    action={m("Tạo Excel")} submit={submit} downloadLabel={m("Tải XLSX")} download={download}
    summary={ready ? t(`${status.tables ?? 0} bảng`, `${status.tables ?? 0} tables`) +
      (status.borderlessTables ? t(` · ${status.borderlessTables} bảng không viền`, ` · ${status.borderlessTables} borderless tables`) : '') +
      (status.mergedCells ? t(` · ${status.mergedCells} vùng ô gộp`, ` · ${status.mergedCells} merged ranges`) : '') +
      (status.multilineCells ? t(` · ${status.multilineCells} ô nhiều dòng`, ` · ${status.multilineCells} multiline cells`) : '') +
      (status.joinedTables ? t(` · Nối ${status.joinedTables} phần bảng`, ` · Joined ${status.joinedTables} table parts`) : '') +
      (status.repeatedHeaders ? t(` · Bỏ ${status.repeatedHeaders} hàng tiêu đề lặp`, ` · Removed ${status.repeatedHeaders} repeated header rows`) : '') +
      (status.typedCells ? t(` · ${status.typedCells} ô có kiểu dữ liệu`, ` · ${status.typedCells} typed cells`) : '') +
      (status.skipped ? t(` · Bỏ qua ${status.skipped} vùng trống hoặc phức tạp`, ` · Skipped ${status.skipped} empty or complex regions`) : '') +
      (status.review ? t(` · ${status.review} ô trong sheet Cần rà soát`, ` · ${status.review} cells in the Needs review sheet`) : '') : undefined}
    note={pdfResourceText(dataEnabled
      ? scan
        ? t('PDF được gửi lên máy chủ. Tối đa 6 trang và 120 ô mỗi lượt. Bảng scan cần lưới rõ. Chỉ nối bảng qua trang và bỏ tiêu đề lặp khi đủ bằng chứng; chỉ đổi số, phần trăm và ngày khi ngữ cảnh cột rõ. Chuỗi trước khi đổi kiểu được giữ trong sheet Dữ liệu gốc, trang nguồn trong sheet Nguồn. Hãy đối chiếu kết quả OCR với bản gốc.', 'PDF files are uploaded to the server. Up to 6 pages and 120 cells per job. Scan tables need clear grids. Cross-page tables are joined and repeated headers removed only with sufficient evidence; numbers, percentages and dates are converted only with clear column context. Strings before type conversion are kept in the Dữ liệu gốc sheet, with source pages in the Nguồn sheet. Compare OCR results with the original.')
        : t('PDF được gửi lên máy chủ. Tối đa 30 trang mỗi lượt. Hỗ trợ cấu trúc ô gộp và nhiều dòng ở bảng có đường kẻ rõ; bảng không viền cần căn hàng/cột rõ, mỗi ô một dòng. Chỉ nối bảng qua trang và bỏ tiêu đề lặp khi đủ bằng chứng; chỉ đổi số, phần trăm và ngày khi ngữ cảnh cột rõ. Chuỗi trước khi đổi kiểu được giữ trong sheet Dữ liệu gốc, trang nguồn trong sheet Nguồn. Bảng chưa chắc được giữ riêng.', 'PDF files are uploaded to the server. Up to 30 pages per job. Supports merged and multiline cells in clearly ruled tables; borderless tables need clear row and column alignment and one line per cell. Cross-page tables are joined and repeated headers removed only with sufficient evidence; numbers, percentages and dates are converted only with clear column context. Strings before type conversion are kept in the Dữ liệu gốc sheet, with source pages in the Nguồn sheet. Uncertain tables remain separate.')
      : structuredEnabled
      ? scan
        ? t('PDF được gửi lên máy chủ. Tối đa 6 trang và 120 ô mỗi lượt. Hỗ trợ bảng scan có lưới rõ, ô gộp hình chữ nhật, nội dung nhiều dòng và tiêu đề nhiều cấp. Giá trị giữ dạng văn bản; hãy đối chiếu các ô cần rà soát với bản gốc.', 'PDF files are uploaded to the server. Up to 6 pages and 120 cells per job. Supports scan tables with clear grids, rectangular merged cells, multiline content and multi-level headers. Values remain text; compare cells marked for review with the original.')
        : t('PDF được gửi lên máy chủ. Tối đa 30 trang mỗi lượt. Hỗ trợ bảng có lớp chữ và đường kẻ rõ với ô gộp hình chữ nhật, nội dung nhiều dòng và tiêu đề nhiều cấp. Bảng không viền cần căn hàng/cột rõ, mỗi ô một dòng. Mỗi bảng nằm trên một sheet, giá trị giữ dạng văn bản. Bảng scan dùng công cụ OCR riêng.', 'PDF files are uploaded to the server. Up to 30 pages per job. Supports native-text tables with clear ruling, rectangular merged cells, multiline content and multi-level headers. Borderless tables require clear row and column alignment and one line per cell. Each table has its own sheet and values remain text. Use the separate OCR tool for scans.')
      : scan
      ? m("PDF được gửi lên máy chủ. Tối đa 6 trang và 120 ô mỗi lượt. Hỗ trợ bảng có lưới rõ, mỗi ô một dòng.")
      : smartEnabled
        ? t('PDF được gửi lên máy chủ. Tối đa 30 trang mỗi lượt. Hỗ trợ bảng có lớp chữ, có đường kẻ hoặc căn hàng/cột rõ. Mỗi bảng nằm trên một sheet, giá trị giữ dạng văn bản. Bảng scan dùng công cụ OCR riêng; ô gộp phức tạp chưa được hỗ trợ.', 'PDF files are uploaded to the server. Up to 30 pages per job. Supports native-text tables with ruling or clear row and column alignment. Each table has its own sheet and values remain text. Use the separate OCR tool for scans; complex merged cells are not supported yet.')
        : m("PDF được gửi lên máy chủ. Tối đa 30 trang mỗi lượt. Hỗ trợ bảng có đường kẻ và lớp chữ. Mỗi bảng nằm trên một sheet, các ô được giữ dưới dạng văn bản."), resource)}
  />;
}
