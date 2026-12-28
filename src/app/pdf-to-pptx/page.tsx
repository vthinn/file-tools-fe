import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import { connection } from 'next/server';
import { backendRequest, pdfResourceLimits } from '../../features/job-runtime/backend';
import PptxTool from '../../features/pdf-pptx/pptx-tool';

async function pptxCapabilities() {
  try {
    const response = await backendRequest('/api/capabilities');
    if (!response.ok) return { editable: false, smart: false };
    const capabilities = await response.json();
    return { editable: capabilities.editablePptx === true, smart: capabilities.editablePptx === true && capabilities.pptxSmart === true };
  } catch {
    return { editable: false, smart: false };
  }
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return toolMetadata({ href: mode === 'editable' ? '/pdf-to-pptx?mode=editable' : '/pdf-to-pptx', title: 'PDF sang PowerPoint' });
}

export default async function PdfToPptxPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  await connection();
  const [{ mode }, capabilities, limits] = await Promise.all([searchParams, pptxCapabilities(), pdfResourceLimits()]);
  const initialMode = mode === 'editable' ? 'editable' : 'image';
  return <>
    <ToolHeading href={mode === 'editable' ? '/pdf-to-pptx?mode=editable' : '/pdf-to-pptx'} title={'PDF sang PowerPoint'} description={'Chuyển từng trang PDF thành một slide theo khổ bạn chọn.'} />
    <PptxTool key={initialMode} editableEnabled={capabilities.editable} smartEnabled={capabilities.smart} initialMode={initialMode} limits={limits} />
  </>;
}
