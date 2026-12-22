'use client';

import { translateIssue } from '../i18n/api-errors';
import type { Issue } from '../i18n/api-errors';
import { JobProgress } from './job-progress';
import { useLanguage } from '../i18n/client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AlertCircle, Check, Clock3, Download, FileUp, RotateCcw, X, Film } from 'lucide-react';

type DropzoneProps = {
  accept: string;
  hint: string;
  inputLabel?: string;
  files: readonly string[];
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  multiple?: boolean;
  pasteImages?: boolean;
  replaceLabel?: string;
  compactFile?: { details: string };
};

export function ToolDropzone({ accept, hint, inputLabel, files, onFiles, disabled, multiple, pasteImages, replaceLabel = 'Đổi tệp', compactFile }: DropzoneProps) {
  const { t, m } = useLanguage();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  return (
    <div className="workspace-dropzone" data-dragging={dragging} data-compact-file={compactFile ? true : undefined} aria-label={t('Khu vực chọn tệp', 'File picker')}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
        if (!disabled) setDragging(true);
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
      }}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        if (!disabled && event.dataTransfer.files.length) onFiles(Array.from(event.dataTransfer.files));
      }}
      onPaste={event => {
        if (!pasteImages || disabled) return;
        const pasted = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
        if (pasted.length) { event.preventDefault(); onFiles(pasted); }
      }}>
      <input ref={input} type="file" accept={accept} multiple={multiple} aria-label={inputLabel ? m(inputLabel) : undefined} disabled={disabled} hidden
        onChange={event => {
          const picked = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (picked.length) onFiles(picked);
        }} />
      <span className="workspace-upload-icon">
        {compactFile ? <Film size={21} aria-hidden /> : <FileUp size={24} strokeWidth={1.75} aria-hidden />}
      </span>
      {compactFile && <div>
        <p className="workspace-file-name">{files[0]}</p>
        <p>{compactFile.details}</p>
      </div>}
      <button className={compactFile ? 'action secondary' : 'action'} type="button" disabled={disabled} onClick={() => input.current?.click()}>
        {files.length ? (replaceLabel === 'Đổi tệp' ? t('Đổi tệp', 'Replace file') : m(replaceLabel)) : t('Chọn tệp', 'Choose file')}
      </button>
      {!compactFile && <p>{m(hint)}</p>}
      {!compactFile && !!files.length && <p className="workspace-file-name">{files.join(', ')}</p>}
    </div>
  );
}

export type WorkspaceProgress = {
  label: Issue;
  working?: boolean;
  percent?: number;
  error?: boolean;
  onCancel?: () => void;
  cancelDisabled?: boolean;
};

export type WorkspaceResult = {
  title: string;
  summary?: string;
  expiresAt?: number;
  downloadLabel: string;
  onDownload?: () => void;
  downloadLink?: { href: string; name: string };
  nextAction?: { label: string; onClick: () => void };
  onReset: () => void;
  disabled?: boolean;
};

