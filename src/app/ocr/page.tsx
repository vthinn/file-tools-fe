import { connection } from 'next/server';
import { pdfResourceLimits } from '../../features/job-runtime/backend';
import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import OcrTool from '../../features/ocr/ocr-tool';

export function generateMetadata() {
  return toolMetadata({ href: '/ocr', title: 'OCR tiếng Việt' });
}

export default async function OcrPage() {
  await connection();
  const limits = await pdfResourceLimits();
  return <>
    <ToolHeading href={'/ocr'} title={'OCR tiếng Việt'} description={'Nhận dạng chữ trong ảnh JPG, PNG và PDF scan. Tải văn bản TXT hoặc PDF có thể tìm kiếm.'} />
    <OcrTool limits={limits.ocr} />
  </>;
}
