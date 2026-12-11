import type { Metadata } from 'next';
import Link from 'next/link';
import { Files } from 'lucide-react';
import { SiteNavigation } from '../components/site-navigation';
import { LocaleProvider } from '../i18n/client';
import { getLocale } from '../i18n/server';
import '@fontsource-variable/inter';
import './styles.css';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    title: { default: 'MediaKit', template: '%s | MediaKit' },
    description: locale === 'en' ? 'Tools for PDFs, documents, images and MP4 video.' : 'Công cụ xử lý PDF, chuyển đổi tài liệu và ảnh, cắt và nén video MP4.',
  };
}

export default async function Layout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        <LocaleProvider locale={locale}>
          <header className="site-header">
            <div className="shell flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <Link className="brand" href="/"><span className="brand-icon"><Files size={18} aria-hidden /></span>MediaKit</Link>
            </div>
          </header>
          <div className="shell site-body">
            <SiteNavigation />
            <main className="min-w-0 py-6 sm:py-10">{children}</main>
          </div>
        </LocaleProvider>
      </body>
    </html>
  );
}
