import type { RenderTask } from 'pdfjs-dist';
import { PDFDocument } from 'pdf-lib';
import { applyMarks } from './stamp';
import type { Mark } from './stamp';

export async function renderPreview(
  source: PDFDocument, index: number, mark: Mark | undefined, previewWidth: number, signal: AbortSignal,
) {
  const pdf = await PDFDocument.create();
  const [page] = await pdf.copyPages(source, [index]);
  pdf.addPage(page);
  if (mark) await applyMarks(pdf, new Map([[0, mark]]));
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const assets = `/pdfjs/${pdfjs.version}/`;
  pdfjs.GlobalWorkerOptions.workerSrc = assets + 'pdf.worker.min.mjs';
  const data = await pdf.save();
  signal.throwIfAborted();

  const task = pdfjs.getDocument({
    data, cMapUrl: assets + 'cmaps/', cMapPacked: true, standardFontDataUrl: assets + 'standard_fonts/',
    wasmUrl: assets + 'wasm/', iccUrl: assets + 'iccs/', maxImageSize: 16_000_000,
    stopAtErrors: true,
  });
  let rendering: RenderTask | undefined;
  const cancel = () => {
    if (rendering) rendering.cancel();
    else void task.destroy().catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const first = await (await task.promise).getPage(1);
    signal.throwIfAborted();
    const natural = first.getViewport({ scale: 1 });
    const scale = Math.min(previewWidth * 1.5 / natural.width, 2400 / natural.height);
    if (!Number.isFinite(scale) || scale <= 0) throw new Error('Khổ trang không hợp lệ.');
    const viewport = first.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    rendering = first.render({ canvas, viewport, background: '#fff' });
    await rendering.promise;
    return canvas;
  } finally {
    signal.removeEventListener('abort', cancel);
    await task.destroy();
  }
}
