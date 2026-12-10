'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { belongsToGroup, catalog, toolGroups } from '../features/tool-hub/catalog';

export function SiteNavigation() {
  const pathname = usePathname();
  const tool = catalog.find(item => item.href === pathname);

  return (
    <nav className="site-nav" aria-label="Điều hướng chính">
      <Link href="/" aria-current={pathname === '/' ? 'page' : undefined}>Tất cả công cụ</Link>
      {toolGroups.map(group => {
        const current = pathname === group.href;
        const active = tool && belongsToGroup(tool, group);
        return (
          <Link key={group.id} href={group.href} aria-current={current ? 'page' : active ? 'location' : undefined}>
            {group.title}
          </Link>
        );
      })}
    </nav>
  );
}
