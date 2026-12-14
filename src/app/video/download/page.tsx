import { toolMetadata, ToolHeading } from '../../../components/tool-heading';
import { FileVideo } from 'lucide-react';
import styles from '../../../features/media/youtube-download.module.css';
import { backendRequest } from '../../../features/job-runtime/backend';
import YoutubeDownload from '../../../features/media/youtube-download';

const tool = { href: '/video/download', title: 'Tải video từ liên kết', description: 'Dán link YouTube, Facebook, TikTok, Instagram, X (Twitter), Vimeo, Dailymotion hoặc MP4 trực tiếp từ nguồn đã bật.' };
export const generateMetadata = () => toolMetadata(tool);

export default async function DownloadVideoPage() {
  const enabled = await backendRequest('/api/capabilities').then(async response =>
    response.ok ? await response.json() : {}).catch(() => ({}));
  const facebook = { video: enabled.facebookVideo === true, reel: enabled.facebookReels === true,
    share: enabled.facebookShare === true };

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <span className="hub-icon" data-tone="video" aria-hidden><FileVideo size={28} /></span>
        <div><ToolHeading {...tool} /></div>
      </div>
      <YoutubeDownload allowDirect facebook={facebook} tiktok={enabled.tiktokVideo === true} instagram={enabled.instagramVideo === true} twitter={enabled.twitterVideo === true} vimeo={enabled.vimeoVideo === true} dailymotion={enabled.dailymotionVideo === true} />
    </div>
  );
}
