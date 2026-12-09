import { markTools } from '../features/pdf-marks/tools';
import { serverPdfTools } from '../features/pdf-server/contract';
import { officeTools } from '../features/word/contract';
import { imageTools } from '../features/pdf-images/tools';
import Link from 'next/link';
import { videoTools } from '../features/media/contract';
import { tools } from '../features/pdf/tools';

export default function Home() {
  return (
    <>
      <h1 className="headline">Công cụ tệp</h1>
      <p className="intro">Gộp và tách PDF trên thiết bị, chuyển tài liệu Word sang PDF hoặc xử lý video MP4.</p>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {Object.entries({ ...tools, ...imageTools, ...markTools, ...serverPdfTools }).map(([id, tool]) => (
          <Link href={`/pdf/${id}`} key={id} className="tool-card">
            <h2 className="text-2xl font-bold">{tool.title}</h2>
            <p className="mt-3 text-muted">{tool.description}</p>
          </Link>
        ))}
        <Link href="/word-to-pdf" className="tool-card">
          <h2 className="text-2xl font-bold">Word sang PDF</h2>
          <p className="mt-3 text-muted">Chuyển tài liệu .docx bằng LibreOffice trên máy chủ.</p>
        </Link>
        {Object.values(officeTools).map((tool) => (
          <Link href={tool.href} key={tool.href} className="tool-card">
            <h2 className="text-2xl font-bold">{tool.title}</h2>
            <p className="mt-3 text-muted">{tool.description}</p>
          </Link>
        ))}
        {Object.entries(videoTools).map(([id, tool]) => (
          <Link href={`/video/${id}`} key={id} className="tool-card">
            <h2 className="text-2xl font-bold">{tool.title}</h2>
            <p className="mt-3 text-muted">{tool.description}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
