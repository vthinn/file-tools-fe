import { degrees, PDFDocument, rgb } from 'pdf-lib';
import type { PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import { MAX_PAGES, validateFiles } from '../pdf/rules';

export type Point = { x: number; y: number };
export type Placement = Point & { size: number };
export type StampImage = ArrayBuffer;
export type Mark = Placement & { angle: number; opacity: number } & (
  { text: string; image?: never } | { text?: never; image: StampImage }
);

let fontBytes: Promise<ArrayBuffer> | undefined;

function getFontBytes() {
  return fontBytes ??= fetch('/fonts/DejaVuSans.ttf').then((response) => {
    if (!response.ok) throw new Error('Không tải được font tiếng Việt.');
    return response.arrayBuffer();
  }).catch((error) => {
    fontBytes = undefined;
    throw error;
  });
}

export async function loadSource(file: File) {
  validateFiles([file]);
  const bytes = await file.arrayBuffer();
  const doc = await openPdf(bytes);
  if (doc.getPageCount() < 1 || doc.getPageCount() > MAX_PAGES) {
    throw new Error(`Chọn PDF từ 1 đến ${MAX_PAGES} trang.`);
  }
  return { bytes, doc };
}

export async function openPdf(bytes: ArrayBuffer) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    if (error instanceof Error && error.constructor.name === 'EncryptedPDFError') {
      throw new Error('PDF đang được mã hóa. Hãy chọn bản đã mở khóa.');
    }
    throw new Error('Không đọc được PDF. Hãy kiểm tra lại tệp.');
  }
}

function pageSpace(page: PDFPage) {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const left = Math.max(media.x, crop.x);
  const bottom = Math.max(media.y, crop.y);
  const right = Math.min(media.x + media.width, crop.x + crop.width);
  const top = Math.min(media.y + media.height, crop.y + crop.height);
  const box = right > left && top > bottom
    ? { x: left, y: bottom, width: right - left, height: top - bottom }
    : media;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;
  const width = sideways ? box.height : box.width;
  const height = sideways ? box.width : box.height;
  if (![0, 90, 180, 270].includes(rotation) || !(width > 0 && height > 0)) {
    throw new Error('Khổ hoặc góc xoay trang PDF không hợp lệ.');
  }
  return { box, rotation, width, height };
}

function pdfPoint(space: ReturnType<typeof pageSpace>, x: number, y: number) {
  const { box, rotation } = space;
  // Screen coordinates start at the top left of the visible page. PDF coordinates start at the bottom left.
  switch (rotation) {
    case 90: return { x: box.x + y, y: box.y + x };
    case 180: return { x: box.x + box.width - x, y: box.y + y };
    case 270: return { x: box.x + box.width - y, y: box.y + box.height - x };
    default: return { x: box.x + x, y: box.y + box.height - y };
  }
}

async function embedVietnameseFont(doc: PDFDocument) {
  const [{ default: fontkit }, bytes] = await Promise.all([import('@pdf-lib/fontkit'), getFontBytes()]);
  doc.registerFontkit(fontkit);
  return doc.embedFont(bytes, { subset: true });
}

export async function applyMarks(doc: PDFDocument, marks: ReadonlyMap<number, Mark>) {
  let font: PDFFont | undefined;
  let charset: Set<number> | undefined;
  const images = new Map<StampImage, PDFImage>();
  for (const [index, mark] of marks) {
    let picture: PDFImage | undefined;
    if (mark.image) {
      picture = images.get(mark.image) ?? await doc.embedPng(mark.image);
      images.set(mark.image, picture);
    } else {
      font ??= await embedVietnameseFont(doc);
      charset ??= new Set(font.getCharacterSet());
      if (Array.from(mark.text).some((char) => !charset!.has(char.codePointAt(0)!))) {
        throw new Error('Watermark chứa ký tự không có trong font. Hãy đổi ký tự đó.');
      }
    }
    drawMark(doc.getPage(index), mark, picture, font);
  }
}

function drawMark(page: PDFPage, mark: Mark, image?: PDFImage, font?: PDFFont) {
  const space = pageSpace(page);
  const { width, height, rotation } = space;
  const requested = Math.min(width, height) * mark.size / 100;
  const text = mark.text ?? '';
  const markWidth = image ? requested : font!.widthOfTextAtSize(text, requested);
  const markHeight = image ? requested * image.height / image.width : font!.heightAtSize(requested);
  const ascent = image ? 0 : font!.heightAtSize(requested, { descender: false });
  const theta = mark.angle * Math.PI / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const boundWidth = Math.abs(cos) * markWidth + Math.abs(sin) * markHeight;
  const boundHeight = Math.abs(sin) * markWidth + Math.abs(cos) * markHeight;
  const margin = Math.min(width, height) * 0.02;
  const scale = Math.min(1, (width - 2 * margin) / boundWidth, (height - 2 * margin) / boundHeight);
  const halfX = boundWidth * scale / 2 + margin;
  const halfY = boundHeight * scale / 2 + margin;
  const centerX = Math.max(halfX, Math.min(width - halfX, mark.x * width));
  const centerY = Math.max(halfY, Math.min(height - halfY, mark.y * height));
  const dx = -markWidth * scale / 2;
  const dy = (image ? markHeight / 2 : ascent - markHeight / 2) * scale;
  const anchor = pdfPoint(space, centerX + dx * cos - dy * sin, centerY + dx * sin + dy * cos);
  const options = { ...anchor, opacity: mark.opacity, rotate: degrees(rotation - mark.angle) };
  if (image) {
    page.drawImage(image, { ...options, width: markWidth * scale, height: markHeight * scale });
  } else {
    page.drawText(text, { ...options, size: requested * scale, font, color: rgb(0.12, 0.16, 0.22) });
  }
}
