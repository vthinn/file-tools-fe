import { ToolHeading, toolMetadata } from '../../components/tool-heading';
import { connection } from 'next/server';
import { backendRequest } from '../../features/job-runtime/backend';
import PptxTool from '../../features/pdf-pptx/pptx-tool';

async function editableEnabled() {
  try {
    const response = await backendRequest('/api/capabilities');
    return response.ok && (await response.json()).editablePptx === true;
  } catch {
    return false;
  }
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return toolMetadata({ href: mode === 'editable' ? '/pdf-to-pptx?mode=editable' : '/pdf-to-pptx', title: 'PDF sang PowerPoint' });
}

export default async function PdfToPptxPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  await connection();
  const [{ mode }, enabled] = await Promise.all([searchParams, editableEnabled()]);
  const initialMode = mode === 'editable' ? 'editable' : 'image';
  return <>
    <ToolHeading href={mode === 'editable' ? '/pdf-to-pptx?mode=editable' : '/pdf-to-pptx'} title={'PDF sang PowerPoint'} description={'Chuyển từng trang PDF thành một slide theo khổ bạn chọn.'} />
    <PptxTool key={initialMode} editableEnabled={enabled} initialMode={initialMode} />
  </>;
}
