import type { Metadata } from 'next';
import { englishTools } from '../i18n/catalog';
import { getLocale } from '../i18n/server';

type Props = { href: string; title: string; description?: string };

export async function toolMetadata({ href, title, description }: Props): Promise<Metadata> {
  const english = await getLocale() === 'en' ? englishTools[href] : undefined;
  return { title: english?.[0] ?? title, description: english?.[1] ?? description };
}

export async function ToolHeading(props: Props) {
  const { title, description } = await toolMetadata(props);
  return <>
    <h1 className="headline">{typeof title === 'string' ? title : props.title}</h1>
    {description && <p className="intro">{description}</p>}
  </>;
}
