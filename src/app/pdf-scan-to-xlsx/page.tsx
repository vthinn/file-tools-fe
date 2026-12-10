import Link from 'next/link';
import { connection } from 'next/server';
import { scanXlsxEnabled } from '../../features/job-runtime/backend';
import XlsxTool from '../../features/pdf-xlsx/xlsx-tool';

export default async function PdfScanToXlsxPage() {
  await connection();
  const enabled = await scanXlsxEnabled();
  return <>
    <h1 className="headline">PDF scan sang Excel</h1>
    <p className="intro">Bản thử nghiệm OCR tiếng Việt cho bảng scan có đường kẻ rõ. Hãy đối chiếu các ô đánh dấu với bản gốc.</p>
    {enabled ? <XlsxTool scan /> : <p className="mt-6 text-muted">OCR bảng scan chưa được bật trên môi trường này.</p>}
    <p className="mt-6">
      <Link className="underline" href="/ocr">Dùng OCR sang TXT hoặc PDF tìm kiếm cho bảng không có đường kẻ rõ</Link>
    </p>
  </>;
}
