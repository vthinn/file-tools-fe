import { getLocale } from '../../i18n/server';
import { toolGroups } from '../../features/tool-hub/catalog';
import { markTools } from '../../features/pdf-marks/tools';
import { serverPdfTools } from '../../features/pdf-server/contract';
import { officeTools } from '../../features/word/contract';
import { imageTools } from '../../features/pdf-images/tools';
import type { Metadata } from 'next';
import InviteForm from './invite-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: await getLocale() === 'en' ? 'Enter beta invite code' : 'Nhập mã mời beta', robots: { index: false, follow: false } };
}

const tools = new Set(['/', ...toolGroups.map(group => group.href), '/pdf-to-xlsx', '/pdf-scan-to-xlsx', '/pdf-to-docx', '/pdf-to-pptx', '/pdf-to-pptx?mode=editable', '/ocr', '/pdf/merge', '/pdf/split', '/word-to-pdf', '/video/youtube', '/video/download', '/video/trim', '/video/compress', '/video/convert-mp4', '/video/merge', '/video/rotate', '/video/mute', '/video/reframe', '/video/extract-audio', ...Object.values(officeTools).map((tool) => tool.href), ...Object.keys({ ...imageTools, ...markTools, ...serverPdfTools }).map((tool) => `/pdf/${tool}`)]);

export default async function InvitePage({ searchParams }: {
  searchParams: Promise<{ next?: string }>;
}) {
  const english = await getLocale() === 'en';
  const { next } = await searchParams;
  return (
    <>
      <h1 className="headline">{english ? 'Enter beta invite code' : 'Nhập mã mời beta'}</h1>
      <p className="intro">{english ? 'Enter an invite code to access MediaKit.' : 'Dùng mã mời để truy cập MediaKit.'}</p>
      <InviteForm destination={next && tools.has(next) ? next : '/'} />
    </>
  );
}
