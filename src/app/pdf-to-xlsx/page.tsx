import { getLocale } from '../../i18n/server';
import { translateMessage } from '../../i18n/messages';
import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import Link from 'next/link';
import XlsxTool from '../../features/pdf-xlsx/xlsx-tool';
import { pdfResourceLimits, dataXlsxEnabled, smartXlsxEnabled, structuredXlsxEnabled } from '../../features/job-runtime/backend';
import { connection } from 'next/server';

export function generateMetadata() {
  return toolMetadata({ href: '/pdf-to-xlsx', title: 'PDF sang Excel' });
}

export default async function PdfToXlsxPage() {
  await connection();
  const locale = await getLocale();
  const [smartEnabled, structuredEnabled, dataEnabled, limits] = await Promise.all([smartXlsxEnabled(), structuredXlsxEnabled(), dataXlsxEnabled(), pdfResourceLimits()]);
  return <>
    <ToolHeading href={'/pdf-to-xlsx'} title={'PDF sang Excel'} description={'Trích bảng từ PDF thành các ô Excel, giữ mã có số 0 đầu và ghi trang nguồn. Xem phạm vi hỗ trợ bên dưới.'} />
    <XlsxTool smartEnabled={smartEnabled} structuredEnabled={structuredEnabled} dataEnabled={dataEnabled} limits={limits.xlsx} />
    <p className="mt-6"><Link className="underline" href="/pdf-scan-to-xlsx">{translateMessage(locale, 'PDF scan sang Excel (thử nghiệm)')}</Link></p>
  </>;
}
