'use client';

import { useEffect, useRef, useState } from 'react';
import { imageTools } from './tools';
import type { ImageTool } from './tools';

type Output = { blob: Blob; name: string };

function useObjectUrl(blob: Blob | undefined) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) { setUrl(''); return; }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

export default function ImageConversionTool({ tool }: { tool: ImageTool }) {
  const info = imageTools[tool];
  const exporting = info.direction === 'export';
  const accept = exporting ? '.pdf' : info.format === 'jpg' ? '.jpg,.jpeg' : '.png';
  const action = exporting ? `Xuất ${info.format.toUpperCase()}` : 'Tạo PDF';
  const input = useRef<HTMLInputElement>(null);
  const processing = useRef(false);
  const [files, setFiles] = useState<File[]>([]);
  const [range, setRange] = useState('1');
  const [dpi, setDpi] = useState('150');
  const [quality, setQuality] = useState('0.85');
  const [paper, setPaper] = useState('a4');
  const [orientation, setOrientation] = useState('auto');
  const [margin, setMargin] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Output>();
  const [preview, setPreview] = useState<Blob>();
  const resultUrl = useObjectUrl(result?.blob);
  const previewUrl = useObjectUrl(preview);

  function reset() {
    setResult(undefined);
    setPreview(undefined);
    setError('');
  }

  function choose(selected: File[]) {
    if (!selected.length || processing.current) return;
    reset();
    const pattern = exporting ? /\.pdf$/i : info.format === 'jpg' ? /\.jpe?g$/i : /\.png$/i;
    if ((exporting && selected.length !== 1) || selected.length > 10 ||
        selected.some((file) => !file.size || !pattern.test(file.name)) ||
        selected.reduce((total, file) => total + file.size, 0) > 30_000_000) {
      setError(`Chọn ${exporting ? 'một tệp PDF' : 'tối đa 10 ảnh đúng định dạng'}, tổng tối đa 30 MB.`);
      return;
    }
    setFiles(selected);
    setRange('1');
  }

  function move(index: number, direction: number) {
    const reordered = [...files];
    [reordered[index], reordered[index + direction]] = [reordered[index + direction], reordered[index]];
    setFiles(reordered);
    reset();
  }

  async function run(onlyPreview = false) {
    if (!files.length || processing.current) return;
    processing.current = true;
    setBusy(true);
    setError('');
    if (onlyPreview) setPreview(undefined);
    else setResult(undefined);
    try {
      if (exporting) {
        const { rasterize } = await import('./raster');
        const output = await rasterize(files[0], range, Number(dpi), info.format, Number(quality), onlyPreview);
        if (onlyPreview) setPreview(output.blob);
        else setResult(output);
      } else {
        const { assemble } = await import('./assemble');
        setResult(await assemble(files, info.format, paper, orientation, Number(margin)));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể chuyển đổi tệp.');
    } finally {
      processing.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="mt-8 rounded-2xl border border-line bg-panel p-4 sm:p-7" noValidate
      onSubmit={(event) => { event.preventDefault(); void run(); }}>
      <div className="rounded-xl border border-dashed border-line p-6 text-center"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); choose(Array.from(event.dataTransfer.files)); }}>
        <input hidden type="file" ref={input} accept={accept} multiple={!exporting}
          onChange={(event) => {
            choose(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = '';
          }} />
        <button className="action" type="button" disabled={busy} onClick={() => input.current?.click()}>
          {exporting ? 'Chọn PDF' : 'Chọn ảnh'}
        </button>
        <p className="mt-3 text-sm text-muted">
          Kéo và thả {exporting ? 'một PDF' : `tối đa 10 ảnh ${info.format.toUpperCase()}`}. Tổng tối đa 30 MB.
        </p>
      </div>

      {files.length > 0 && (
        <ol aria-label="Tệp đã chọn" className="mt-5 grid gap-2">
          {files.map((file, index) => (
            <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3" key={index}>
              <span className="min-w-0 break-all">{file.name}</span>
              {!exporting && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="action secondary" disabled={busy || index === 0}
                    aria-label={`Đưa ${file.name} lên`} onClick={() => move(index, -1)}>Lên</button>
                  <button type="button" className="action secondary" disabled={busy || index === files.length - 1}
                    aria-label={`Đưa ${file.name} xuống`} onClick={() => move(index, 1)}>Xuống</button>
                  <button type="button" className="action secondary" disabled={busy} aria-label={`Bỏ ${file.name}`}
                    onClick={() => { setFiles(files.filter((_, i) => i !== index)); reset(); }}>Bỏ</button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {exporting ? (
        <fieldset disabled={busy} className="mt-5 grid gap-4 sm:grid-cols-3">
          <label className="conversion-field">Trang cần xuất
            <input value={range} placeholder="Ví dụ 2-5" onChange={(event) => { setRange(event.target.value); reset(); }} />
          </label>
          <label className="conversion-field">Độ phân giải
            <select value={dpi} onChange={(event) => { setDpi(event.target.value); reset(); }}>
              <option value="150">150 DPI</option><option value="200">200 DPI</option><option value="300">300 DPI</option>
            </select>
          </label>
          {info.format === 'jpg' && <label className="conversion-field">Chất lượng JPG
            <select value={quality} onChange={(event) => { setQuality(event.target.value); reset(); }}>
              <option value="0.7">70%</option><option value="0.85">85%</option><option value="0.95">95%</option>
            </select>
          </label>}
        </fieldset>
      ) : (
        <fieldset disabled={busy} className="mt-5 grid gap-4 sm:grid-cols-3">
          <label className="conversion-field">Khổ giấy
            <select value={paper} onChange={(event) => { setPaper(event.target.value); reset(); }}>
              <option value="a4">A4</option><option value="image">Theo kích thước ảnh</option>
            </select>
          </label>
          <label className="conversion-field">Hướng giấy
            <select disabled={paper === 'image'} value={orientation}
              onChange={(event) => { setOrientation(event.target.value); reset(); }}>
              <option value="auto">Theo hướng ảnh</option><option value="portrait">Dọc</option><option value="landscape">Ngang</option>
            </select>
          </label>
          <label className="conversion-field">Lề (pt)
            <input type="number" min="0" max="100" value={margin}
              onChange={(event) => { setMargin(event.target.value); reset(); }} />
          </label>
        </fieldset>
      )}

      {preview && previewUrl && <img src={previewUrl} alt="Xem trước trang đầu tiên trong vùng chọn"
        className="mt-5 max-h-80 max-w-full rounded border border-line bg-white object-contain" />}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className="action" disabled={!files.length || busy}>{action}</button>
        {exporting && <button type="button" className="action secondary" disabled={!files.length || busy}
          onClick={() => void run(true)}>Xem trước trang đầu vùng chọn</button>}
        {result && resultUrl && <a className="action secondary" href={resultUrl} download={result.name}>Tải kết quả</a>}
        <span role="status">{busy ? 'Đang xử lý trên thiết bị…' : result ? 'Kết quả đã sẵn sàng.' : ''}</span>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/50 bg-red-950/40 p-3 text-red-200">{error}</p>}
      <p className="mt-5 text-sm text-muted">
        {exporting ? 'Nhập một trang hoặc một khoảng liên tục. Nhiều trang sẽ được gộp vào ZIP.' : 'Mỗi ảnh tạo thành một trang PDF.'} Tệp được xử lý trên thiết bị.
      </p>
    </form>
  );
}
