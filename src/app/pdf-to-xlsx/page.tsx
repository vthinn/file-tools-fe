import { getLocale } from '../../i18n/server';
import { translateMessage } from '../../i18n/messages';
import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import Link from 'next/link';
import XlsxTool from '../../features/pdf-xlsx/xlsx-tool';

export function generateMetadata() {
  return toolMetadata({ href: '/pdf-to-xlsx', title: 'PDF sang Excel' });
}

export default async function PdfToXlsxPage() {
  const locale = await getLocale();
  return <>
    <ToolHeading href={'/pdf-to-xlsx'} title={'PDF sang Excel'} description={'Trích bảng có đường kẻ từ PDF có lớp chữ. Mỗi bảng được xuất thành một sheet có ghi trang nguồn.'} />
    <XlsxTool />
    <p className="mt-6"><Link className="underline" href="/pdf-scan-to-xlsx">{translateMessage(locale, 'PDF scan sang Excel (thử nghiệm)')}</Link></p>
  </>;
}
