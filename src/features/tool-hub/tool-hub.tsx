'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Clock3, Search, X } from 'lucide-react';
import { belongsToGroup, catalog, categories, searchKey } from './catalog';
import type { Capability, Category, ToolCard, ToolGroup } from './catalog';
import { useLanguage } from '../../i18n/client';
import { englishGroups, englishGroupDescriptions, englishTools, englishCategories } from '../../i18n/catalog';
import { QuotaCard } from './quota';

const RECENT = 'xuong-tep:recent-tools';
const PAGE = 9;
const showAllTools = process.env.NODE_ENV === 'development';
const labels = Object.fromEntries(categories.map(category => [category.id, category.label]));
const indexed = catalog.map(tool => ({
  tool, key: searchKey([tool.title, tool.description, tool.keywords, labels[tool.category], ...(englishTools[tool.href] ?? [])].filter(Boolean).join(' ')),
}));

function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    return Array.isArray(value) ? value.filter(item => typeof item === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

function Card({ tool, onVisit }: { tool: ToolCard; onVisit: (href: string) => void }) {
  const { t } = useLanguage();
  const english = englishTools[tool.href];
  const { icon: Icon } = tool;
  return (
    <Link href={tool.href} className="hub-card" onClick={() => onVisit(tool.href)}>
      <div className="hub-card-top">
        <span className="hub-icon" data-tone={tool.tone ?? tool.category}><Icon size={21} strokeWidth={1.8} aria-hidden /></span>
        {tool.experimental && <span className="experiment-badge">{t('Thử nghiệm', 'Experimental')}</span>}
        <ArrowRight className="hub-card-arrow" size={16} aria-hidden />
      </div>
      <h3>{t(tool.title, english?.[0] ?? tool.title)}</h3>
      <p>{t(tool.description, english?.[1] ?? tool.description)}</p>
    </Link>
  );
}

export function ToolHub({ group }: { group?: ToolGroup } = {}) {
  const { t, m } = useLanguage();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [limit, setLimit] = useState(PAGE);
  const [recent, setRecent] = useState<string[]>([]);
  const [capabilities, setCapabilities] = useState<Partial<Record<Capability, boolean>>>({});
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRecent(readRecent());
    const abort = new AbortController();
    void fetch('/api/capabilities', { cache: 'no-store', signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(value => {
        if (value && !abort.signal.aborted) setCapabilities(value);
      }).catch(() => {});
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => { abort.abort(); window.removeEventListener('keydown', focusSearch); };
  }, []);

  function remember(href: string) {
    const items = [href, ...readRecent().filter(item => item !== href)].slice(0, 5);
    setRecent(items);
    try { localStorage.setItem(RECENT, JSON.stringify(items)); } catch { /* Storage is optional. */ }
  }

  const tokens = searchKey(query).split(' ').filter(Boolean);
  const available = indexed.filter(({ tool }) => (
    (!group || belongsToGroup(tool, group)) &&
    (!tool.experimental || capabilities[tool.experimental] === true)
  ));
  const filters = group ? categories.filter(item => item.id === 'all' || group.categories.some(id => id === item.id)) : categories;
  const showFilters = !group || group.categories.length > 1;
  const matches = available.filter(({ tool, key }) =>
    (category === 'all' || tool.category === category) && tokens.every(word => key.includes(word)));
  const visible = showAllTools ? matches : matches.slice(0, limit);
  const recentlyUsed = recent.flatMap(href => available.filter(({ tool }) => tool.href === href).map(({ tool }) => tool));
  const showRecent = !group && recentlyUsed.length > 0 && tokens.length === 0 && category === 'all';

  return (
    <div className="tool-hub">
      <section className="hub-hero">
        <div className="min-w-0">
          <h1>{group ? t(group.title, englishGroups[group.id]) : t('Tất cả công cụ', 'All tools')}</h1>
          <p>{group ? t(group.description, englishGroupDescriptions[group.id]) : t('Chuyển đổi, chỉnh sửa và nén PDF, ảnh, tài liệu Office và video.', 'Convert and edit PDFs, images, Office files and videos.')}</p>
          <div className="hub-search" role="search">
            <Search size={20} aria-hidden />
            <input ref={input} type="search" aria-label={t('Tìm công cụ', 'Find a tool')} placeholder={group ? t('Tìm trong nhóm công cụ…', 'Search this group…') : t('Tìm công cụ, ví dụ giữ số 0 ở đầu…', 'Search tools…')}
              value={query} onChange={event => { setQuery(event.target.value); setLimit(PAGE); }}
              onKeyDown={event => {
                if (event.key === 'Escape') { setQuery(''); setLimit(PAGE); }
              }} />
            {query ? <button className="icon-button" type="button" aria-label={m("Xóa tìm kiếm")}
              onClick={() => { setQuery(''); setLimit(PAGE); input.current?.focus(); }}><X size={17} aria-hidden /></button>
              : <kbd aria-hidden>⌘ / Ctrl K</kbd>}
          </div>
        </div>
        <QuotaCard />
      </section>

      {showRecent && <section className="hub-recent" aria-labelledby="hub-recent">
        <h2 id="hub-recent"><Clock3 size={17} aria-hidden /> {t('Công cụ dùng gần đây', 'Recently used tools')}</h2>
        <div className="flex flex-wrap gap-2">
          {recentlyUsed.map(tool => <Link key={tool.href} href={tool.href} onClick={() => remember(tool.href)}>
            {t(tool.title, englishTools[tool.href]?.[0] ?? tool.title)}<ArrowRight size={13} aria-hidden />
          </Link>)}
        </div>
      </section>}

      <section className="hub-results" aria-labelledby="hub-title">
        <div className="hub-results-heading">
          <h2 id="hub-title">{t('Danh mục công cụ', 'Tool catalog')}</h2>
          <p role="status">{matches.length} {t('công cụ', 'tools')}</p>
        </div>
        {showFilters && <div className="hub-filters" role="group" aria-label={m("Lọc nhóm công cụ")}>
          {filters.map(item => <button key={item.id} type="button" aria-pressed={category === item.id}
            onClick={() => { setCategory(item.id); setLimit(PAGE); }}>{t(item.label, englishCategories[item.id])}</button>)}
        </div>}
        {matches.length === 0 ? (
          <div className="hub-empty">
            <Search size={22} aria-hidden />
            <h3>{t('Không tìm thấy công cụ', 'No tools found')}</h3>
            <p>{group ? m("Thử từ khóa khác hoặc xóa bộ lọc.") : m("Thử từ khóa khác hoặc xem tất cả nhóm.")}</p>
            <button type="button" className="action secondary" onClick={() => {
              setQuery(''); setCategory('all'); setLimit(PAGE); input.current?.focus();
            }}>{t('Xóa bộ lọc', 'Clear filters')}</button>
          </div>
        ) : <div className="hub-grid">
          {visible.map(({ tool }) => <Card key={tool.href} tool={tool} onVisit={remember} />)}
        </div>}
        {!showAllTools && matches.length > limit && (
          <button className="action secondary hub-more" type="button" onClick={() => setLimit(value => value + PAGE)}>
            {t('Hiện thêm', 'Show')} {Math.min(PAGE, matches.length - limit)} {t('công cụ', 'more tools')} <ChevronDown size={17} aria-hidden />
          </button>
        )}
      </section>
    </div>
  );
}
