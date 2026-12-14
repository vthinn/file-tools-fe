'use client';

import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { ArrowRight, CircleCheck, Download, Film, Headphones, Link2, RotateCcw, X } from 'lucide-react';
import { JobProgress } from '../../components/job-progress';
import styles from './youtube-download.module.css';
import { useLanguage } from '../../i18n/client';
import { captureIssue, readApiJson, translateIssue, type Issue } from '../../i18n/api-errors';
import { ensureJobSession } from '../job-runtime/session-client';
import { dailymotionVideoLink, isDailymotionVideoHost, facebookVideoLink, instagramVideoLink, isFacebookVideoHost, isInstagramVideoHost, isTikTokVideoHost, isTwitterVideoHost, isVimeoVideoHost, tiktokVideoLink, twitterVideoLink, vimeoVideoLink, type FacebookLinkKind, type VideoStatus } from './contract';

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

function linkProvider(text: string) {
  try {
    const url = new URL(text.trim());
    if (isFacebookVideoHost(url.hostname)) return 'Facebook';
    if (isTikTokVideoHost(url.hostname)) return 'TikTok';
    if (isInstagramVideoHost(url.hostname)) return 'Instagram';
    if (isTwitterVideoHost(url.hostname)) return 'X (Twitter)';
    if (isVimeoVideoHost(url.hostname)) return 'Vimeo';
    if (isDailymotionVideoHost(url.hostname)) return 'Dailymotion';
  } catch { return null; }
  return null;
}

function directLink(text: string) {
  try {
    const url = new URL(text.trim());
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash ? url.href : null;
  } catch { return null; }
}

