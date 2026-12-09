'use client';

import { useEffect, useRef, useState } from 'react';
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
  const endpoint = format === 'docx' ? '/api/word' : '/api/office';
  const title = format === 'docx' ? 'Word' : format === 'xlsx' ? 'Excel' : 'PowerPoint';
  const input = useRef<HTMLInputElement>(null);
  const token = useRef('');
  const fileVersion = useRef(0);
  const [sheetList, setSheetList] = useState<Awaited<ReturnType<typeof listSheets>>>([]);
  const [sheets, setSheets] = useState<number[]>([]);
  const [fitWidth, setFitWidth] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<WordStatus | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const pending = status?.state === 'queued' || status?.state === 'running';
  const locked = pending || Boolean(busy);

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

  function select(next: File | undefined) {
    if (!next || locked) return;
    const version = ++fileVersion.current;
    setSheetList([]);
    setSheets([]);
    setFitWidth(false);
    setFile(null);
    setStatus(null);
    setError('');
    token.current = '';
    if (!next.name.toLowerCase().endsWith('.' + format)) setError(`Hãy chọn tệp có phần mở rộng .${format}.`);
    else if (!next.size) setError('Tệp tài liệu rỗng.');
    else if (next.size > MAX_DOCX_BYTES) setError('Tệp vượt giới hạn 20 MB.');
    else {
      setFile(next);
      if (format === 'xlsx') {
        void listSheets(next).then((list) => {
          if (fileVersion.current === version) setSheetList(list);
        }).catch(() => {
          if (fileVersion.current === version) setError('Chưa đọc được danh sách sheet. Bạn có thể thử xuất theo thiết lập của tệp.');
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
    if (!file || locked) return;
    if (!token.current || status?.state === 'expired' || status?.state === 'failed' || status?.state === 'ready') {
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

  return (
    <form className="mt-8 rounded-2xl border border-line bg-panel p-4 sm:p-7"
      onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className="rounded-xl border border-dashed border-line p-6 text-center sm:p-10"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (locked) return;
          if (event.dataTransfer.files.length > 1) setError('Chọn một tài liệu mỗi lượt.');
          else select(event.dataTransfer.files[0]);
        }}>
        <input type="file" hidden ref={input} accept={'.' + format} onChange={(event) => {
          select(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }} />
        <button className="action" type="button" disabled={locked} onClick={() => input.current?.click()}>
          {file ? 'Đổi tài liệu' : `Chọn tài liệu ${title}`}
        </button>
        <p className="mt-3 break-all text-muted">{file ? file.name : `Hoặc kéo và thả một tệp .${format}, tối đa 20 MB.`}</p>
      </div>
      {format === 'xlsx' && file && (
        <fieldset disabled={locked} className="mt-5 space-y-3">
          <legend className="font-semibold">Thiết lập in</legend>
          {sheetList.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {sheetList.map(({ index, name }) => (
                <label className="rounded border border-line px-3 py-2" key={index}>
                  <input type="checkbox" className="mr-2" checked={sheets.includes(index)}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSheets((previous) => checked ? [...previous, index] : previous.filter((sheet) => sheet !== index));
                      clearResult();
                    }} />
                  {name}
                </label>
              ))}
            </div>
          )}
          <p className="text-sm text-muted">Khi chưa đánh dấu sheet, xuất theo thiết lập in của workbook.</p>
          <label className="block">
            <input type="checkbox" className="mr-2" checked={fitWidth}
              onChange={(event) => { setFitWidth(event.target.checked); clearResult(); }} />
            Vừa chiều ngang trang giấy
          </label>
        </fieldset>
      )}
      <p className="mt-5 text-sm text-muted">Tài liệu được tải lên máy chủ để chuyển đổi. Kết quả có thể tải trong vòng một giờ kể từ khi gửi tệp.</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button className="action" disabled={!file || locked || status?.state === 'ready'}>Chuyển sang PDF</button>
        {status?.state === 'ready' && (
          <button type="button" className="action secondary" disabled={locked} onClick={() => void download()}>Tải PDF</button>
        )}
        <span role="status">{busy || (status ? labels[status.state] : '')}</span>
      </div>
      {status?.state === 'ready' && <p className="mt-3 text-sm text-muted">Hết hạn lúc {new Date(status.expiresAt).toLocaleString('vi-VN')}.</p>}
      {error && <p className="mt-4 rounded-lg border border-red-400/50 bg-red-950/40 p-3 text-red-200" role="alert">{error}</p>}
      <p className="mt-2 text-sm text-muted">{sessionHint}</p>
    </form>
  );
}
