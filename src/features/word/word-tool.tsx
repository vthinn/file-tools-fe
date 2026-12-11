'use client';

import { useLanguage } from '../../i18n/client';

import { useEffect, useRef, useState } from 'react';
import { ToolWorkspace } from '../../components/tool-workspace';
import { ensureJobSession, sessionHint } from '../job-runtime/session-client';
import { MAX_DOCX_BYTES } from './contract';
import { officeTools } from './contract';
import type { OfficeFormat, WordStatus } from './contract';

const labels = {
  queued: 'Đang chờ xử lý…',
  running: 'LibreOffice đang chuyển đổi…',
  ready: 'PDF đã sẵn sàng.',
  failed: 'Không thể chuyển đổi tài liệu. Hãy kiểm tra định dạng, thiết lập in và số trang.',
  expired: 'Phiên chuyển đổi đã hết hạn. Chọn tệp để tạo phiên mới.',
};

async function readJson(response: Response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Không thể kết nối với dịch vụ chuyển đổi.');
  return data;
}

function createToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, '0')).join('');
}

async function listSheets(file: File) {
  const { unzipSync } = await import('fflate');
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => entry.name === 'xl/workbook.xml' && entry.originalSize <= 1_000_000,
  });
  const part = parts['xl/workbook.xml'];
  if (!part) throw new Error('Không đọc được danh sách sheet.');
  const xml = new DOMParser().parseFromString(new TextDecoder().decode(part), 'application/xml');
  return Array.from(xml.getElementsByTagNameNS('*', 'sheet'), (sheet, i) => ({
    index: i + 1,
    name: sheet.getAttribute('name') ?? `Sheet ${i + 1}`,
    visible: !['hidden', 'veryHidden'].includes(sheet.getAttribute('state') ?? ''),
  })).filter((sheet) => sheet.visible).slice(0, 60);
}

