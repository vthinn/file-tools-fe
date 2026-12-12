import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import WordTool from '../../features/word/word-tool';
import { officeTools } from '../../features/word/contract';

export function generateMetadata() {
  return toolMetadata({ href: '/excel-to-pdf', title: 'Excel sang PDF' });
}

export default function OfficePage() {
  return (
    <>
      <ToolHeading href={'/excel-to-pdf'} title={'Excel sang PDF'} description={officeTools.xlsx.description} />
      <WordTool format="xlsx" />
    </>
  );
}
