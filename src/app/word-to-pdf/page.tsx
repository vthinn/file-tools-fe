import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import WordTool from '../../features/word/word-tool';

export function generateMetadata() {
  return toolMetadata({ href: '/word-to-pdf', title: 'Word sang PDF' });
}

export default function WordToPdf() {
  return (
    <>
      <ToolHeading href={'/word-to-pdf'} title={'Word sang PDF'} description={'Chọn một tài liệu .docx để xuất PDF bằng LibreOffice.'} />
      <WordTool />
    </>
  );
}
