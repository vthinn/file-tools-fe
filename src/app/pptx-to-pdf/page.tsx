import WordTool from '../../features/word/word-tool';
import { officeTools } from '../../features/word/contract';

export default function OfficePage() {
  return (
    <>
      <h1 className="headline">{officeTools.pptx.title}</h1>
      <p className="intro">{officeTools.pptx.description}</p>
      <WordTool format="pptx" />
    </>
  );
}
