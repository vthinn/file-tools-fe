'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { Menu } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { belongsToGroup, catalog, toolGroups } from '../features/tool-hub/catalog';
import { useLanguage } from '../i18n/client';
import { setLocale } from '../i18n/action';

import { englishGroups } from '../i18n/catalog';

export function SiteNavigation() {
  const pathname = usePathname();
  const tool = catalog.find(item => item.href.split('?')[0] === pathname);
  const { locale, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  const firstLink = useRef<HTMLAnchorElement>(null);

  useEffect(() => { if (open) firstLink.current?.focus(); }, [open]);

  return (
    <aside className="site-sidebar" data-open={open} onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
      <button ref={trigger} className="action secondary sidebar-trigger" type="button" aria-expanded={open}
        aria-controls="site-sidebar-content" onClick={() => setOpen(value => !value)}>
        <Menu size={18} aria-hidden />{t('Menu công cụ', 'Tools menu')}
      </button>
      <div className="sidebar-content" id="site-sidebar-content">
        <nav className="site-nav" aria-label={t('Điều hướng chính', 'Main navigation')}>
          <Link ref={firstLink} href="/" aria-current={pathname === '/' ? 'page' : undefined} onClick={() => setOpen(false)}>
            {t('Tất cả công cụ', 'All tools')}
          </Link>
          {toolGroups.map(group => (
            <Link key={group.id} href={group.href} onClick={() => setOpen(false)}
              aria-current={pathname === group.href ? 'page' : tool && belongsToGroup(tool, group) ? 'location' : undefined}>
              {t(group.title, englishGroups[group.id])}
            </Link>
          ))}
        </nav>
        <fieldset className="sidebar-language" aria-busy={pending}>
          <legend>{t('Ngôn ngữ', 'Language')}</legend>
          {(['vi', 'en'] as const).map(value => (
            <button key={value} type="button" className="action secondary" lang={value} aria-pressed={locale === value} aria-disabled={pending}
              onClick={() => { if (!pending && value !== locale) startTransition(() => setLocale(value)); }}>
              {value === 'vi' ? 'Tiếng Việt' : 'English'}
            </button>
          ))}
        </fieldset>
      </div>
    </aside>
  );
}
