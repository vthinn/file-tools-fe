import type { Metadata } from 'next';
import Link from 'next/link';
import { Files } from 'lucide-react';
import { SiteNavigation } from '../components/site-navigation';
import '@fontsource-variable/inter';
import './styles.css';

export const metadata: Metadata = {
  title: { default: 'MediaKit', template: '%s | MediaKit' },
  description: 'Công cụ xử lý PDF, chuyển đổi tài liệu và ảnh, cắt và nén video MP4.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <header className="site-header">
          <div className="shell flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <Link className="brand" href="/"><span className="brand-icon"><Files size={18} aria-hidden /></span>MediaKit</Link>
            <SiteNavigation />
          </div>
        </header>
        <main className="shell py-8 sm:py-12">{children}</main>
      </body>
    </html>
  );
}
