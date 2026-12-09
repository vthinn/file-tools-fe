import { zipSync } from 'fflate';
import { pageIndices, validateFiles } from '../pdf/rules';
import { canvasBlob } from './canvas';
import type { Format } from './tools';

export async function rasterize(file: File, range: string, dpi: number, format: Format, quality: number, preview = false) {
  validateFiles([file]);
  const header = new TextDecoder().decode(await file.slice(0, 1024).arrayBuffer());
  if (!/%PDF-\d\.\d/.test(header)) throw new Error('Tệp không có chữ ký định dạng PDF hợp lệ.');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const assets = `/pdfjs/${pdfjs.version}/`;
  pdfjs.GlobalWorkerOptions.workerSrc = assets + 'pdf.worker.min.mjs';
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: assets + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/',
    wasmUrl: assets + 'wasm/',
    iccUrl: assets + 'iccs/',
    maxImageSize: 16_000_000,
    stopAtErrors: true,
  });
  try {
    const pdf = await task.promise;
    const indices = pageIndices(range, pdf.numPages);
    if (indices.length > 10) throw new Error('Mỗi lượt xuất tối đa 10 trang.');
    if (preview) indices.splice(1);
    const entries: Record<string, Uint8Array> = {};
    let pixels = 0;
    let bytes = 0;
    for (const index of indices) {
      const page = await pdf.getPage(index + 1);
      const viewport = page.getViewport({ scale: (preview ? 72 : dpi) / 72 });
      const width = Math.ceil(viewport.width);
      const height = Math.ceil(viewport.height);
      pixels += width * height;
      if (!Number.isFinite(pixels) || width < 1 || height < 1 || Math.max(width, height) > 8192 ||
          width * height > 12_000_000 || pixels > 60_000_000) {
        throw new Error('Vượt giới hạn pixel. Hãy giảm DPI hoặc chọn ít trang hơn.');
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      try {
        await page.render({ canvas, viewport, background: '#fff' }).promise;
        const blob = await canvasBlob(canvas, format, quality);
        const name = `trang-${String(index + 1).padStart(3, '0')}.${format}`;
        bytes += blob.size;
        if (bytes > 64_000_000) throw new Error('Ảnh xuất vượt 64 MB. Hãy giảm DPI hoặc chọn ít trang hơn.');
        if (indices.length === 1) return { blob, name };
        entries[name] = new Uint8Array(await blob.arrayBuffer());
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    }
    const zip = Uint8Array.from(zipSync(entries, { level: 0 }));
    return { blob: new Blob([zip.buffer], { type: 'application/zip' }), name: `trang-pdf-${format}.zip` };
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error('PDF được mã hóa. Hãy chọn bản PDF đã mở khóa.');
    }
    throw error;
  } finally {
    await task.destroy();
  }
}
