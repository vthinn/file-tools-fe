export const MAX_BYTES = 30_000_000;
export const MAX_PAGES = 100;
export const MAX_FILES = 20;

export function validateFiles(files: File[]) {
  if (files.length === 0 || files.length > MAX_FILES) {
    throw new Error(`Chọn từ 1 đến ${MAX_FILES} tệp PDF.`);
  }
  for (const file of files) {
    if (!/\.pdf$/i.test(file.name)) {
      throw new Error(`“${file.name}” cần có phần mở rộng .pdf.`);
    }
    if (file.size === 0) {
      throw new Error(`“${file.name}” là tệp rỗng.`);
    }
  }
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) {
    throw new Error('Tổng dung lượng được phép là 30 MB.');
  }
}

export function pageIndices(range: string, count: number) {
  const match = range.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
  if (!match) throw new Error('Nhập một trang hoặc một khoảng, ví dụ 3 hoặc 2-5.');
  const start = Number(match[1]);
  const end = Number(match[2] ?? match[1]);
  if (start < 1 || end < start || end > count) {
    throw new Error(`Chọn khoảng tăng dần trong các trang từ 1 đến ${count}.`);
  }
  return Array.from({ length: end - start + 1 }, (_, index) => start - 1 + index);
}

export function splitPageIndices(range: string, count: number) {
  const segments = range.split(',');
  if (segments.length > MAX_PAGES || segments.some(segment => !/^\s*\d+(?:\s*-\s*\d+)?\s*$/.test(segment))) {
    throw new Error('Nhập trang hoặc khoảng, cách nhau bằng dấu phẩy, ví dụ 1-3, 5, 8-10.');
  }
  return [...new Set(segments.flatMap(segment => pageIndices(segment, count)))];
}
