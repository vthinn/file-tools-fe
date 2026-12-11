import { englishGroupDescriptions, englishGroups } from '../../../i18n/catalog';
import { getLocale } from '../../../i18n/server';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { toolGroups } from '../../../features/tool-hub/catalog';
import { ToolHub } from '../../../features/tool-hub/tool-hub';

type Props = { params: Promise<{ group: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return toolGroups.map(group => ({ group: group.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { group } = await params;
  const entry = toolGroups.find(item => item.id === group);
  if (!entry) return {};
  return await getLocale() === 'en'
    ? { title: englishGroups[entry.id], description: englishGroupDescriptions[entry.id] }
    : { title: entry.title, description: entry.description };
}

export default async function ToolGroupPage({ params }: Props) {
  const { group } = await params;
  const entry = toolGroups.find(item => item.id === group);
  if (!entry) notFound();
  return <ToolHub key={entry.id} group={entry} />;
}
