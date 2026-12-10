import { connection } from 'next/server';
import { backendRequest } from '../../../features/job-runtime/backend';
import { notFound } from 'next/navigation';
import { videoTools } from '../../../features/media/contract';
import { videoToolNames } from '../../../features/media/tool-names';
import VideoTool from '../../../features/media/video-tool';

function isVideoTool(value: string): value is keyof typeof videoTools {
  return Object.hasOwn(videoTools, value);
}

export function generateStaticParams() {
  return [{ tool: 'trim' }, { tool: 'compress' }];
}

export default async function VideoPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (!isVideoTool(tool)) notFound();
  const feature = tool === 'extract-audio' ? 'videoAudioExtract' : tool === 'reframe' ? 'videoReframe' : tool === 'merge' ? 'videoMerge' : tool === 'convert-mp4' ? 'videoConvert'
    : tool === 'rotate' || tool === 'mute' ? 'videoEdits' : undefined;
  if (feature) {
    await connection();
    const enabled = await backendRequest('/api/capabilities').then(async response =>
      response.ok && (await response.json())[feature] === true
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
