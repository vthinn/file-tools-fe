'use client';

import { useLanguage } from '../../i18n/client';

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { PDFDocument } from 'pdf-lib';
import { renderPreview } from './preview';
import type { Mark, Point } from './stamp';

export function MarkPreview({ doc, index, mark, zoom, onPosition }: {
  doc: PDFDocument; index: number; mark?: Mark; zoom: number; onPosition: (point: Point) => void;
}) {
  const { m } = useLanguage();
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  const [rendered, setRendered] = useState<{ index: number; ratio: number }>();
  const active = useRef<number | null>(null);
  const width = 420 * zoom / 100;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const image = await renderPreview(doc, index, mark, width, controller.signal);
        const canvas = ref.current;
        if (controller.signal.aborted || !canvas) return;
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
        setRendered({ index, ratio: image.width / image.height });
        setError('');
      } catch (reason) {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Không thể hiển thị trang PDF.');
        }
      }
    }, 120);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [doc, index, mark, width]);

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    onPosition({ x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) });
  }

  return (
    <>
      {rendered?.index !== index && !error && <p role="status" className="text-muted">{m("Đang dựng trang xem trước…")}</p>}
      {error && <p role="alert" className="text-danger">{m(error)}</p>}
      <div className="min-w-0 overflow-auto rounded-lg bg-slate-100 p-3">
        <canvas ref={ref} role="img" aria-label={m("Trang PDF xem trước")} hidden={rendered?.index !== index || !!error}
          className={mark ? 'touch-none cursor-move' : ''}
          style={{ width: Math.min(width, 1600 * (rendered?.ratio ?? 1)), maxWidth: zoom <= 100 ? '100%' : 'none' }}
          onPointerDown={(event) => {
            if (!mark || !event.isPrimary || event.button !== 0) return;
            active.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
            move(event);
          }}
          onPointerMove={(event) => { if (active.current === event.pointerId) move(event); }}
          onLostPointerCapture={() => { active.current = null; }} />
      </div>
    </>
  );
}
