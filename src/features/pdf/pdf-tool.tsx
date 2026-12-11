'use client';

import { useLanguage } from '../../i18n/client';

import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ToolWorkspace } from '../../components/tool-workspace';
import { preparePdfTransfer } from './transfer';
import { useEffect, useRef, useState } from 'react';
import type { Request, Response } from './protocol';
import { MAX_FILES, splitPageIndices, validateFiles } from './rules';
import { tools } from './tools';
import type { Tool } from './tools';

type Entry = { id: number; file: File; pages: number };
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
  const { t } = useLanguage();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [range, setRange] = useState('1');
  const [busy, setBusy] = useState('');
  const active = useRef(false);
  const router = useRouter();
  const nextId = useRef(0);
  const dragged = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number>();
  const [announcement, setAnnouncement] = useState('');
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
        setEntries([...previous, ...files.map((file, index) => ({ id: nextId.current++, file, pages: response.pages[index] }))]);
        if (tool === 'split') setRange('1');
      }
    });
  }

  function update(next: Entry[]) {
    setEntries(next);
    setResult(null);
    setError('');
  }

  function move(from: number, to: number) {
    if (active.current || from === to || from < 0 || to < 0 || to >= entries.length) return;
    const next = [...entries];
    const [entry] = next.splice(from, 1);
    next.splice(to, 0, entry);
    update(next);
    setAnnouncement(`${entry.file.name} ở vị trí ${to + 1} trên ${next.length}.`);
  }

  const merge = tool === 'merge';
  const ready = entries.length >= (merge ? 2 : 1);
  const total = entries.reduce((sum, entry) => sum + entry.pages, 0);

  async function exportPdf() {
    if (!ready) return;
    await perform('Đang tạo PDF…', async () => {
      if (!merge) splitPageIndices(range, total);
      const response = await runInWorker({
        kind: 'export', tool, range, files: entries.map(({ file }) => file),
      });
      if (response.kind === 'exported') setResult(response);
    });
  }

  return (
    <ToolWorkspace
      dropzone={{
        accept: '.pdf,application/pdf', disabled: !!busy, multiple: merge,
        replaceLabel: merge ? t('Thêm PDF', 'Add PDF') : 'Đổi PDF',
        files: entries.map(({ file }) => file.name),
        hint: merge
          ? t(`Kéo thả từ 2 đến ${MAX_FILES} tệp PDF. Tổng tối đa 30 MB và 100 trang.`,
              `Drop 2–${MAX_FILES} PDFs. Combined limit: 30 MB and 100 pages.`)
          : 'Kéo thả một tệp PDF. Tổng tối đa 30 MB và 100 trang.',
        onFiles: files => void select(files),
      }}
      preview={<>
        <ol className="grid gap-2" aria-label={t('Thứ tự tệp PDF', 'PDF file order')}>
          {entries.map(({ id, file, pages }, index) => (
            <li key={id} draggable={merge && !busy} data-drop-target={dragOver === id}
              className="pdf-file-row flex flex-wrap items-center gap-2 rounded-lg border border-line p-3"
              onDragStart={event => {
                if (!merge || busy) return;
                dragged.current = id;
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', String(id));
              }}
              onDragOver={event => {
                if (dragged.current === null || dragged.current === id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDragOver(id);
              }}
              onDragEnd={() => { dragged.current = null; setDragOver(undefined); }}
              onDrop={event => {
                event.preventDefault();
                if (dragged.current !== null) move(entries.findIndex(entry => entry.id === dragged.current), index);
                dragged.current = null;
                setDragOver(undefined);
              }}>
              {merge && <GripVertical size={18} className="shrink-0 text-muted" aria-hidden />}
              <div className="min-w-0 flex-1 break-all">
                <span className="font-semibold">{file.name}</span>
                <p className="text-sm text-muted">{pages} {t('trang', 'pages')} · {Math.ceil(file.size / 1000)} KB</p>
              </div>
              {merge && <>
                <button className="icon-button" type="button" disabled={!!busy || index === 0}
                  onClick={() => move(index, index - 1)} aria-label={t(`Đưa ${file.name} lên`, `Move ${file.name} up`)}><ArrowUp size={17} aria-hidden /></button>
                <button className="icon-button" type="button" disabled={!!busy || index === entries.length - 1}
                  onClick={() => move(index, index + 1)} aria-label={t(`Đưa ${file.name} xuống`, `Move ${file.name} down`)}><ArrowDown size={17} aria-hidden /></button>
              </>}
              <button className="icon-button" type="button" disabled={!!busy}
                onClick={() => update(entries.filter(entry => entry.id !== id))} aria-label={t(`Bỏ ${file.name}`, `Remove ${file.name}`)}><Trash2 size={16} aria-hidden /></button>
            </li>
          ))}
        </ol>
        <span className="sr-only" role="status">{announcement}</span>
      </>}
      settings={merge ? <p className="text-sm text-muted">{total} {t('trang. Kéo tệp để đổi thứ tự hoặc dùng nút lên và xuống.', 'pages. Drag files or use the arrow buttons to reorder.')}</p> :
        <label className="conversion-field">Trang cần tách
          <input value={range} disabled={!!busy} aria-describedby="split-help" onChange={event => {
            setRange(event.target.value); setResult(null); setError('');
          }} />
          <span id="split-help" className="text-sm font-normal text-muted">
            Ví dụ 1-3, 5, 8-10. Kết quả giữ thứ tự đã nhập và chỉ lấy một lần mỗi trang.
          </span>
        </label>}
      action={{ label: merge ? t(tools[tool].title, 'Merge PDF') : tools[tool].title, disabled: !ready || !!busy, onClick: () => void exportPdf() }}
      progress={busy ? { label: busy === 'Đang kiểm tra tệp…' ? t(busy, 'Checking files…') : t(busy, 'Creating PDF…'), working: true } : undefined}
      result={result && download ? {
        title: t('PDF đã sẵn sàng.', 'Your PDF is ready.'),
        summary: `${result.pages} ${t('trang', 'pages')}`,
        downloadLabel: t('Tải PDF', 'Download PDF'),
        downloadLink: { href: download, name: tools[tool].outputName },
        onReset: () => { update([]); setRange('1'); },
        nextAction: merge ? { label: t('Tiếp tục đánh số trang', 'Add page numbers next'), onClick: () => {
          router.push(preparePdfTransfer('page-numbers', new File([result.bytes], tools.merge.outputName,
            { type: 'application/pdf' })));
        } } : undefined,
      } : undefined}
      error={error}
      note={t('Xử lý PDF trên thiết bị.', 'PDFs are processed on your device.')}
    />
  );
}
