import { connection } from 'next/server';
import { backendRequest } from '../../../features/job-runtime/backend';
import { notFound } from 'next/navigation';
import { videoTools } from '../../../features/media/contract';
import { videoToolNames } from '../../../features/media/tool-names';
import VideoTool from '../../../features/media/video-tool';

export function generateStaticParams() {
  return [{ tool: 'trim' }, { tool: 'compress' }];
}

export default async function VideoPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (tool !== 'trim' && tool !== 'compress' && tool !== 'convert-mp4' && tool !== 'merge') notFound();
  if (tool === 'convert-mp4' || tool === 'merge') {
    await connection();
    const enabled = await backendRequest('/api/capabilities').then(async response =>
      response.ok && (await response.json())[tool === 'merge' ? 'videoMerge' : 'videoConvert'] === true
    ).catch(() => false);
    if (!enabled) notFound();
  }
  return (
    <>
      <h1 className="headline">{videoToolNames[tool]}</h1>
      <p className="intro">{videoTools[tool].description}</p>
      <VideoTool key={tool} tool={tool} />
    </>
  );
}
