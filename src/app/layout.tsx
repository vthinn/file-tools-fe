import type { Metadata } from 'next';
import Link from 'next/link';
import { Files } from 'lucide-react';
import '@fontsource-variable/inter';
import './styles.css';

export const metadata: Metadata = {
  title: { default: 'Xưởng Tệp', template: '%s | Xưởng Tệp' },
  description: 'Công cụ xử lý tài liệu và video MP4.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <header className="site-header">
          <div className="shell flex flex-wrap items-center justify-between gap-4">
            <Link className="brand" href="/"><span className="brand-icon"><Files size={18} aria-hidden /></span>Xưởng Tệp</Link>
            <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Công cụ">
              <Link href="/">Công cụ</Link>
              <Link href="/pdf/merge">Gộp PDF</Link>
              <Link href="/pdf/split">Tách PDF</Link>
              <Link href="/word-to-pdf">Word sang PDF</Link>
              <Link href="/video/trim">Cắt MP4</Link>
              <Link href="/video/compress">Nén MP4</Link>
            </nav>
          </div>
        </header>
        <main className="shell py-8 sm:py-12">{children}</main>
      </body>
    </html>
  );
}
