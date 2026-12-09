'use client';

import { useEffect, useRef, useState } from 'react';
import type { Request, Response } from './protocol';
import { MAX_FILES, pageIndices, validateFiles } from './rules';
import { tools } from './tools';
import type { Tool } from './tools';

type Entry = { file: File; pages: number };
type Result = Extract<Response, { kind: 'exported' }>;

function runInWorker(request: Request): Promise<Response> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./pdf.worker.ts', import.meta.url));
    const timeout = window.setTimeout(() => {
      finish();
      reject(new Error('Thao tác mất quá nhiều thời gian. Hãy thử với ít trang hơn.'));
    }, 60_000);

    function finish() {
      window.clearTimeout(timeout);
      worker.terminate();
    }

    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      finish();
      if (data.kind === 'error') reject(new Error(data.message));
      else resolve(data);
    };
    worker.onerror = worker.onmessageerror = () => {
      finish();
      reject(new Error('Trình duyệt không thể hoàn tất thao tác PDF. Hãy thử với tệp nhỏ hơn.'));
    };
    try {
      worker.postMessage(request);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}

export default function PdfTool({ tool }: { tool: Tool }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [range, setRange] = useState('1');
  const [busy, setBusy] = useState('');
  const active = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [download, setDownload] = useState('');

  useEffect(() => {
    if (!result) {
      setDownload('');
      return;
    }
    const url = URL.createObjectURL(new Blob([result.bytes], { type: 'application/pdf' }));
    setDownload(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  async function perform(label: string, task: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(label);
    setResult(null);
    setError('');
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể xử lý PDF.');
    } finally {
      active.current = false;
      setBusy('');
    }
  }

  async function select(files: File[]) {
    if (files.length === 0) return;
    await perform('Đang kiểm tra tệp…', async () => {
      const previous = tool === 'merge' ? entries : [];
      if (tool === 'split' && files.length !== 1) {
        throw new Error('Công cụ Tách PDF nhận đúng một tệp mỗi lần.');
      }
      validateFiles([...previous.map(({ file }) => file), ...files]);
      const existingPages = previous.reduce((total, entry) => total + entry.pages, 0);
      const response = await runInWorker({ kind: 'inspect', files, existingPages });
      if (response.kind === 'inspected') {
        setEntries([...previous, ...files.map((file, index) => ({ file, pages: response.pages[index] }))]);
        if (tool === 'split') setRange('1');
      }
    });
  }

  function update(next: Entry[]) {
    setEntries(next);
    setResult(null);
    setError('');
  }

  function move(index: number, direction: number) {
    const next = [...entries];
    const target = index + direction;
    [next[index], next[target]] = [next[target], next[index]];
    update(next);
  }

  const ready = entries.length >= (tool === 'merge' ? 2 : 1);

  return (
    <form
      className="mt-8 rounded-2xl border border-line bg-panel p-4 sm:p-7"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void perform('Đang tạo PDF…', async () => {
          if (tool === 'split') pageIndices(range, entries[0].pages);
          const response = await runInWorker({
            kind: 'export',
            tool,
            range,
            files: entries.map(({ file }) => file),
          });
          if (response.kind === 'exported') setResult(response);
        });
      }}
    >
      <div
        className="rounded-xl border border-dashed border-line p-6 text-center sm:p-10"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void select(Array.from(event.dataTransfer.files));
        }}
      >
        <input
          hidden
          ref={input}
          type="file"
          accept=".pdf,application/pdf"
          multiple={tool === 'merge'}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void select(files);
          }}
        />
        <button className="action" type="button" disabled={!!busy} onClick={() => input.current?.click()}>
          {entries.length === 0 ? 'Chọn PDF' : tool === 'merge' ? 'Thêm PDF' : 'Đổi PDF'}
        </button>
        <p className="mt-3 text-muted">Hoặc kéo và thả PDF vào đây.</p>
        <p className="mt-2 text-sm text-muted">
          {tool === 'merge' ? `Từ 2 đến ${MAX_FILES} tệp` : 'Một tệp'} · Tổng tối đa 30 MB và 100 trang
        </p>
      </div>

      {entries.length > 0 && (
        <ol className="mt-5 grid gap-2" aria-label="Thứ tự tệp PDF">
          {entries.map(({ file, pages }, index) => (
            <li key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3">
              <div className="min-w-0 break-all">
                <span className="font-semibold">{file.name}</span>
                <p className="text-sm text-muted">{pages} trang · {Math.ceil(file.size / 1000)} KB</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {tool === 'merge' && (
                  <>
                    <button className="action secondary" type="button" disabled={!!busy || index === 0} onClick={() => move(index, -1)} aria-label={`Đưa ${file.name} lên`}>Lên</button>
                    <button className="action secondary" type="button" disabled={!!busy || index === entries.length - 1} onClick={() => move(index, 1)} aria-label={`Đưa ${file.name} xuống`}>Xuống</button>
                  </>
                )}
                <button className="action secondary" type="button" disabled={!!busy} onClick={() => update(entries.filter((_, position) => position !== index))} aria-label={`Bỏ ${file.name}`}>Bỏ</button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {tool === 'split' && entries.length > 0 && (
        <div className="mt-5">
          <label className="block font-semibold" htmlFor="range">Trang cần tách</label>
          <input
            className="mt-2 w-full rounded-lg border border-line bg-[#0e1726] px-3 py-2 sm:w-56"
            id="range"
            value={range}
            disabled={!!busy}
            aria-describedby="range-help"
            onChange={(event) => {
              setRange(event.target.value);
              setResult(null);
              setError('');
            }}
          />
          <p className="mt-2 text-sm text-muted" id="range-help">
            Nhập một trang hoặc một khoảng liên tục trong {entries[0].pages} trang, ví dụ 3 hoặc 2-5.
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className="action" disabled={!ready || !!busy}>{tools[tool].title}</button>
        {result && download && <a className="action secondary" href={download} download={tools[tool].outputName}>Tải PDF · {result.pages} trang</a>}
        <span role="status">{busy || (result ? 'PDF đã sẵn sàng.' : '')}</span>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/50 bg-red-950/40 p-3 text-red-200">{error}</p>}
      <p className="mt-5 text-sm text-muted">Xử lý trên thiết bị. Tệp không được tải lên máy chủ.</p>
    </form>
  );
}
