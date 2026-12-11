'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { Check, ChevronDown } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { belongsToGroup, catalog, toolGroups } from '../features/tool-hub/catalog';
import { setLocale } from '../i18n/action';
import { englishGroups } from '../i18n/catalog';
import { useLanguage } from '../i18n/client';

const languages = {
  vi: { name: 'Tiếng Việt', flag: '🇻🇳' },
  en: { name: 'English', flag: '🇬🇧' },
} as const;

export function SiteNavigation() {
  const pathname = usePathname();
  const tool = catalog.find(item => item.href.split('?')[0] === pathname);
  const { t } = useLanguage();

  return (
    <nav className="site-nav" aria-label={t('Điều hướng chính', 'Main navigation')}>
      <Link href="/" aria-current={pathname === '/' ? 'page' : undefined}>
        {t('Tất cả công cụ', 'All tools')}
      </Link>
      {toolGroups.map(group => (
        <Link key={group.id} href={group.href}
          aria-current={pathname === group.href ? 'page' : tool && belongsToGroup(tool, group) ? 'location' : undefined}>
          {t(group.title, englishGroups[group.id])}
        </Link>
      ))}
    </nav>
  );
}

export function LanguageSelector() {
  const { locale, t } = useLanguage();
  const [openBy, setOpenBy] = useState<'hover' | 'click' | null>(null);
  const [pending, startTransition] = useTransition();
  const selector = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const open = openBy !== null;
  const current = languages[locale];
  const label = t('Ngôn ngữ', 'Language');

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !selector.current?.contains(event.target)) setOpenBy(null);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function close() {
    setOpenBy(null);
    trigger.current?.focus();
  }

  return (
    <div className="language-selector" ref={selector}
      onPointerEnter={event => {
        if (event.pointerType === 'mouse') setOpenBy(value => value ?? 'hover');
      }}
      onPointerLeave={event => {
        if (event.pointerType === 'mouse') setOpenBy(value => value === 'hover' ? null : value);
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpenBy(null);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) close();
      }}>
      <button ref={trigger} className="action secondary language-trigger" type="button"
        aria-label={`${label} (${current.name})`} aria-expanded={open} aria-controls="language-options"
        onClick={() => setOpenBy(value => value === 'click' ? null : 'click')}>
        <span className="language-flag" aria-hidden>{current.flag}</span>
        <span lang={locale}>{current.name}</span>
        <ChevronDown size={16} aria-hidden />
      </button>
      <div id="language-options" className="language-options" hidden={!open} role="group" aria-label={label} aria-busy={pending}>
        {(['vi', 'en'] as const).map(value => (
          <button key={value} type="button" lang={value} aria-pressed={locale === value} disabled={pending}
            onClick={() => {
              close();
              if (value !== locale) startTransition(() => setLocale(value));
            }}>
            <span className="language-flag" aria-hidden>{languages[value].flag}</span>
            <span>{languages[value].name}</span>
            {locale === value && <Check size={16} aria-hidden />}
          </button>
        ))}
      </div>
    </div>
  );
}
