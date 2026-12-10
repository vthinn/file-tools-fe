import { EncryptedPDFError, PDFDocument } from 'pdf-lib';
import type { Request, Response } from './protocol';
import { MAX_PAGES, splitPageIndices, validateFiles } from './rules';

const worker = self as unknown as {
  onmessage: (event: MessageEvent<Request>) => Promise<void>;
  postMessage: (response: Response, transfer?: Transferable[]) => void;
};

async function readPdf(file: File) {
  const header = new TextDecoder().decode(await file.slice(0, 1024).arrayBuffer());
  if (!/%PDF-\d\.\d/.test(header)) {
    throw new Error(`“${file.name}” không có chữ ký định dạng PDF hợp lệ.`);
  }
  try {
    const pdf = await PDFDocument.load(await file.arrayBuffer(), {
      throwOnInvalidObject: true,
      updateMetadata: false,
    });
    if (pdf.getPageCount() > 0) return pdf;
  } catch (error) {
    if (error instanceof EncryptedPDFError) {
      throw new Error(`“${file.name}” được mã hóa. Hãy chọn bản PDF đã mở khóa.`);
    }
  }
  throw new Error(`Không đọc được các trang trong “${file.name}”. Tệp có thể bị hỏng.`);
}

worker.onmessage = async ({ data }) => {
  try {
    validateFiles(data.files);
    const output = data.kind === 'export' ? await PDFDocument.create() : null;
    const pages: number[] = [];
    let total = data.kind === 'inspect' ? data.existingPages : 0;
    for (const file of data.files) {
      const pdf = await readPdf(file);
      const count = pdf.getPageCount();
      total += count;
      if (total > MAX_PAGES) throw new Error('Tổng số trang được phép là 100.');
      pages.push(count);
      if (data.kind === 'export' && output) {
        const indices = data.tool === 'split' ? splitPageIndices(data.range, count) : pdf.getPageIndices();
        const copied = await output.copyPages(pdf, indices);
        for (const page of copied) output.addPage(page);
      }
    }
    if (output) {
      const bytes = Uint8Array.from(await output.save()).buffer;
      worker.postMessage({ kind: 'exported', bytes, pages: output.getPageCount() }, [bytes]);
    } else {
      worker.postMessage({ kind: 'inspected', pages });
    }
  } catch (error) {
    worker.postMessage({
      kind: 'error',
      message: error instanceof Error ? error.message : 'Không thể xử lý PDF.',
    });
  }
};
