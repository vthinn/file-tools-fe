import type { Metadata } from 'next';
import WordTool from '../../features/word/word-tool';

export const metadata: Metadata = { title: 'Word sang PDF' };

export default function WordToPdf() {
  return (
    <>
      <h1 className="headline">Word sang PDF</h1>
      <p className="intro">Chọn một tài liệu .docx để xuất PDF bằng LibreOffice.</p>
      <WordTool />
    </>
  );
}