function ResultCard({ title, summary, expiresAt, downloadLabel, onDownload, downloadLink, nextAction, onReset, disabled, downloadStatus }: WorkspaceResult & { downloadStatus?: string }) {
  const { t, m } = useLanguage();
  const [remaining, setRemaining] = useState<number>();
  useEffect(() => {
    if (expiresAt === undefined) return;
    function update() { setRemaining(Math.max(0, Math.ceil(((expiresAt ?? 0) - Date.now()) / 1000))); }
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  const countdown = remaining === undefined ? undefined :
    [Math.floor(remaining / 60), remaining % 60].map(n => String(n).padStart(2, '0')).join(':');

  return <section className="workspace-result" aria-label={t('Kết quả xử lý', 'Result')}>
    <div className="workspace-result-info">
      <span className="workspace-success-icon"><Check size={20} aria-hidden /></span>
      <div>
        <h2>{m(title)}</h2>
        <div role="status">{downloadStatus && <p>{downloadStatus}</p>}</div>
        {summary && <p>{summary}</p>}
        {countdown && <p className="workspace-expiry"><Clock3 size={14} aria-hidden /> {t('Hết hạn tải sau', 'Download expires in')} {countdown}</p>}
      </div>
    </div>
    <div className="workspace-result-actions">
      {downloadLink && !disabled && remaining !== 0 ? (
        <a className="action" href={downloadLink.href} download={downloadLink.name}>
          <Download size={17} aria-hidden /> {m(downloadLabel)}
        </a>
      ) : <button type="button" className="action" disabled={disabled || remaining === 0 || !onDownload} onClick={onDownload}>
        <Download size={17} aria-hidden /> {m(downloadLabel)}
      </button>}
      {nextAction && <button type="button" className="action secondary" disabled={disabled} onClick={nextAction.onClick}>
        {m(nextAction.label)}
      </button>}
      <button type="button" className="action secondary" disabled={disabled} onClick={onReset}>
        <RotateCcw size={16} aria-hidden /> {t('Làm tiếp tệp khác', 'Start over')}
      </button>
    </div>
  </section>;
}

type WorkspaceAction = { label: string; onClick: () => void; disabled?: boolean };

type ToolWorkspaceProps = {
  dropzone: DropzoneProps;
  preview?: ReactNode;
  settings?: ReactNode;
  hideSettingsHeading?: boolean;
  action: WorkspaceAction | { label: string; disabled?: boolean; submit: true };
  secondaryAction?: WorkspaceAction;
  actionHint?: ReactNode;
  progress?: WorkspaceProgress;
  result?: WorkspaceResult;
  error?: Issue;
  note?: ReactNode;
};

export function ToolWorkspace({ dropzone, preview, settings, hideSettingsHeading, action, secondaryAction, actionHint, progress, result, error, note }: ToolWorkspaceProps) {
  const { t, m, locale } = useLanguage();
  const processing = !!progress?.working && !result && !progress.error;
  const label = progress && (typeof progress.label === 'string' ? m(progress.label) : translateIssue(locale, progress.label));
  return (
    <div className="tool-workspace">
      <ToolDropzone {...dropzone} />
      {!!dropzone.files.length && (preview || settings) && <div className="workspace-split">
        {preview && <section className="workspace-pane" aria-label={t('Xem trước', 'Preview')}>
          <h2>{t('Xem trước', 'Preview')}</h2>
          {preview}
        </section>}
        {settings && <section className="workspace-pane" aria-label={t('Tùy chọn', 'Options')}>
          {!hideSettingsHeading && <h2>{t('Tùy chọn', 'Options')}</h2>}
          {settings}
        </section>}
      </div>}
      {progress && label && !result && <section className="workspace-progress" aria-label={t('Trạng thái xử lý', 'Job status')}>
        {processing ? (
          <JobProgress label={label} accessibleLabel={t('Tiến trình xử lý', 'Job progress')} percent={progress.percent}
            action={progress.onCancel && <button className="action secondary" type="button" disabled={progress.cancelDisabled}
              onClick={progress.onCancel}><X size={16} aria-hidden /> {t('Hủy job', 'Cancel job')}</button>} />
        ) : (
          <p role={progress.error ? 'alert' : 'status'} className={progress.error ? 'text-danger' : undefined}>{label}</p>
        )}
      </section>}
      {error && <p className="workspace-error" role="alert"><AlertCircle size={17} aria-hidden /> {typeof error === 'string' ? m(error) : translateIssue(locale, error)}</p>}
      {result ? <ResultCard {...result} downloadStatus={label} /> : !processing && (
        <div className="workspace-action">
          {actionHint}
          <button type={'submit' in action ? 'submit' : 'button'} className="action" disabled={action.disabled}
            onClick={'onClick' in action ? action.onClick : undefined}>{m(action.label)}</button>
          {secondaryAction && <button type="button" className="action secondary" disabled={secondaryAction.disabled}
            onClick={secondaryAction.onClick}>{m(secondaryAction.label)}</button>}
        </div>
      )}
      {note && <p className="workspace-note">{typeof note === 'string' ? m(note) : note}</p>}
    </div>
  );
}
