import type { Format } from './tools';

export function canvasBlob(canvas: HTMLCanvasElement, format: Format, quality?: number) {
  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === mime) resolve(blob);
      else reject(new Error('Trình duyệt không thể mã hóa ảnh đã chọn.'));
    }, mime, quality);
  });
}
