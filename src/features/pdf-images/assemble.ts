import { PDFDocument } from 'pdf-lib';
import { canvasBlob } from './canvas';
import type { Format } from './tools';

export function sourcePixels(data: Uint8Array, format: Format) {
  const view = new DataView(data.buffer);
  if (format === 'png' && data.length >= 24 && view.getUint32(0) === 0x89504e47 &&
      view.getUint32(4) === 0x0d0a1a0a && view.getUint32(12) === 0x49484452) {
    return view.getUint32(16) * view.getUint32(20);
  }
  if (format === 'jpg' && data[0] === 255 && data[1] === 216) {
    let offset = 2;
    while (offset + 4 <= data.length && data[offset++] === 255) {
      while (data[offset] === 255) offset++;
      const marker = data[offset++];
      if (marker === 0xda || marker === 0xd9 || offset + 2 > data.length) break;
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > data.length) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8) {
        return view.getUint16(offset + 3) * view.getUint16(offset + 5);
      }
      offset += length;
    }
  }
  return 0;
}

async function readImageSources(files: File[], format: Format) {
  if (!files.length || files.length > 10 || files.reduce((sum, file) => sum + file.size, 0) > 30_000_000) {
    throw new Error('Chọn từ 1 đến 10 ảnh, tổng dung lượng tối đa 30 MB.');
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let pixels = 0;
  for (const file of files) {
    const data = new Uint8Array(await file.arrayBuffer());
    const count = sourcePixels(data, format);
    if (!count) throw new Error(`“${file.name}” không phải ảnh ${format.toUpperCase()} hợp lệ.`);
    pixels += count;
    if (count > 16_000_000 || pixels > 60_000_000) {
      throw new Error('Giới hạn 16 MP mỗi ảnh và 60 MP mỗi lượt.');
    }
    chunks.push(data);
  }

  return chunks;
}

function decodeImage(data: Uint8Array<ArrayBuffer>, format: Format) {
  const type = format === 'jpg' ? 'image/jpeg' : 'image/png';
  return createImageBitmap(new Blob([data.buffer], { type }), { imageOrientation: 'from-image' });
}

export async function imageThumbnails(files: File[], format: Format, maxSide = 128) {
  const sources = await readImageSources(files, format);
  const thumbnails: Blob[] = [];
  for (const source of sources) {
    const bitmap = await decodeImage(source, format);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Trình duyệt không thể tạo canvas.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      thumbnails.push(await canvasBlob(canvas, 'png'));
    } finally {
      bitmap.close();
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  return thumbnails;
}

export async function assemble(files: File[], format: Format, paper: string, orientation: string, margin: number) {
  if (!Number.isFinite(margin) || margin < 0 || margin > 100) throw new Error('Lề phải từ 0 đến 100 pt.');
  const sources = await readImageSources(files, format);
  const doc = await PDFDocument.create();
  for (const data of sources) {
    const bitmap = await decodeImage(data, format);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Trình duyệt không thể tạo canvas.');
      context.drawImage(bitmap, 0, 0);
      const blob = await canvasBlob(canvas, format, 0.95);
      const buffer = await blob.arrayBuffer();
      const image = format === 'jpg' ? await doc.embedJpg(buffer) : await doc.embedPng(buffer);
      const landscape = orientation === 'landscape' || (orientation === 'auto' && bitmap.width > bitmap.height);
      const width = paper === 'image' ? bitmap.width + margin * 2 : landscape ? 841.89 : 595.28;
      const height = paper === 'image' ? bitmap.height + margin * 2 : landscape ? 595.28 : 841.89;
      const scale = Math.min((width - margin * 2) / bitmap.width, (height - margin * 2) / bitmap.height);
      const imageWidth = bitmap.width * scale;
      const imageHeight = bitmap.height * scale;
      doc.addPage([width, height]).drawImage(image, {
        x: (width - imageWidth) / 2, y: (height - imageHeight) / 2, width: imageWidth, height: imageHeight,
      });
    } finally {
      bitmap.close();
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  const bytes = Uint8Array.from(await doc.save());
  return { blob: new Blob([bytes.buffer], { type: 'application/pdf' }), name: 'anh-sang-pdf.pdf' };
}
