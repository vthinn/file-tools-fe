import DocxTool from '../../features/pdf-docx/docx-tool';

export default function PdfToDocxPage() {
  return <>
    <h1 className="headline">PDF sang Word</h1>
    <p className="intro">Xuất văn bản và bảng có đường kẻ thành nội dung chỉnh sửa được trong Word. Trang scan được nhận dạng chữ tiếng Việt.</p>
    <DocxTool />
  </>;
}
