'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CircleCheck, Download, Link2, RotateCcw, X } from 'lucide-react';
import { JobProgress } from '../../components/job-progress';
import styles from './youtube-download.module.css';
import { useLanguage } from '../../i18n/client';
import { captureIssue, readApiJson, translateIssue, type Issue } from '../../i18n/api-errors';
import { ensureJobSession } from '../job-runtime/session-client';
import type { VideoStatus } from './contract';

function youtubeId(text: string) {
  try {
    const url = new URL(text.trim());
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    let id: string | null = null;
    if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v') : /^\/(?:shorts|embed|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null;
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

export default function YoutubeDownload() {
  const { t, locale } = useLanguage();
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const progressRef = useRef<HTMLDivElement>(null);
  const downloadRef = useRef<HTMLButtonElement>(null);
  const [token, setToken] = useState('');
  const [status, setStatus] = useState<VideoStatus | null>(null);
  const [error, setError] = useState<Issue>('');
  const [busy, setBusy] = useState(false);
  const active = status?.state === 'queued' || status?.state === 'running';
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch('/api/video', { headers: { 'X-Job-Token': token }, signal: controller.signal, cache: 'no-store' });
        const next = await readApiJson<VideoStatus>(response);
        if (controller.signal.aborted) return;
        setStatus(current => current?.state === 'cancelled' ? current : next);
        setError('');
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(captureIssue(reason, 'Mất kết nối khi kiểm tra trạng thái. Đang thử lại…'));
      }
      timer = setTimeout(poll, 1500);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, token]);

  useEffect(() => {
    if (status?.state !== 'ready') return;
    const timer = setTimeout(() => setStatus({ ...status, state: 'expired' }), Math.max(0, status.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [status]);

  async function submit() {
    const id = youtubeId(url);
    if (!id || busy || active) return;
    setBusy(true);
    setError('');
    setStatus(null);
    try {
      await ensureJobSession();
      const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
      const response = await fetch('/api/video?tool=youtube&videoId=' + id, { method: 'POST', headers: { 'X-Job-Token': key } });
      const job = await readApiJson<{ expiresAt: number }>(response);
      setToken(key);
      setStatus({ state: 'queued', expiresAt: job.expiresAt });
    } catch (reason) { setError(captureIssue(reason, 'Không thể gửi yêu cầu.')); }
    finally { setBusy(false); }
  }

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/video', { method: 'DELETE', headers: { 'X-Job-Token': token } });
      setStatus(await readApiJson<VideoStatus>(response));
      setError('');
    } catch (reason) { setError(captureIssue(reason, 'Không thể hủy job.')); }
    finally { setBusy(false); }
  }

  const labels = {
    queued: t('Đang chờ xử lý…', 'Queued…'), running: t('Đang tải video…', 'Downloading video…'),
    cancelled: t('Đã hủy.', 'Cancelled.'), expired: t('Tệp đã hết hạn.', 'The file has expired.'),
    failed: t('Không tải được video này từ YouTube.', 'Could not download this video from YouTube.'),
    ready: t('MP4 đã sẵn sàng.', 'MP4 is ready.'),
  };
  const stage = status?.state === 'running' ? status.stage : undefined;
  const label = stage === 'mux' ? t('Đang tạo MP4…', 'Preparing MP4…')
    : stage === 'encode' ? t('Đang chuyển mã…', 'Encoding…')
      : status ? labels[status.state] : t('Đang gửi yêu cầu…', 'Submitting…');
  const percent = status?.state === 'running' ? status.progress : undefined;
  const received = stage === 'download' && status?.downloadedBytes
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(status.downloadedBytes / 1_000_000)
    : undefined;
  const measurement = typeof percent === 'number'
    ? `${status?.estimated ? t('khoảng ', 'about ') : ''}${percent}%`
    : received ? t(`Đã tải ${received} MB`, `${received} MB downloaded`) : '';
  const showProgress = active || (busy && !status);
  const ready = status?.state === 'ready';
  const videoId = youtubeId(url);
  const valid = Boolean(videoId);
  const invalid = touched && Boolean(url) && !valid;
  const expires = ready ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(status.expiresAt) : '';

  // Follow the action that just disappeared, without moving focus from other controls.
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    if (showProgress) progressRef.current?.focus({ preventScroll: true });
    if (ready) downloadRef.current?.focus({ preventScroll: true });
  }, [showProgress, ready]);

  return (
    <section className={`workspace-pane ${styles.panel}`}>
      <form noValidate onSubmit={event => {
        event.preventDefault();
        if (!valid) setTouched(true);
        else if (!ready) void submit();
      }}>
        <div className={styles.label}>
          <label htmlFor="youtube-link">{t('Liên kết YouTube', 'YouTube link')}</label>
          {(showProgress || ready) && <span>ID {videoId}</span>}
        </div>
        <div className={styles.row}>
          <div className={styles.field}>
            <Link2 aria-hidden size={19} />
            <input id="youtube-link" type="url" value={url} maxLength={2048}
              placeholder="https://www.youtube.com/watch?v=…" disabled={active || busy}
              onBlur={() => setTouched(Boolean(url))} onPaste={() => setTouched(true)}
              aria-invalid={invalid} aria-describedby={invalid ? 'youtube-hint' : undefined}
              onChange={event => {
                setUrl(event.target.value);
                if (!event.target.value) setTouched(false);
                setError('');
                setStatus(null);
              }} />
            {invalid && <p id="youtube-hint" className={styles.invalid}>
              {t('Nhập link HTTPS của một video YouTube.', 'Enter an HTTPS link to a YouTube video.')}
            </p>}
          </div>
          {!showProgress && !ready && (
            <button className="action" disabled={!valid || busy}>
              {t('Lấy video MP4', 'Get MP4 video')} <ArrowRight aria-hidden size={18} />
            </button>
          )}
        </div>
      </form>

      {showProgress && (
        <div ref={progressRef} tabIndex={-1} className={styles.bottom}>
          <JobProgress label={label} accessibleLabel={t('Tiến trình tải YouTube', 'YouTube download progress')}
            percent={percent} measurement={measurement || undefined} phase={stage}
            action={active && <button type="button" className="action secondary" disabled={busy} onClick={cancel}>
              <X size={16} aria-hidden />{busy ? t('Đang hủy…', 'Cancelling…') : t('Hủy', 'Cancel')}
            </button>} />
        </div>
      )}

      {ready && (
        <div className={`${styles.bottom} ${styles.row} ${styles.result}`}>
          <div role="status" className={styles.confirmation}>
            <span className="workspace-success-icon"><CircleCheck aria-hidden size={22} /></span>
            <div>
              <strong>{label}</strong>
              <p>{t(`Tải xuống trước ${expires}`, `Download before ${expires}`)}</p>
            </div>
          </div>
          <form action="/api/video/result" method="post">
            <input type="hidden" name="token" value={token} />
            <button ref={downloadRef} className="action"><Download aria-hidden size={18} />{t('Tải MP4', 'Download MP4')}</button>
          </form>
          <button type="button" className="action secondary" onClick={submit} disabled={busy}>
            <RotateCcw aria-hidden size={16} />{t('Lấy lại', 'Fetch again')}
          </button>
        </div>
      )}
      {status && !active && !ready && (
        <p role="status" className={status.state === 'failed' ? 'workspace-error' : 'workspace-note'}>{label}</p>
      )}
      {error && <p className="workspace-error" role="alert">{translateIssue(locale, error)}</p>}
    </section>
  );
}
