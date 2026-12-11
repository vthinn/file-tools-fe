import { getLocale } from '../../../i18n/server';
import { connection } from 'next/server';
import { backendRequest } from '../../../features/job-runtime/backend';
import { notFound } from 'next/navigation';
import { videoTools } from '../../../features/media/contract';
import { videoToolNames } from '../../../features/media/tool-names';
import VideoTool from '../../../features/media/video-tool';

function isVideoTool(value: string): value is keyof typeof videoTools {
  return Object.hasOwn(videoTools, value);
}

export default async function VideoPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  const english = tool === 'compress' && await getLocale() === 'en';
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
      <h1 className="headline">{english ? 'Compress video' : videoToolNames[tool]}</h1>
      <p className="intro">{english ? 'Reduce the size of an MP4 video.' : videoTools[tool].description}</p>
      <VideoTool key={tool} tool={tool} />
    </>
  );
}