export default function YoutubeDownload({ allowDirect = false, facebook = {}, tiktok = false, instagram = false, twitter = false, vimeo = false, dailymotion = false }: {
  allowDirect?: boolean;
  facebook?: Partial<Record<FacebookLinkKind, boolean>>;
  tiktok?: boolean;
  instagram?: boolean;
  twitter?: boolean;
  vimeo?: boolean;
  dailymotion?: boolean;
}) {
  const { t, locale } = useLanguage();
  const [format, setFormat] = useState<'mp3' | 'mp4'>('mp4');
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const progressRef = useRef<HTMLDivElement>(null);
  const downloadRef = useRef<HTMLButtonElement>(null);
  const downloadTarget = useId();
  const downloadingToken = useRef('');
  const retry = useRef<{ id: string; token: string } | null>(null);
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
      let httpStatus = 0;
      try {
        const response = await fetch('/api/video', { headers: { 'X-Job-Token': token }, signal: controller.signal, cache: 'no-store' });
        httpStatus = response.status;
        const next = await readApiJson<VideoStatus>(response);
        if (controller.signal.aborted) return;
        setStatus(current => current?.state === 'cancelled' || current?.state === 'expired' ? current : next);
        setError('');
        if (next.state !== 'queued' && next.state !== 'running') return;
      } catch (reason) {
        if (controller.signal.aborted) return;
        if (httpStatus >= 400 && httpStatus < 500 && httpStatus !== 408 && httpStatus !== 429) {
          setStatus(current => httpStatus === 410 && current ? { ...current, state: 'expired' } : null);
          setError(httpStatus === 410 ? '' : captureIssue(reason, 'Không tìm thấy phiên xử lý.'));
          return;
        }
        setError(captureIssue(reason, 'Mất kết nối khi kiểm tra trạng thái. Đang thử lại…'));
      }
      timer = setTimeout(poll, 1500);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, token]);

  useEffect(() => {
    if (!status || (status.state !== 'ready' && status.state !== 'queued' && status.state !== 'running')) return;
    const { expiresAt } = status;
    const timer = setTimeout(() => {
      setStatus(current => current && current.expiresAt === expiresAt ? { ...current, state: 'expired' } : current);
      setError('');
    }, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [status?.state, status?.expiresAt]);

  function selection(text: string) {
    const id = youtubeId(text);
    if (id) return { id: id + ':' + format, videoId: id };
    const provider = allowDirect ? linkProvider(text) : null;
    const facebookLink = provider === 'Facebook' ? facebookVideoLink(text.trim()) : null;
    const supported = !provider || (facebookLink && facebook[facebookLink.kind]) ||
      (provider === 'TikTok' && tiktok && tiktokVideoLink(text.trim())) ||
      (provider === 'Instagram' && instagram && instagramVideoLink(text.trim())) ||
      (provider === 'X (Twitter)' && twitter && twitterVideoLink(text.trim())) ||
      (provider === 'Vimeo' && vimeo && vimeoVideoLink(text.trim())) ||
      (provider === 'Dailymotion' && dailymotion && dailymotionVideoLink(text.trim()));
    const link = allowDirect && supported ? directLink(text) : null;
    return link ? { id: link + ':' + format, link } : null;
  }

  async function submit() {
    const selected = selection(url);
    if (!selected || busy || active) return;
    const { id } = selected;
    setBusy(true);
    setError('');
    setStatus(null);
    downloadingToken.current = '';
    try {
      await ensureJobSession();
      if (retry.current?.id !== id) {
        const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
        retry.current = { id, token: key };
      }
      const key = retry.current.token;
      const response = selected.link
        ? await fetch('/api/video?tool=download-link', {
          method: 'POST',
          headers: { 'X-Job-Token': key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: selected.link, format }),
        })
        : await fetch('/api/video?tool=youtube&videoId=' + selected.videoId + '&format=' + format, { method: 'POST', headers: { 'X-Job-Token': key } });
      if ([400, 410, 413, 422].includes(response.status)) retry.current = null;
      const job = await readApiJson<{ expiresAt: number }>(response);
      retry.current = null;
      setToken(key);
      setStatus({ state: 'queued', expiresAt: job.expiresAt });
    } catch (reason) { setError(captureIssue(reason, 'Không thể gửi yêu cầu.')); }
    finally { setBusy(false); }
  }

  function downloadResponse(event: SyntheticEvent<HTMLIFrameElement>) {
    if (!token || downloadingToken.current !== token) return;
    const response = event.currentTarget.contentDocument;
    if (response?.URL === 'about:blank') return;
    downloadingToken.current = '';
    try {
      const issue = JSON.parse(response?.body?.textContent ?? '');
      if (issue?.errorCode === 'EXPIRED') {
        setStatus(current => current ? { ...current, state: 'expired' } : current);
      } else if (typeof issue?.error === 'string') {
        setError(issue);
      } else {
        setError('Không thể tải kết quả.');
      }
    } catch {
      setError('Không thể tải kết quả.');
    }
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

  const direct = allowDirect && !youtubeId(url);
  const jobError = (() => {
    switch (status?.errorCode) {
      case 'SOURCE_BLOCKED': return t('Nguồn video chưa được hỗ trợ.', 'This video source is unsupported.');
      case 'ACCESS_REQUIRED': return t('Video này chưa có nguồn MP4 được cấp quyền.', 'This video has no approved MP4 source.');
      case 'MULTIPLE_VIDEOS': return t('Dán liên kết của một video cụ thể.', 'Paste a link to one specific video.');
      case 'SOURCE_EXPIRED': return t('Liên kết nguồn đã hết hạn.', 'The source link has expired.');
      case 'DOWNLOAD_LIMIT': return t('Video vượt giới hạn dung lượng hoặc thời gian.', 'The video exceeds the size or time limit.');
      case 'OUTPUT_INVALID': return t('Nguồn không trả về video MP4 hợp lệ.', 'The source did not return a valid MP4 video.');
      case 'VIDEO_AUDIO_MISSING': return t('Video nguồn không có tiếng.', 'The source video has no audio.');
      case 'VIDEO_AUDIO_UNSUPPORTED': return t('Video cần có âm thanh mono hoặc stereo và dài tối đa 10 phút.', 'The video needs mono or stereo audio and must be at most 10 minutes long.');
      case 'VIDEO_AUDIO_OUTPUT': return t('Không tạo được tệp MP3 hợp lệ.', 'Could not produce a valid MP3 file.');
      case 'VIDEO_LIMITS': return t('Video cần dài tối đa 10 phút, tối đa 1080p và 60 FPS.', 'The video must be at most 10 minutes long, at 1080p and 60 FPS or lower.');
      case 'YOUTUBE_LIMIT': return t('Video vượt giới hạn dung lượng hoặc thời gian xử lý.', 'The video exceeds the size or processing time limit.');
      default: return direct ? t('Không tải được video từ nguồn này.', 'Could not download video from this source.')
        : t('Không tải được video này từ YouTube.', 'Could not download this video from YouTube.');
    }
  })();
  const labels = {
    queued: t('Đang chờ xử lý…', 'Queued…'), running: t('Đang tải video…', 'Downloading video…'),
    cancelled: t('Đã hủy.', 'Cancelled.'), expired: t('Tệp đã hết hạn.', 'The file has expired.'),
    failed: jobError,
    ready: t(`${format.toUpperCase()} đã sẵn sàng.`, `${format.toUpperCase()} is ready.`),
  };
  const stage = status?.state === 'running' ? status.stage : undefined;
  const label = stage === 'resolve' ? t('Đang kiểm tra liên kết…', 'Checking link…')
    : stage === 'mux' ? t('Đang tạo MP4…', 'Preparing MP4…')
    : stage === 'encode' ? t('Đang chuyển mã…', 'Encoding…')
      : status ? labels[status.state] : t('Đang gửi yêu cầu…', 'Submitting…');
  const percent = status?.state === 'running' ? status.progress : undefined;
  const received = stage === 'download' && status?.downloadedBytes
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(status.downloadedBytes / 1_000_000)
    : undefined;
  const transfer = stage === 'download' && status?.speedBytesPerSecond ? [
    `${(status.speedBytesPerSecond / 1_000_000).toFixed(2)} MB/s`,
    status.remainingSeconds === undefined ? '' : t(`còn khoảng ${status.remainingSeconds}s`, `about ${status.remainingSeconds}s left`),
  ].filter(Boolean).join(' · ') : '';
  const measurement = typeof percent === 'number'
    ? `${status?.estimated ? t('khoảng ', 'about ') : ''}${percent}%`
    : received ? t(`Đã tải ${received} MB`, `${received} MB downloaded`) : '';
  const showProgress = active || (busy && !status);
  const ready = status?.state === 'ready';
  const videoId = youtubeId(url);
  const valid = Boolean(selection(url));
  const provider = allowDirect ? linkProvider(url) : null;
  const facebookLink = provider === 'Facebook' ? facebookVideoLink(url.trim()) : null;
  const tiktokLink = provider === 'TikTok' ? tiktokVideoLink(url.trim()) : null;
  const tiktokLabel = tiktokLink?.kind === 'short' ? t('Link TikTok rút gọn', 'TikTok short link')
    : tiktokLink ? 'TikTok' : '';
  const facebookLabel = facebookLink?.kind === 'video' ? 'Facebook Video'
    : facebookLink?.kind === 'reel' ? 'Facebook Reels'
      : facebookLink ? t('Link chia sẻ Facebook', 'Facebook share link') : '';
  const instagramLink = provider === 'Instagram' ? instagramVideoLink(url.trim()) : null;
  const instagramLabel = instagramLink?.kind === 'reel' ? 'Instagram Reels' : instagramLink ? 'Instagram Video' : '';
  const twitterLink = provider === 'X (Twitter)' ? twitterVideoLink(url.trim()) : null;
  const vimeoLink = provider === 'Vimeo' ? vimeoVideoLink(url.trim()) : null;
  const sourceLabel = facebookLabel || tiktokLabel || instagramLabel || (twitterLink ? 'X (Twitter)' : '') ||
    (vimeoLink ? 'Vimeo' : '') || (provider === 'Dailymotion' && dailymotionVideoLink(url.trim()) ? 'Dailymotion' : '');
  const invalid = Boolean(provider && !valid) || (touched && Boolean(url) && !valid);
  let invalidMessage = allowDirect ? t('Nhập link HTTPS của video.', 'Enter an HTTPS video link.')
    : t('Nhập link HTTPS của một video YouTube.', 'Enter an HTTPS link to a YouTube video.');
  if (provider) invalidMessage = t(`Nguồn ${provider} chưa được bật.`, `${provider} downloads are unavailable.`);
  if (provider === 'Facebook' && !facebookLink) {
    invalidMessage = t('Dán liên kết Facebook Video, Reel hoặc link chia sẻ video.', 'Paste a Facebook Video, Reel or video share link.');
  }
  if (provider === 'TikTok' && !tiktokLink) {
    invalidMessage = t('Dán liên kết của một video TikTok.', 'Paste a link to one TikTok video.');
  }
  if (provider === 'Instagram' && !instagramLink) {
    invalidMessage = t('Dán liên kết Instagram Reel hoặc bài đăng video.', 'Paste an Instagram Reel or video post link.');
  }
  if (provider === 'X (Twitter)' && !twitterLink) {
    invalidMessage = t('Dán liên kết một bài đăng video công khai trên X.', 'Paste a public X video post link.');
  }
  if (provider === 'Vimeo' && !vimeoLink) {
    invalidMessage = t('Dán liên kết của một video Vimeo công khai.', 'Paste a link to one public Vimeo video.');
  }
  if (provider === 'Dailymotion' && !dailymotionVideoLink(url.trim())) {
    invalidMessage = t('Dán liên kết của một video Dailymotion công khai.', 'Paste a link to one public Dailymotion video.');
  }
  const expires = ready ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(status.expiresAt) : '';

  // Follow the action that just disappeared, without moving focus from other controls.
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    if (showProgress) progressRef.current?.focus({ preventScroll: true });
    if (ready) downloadRef.current?.focus({ preventScroll: true });
  }, [showProgress, ready]);

  return (
    <section className={`workspace-pane ${styles.panel}`}>
      <form className={styles.sourceForm} noValidate onSubmit={event => {
        event.preventDefault();
        if (!valid) setTouched(true);
        else if (!ready) void submit();
      }}>
        <div className={styles.label}>
          <label htmlFor="youtube-link">{allowDirect ? t('Liên kết video', 'Video link') : t('Liên kết YouTube', 'YouTube link')}</label>
          {sourceLabel ? <span>{sourceLabel}</span>
            : (showProgress || ready) && (videoId ? <span>ID {videoId}</span> : <span>{t('MP4 trực tiếp', 'Direct MP4')}</span>)}
        </div>
          <div className={styles.field}>
            <Link2 aria-hidden size={19} />
            <input id="youtube-link" type="url" value={url} maxLength={allowDirect ? 4096 : 2048}
              placeholder={allowDirect ? t('Dán liên kết video HTTPS', 'Paste an HTTPS video link') : 'https://www.youtube.com/watch?v=…'} disabled={active || busy}
              onBlur={() => setTouched(Boolean(url))} onPaste={() => setTouched(true)}
              aria-invalid={invalid} aria-describedby={invalid ? 'youtube-hint' : undefined}
              onChange={event => {
                if (selection(event.target.value)?.id !== retry.current?.id) retry.current = null;
                downloadingToken.current = '';
                setUrl(event.target.value);
                if (!event.target.value) setTouched(false);
                setError('');
                setStatus(null);
              }} />
            {invalid && <p id="youtube-hint" className={styles.invalid}>
              {invalidMessage}
            </p>}
          </div>
        <div className={styles.optionsRow}>
          <fieldset className={styles.formats} disabled={active || busy || ready}>
            <legend>{t('Định dạng đầu ra', 'Output format')}</legend>
            <div className={styles.formatChoices}>
              {([
                ['mp4', Film, t('Video và âm thanh', 'Video and audio')],
                ['mp3', Headphones, t('Chỉ âm thanh', 'Audio only')],
              ] as const).map(([value, Icon, description]) => (
                <label className={styles.formatChoice} key={value}>
                  <input type="radio" name={downloadTarget + '-format'} value={value} checked={format === value}
                    onChange={() => { setFormat(value); retry.current = null; }} />
                  <Icon size={19} aria-hidden />
                  <span><strong>{value.toUpperCase()}</strong><small>{description}</small></span>
                </label>
              ))}
            </div>
          </fieldset>
          {!showProgress && !ready && (
            <button className="action" disabled={!valid || busy}>
              {format === 'mp3' ? t('Lấy âm thanh MP3', 'Get MP3 audio') : t('Lấy video MP4', 'Get MP4 video')} <ArrowRight aria-hidden size={18} />
            </button>
          )}
        </div>
      </form>

      {showProgress && (
        <div ref={progressRef} tabIndex={-1} className={styles.bottom}>
          <JobProgress label={label} accessibleLabel={direct ? t('Tiến trình tải video', 'Video download progress') : t('Tiến trình tải YouTube', 'YouTube download progress')}
            percent={percent} measurement={[measurement, transfer].filter(Boolean).join(' · ') || undefined} phase={stage}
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
              {direct && status.result?.inputHadAudio === false && <p>{t('Video nguồn không có tiếng.', 'The source video has no audio.')}</p>}
              <p>{t(`Tải xuống trước ${expires}`, `Download before ${expires}`)}</p>
            </div>
          </div>
          <form action="/api/video/result" method="post" target={downloadTarget} onSubmit={() => {
            downloadingToken.current = token;
            setError('');
          }}>
            <input type="hidden" name="token" value={token} />
            <button ref={downloadRef} className="action"><Download aria-hidden size={18} />{t(`Tải ${format.toUpperCase()}`, `Download ${format.toUpperCase()}`)}</button>
          </form>
          <button type="button" className="action secondary" onClick={submit} disabled={busy}>
            <RotateCcw aria-hidden size={16} />{t('Lấy lại', 'Fetch again')}
          </button>
        </div>
      )}
      <iframe name={downloadTarget} title={t('Tải xuống video', 'Video download')} hidden
        sandbox="allow-same-origin allow-downloads" onLoad={downloadResponse} />
      {status && !active && !ready && (
        <p role="status" className={status.state === 'failed' ? 'workspace-error' : 'workspace-note'}>{label}</p>
      )}
      {error && <p className="workspace-error" role="alert">{translateIssue(locale, error)}</p>}
    </section>
  );
}
