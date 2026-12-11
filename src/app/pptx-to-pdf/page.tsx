import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import WordTool from '../../features/word/word-tool';
import { officeTools } from '../../features/word/contract';

export function generateMetadata() {
  return toolMetadata({ href: '/pptx-to-pdf', title: 'PowerPoint sang PDF' });
}

export default function OfficePage() {
  return (
    <>
      <ToolHeading href={'/pptx-to-pdf'} title={'PowerPoint sang PDF'} description={officeTools.pptx.description} />
      <WordTool format="pptx" />
    </>
  );
}
