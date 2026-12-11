'use client';

import { useLanguage } from '../../i18n/client';

import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ToolWorkspace } from '../../components/tool-workspace';
import { imageTools } from './tools';
import type { Format, ImageTool } from './tools';

type Output = { blob: Blob; name: string };
type ImageEntry = { id: number; file: File; thumbnail: Blob };

function useObjectUrl(blob: Blob | undefined) {
  const [value, setValue] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) {
      setValue(undefined);
      return;
    }
    const url = URL.createObjectURL(blob);
    setValue({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return value?.blob === blob ? value?.url : undefined;
}

function ImageThumbnail({ entry }: { entry: ImageEntry }) {
  const url = useObjectUrl(entry.thumbnail);
  return url && <img src={url} alt={entry.file.name} draggable={false}
    className="h-16 w-16 shrink-0 rounded border border-line bg-slate-50 object-contain" />;
}

function PdfPagePreview({ file, range, format, quality }: { file: File; range: string; format: Format; quality: string }) {
  const { m } = useLanguage();
  const [preview, setPreview] = useState<Blob>();
  const [error, setError] = useState('');
  const url = useObjectUrl(preview);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const { rasterize } = await import('./raster');
        const output = await rasterize(file, range, 72, format, Number(quality), controller.signal);
        if (!controller.signal.aborted) setPreview(output.blob);
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : 'Không thể xem trước PDF.');
        }
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [file, range, format, quality]);

  if (error) return <p role="status" className="text-sm text-danger">{m(error)}</p>;
  if (!url) return <p role="status" className="text-sm text-muted">{m("Đang dựng trang xem trước…")}</p>;
  return <img src={url} alt={m("Xem trước trang đầu tiên trong vùng chọn")}
    className="mx-auto max-h-96 max-w-full rounded border border-line bg-white object-contain" />;
}

