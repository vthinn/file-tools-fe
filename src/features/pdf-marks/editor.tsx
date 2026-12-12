'use client';

import { useLanguage } from '../../i18n/client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ToolWorkspace } from '../../components/tool-workspace';
import { pageIndices } from '../pdf/rules';
import { preparePdfTransfer, takePdfTransfer } from '../pdf/transfer';
import { readMarkImage } from './image';
import { MarkPreview } from './mark-preview';
import { SignaturePad } from './signature-pad';
import { applyMarks, loadSource, openPdf } from './stamp';
import type { Mark, Point, StampImage } from './stamp';
import { markTools } from './tools';
import type { MarkTool } from './tools';

type Source = Awaited<ReturnType<typeof loadSource>> & { name: string };

function selectedPages(range: string, count: number, skipCover: boolean) {
  if (!count) return { pages: [], error: '' };
  try {
    const pages = pageIndices(range.trim() || ('1-' + count), count).filter((page) => !skipCover || page !== 0);
    return { pages, error: pages.length ? '' : 'Khoảng này không còn trang sau khi bỏ bìa.' };
  } catch (error) {
    return { pages: [], error: error instanceof Error ? error.message : 'Phạm vi trang không hợp lệ.' };
  }
}

export default function MarkEditor({ tool }: { tool: MarkTool }) {
  const { m, t } = useLanguage();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const sign = tool === 'sign';
  const router = useRouter();
  const exporting = useRef(false);
  const numbering = tool === 'page-numbers';
  const [source, setSource] = useState<Source>();
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [range, setRange] = useState('');
  const [skipCover, setSkipCover] = useState(false);
  const [start, setStart] = useState('1');
  const [numberFormat, setNumberFormat] = useState('label');
  const [signatures, setSignatures] = useState(new Map<number, Mark>());
  const [signMode, setSignMode] = useState('draw');
  const [watermarkMode, setWatermarkMode] = useState('text');
  const [image, setImage] = useState<StampImage>();
  const [text, setText] = useState('Bản sao');
  const [angle, setAngle] = useState(-30);
  const [opacity, setOpacity] = useState(30);
  const [size, setSize] = useState(sign ? 32 : numbering ? 5 : 10);
  const [position, setPosition] = useState<Point>({ x: 0.5, y: numbering ? 0.94 : 0.5 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const pdfSelection = useRef(0);
  const imageSelection = useRef(0);
  const count = source?.doc.getPageCount() ?? 0;
  const { pages, error: rangeError } = useMemo(() => selectedPages(range, count, numbering && skipCover),
    [range, count, numbering, skipCover]);
  const label = text.trim().normalize('NFC');
  const startNumber = Number(start);
  const validStart = start.trim() && Number.isInteger(startNumber) && startNumber >= 0 && startNumber <= 999999;

  const marks = useMemo(() => {
    if (sign) return signatures;
    const result = new Map<number, Mark>();
    for (const [offset, target] of pages.entries()) {
      if (numbering && validStart) {
        const number = startNumber + offset;
        result.set(target, { ...position, size, angle: 0, opacity: 1,
          text: numberFormat === 'label' ? `Trang ${number} / ${pages.length}` : String(number) });
      } else if (!numbering && (watermarkMode === 'image' ? image : label)) {
        const content = watermarkMode === 'image' && image ? { image } : { text: label };
        result.set(target, { ...position, size, angle, opacity: opacity / 100, ...content });
      }
    }
    return result;
  }, [sign, signatures, pages, numbering, validStart, startNumber, position, size, numberFormat, watermarkMode, image, label, angle, opacity]);

  async function choosePdf(file: File) {
    const selection = ++pdfSelection.current;
    imageSelection.current++;
    setBusy('Đang mở PDF…');
    setError('');
    setSource(undefined);
    setSignatures(new Map());
    setImage(undefined);
    setIndex(0);
    setRange('');
    try {
      const next = await loadSource(file);
      if (pdfSelection.current === selection) setSource({ ...next, name: file.name });
    } catch (reason) {
      if (pdfSelection.current === selection) setError(reason instanceof Error ? reason.message : 'Không thể mở PDF.');
    } finally {
      if (pdfSelection.current === selection) setBusy('');
    }
  }

  useEffect(() => {
    if (!numbering) return;
    const transferred = takePdfTransfer('page-numbers');
    if (transferred) void choosePdf(transferred);
  }, [numbering]);

  async function chooseImage(file: File) {
    const selection = ++imageSelection.current;
    setBusy('Đang đọc ảnh…');
    setImage(undefined);
    setError('');
    try {
      const next = await readMarkImage(file);
      if (imageSelection.current === selection) {
        setImage(next);
        if (sign) setSignMode('image');
      }
    } catch (reason) {
      if (imageSelection.current === selection) setError(reason instanceof Error ? reason.message : 'Không thể mở ảnh.');
    } finally {
      if (imageSelection.current === selection) setBusy('');
    }
  }

  function placeSignature(data: StampImage) {
    setSignatures((old) => new Map(old).set(index, {
      x: 0.5, y: 0.8, size, image: data, opacity: 1, angle: 0,
    }));
  }

  function changePosition(point: Point) {
    if (!sign) {
      setPosition(point);
      return;
    }
    setSignatures((old) => {
      const mark = old.get(index);
      return mark ? new Map(old).set(index, { ...mark, ...point }) : old;
    });
  }

  async function exportMarkedPdf(next: boolean) {
    if (!source || !marks.size || busy || exporting.current) return;
    exporting.current = true;
    setBusy('Đang tạo PDF…');
    setError('');
    try {
      const output = await openPdf(source.bytes);
      await applyMarks(output, marks);
      const bytes = Uint8Array.from(await output.save()).buffer;
      const file = new File([bytes], markTools[tool].output, { type: 'application/pdf' });
      if (next) {
        router.push(preparePdfTransfer('compress', file));
        return;
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = markTools[tool].output;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể xuất PDF.');
    } finally {
      exporting.current = false;
      setBusy('');
    }
  }

  const currentMark = marks.get(index);
  const currentPosition = sign ? currentMark : position;

  const exportDisabled = !marks.size || !!busy;
  return (
    <ToolWorkspace
      dropzone={{
        accept: '.pdf,application/pdf',
        inputLabel: m("Tệp PDF"),
        hint: m("Kéo thả một tệp PDF, tối đa 30 MB và 100 trang."),
        files: source ? [`${source.name} · ${count} trang`] : [],
        onFiles: (files) => {
          if (files.length !== 1) {
            setError('Hãy chọn một tệp PDF mỗi lần.');
            return;
          }
          void choosePdf(files[0]);
        },
        disabled: !mounted || !!busy,
      }}
      preview={source && (
        <div className="grid gap-3">
          <fieldset disabled={!!busy} className="grid gap-4 sm:grid-cols-2">
            <label className="conversion-field">{m("Trang xem trước")}<select value={index + 1} onChange={(event) => setIndex(Number(event.target.value) - 1)}>
                {Array.from({ length: count }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            </label>
            <label className="conversion-field">{m("Thu phóng")}<select value={zoom} onChange={(event) => setZoom(Number(event.target.value))}>
                <option value="75">75%</option><option value="100">100%</option><option value="150">150%</option>
              </select>
            </label>
          </fieldset>
          {currentMark && <p className="text-sm text-muted">{m("Kéo dấu trên trang xem trước để đổi vị trí.")}</p>}
          <MarkPreview doc={source.doc} index={index} mark={currentMark} zoom={zoom} onPosition={changePosition} />
        </div>
      )}
      settings={source && (
        <fieldset disabled={!!busy} className="grid gap-4">
          {sign && (
            <>
              <label className="conversion-field">{m("Nguồn chữ ký")}<select value={signMode} onChange={(event) => setSignMode(event.target.value)}>
                  <option value="draw">{m("Vẽ tay")}</option><option value="image">{m("Ảnh JPG/PNG")}</option>
                </select>
              </label>
              {signMode === 'draw' && <SignaturePad onSignature={placeSignature} />}
              <p className="text-sm text-muted">{m("Chữ ký được chèn dưới dạng hình ảnh. Mỗi trang đặt được một hình chữ ký.")}</p>
            </>
          )}
          {!sign && !numbering && (
            <>
              <label className="conversion-field">{m("Kiểu watermark")}<select value={watermarkMode} onChange={(event) => {
                  const mode = event.target.value;
                  setWatermarkMode(mode);
                  setSize(mode === 'image' ? 40 : 10);
                }}>
                  <option value="text">{m("Chữ")}</option><option value="image">{m("Ảnh")}</option>
                </select>
              </label>
              {watermarkMode === 'text' && (
                <label className="conversion-field">{m("Nội dung watermark")}<input value={text} maxLength={120} onChange={(event) => setText(event.target.value)} />
                </label>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="conversion-field">{m("Góc xoay")}<input type="range" min="-180" max="180" value={angle} onChange={(event) => setAngle(Number(event.target.value))} />
                  <span className="text-sm text-muted">{angle}°</span>
                </label>
                <label className="conversion-field">{m("Độ mờ")}<input type="range" min="5" max="100" value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} />
                  <span className="text-sm text-muted">{opacity}%</span>
                </label>
              </div>
            </>
          )}
          {(sign || (!numbering && watermarkMode === 'image')) && (
            <label className="conversion-field">{m("Ảnh dấu")}<input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void chooseImage(file);
              }} />
            </label>
          )}
          {sign && signMode === 'image' && (
            <button type="button" className="action secondary justify-self-start" disabled={!image} onClick={() => {
              if (image) placeSignature(image);
            }}>{m("Đặt chữ ký trên trang")}</button>
          )}
          {!sign && (
            <label className="conversion-field">{m("Phạm vi trang")}<input value={range} placeholder={t(`Tất cả (1-${count})`, `All (1–${count})`)} onChange={(event) => setRange(event.target.value)} />
            </label>
          )}
          {numbering && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="conversion-field">{m("Số bắt đầu")}<input type="number" min="0" max="999999" value={start} onChange={(event) => setStart(event.target.value)} />
                </label>
                <label className="conversion-field">{m("Định dạng số")}<select value={numberFormat} onChange={(event) => setNumberFormat(event.target.value)}>
                    <option value="label">{m("Trang X / Y")}</option><option value="number">{m("Chỉ số trang")}</option>
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={skipCover} onChange={(event) => setSkipCover(event.target.checked)} />{' '}{m("Bỏ trang bìa")}</label>
              {numberFormat === 'label' && <p className="text-sm text-muted">{m("Y là số trang được đánh số sau khi áp dụng phạm vi và bỏ bìa.")}</p>}
              {!validStart && <p role="alert" className="text-danger">{m("Số bắt đầu phải từ 0 đến 999.999.")}</p>}
            </>
          )}
          {rangeError && !sign && <p role="alert" className="text-danger">{m(rangeError)}</p>}
          <label className="conversion-field">{m("Kích thước")}<input type="range" min="2" max={numbering ? 15 : 85} value={currentMark?.size ?? size} onChange={(event) => {
              const value = Number(event.target.value);
              setSize(value);
              if (sign && currentMark) setSignatures((old) => new Map(old).set(index, { ...currentMark, size: value }));
            }} />
            <span className="text-sm text-muted">{currentMark?.size ?? size}{m("% cạnh ngắn")}</span>
          </label>
          {currentPosition && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="conversion-field">{m("Vị trí ngang")}<input type="range" min="0" max="100" value={Math.round(currentPosition.x * 100)}
                  onChange={(event) => changePosition({ x: Number(event.target.value) / 100, y: currentPosition.y })} />
              </label>
              <label className="conversion-field">{m("Vị trí dọc")}<input type="range" min="0" max="100" value={Math.round(currentPosition.y * 100)}
                  onChange={(event) => changePosition({ x: currentPosition.x, y: Number(event.target.value) / 100 })} />
              </label>
            </div>
          )}
          {sign && currentMark && (
            <button type="button" className="action secondary justify-self-start" onClick={() => {
              setSignatures((old) => {
                const next = new Map(old);
                next.delete(index);
                return next;
              });
            }}>{m("Xóa chữ ký trên trang")}</button>
          )}
        </fieldset>
      )}
      action={{ label: m("Tải PDF"), disabled: exportDisabled, onClick: () => void exportMarkedPdf(false) }}
      secondaryAction={numbering ? {
        label: m("Tiếp tục sang Nén PDF"), disabled: exportDisabled, onClick: () => void exportMarkedPdf(true),
      } : undefined}
      progress={busy ? { label: busy, working: true } : undefined}
      error={error}
      note={m("PDF và dấu được xử lý trên thiết bị.")}
    />
  );
}
