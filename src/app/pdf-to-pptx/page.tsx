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

export default async function PdfToPptxPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  await connection();
  const [{ mode }, enabled] = await Promise.all([searchParams, editableEnabled()]);
  const initialMode = mode === 'editable' ? 'editable' : 'image';
  return <>
    <h1 className="headline">PDF sang PowerPoint</h1>
    <p className="intro">Chuyển từng trang PDF thành một slide theo khổ bạn chọn.</p>
    <PptxTool key={initialMode} editableEnabled={enabled} initialMode={initialMode} />
  </>;
}
