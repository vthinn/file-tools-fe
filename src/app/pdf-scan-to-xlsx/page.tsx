import { getLocale } from '../../i18n/server';
import { translateMessage } from '../../i18n/messages';
import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import Link from 'next/link';
import { connection } from 'next/server';
import { pdfResourceLimits, dataXlsxEnabled, scanXlsxEnabled, structuredXlsxEnabled } from '../../features/job-runtime/backend';
import XlsxTool from '../../features/pdf-xlsx/xlsx-tool';

export function generateMetadata() {
  return toolMetadata({ href: '/pdf-scan-to-xlsx', title: 'PDF scan sang Excel' });
}

export default async function PdfScanToXlsxPage() {
  await connection();
  const [enabled, structuredEnabled, dataEnabled, limits] = await Promise.all([scanXlsxEnabled(), structuredXlsxEnabled(), dataXlsxEnabled(), pdfResourceLimits()]);
  const locale = await getLocale();
  return <>
    <ToolHeading href={'/pdf-scan-to-xlsx'} title={'PDF scan sang Excel'} description={'Bản thử nghiệm OCR tiếng Việt cho bảng scan có đường kẻ rõ. Hãy đối chiếu các ô đánh dấu với bản gốc.'} />
    {enabled ? <XlsxTool scan structuredEnabled={structuredEnabled} dataEnabled={dataEnabled} limits={limits.scanXlsx} /> : <p className="mt-6 text-muted">{translateMessage(locale, 'OCR bảng scan chưa được bật trên môi trường này.')}</p>}
    <p className="mt-6">
      <Link className="underline" href="/ocr">{translateMessage(locale, 'Dùng OCR sang TXT hoặc PDF tìm kiếm cho bảng không có đường kẻ rõ')}</Link>
    </p>
  </>;
}
