'use client';

import { useLanguage } from '../../i18n/client';

import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { canvasBlob } from '../pdf-images/canvas';

export function SignaturePad({ onSignature }: { onSignature: (data: ArrayBuffer) => void }) {
  const { m } = useLanguage();
  const pad = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const [ink, setInk] = useState(false);
  const [error, setError] = useState('');

  function draw(event: PointerEvent<HTMLCanvasElement>, start: boolean) {
    if (start && (!event.isPrimary || event.button !== 0)) return;
    if (!start && pointer.current !== event.pointerId) return;
    const canvas = event.currentTarget;
    const context = canvas.getContext('2d');
    if (!context) return;
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) * canvas.width / box.width;
    const y = (event.clientY - box.top) * canvas.height / box.height;
    if (start) {
      pointer.current = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      context.lineWidth = 5;
      context.lineCap = 'round';
      context.strokeStyle = '#172d43';
      context.beginPath();
      context.moveTo(x, y);
    }
    context.lineTo(start ? x + 0.05 : x, y);
    context.stroke();
    context.beginPath();
    context.moveTo(x, y);
    if (start) setInk(true);
  }

  async function useDrawing() {
    const canvas = pad.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const { width, height } = canvas;
    const { data } = context.getImageData(0, 0, width, height);
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!data[(y * width + x) * 4 + 3]) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left) return;
    const crop = document.createElement('canvas');
    crop.width = right - left + 5;
    crop.height = bottom - top + 5;
    crop.getContext('2d')?.drawImage(canvas, left, top, right - left + 1, bottom - top + 1,
      2, 2, right - left + 1, bottom - top + 1);
    try {
      onSignature(await (await canvasBlob(crop, 'png')).arrayBuffer());
      setError('');
    } catch {
      setError('Không thể lưu nét vẽ. Hãy thử lại.');
    }
  }

  return (
    <div className="grid gap-2">
      <canvas ref={pad} width={640} height={200} aria-label={m("Vùng vẽ chữ ký")}
        className="w-full touch-none rounded-lg bg-white"
        onPointerDown={(event) => draw(event, true)} onPointerMove={(event) => draw(event, false)}
        onLostPointerCapture={() => { pointer.current = null; }} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="action secondary" disabled={!ink} onClick={() => void useDrawing()}>{m("Đặt chữ ký trên trang")}</button>
        <button type="button" className="action secondary" disabled={!ink} onClick={() => {
          const canvas = pad.current;
          if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
          setInk(false);
          setError('');
        }}>{m("Xóa nét vẽ")}</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
