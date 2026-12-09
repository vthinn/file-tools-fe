import WordTool from '../../features/word/word-tool';
import { officeTools } from '../../features/word/contract';

export default function OfficePage() {
  return (
    <>
      <h1 className="headline">{officeTools.xlsx.title}</h1>
      <p className="intro">{officeTools.xlsx.description}</p>
      <WordTool format="xlsx" />
    </>
  );
}
