import { getLocale } from '../../../i18n/server';
import { strongCompressionEnabled } from '../../../features/job-runtime/backend';
import MarkEditor from '../../../features/pdf-marks/editor';
import { isMarkTool, markTools } from '../../../features/pdf-marks/tools';
import PdfServerTool from '../../../features/pdf-server/pdf-server-tool';
import { isPdfOperation, serverPdfTools } from '../../../features/pdf-server/contract';
import ImageConversionTool from '../../../features/pdf-images/image-tool';
import { imageTools, isImageTool } from '../../../features/pdf-images/tools';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import PdfTool from '../../../features/pdf/pdf-tool';
import { tools } from '../../../features/pdf/tools';

export function generateStaticParams() {
  return Object.keys({ ...tools, ...imageTools, ...markTools, ...serverPdfTools }).map((tool) => ({ tool }));
}

export default async function ToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  const english = tool === 'merge' && await getLocale() === 'en';
  if (isMarkTool(tool)) {
    return (
      <>
        <h1 className="headline">{markTools[tool].title}</h1>
        <p className="intro">{markTools[tool].description}</p>
        <MarkEditor key={tool} tool={tool} />
      </>
    );
  }
  if (isImageTool(tool)) {
    return (
      <>
        <h1 className="headline">{imageTools[tool].title}</h1>
        <p className="intro">{imageTools[tool].description}</p>
        <ImageConversionTool key={tool} tool={tool} />
      </>
    );
  }
  if (isPdfOperation(tool)) {
    if (tool === 'compress') await connection();
    const strongEnabled = tool === 'compress' && await strongCompressionEnabled();
    return (
      <>
        <h1 className="headline">{serverPdfTools[tool].title}</h1>
        <p className="intro">{serverPdfTools[tool].description}</p>
        <PdfServerTool key={tool} operation={tool} strongEnabled={strongEnabled} />
      </>
    );
  }
  if (tool !== 'merge' && tool !== 'split') notFound();

  return (
    <>
      <h1 className="headline">{english ? 'Merge PDF' : tools[tool].title}</h1>
      <p className="intro">{english ? 'Combine PDF files in the order you choose.' : tools[tool].description}</p>
      <PdfTool key={tool} tool={tool} />
    </>
  );
}
