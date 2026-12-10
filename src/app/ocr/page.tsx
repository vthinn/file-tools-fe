import OcrTool from '../../features/ocr/ocr-tool';

export default function OcrPage() {
  return <>
    <h1 className="headline">OCR tiếng Việt</h1>
    <p className="intro">Nhận dạng chữ trong ảnh JPG, PNG và PDF scan. Tải văn bản TXT hoặc PDF có thể tìm kiếm.</p>
    <OcrTool />
  </>;
}