export default function WordTool({ format = 'docx' }: { format?: OfficeFormat }) {
  const { m, t } = useLanguage();
  const endpoint = format === 'docx' ? '/api/word' : '/api/office';
  const excel = format === 'xlsx';
  const [mounted, setMounted] = useState(false);
  const token = useRef('');
  const fileVersion = useRef(0);
  const [sheetList, setSheetList] = useState<Awaited<ReturnType<typeof listSheets>> | null>([]);
  const [sheets, setSheets] = useState<number[]>([]);
  const [fitWidth, setFitWidth] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<WordStatus | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const pending = status?.state === 'queued' || status?.state === 'running';
  const locked = pending || Boolean(busy);
  const ready = status?.state === 'ready';

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const data: WordStatus = await readJson(await fetch(endpoint, {
          headers: { 'X-Job-Token': token.current },
          cache: 'no-store',
          signal: controller.signal,
        }));
        if (controller.signal.aborted) return;
        setStatus(data);
        setError('');
        if (data.state !== 'queued' && data.state !== 'running') return;
      } catch {
        if (controller.signal.aborted) return;
        setError('Mất kết nối khi kiểm tra trạng thái. Đang thử lại…');
      }
      timer = window.setTimeout(poll, 1500);
    }
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [pending, endpoint]);

  useEffect(() => {
    if (status?.state !== 'ready') return;
    const timer = window.setTimeout(() => {
      setStatus({ state: 'expired', expiresAt: status.expiresAt });
    }, Math.max(0, status.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [status]);

  function select(next?: File) {
    if (locked) return;
    const version = ++fileVersion.current;
    setSheetList([]);
    setSheets([]);
    setFitWidth(false);
    setFile(null);
    setStatus(null);
    setError('');
    token.current = '';
    if (!next) return;
    if (!next.name.toLowerCase().endsWith('.' + format)) setError(`Hãy chọn tệp có phần mở rộng .${format}.`);
    else if (!next.size) setError('Tệp tài liệu rỗng.');
    else if (next.size > MAX_DOCX_BYTES) setError('Tệp vượt giới hạn 20 MB.');
    else {
      setFile(next);
      if (excel) {
        setSheetList(null);
        void listSheets(next).then((list) => {
          if (fileVersion.current === version) setSheetList(list);
        }).catch(() => {
          if (fileVersion.current === version) setSheetList([]);
        });
      }
    }
  }

  function clearResult() {
    token.current = '';
    setStatus(null);
    setError('');
  }

  async function submit() {
    if (!file || locked || ready) return;
    if (!token.current || status?.state === 'expired' || status?.state === 'failed') {
      token.current = createToken();
    }
    setError('');
    setStatus(null);
    setBusy('Đang tải lên và kiểm tra tệp…');
    try {
      await ensureJobSession();
      const parameters = new URLSearchParams({ format });
      if (sheets.length) parameters.set('sheets', sheets.join(','));
      if (fitWidth) parameters.set('fit-width', '1');
      const response = await fetch(format === 'docx' ? endpoint : `${endpoint}?${parameters}`, {
        method: 'POST',
        headers: {
          'X-Job-Token': token.current,
          'X-File-Name': encodeURIComponent(file.name),
          'Content-Type': 'application/octet-stream',
        },
        body: file,
      });
      if ([400, 408, 413, 422].includes(response.status)) token.current = '';
      const { expiresAt } = await readJson(response);
      setStatus({ state: 'queued', expiresAt });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể tải tài liệu lên.');
    } finally {
      setBusy('');
    }
  }

  async function download() {
    setBusy('Đang chuẩn bị tải xuống…');
    setError('');
    try {
      const response = await fetch(endpoint + '/result', { headers: { 'X-Job-Token': token.current } });
      if (response.status === 410 && status) {
        setStatus({ state: 'expired', expiresAt: status.expiresAt });
        return;
      }
      if (!response.ok) await readJson(response);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = format === 'docx' ? 'word-da-chuyen.pdf' : `${format}-da-chuyen.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể tải kết quả.');
    } finally {
      setBusy('');
    }
  }

  const progressLabel = busy || (status && !ready ? labels[status.state] : '');

  return (
    <form method="post" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <ToolWorkspace
        dropzone={{
          accept: '.' + format,
          inputLabel: m("Tệp tài liệu"),
          hint: t(`Kéo thả một tệp .${format}, tối đa 20 MB.`, `Drop one .${format} file up to 20 MB.`),
          files: file ? [file.name] : [],
          replaceLabel: m("Đổi tài liệu"),
          disabled: !mounted || locked,
          onFiles: files => {
            if (files.length > 1) setError('Chọn một tài liệu mỗi lượt.');
            else select(files[0]);
          },
        }}
        preview={excel ? (
          <fieldset disabled={locked} className="grid gap-3">
            <legend className="mb-2 text-sm font-semibold">{m("Sheet hiển thị trong tệp")}</legend>
            {sheetList === null ? <p role="status" className="text-sm text-muted">{m("Đang đọc danh sách sheet…")}</p>
              : sheetList.length > 0 ? (
                <div className="grid gap-2">
                  {sheetList.map(({ index, name }) => (
                    <label className="flex min-h-11 items-center gap-3 rounded-lg border border-line px-3 py-2" key={index}>
                      <input type="checkbox" checked={sheets.includes(index)} onChange={event => {
                        const checked = event.target.checked;
                        setSheets(previous => checked ? [...previous, index] : previous.filter(sheet => sheet !== index));
                        clearResult();
                      }} />
                      <span className="min-w-0 break-words">{name}</span>
                    </label>
                  ))}
                </div>
              ) : <p className="text-sm text-muted">{m("Chưa đọc được danh sách sheet. Có thể thử xuất theo thiết lập của tệp.")}</p>}
            <p className="text-sm text-muted">{m("Để trống nếu muốn dùng danh sách sheet theo thiết lập in của tệp.")}</p>
          </fieldset>
        ) : undefined}
        settings={excel ? (
          <fieldset disabled={locked} className="grid gap-2">
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={fitWidth} onChange={event => { setFitWidth(event.target.checked); clearResult(); }} />{m("Vừa chiều ngang trang giấy")}</label>
            <p className="text-sm text-muted">
              {fitWidth ? m("Giữ vùng in, co các cột vừa bề ngang và ngắt trang theo chiều dọc.")
                : m("Dùng vùng in và tỷ lệ in có sẵn trong tệp Excel.")}
            </p>
          </fieldset>
        ) : undefined}
        action={{ label: m("Chuyển sang PDF"), submit: true, disabled: !mounted || !file || locked || ready }}
        progress={progressLabel ? {
          label: progressLabel, working: !!busy || pending,
          error: !busy && (status?.state === 'failed' || status?.state === 'expired'),
        } : undefined}
        result={ready ? {
          title: labels.ready, expiresAt: status.expiresAt, downloadLabel: m("Tải PDF"),
          onDownload: () => void download(), onReset: () => select(), disabled: locked,
        } : undefined}
        error={error}
        note={<>{m("Tài liệu được tải lên máy chủ để chuyển đổi bằng LibreOffice. Kết quả có thể tải trong một giờ kể từ khi gửi tệp.")}<br />{m(sessionHint)}</>}
      />
    </form>
  );
}
