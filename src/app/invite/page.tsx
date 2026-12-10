import { toolGroups } from '../../features/tool-hub/catalog';
import { markTools } from '../../features/pdf-marks/tools';
import { serverPdfTools } from '../../features/pdf-server/contract';
import { officeTools } from '../../features/word/contract';
import { imageTools } from '../../features/pdf-images/tools';
import type { Metadata } from 'next';
import InviteForm from './invite-form';

export const metadata: Metadata = { title: 'Nhập mã mời beta', robots: { index: false, follow: false } };

const tools = new Set(['/', ...toolGroups.map(group => group.href), '/pdf-to-xlsx', '/pdf-scan-to-xlsx', '/pdf-to-docx', '/pdf-to-pptx', '/ocr', '/pdf/merge', '/pdf/split', '/word-to-pdf', '/video/trim', '/video/compress', '/video/convert-mp4', '/video/merge', '/video/rotate', '/video/mute', '/video/reframe', '/video/extract-audio', ...Object.values(officeTools).map((tool) => tool.href), ...Object.keys({ ...imageTools, ...markTools, ...serverPdfTools }).map((tool) => `/pdf/${tool}`)]);

export default async function InvitePage({ searchParams }: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="headline">Nhập mã mời beta</h1>
      <p className="intro">Dùng mã mời để truy cập MediaKit.</p>
      <InviteForm destination={next && tools.has(next) ? next : '/'} />
    </>
  );
}
