import { ToolHeading, toolMetadata } from '../../../components/tool-heading';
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

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  return toolMetadata({ href: `/pdf/${tool}`, title: isMarkTool(tool) ? markTools[tool].title : isImageTool(tool) ? imageTools[tool].title : isPdfOperation(tool) ? serverPdfTools[tool].title : tool === 'merge' || tool === 'split' ? tools[tool].title : 'MediaKit' });
}

export default async function ToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (isMarkTool(tool)) {
    return (
      <>
        <ToolHeading href={`/pdf/${tool}`} title={markTools[tool].title} description={markTools[tool].description} />
        <MarkEditor key={tool} tool={tool} />
      </>
    );
  }
  if (isImageTool(tool)) {
    return (
      <>
        <ToolHeading href={`/pdf/${tool}`} title={imageTools[tool].title} description={imageTools[tool].description} />
        <ImageConversionTool key={tool} tool={tool} />
      </>
    );
  }
  if (isPdfOperation(tool)) {
    if (tool === 'compress') await connection();
    const strongEnabled = tool === 'compress' && await strongCompressionEnabled();
    return (
      <>
        <ToolHeading href={`/pdf/${tool}`} title={serverPdfTools[tool].title} description={serverPdfTools[tool].description} />
        <PdfServerTool key={tool} operation={tool} strongEnabled={strongEnabled} />
      </>
    );
  }
  if (tool !== 'merge' && tool !== 'split') notFound();

  return (
    <>
      <ToolHeading href={`/pdf/${tool}`} title={tools[tool].title} description={tools[tool].description} />
      <PdfTool key={tool} tool={tool} />
    </>
  );
}
