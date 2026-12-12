import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import OcrTool from '../../features/ocr/ocr-tool';

export function generateMetadata() {
  return toolMetadata({ href: '/ocr', title: 'OCR tiếng Việt' });
}

export default function OcrPage() {
  return <>
    <ToolHeading href={'/ocr'} title={'OCR tiếng Việt'} description={'Nhận dạng chữ trong ảnh JPG, PNG và PDF scan. Tải văn bản TXT hoặc PDF có thể tìm kiếm.'} />
    <OcrTool />
  </>;
}
