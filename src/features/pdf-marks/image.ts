import { sourcePixels } from '../pdf-images/assemble';
import { canvasBlob } from '../pdf-images/canvas';

export async function readMarkImage(file: File) {
  if (!file.size || file.size > 8_000_000 || !/\.(png|jpe?g)$/i.test(file.name)) {
    throw new Error('Chọn ảnh JPG hoặc PNG tối đa 8 MB.');
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const format = /\.png$/i.test(file.name) ? 'png' : 'jpg';
  const pixels = sourcePixels(data, format);
  if (pixels < 1 || pixels > 16_000_000) throw new Error('Ảnh JPG/PNG không hợp lệ hoặc vượt 16 MP.');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await (await canvasBlob(canvas, 'png')).arrayBuffer();
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
