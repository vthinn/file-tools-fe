import { toolMetadata, ToolHeading } from '../../../components/tool-heading';
import { FileVideo } from 'lucide-react';
import styles from '../../../features/media/youtube-download.module.css';
import YoutubeDownload from '../../../features/media/youtube-download';

const tool = { href: '/video/youtube', title: 'Tải video YouTube', description: 'Dán liên kết YouTube để tải video dưới dạng MP4.' };
export const generateMetadata = () => toolMetadata(tool);

export default function YoutubePage() {
  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <span className="hub-icon" data-tone="video" aria-hidden><FileVideo size={28} /></span>
        <div><ToolHeading {...tool} /></div>
      </div>
      <YoutubeDownload />
    </div>
  );
}
