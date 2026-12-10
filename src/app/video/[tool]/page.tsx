import { notFound } from 'next/navigation';
import { videoTools } from '../../../features/media/contract';
import { videoToolNames } from '../../../features/media/tool-names';
import VideoTool from '../../../features/media/video-tool';

export function generateStaticParams() {
  return [{ tool: 'trim' }, { tool: 'compress' }];
}

export default async function VideoPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (tool !== 'trim' && tool !== 'compress') notFound();
  return (
    <>
      <h1 className="headline">{videoToolNames[tool]}</h1>
      <p className="intro">{videoTools[tool].description}</p>
      <VideoTool key={tool} tool={tool} />
    </>
  );
}
