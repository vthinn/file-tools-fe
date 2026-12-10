import Link from 'next/link';
import XlsxTool from '../../features/pdf-xlsx/xlsx-tool';

export default function PdfToXlsxPage() {
  return <>
    <h1 className="headline">PDF sang Excel</h1>
    <p className="intro">Trích bảng có đường kẻ từ PDF có lớp chữ. Mỗi bảng được xuất thành một sheet có ghi trang nguồn.</p>
    <XlsxTool />
    <p className="mt-6"><Link className="underline" href="/pdf-scan-to-xlsx">PDF scan sang Excel (thử nghiệm)</Link></p>
  </>;
}
