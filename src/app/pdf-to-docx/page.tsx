import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import DocxTool from '../../features/pdf-docx/docx-tool';

export function generateMetadata() {
  return toolMetadata({ href: '/pdf-to-docx', title: 'PDF sang Word' });
}

export default function PdfToDocxPage() {
  return <>
    <ToolHeading href={'/pdf-to-docx'} title={'PDF sang Word'} description={'Xuất văn bản và bảng có đường kẻ thành nội dung chỉnh sửa được trong Word. Trang scan được nhận dạng chữ tiếng Việt.'} />
    <DocxTool />
  </>;
}