export default function ImageConversionTool({ tool }: { tool: ImageTool }) {
  const { m, t } = useLanguage();
  const info = imageTools[tool];
  const exporting = info.direction === 'export';
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [pdf, setPdf] = useState<{ file: File; id: number }>();
  const [images, setImages] = useState<ImageEntry[]>([]);
  const nextId = useRef(0);
  const dragged = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number>();
  const [announcement, setAnnouncement] = useState('');
  const processing = useRef(false);
  const [range, setRange] = useState('1');
  const [dpi, setDpi] = useState('150');
  const [quality, setQuality] = useState('0.85');
  const [paper, setPaper] = useState('a4');
  const [orientation, setOrientation] = useState('auto');
  const [margin, setMargin] = useState('0');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<Output>();
  const resultUrl = useObjectUrl(result?.blob);
  const format = info.format.toUpperCase();

  function clearResult() {
    setResult(undefined);
    setError('');
  }

  async function perform(label: string, task: () => Promise<void>) {
    if (processing.current) return;
    processing.current = true;
    clearResult();
    setBusy(label);
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể chuyển đổi tệp.');
    } finally {
      processing.current = false;
      setBusy('');
    }
  }

  function choose(files: File[]) {
    if (!files.length || processing.current) return;
    const pattern = exporting ? /\.pdf$/i : info.format === 'jpg' ? /\.jpe?g$/i : /\.png$/i;
    if ((exporting && files.length !== 1) || files.length > 10 ||
        files.some(file => !file.size || !pattern.test(file.name)) ||
        files.reduce((total, file) => total + file.size, 0) > 30_000_000) {
      setError(`Chọn ${exporting ? 'một tệp PDF' : `tối đa 10 ảnh ${format}`}, tổng tối đa 30 MB.`);
      return;
    }
    if (exporting) {
      clearResult();
      setPdf({ file: files[0], id: nextId.current++ });
      setRange('1');
      return;
    }
    void perform('Đang kiểm tra và tạo ảnh xem trước…', async () => {
      const { imageThumbnails } = await import('./assemble');
      const thumbnails = await imageThumbnails(files, info.format);
      setImages(files.map((file, index) => ({ file, id: nextId.current++, thumbnail: thumbnails[index] })));
      setAnnouncement('');
    });
  }

  function stopDrag() {
    dragged.current = null;
    setDragOver(undefined);
  }

  function move(from: number, to: number) {
    if (processing.current || from === to || from < 0 || to < 0 || to >= images.length) return;
    const ordered = [...images];
    const [entry] = ordered.splice(from, 1);
    ordered.splice(to, 0, entry);
    setImages(ordered);
    clearResult();
    setAnnouncement(`${entry.file.name} ở vị trí ${to + 1} trên ${ordered.length}.`);
  }

  const hasFiles = !!pdf || images.length > 0;

  async function run() {
    if (!hasFiles) return;
    await perform('Đang chuyển đổi trên thiết bị…', async () => {
      if (pdf) {
        const { rasterize } = await import('./raster');
        setResult(await rasterize(pdf.file, range, Number(dpi), info.format, Number(quality)));
      } else {
        const { assemble } = await import('./assemble');
        setResult(await assemble(images.map(entry => entry.file), info.format, paper, orientation, Number(margin)));
      }
    });
  }

  return (
    <form noValidate onSubmit={event => { event.preventDefault(); void run(); }}>
      <ToolWorkspace
        dropzone={{
          accept: exporting ? '.pdf,application/pdf' : info.format === 'jpg' ? '.jpg,.jpeg,image/jpeg' : '.png,image/png',
          inputLabel: exporting ? m("Tệp PDF") : m("Tệp ảnh"),
          files: pdf ? [pdf.file.name] : images.length ? [t(`${images.length} ảnh đã chọn`, `${images.length} images selected`)] : [],
          onFiles: choose, multiple: !exporting, disabled: !mounted || !!busy,
          replaceLabel: exporting ? m("Đổi PDF") : m("Đổi ảnh"),
          hint: t(`Kéo thả ${exporting ? 'một PDF' : `tối đa 10 ảnh ${format}`}. Tổng tối đa 30 MB.`, `Drop ${exporting ? 'one PDF' : `up to 10 ${format} images`}. Limit: 30 MB total.`),
        }}
        preview={pdf ? <PdfPagePreview key={`${pdf.id}:${range}:${quality}`} file={pdf.file} range={range} format={info.format} quality={quality} /> : <>
          <p className="mb-3 text-sm text-muted">{m("Kéo ảnh hoặc dùng nút lên/xuống để đổi thứ tự trang PDF.")}</p>
          <ol className="grid gap-2" aria-label={m("Thứ tự ảnh trong PDF")}>
            {images.map((entry, index) => (
              <li key={entry.id} draggable={!busy && images.length > 1} data-drop-target={dragOver === entry.id}
                className="pdf-file-row flex flex-wrap items-center gap-2 rounded-lg border border-line p-2"
                onDragStart={event => {
                  if (processing.current) return;
                  dragged.current = entry.id;
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(entry.id));
                }}
                onDragOver={event => {
                  if (dragged.current === null || dragged.current === entry.id) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setDragOver(entry.id);
                }}
                onDragEnd={stopDrag}
                onDrop={event => {
                  if (dragged.current === null) return;
                  event.preventDefault();
                  move(images.findIndex(image => image.id === dragged.current), index);
                  stopDrag();
                }}>
                <GripVertical size={16} className="shrink-0 text-muted" aria-hidden />
                <ImageThumbnail entry={entry} />
                <div className="min-w-0 flex-1 break-all">
                  <span className="font-semibold">{entry.file.name}</span>
                  <p className="text-sm text-muted">{m("Trang")}{' '}{index + 1}</p>
                </div>
                <div className="flex">
                  <button className="icon-button" type="button" disabled={!!busy || index === 0}
                    aria-label={t(`Đưa ${entry.file.name} lên`, `Move ${entry.file.name} up`)} onClick={() => move(index, index - 1)}><ArrowUp size={17} aria-hidden /></button>
                  <button className="icon-button" type="button" disabled={!!busy || index === images.length - 1}
                    aria-label={t(`Đưa ${entry.file.name} xuống`, `Move ${entry.file.name} down`)} onClick={() => move(index, index + 1)}><ArrowDown size={17} aria-hidden /></button>
                  <button className="icon-button" type="button" disabled={!!busy} aria-label={t(`Bỏ ${entry.file.name}`, `Remove ${entry.file.name}`)}
                    onClick={() => {
                      setImages(images.filter(image => image.id !== entry.id));
                      clearResult();
                      setAnnouncement(`Đã bỏ ${entry.file.name}.`);
                    }}><Trash2 size={16} aria-hidden /></button>
                </div>
              </li>
            ))}
          </ol>
          <span className="sr-only" role="status">{m(announcement)}</span>
        </>}
        settings={exporting ? (
          <fieldset disabled={!!busy} className="grid gap-4">
            <label className="conversion-field">{m("Trang cần xuất")}<input value={range} placeholder={m("Ví dụ 2-5")} onChange={event => { setRange(event.target.value); clearResult(); }} />
            </label>
            <label className="conversion-field">{m("Độ phân giải")}<select value={dpi} onChange={event => { setDpi(event.target.value); clearResult(); }}>
                <option value="150">150 DPI</option><option value="200">200 DPI</option><option value="300">300 DPI</option>
              </select>
            </label>
            {info.format === 'jpg' && <label className="conversion-field">{m("Chất lượng JPG")}<select value={quality} onChange={event => { setQuality(event.target.value); clearResult(); }}>
                <option value="0.7">70%</option><option value="0.85">85%</option><option value="0.95">95%</option>
              </select>
            </label>}
          </fieldset>
        ) : (
          <fieldset disabled={!!busy} className="grid gap-4">
            <label className="conversion-field">{m("Khổ giấy")}<select value={paper} onChange={event => { setPaper(event.target.value); clearResult(); }}>
                <option value="a4">A4</option><option value="image">{m("Theo kích thước ảnh")}</option>
              </select>
            </label>
            <label className="conversion-field">{m("Hướng giấy")}<select disabled={paper === 'image'} value={orientation}
                onChange={event => { setOrientation(event.target.value); clearResult(); }}>
                <option value="auto">{m("Theo hướng ảnh")}</option><option value="portrait">{m("Dọc")}</option><option value="landscape">{m("Ngang")}</option>
              </select>
            </label>
            <label className="conversion-field">{m("Lề (pt)")}<input type="number" min="0" max="100" value={margin}
                onChange={event => { setMargin(event.target.value); clearResult(); }} />
            </label>
          </fieldset>
        )}
        action={{ label: exporting ? t(`Xuất ${format}`, `Export ${format}`) : m("Tạo PDF"), disabled: !hasFiles || !!busy, submit: true }}
        progress={busy ? { label: busy, working: true } : undefined}
        result={result && resultUrl ? {
          title: m("Kết quả đã sẵn sàng."),
          summary: result.name,
          downloadLabel: m("Tải kết quả"),
          downloadLink: { href: resultUrl, name: result.name },
          onReset: () => {
            setPdf(undefined);
            setImages([]);
            setAnnouncement('');
            setRange('1');
            clearResult();
          },
        } : undefined}
        error={error}
        note={exporting
          ? m("Chọn một trang hoặc một khoảng liên tục. Xuất nhiều trang sẽ tải một tệp ZIP. Xử lý trên thiết bị.")
          : m("Mỗi ảnh tạo thành một trang PDF. Xử lý trên thiết bị.")}
      />
    </form>
  );
}
