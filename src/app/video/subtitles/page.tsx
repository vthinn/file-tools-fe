import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import { ToolHeading, toolMetadata } from '../../../components/tool-heading';
import { backendRequest } from '../../../features/job-runtime/backend';
import { subtitleTool } from '../../../features/media/contract';
import SubtitleTool from '../../../features/media/subtitle-tool';
import styles from '../../../features/media/subtitle-tool.module.css';

export function generateMetadata() {
  return toolMetadata(subtitleTool);
}

export default async function SubtitlePage() {
  await connection();
  const enabled = await backendRequest('/api/capabilities').then(async response =>
    response.ok && (await response.json()).videoSubtitles === true
  ).catch(() => false);
  if (!enabled) notFound();

  return (
    <div className={styles.page}>
      <ToolHeading {...subtitleTool} />
      <SubtitleTool />
    </div>
  );
}
