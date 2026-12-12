'use client';

import { useLanguage } from '../../i18n/client';

import { useEffect, useState } from 'react';
import type { Issue } from '../../i18n/api-errors';
import type { ReactNode } from 'react';
import { ToolWorkspace } from '../../components/tool-workspace';
import { SourcePreview } from '../ocr/source-preview';

type Status = {
  state: 'queued' | 'running' | 'ready' | 'failed' | 'expired';
  expiresAt: number;
  error?: string;
  errorCode?: string;
};

export function PdfOfficeWorkspace({
  file, onFile, maxBytes, status, labels, busy, error, settings, previewPage = '1',
  action, submit, downloadLabel, download, summary, note,
}: {
  file?: File;
  onFile: (file?: File, error?: string) => void;
  maxBytes: number;
  status?: Status;
  labels: Record<Status['state'], string>;
  busy: string;
  error: Issue;
  settings?: ReactNode;
  previewPage?: string;
  action: string;
  submit: () => Promise<void>;
  downloadLabel: string;
  download: () => Promise<void>;
  summary?: string;
  note: string;
}) {
  const { m, t } = useLanguage();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const locked = !!busy || status?.state === 'queued' || status?.state === 'running';
  const ready = status?.state === 'ready';
  const progress = busy || (status && !ready ? status.error ? status : labels[status.state] : '');
  return <ToolWorkspace
    dropzone={{
      accept: '.pdf,application/pdf', inputLabel: m("Tệp PDF"), files: file ? [file.name] : [],
      hint: t(`Kéo thả một tệp PDF, tối đa ${maxBytes / 1_000_000} MB.`, `Drop one PDF up to ${maxBytes / 1_000_000} MB.`),
      disabled: !mounted || locked, replaceLabel: m("Đổi PDF"),
      onFiles: files => {
        const next = files[0];
        if (files.length !== 1 || !next?.size || !/\.pdf$/i.test(next.name) || next.size > maxBytes) {
          onFile(undefined, `Chọn một PDF tối đa ${maxBytes / 1_000_000} MB.`);
        } else onFile(next);
      },
    }}
    preview={file && <SourcePreview file={file} page={previewPage} />}
    settings={settings}
    action={{ label: action, disabled: !file || locked, onClick: () => void submit() }}
    progress={progress ? {
      label: progress, working: locked, error: status?.state === 'failed' || status?.state === 'expired',
    } : undefined}
    result={ready ? {
      title: labels.ready, expiresAt: status.expiresAt, disabled: !!busy, summary,
      downloadLabel, onDownload: () => void download(), onReset: () => onFile(),
    } : undefined}
    error={error}
    note={note}
  />;
}
