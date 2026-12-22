'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { ToolWorkspace } from '../../components/tool-workspace';
import { captureIssue, readApiJson } from '../../i18n/api-errors';
import type { Issue } from '../../i18n/api-errors';
import { useLanguage } from '../../i18n/client';
import { ensureJobSession } from '../job-runtime/session-client';
import { MAX_VIDEO_BYTES } from './contract';
import type { SubtitleInput, SubtitleStatus, SubtitleTargetLanguage, SubtitleTrack } from './contract';
import styles from './subtitle-tool.module.css';

const stages = {
  probe: ['Đang kiểm tra video…', 'Checking video…'],
  extract: ['Đang đọc luồng đã chọn…', 'Extracting the selected track…'],
  transcribe: ['Đang nhận dạng lời nói…', 'Transcribing speech…'],
  detect_language: ['Đang nhận diện ngôn ngữ…', 'Detecting language…'],
  placement: ['Đang tìm vùng đặt phụ đề…', 'Finding room for subtitles…'],
  translate: ['Đang dịch phụ đề…', 'Translating subtitles…'],
  layout: ['Đang sắp xếp các dòng phụ đề…', 'Arranging subtitle lines…'],
  render: ['Đang in phụ đề vào video…', 'Burning subtitles into the video…'],
  verify: ['Đang kiểm tra MP4…', 'Checking the MP4…'],
} as const;

const outcome = {
  JOB_INACCESSIBLE: ['Không còn quyền truy cập job này. Hãy bắt đầu lại.', 'This job is no longer accessible. Start over.'],
  TRANSLATION_DEADLINE: ['Không còn đủ thời gian để dịch và xuất video trước khi job hết hạn.', 'There is not enough time to translate and export this video before the job expires.'],
  ALREADY_TARGET: ['Phụ đề gốc đã cùng ngôn ngữ đích.', 'The source subtitles are already in the target language.'],
  UNSUPPORTED_PAIR: ['Chưa hỗ trợ cặp ngôn ngữ này.', 'This language pair is unsupported.'],
  NO_AUDIO: ['Video không có luồng âm thanh để nhận dạng.', 'The video has no audio track to transcribe.'],
  NO_SPEECH: ['Không phát hiện lời nói trong luồng âm thanh đã chọn.', 'No speech was detected in the selected audio track.'],
  NO_SAFE_POSITION: ['Không xác định được vùng đủ trống để in phụ đề.', 'Could not find a clear area to burn in subtitles.'],
  NO_USABLE_TEXT: ['Luồng phụ đề đã chọn không có văn bản dùng được.', 'The selected subtitle track has no usable text.'],
  UNSUPPORTED_CODEC: ['Video có luồng dùng codec chưa được hỗ trợ.', 'The video contains a track with an unsupported codec.'],
  VIDEO_LIMIT: ['Video vượt giới hạn 10 phút, 1080p hoặc 60 fps.', 'The video exceeds the 10 min, 1080p or 60 fps limit.'],
  INVALID_TIMELINE: ['Không thể đồng bộ mốc thời gian của phụ đề.', 'Could not synchronize subtitle timestamps.'],
  LAYOUT_UNREADABLE: ['Không thể dàn phụ đề vừa khung hình và đủ thời gian đọc.', 'The subtitles could not fit the frame or reading time.'],
  LANGUAGE_DETECTION_FAILED: ['Không thể nhận diện ngôn ngữ phụ đề.', 'Could not detect the subtitle language.'],
  STT_FAILED: ['Không thể nhận dạng lời nói.', 'Could not transcribe speech.'],
  TRANSLATION_UNAVAILABLE: ['Dịch vụ dịch nội bộ tạm thời không khả dụng.', 'The internal translation service is temporarily unavailable.'],
  TRANSLATION_INVALID: ['Bản dịch có đoạn thiếu hoặc không hợp lệ.', 'The translation contains missing or invalid segments.'],
  RENDER_FAILED: ['Không thể in phụ đề vào video.', 'Could not burn subtitles into the video.'],
  OUTPUT_INVALID: ['MP4 xuất ra không qua kiểm tra.', 'The exported MP4 did not pass validation.'],
} as const;

function active(status: SubtitleStatus | null) {
  return status?.state === 'queued' || status?.state === 'running' || status?.state === 'needs_input';
}

function useDisplayLanguage() {
  const { locale, t } = useLanguage();
  const display = new Intl.DisplayNames([locale], { type: 'language' });
  return (code: string) => {
    if (code === 'other' || code === 'und') return t('Ngôn ngữ khác', 'Other language');
    try { return display.of(code) ?? code; } catch { return code; }
  };
}

function SelectField({ label, children }: { label: string; children: ReactNode }) {
  return <label className={styles.selectField}>
    <span>{label}</span>
    <span className={styles.selectControl}>
      {children}
      <ChevronDown size={18} aria-hidden />
    </span>
  </label>;
}

function TrackSelect({ tracks, label, name, disabled }: {
  tracks: SubtitleTrack[]; label: string; name: string; disabled: boolean;
}) {
  const { t } = useLanguage();
  const language = useDisplayLanguage();
  return <SelectField label={label}>
    <select name={name} defaultValue={tracks.find(track => track.default)?.id ?? (tracks.length === 1 ? tracks[0].id : '')}
      required disabled={disabled}>
      <option value="" disabled>{t('Chọn một luồng', 'Choose a track')}</option>
      {tracks.map(track => <option key={track.id} value={track.id}>
        {[
          track.title || t(`Luồng ${track.id}`, `Track ${track.id}`),
          track.language && track.language !== 'und' ? language(track.language) : null,
          track.default ? t('Mặc định', 'Default') : null,
        ].filter(Boolean).join(' · ')}
      </option>)}
    </select>
  </SelectField>;
}

export default function SubtitleTool() {
  const { locale, t } = useLanguage();
  const language = useDisplayLanguage();
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState<'auto' | 'vi' | 'en' | 'ja'>('auto');
  const [target, setTarget] = useState<SubtitleTargetLanguage>('vi');
  const [status, setStatus] = useState<SubtitleStatus | null>(null);
  const [busy, setBusy] = useState<'upload' | 'continue' | 'cancel' | null>(null);
  const [issue, setIssue] = useState<Issue>('');
  const [disconnected, setDisconnected] = useState(false);
  const token = useRef('');
  const actionPending = useRef(false);
  const inputForm = useRef<HTMLFormElement>(null);
  const downloadForm = useRef<HTMLFormElement>(null);
  const downloadTarget = useId();
  const waiting = status?.state === 'needs_input' ? status.input : undefined;
  const tracking = active(status);
  const locked = tracking || Boolean(busy);
  const revision = status?.revision;
  const expiresAt = status?.expiresAt;

  useEffect(() => {
    if (!expiresAt) return;
    const expire = () => {
      if (Date.now() >= expiresAt) {
        setStatus(current => current?.expiresAt === expiresAt ? { ...current, state: 'expired' } : current);
        setDisconnected(false);
      }
    };
    const timer = window.setTimeout(expire, Math.max(0, expiresAt - Date.now()));
    document.addEventListener('visibilitychange', expire);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [expiresAt]);

  useEffect(() => {
    if (!tracking || busy) return;
    const controller = new AbortController();
    const key = token.current;
    let timer: number;
    let pending = false;

    async function poll() {
      if (pending || controller.signal.aborted) return;
      window.clearTimeout(timer);
      pending = true;
      let again = true;
      try {
        const response = await fetch('/api/video', {
          headers: { 'X-Job-Token': key }, cache: 'no-store', signal: controller.signal,
        });
        if ([401, 403, 404, 410].includes(response.status)) {
          again = false;
          if (controller.signal.aborted || key !== token.current) return;
          setDisconnected(false);
          setIssue('');
          setStatus(current => current && active(current) ? {
            tool: 'subtitles', revision: current.revision, expiresAt: current.expiresAt,
            state: response.status === 410 ? 'expired' : 'failed', errorCode: 'JOB_INACCESSIBLE',
          } : current);
          return;
        }
        const next = await readApiJson<SubtitleStatus>(response);
        if (controller.signal.aborted || key !== token.current) return;
        setStatus(current => {
          if (!current || !active(current) || next.revision < current.revision) return current;
          return next.expiresAt <= Date.now() ? { ...next, state: 'expired' } : next;
        });
        setDisconnected(false);
        again = active(next) && next.expiresAt > Date.now();
      } catch {
        if (!controller.signal.aborted) setDisconnected(true);
      } finally {
        pending = false;
        if (again && !controller.signal.aborted) timer = window.setTimeout(poll, 1250);
      }
    }

    function refreshVisible() {
      if (!document.hidden) void poll();
    }
    void poll();
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [tracking, busy]);

  useEffect(() => {
    if (waiting) inputForm.current?.querySelector('select')?.focus({ preventScroll: true });
  }, [waiting?.kind, revision]);

  async function act(kind: NonNullable<typeof busy>, task: () => Promise<void>, fallback: string) {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(kind);
    setIssue('');
    try { await task(); } catch (problem) { setIssue(captureIssue(problem, fallback)); }
    finally {
      actionPending.current = false;
      setBusy(null);
    }
  }

  function clearJob() {
    token.current = '';
    setStatus(null);
    setDisconnected(false);
    setIssue('');
  }

  function pick(files: File[]) {
    clearJob();
    const video = files[0];
    if (files.length !== 1 || !/\.(mkv|mp4)$/i.test(video?.name ?? '') || !video.size || video.size > MAX_VIDEO_BYTES) {
      setFile(null);
      setIssue(t('Chọn một tệp MP4 hoặc MKV tối đa 250 MB.', 'Choose one MP4 or MKV file up to 250 MB.'));
      return;
    }
    setFile(video);
  }

  function submit() {
    if (!file || locked) return;
    void act('upload', async () => {
      const key = token.current ||= Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('');
      await ensureJobSession();
      const params = new URLSearchParams({ tool: 'subtitles', target_language: target });
      if (source !== 'auto') params.set('source_language', source);
      const response = await fetch('/api/video?' + params, {
        method: 'POST',
        headers: {
          'X-Job-Token': key,
          'X-File-Name': encodeURIComponent(file.name),
          'Content-Type': 'application/octet-stream',
        },
        body: file,
      });
      if ([400, 404, 408, 410, 413, 415, 422, 429].includes(response.status)) token.current = '';
      const next = await readApiJson<{ expiresAt: number }>(response);
      setStatus({ tool: 'subtitles', state: 'queued', expiresAt: next.expiresAt, revision: 0 });
    }, t('Không thể tải video lên. Hãy thử lại.', 'Could not upload the video. Try again.'));
  }

  function continueJob() {
    const form = inputForm.current;
    if (!form || !waiting || !status || busy || !form.reportValidity()) return;
    if (Date.now() >= status.expiresAt) return;
    const values = Object.fromEntries(new FormData(form));
    const payload = { revision: status.revision, ...(
      waiting.kind === 'source_language'
        ? { sourceLanguage: values.sourceLanguage }
        : waiting.kind === 'quality_mode' ? { quality: values.quality } : {
          ...(values.subtitleTrackId !== undefined ? { subtitleTrackId: Number(values.subtitleTrackId) } : {}),
          ...(values.audioTrackId !== undefined ? { audioTrackId: Number(values.audioTrackId) } : {}),
        }
    ) };
    void act('continue', async () => {
      const response = await fetch('/api/video/continue', {
        method: 'POST',
        headers: { 'X-Job-Token': token.current, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const queued = await readApiJson<{ revision: number; expiresAt: number }>(response);
      setStatus(current => current?.state === 'needs_input' && current.revision === queued.revision
        ? { ...current, state: 'queued', input: undefined } : current);
    }, t('Không thể tiếp tục. Hãy thử lại.', 'Could not continue. Try again.'));
  }

  function cancel() {
    void act('cancel', async () => {
      const response = await fetch('/api/video', { method: 'DELETE', headers: { 'X-Job-Token': token.current } });
      if (!response.ok) await readApiJson(response);
      setDisconnected(false);
      setStatus(current => current ? { ...current, state: 'cancelled' } : current);
    }, t('Không thể hủy job. Hãy thử lại.', 'Could not cancel the job. Try again.'));
  }

  function statusLabel() {
    if (busy === 'upload') return t('Đang tải video lên…', 'Uploading video…');
    if (busy === 'cancel') return t('Đang hủy…', 'Cancelling…');
    if (busy === 'continue') return t('Đang tiếp tục…', 'Resuming…');
    if (disconnected) return t('Mất kết nối khi đọc trạng thái. Đang thử lại…', 'Lost the status connection. Retrying…');
    switch (status?.state) {
      case 'queued': return t('Đang chờ xử lý…', 'Waiting to start…');
      case 'running': return status.stage && Object.hasOwn(stages, status.stage)
        ? t(stages[status.stage][0], stages[status.stage][1]) : t('Đang xử lý video…', 'Processing video…');
      case 'needs_input': return t('Cần lựa chọn để tiếp tục.', 'Make a selection to continue.');
      case 'cancelled': return t('Đã hủy job.', 'Job cancelled.');
      case 'expired': return t('Job đã hết hạn.', 'The job has expired.');
      case 'stopped':
      case 'failed': {
        const code = status.reasonCode ?? status.errorCode;
        const pair = code && Object.hasOwn(outcome, code) ? outcome[code as keyof typeof outcome] : undefined;
        const message = pair ? t(pair[0], pair[1]) : t('Không thể hoàn tất xử lý video.', 'Could not finish processing the video.');
        if (code === 'UNSUPPORTED_PAIR' && status.sourceLanguage) {
          return `${message} ${language(status.sourceLanguage)} → ${language(status.targetLanguage ?? target)}`;
        }
        return message;
      }
      default: return '';
    }
  }

  const label = statusLabel();
  const ready = status?.state === 'ready';
  const working = status?.state === 'running';
  const notice = status?.noticeCode === 'IMAGE_TRACK_USING_SPEECH'
    ? t('Video có phụ đề dạng ảnh. Phụ đề mới sẽ được tạo từ lời nói.', 'This video has image-based subtitles. New subtitles are generated from speech.')
    : status?.noticeCode === 'SPEECH_SOURCE'
      ? t('Phụ đề được tạo từ lời nói.', 'Subtitles are generated from speech.')
      : undefined;
  const qualityWarning = status?.translationWarnings?.includes('SEMANTIC_UNCERTAINTY')
    ? t('Một số câu có thể chưa sát nghĩa. Bạn nên kiểm tra lại phụ đề.', 'Some translations may be inaccurate. Review the subtitles.')
    : status?.translationWarnings?.includes('CONTEXT_ANALYSIS_UNAVAILABLE')
      ? t('Bản dịch được tạo khi chưa phân tích đầy đủ ngữ cảnh.', 'The translation was generated with limited context analysis.')
      : undefined;
  const qualityLabel = status?.translationQuality === 'fast' ? t('Dịch nhanh', 'Fast translation')
    : status?.translationQuality === 'balanced' ? t('Dịch cân bằng', 'Balanced translation') : undefined;
  const expiry = status ? new Date(status.expiresAt) : null;
  const fileDetails = file
    ? [file.name.split('.').at(-1)?.toUpperCase(),
      new Intl.NumberFormat(locale, { style: 'unit', unit: file.size < 1_000_000 ? 'kilobyte' : 'megabyte',
        unitDisplay: 'short', maximumFractionDigits: 1 }).format(file.size / (file.size < 1_000_000 ? 1_000 : 1_000_000)),
    ].join(' · ')
    : undefined;

  return (
    <>
      <ToolWorkspace
        hideSettingsHeading
        dropzone={{
          accept: '.mp4,.mkv,video/mp4,video/x-matroska',
          hint: t('Một video MP4 hoặc MKV · tối đa 250 MB, 10 phút, 1080p, 60 fps', 'One MP4 or MKV video · up to 250 MB, 10 min, 1080p, 60 fps'),
          compactFile: fileDetails ? { details: fileDetails } : undefined,
          files: file ? [file.name] : [], onFiles: pick, disabled: locked,
        }}
        settings={waiting && expiry ? (
          <form key={revision} ref={inputForm} className={styles.settings} onSubmit={event => { event.preventDefault(); continueJob(); }}>
            <InputFields input={waiting} disabled={Boolean(busy)} />
          </form>
        ) : file ? (
          <div className={styles.languages}>
            <SelectField label={t('Ngôn ngữ gốc', 'Source language')}>
              <select value={source} disabled={locked} onChange={event => {
                clearJob();
                setSource(event.target.value as typeof source);
              }}>
                <option value="auto">{t('Tự động nhận diện', 'Detect automatically')}</option>
                <option value="vi">{t('Tiếng Việt', 'Vietnamese')}</option>
                <option value="en">{t('Tiếng Anh', 'English')}</option>
                <option value="ja">{t('Tiếng Nhật', 'Japanese')}</option>
              </select>
            </SelectField>
            <ArrowRight className={styles.direction} size={20} aria-hidden />
            <fieldset className={styles.targetField} disabled={locked}>
              <legend>{t('Ngôn ngữ phụ đề', 'Subtitle language')}</legend>
              <div className={styles.targetChoices}>
                {([
                  ['vi', t('Tiếng Việt', 'Vietnamese')],
                  ['en', t('Tiếng Anh', 'English')],
                ] as const).map(([value, name]) => (
                  <label key={value}>
                    <input type="radio" name="subtitle-target" value={value} checked={target === value}
                      onChange={() => { clearJob(); setTarget(value); }} />
                    <span><Check size={16} aria-hidden />{name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        ) : undefined}
        action={waiting
          ? { label: t('Tiếp tục', 'Continue'), disabled: Boolean(busy), onClick: continueJob }
          : status && !tracking
            ? { label: t('Làm tiếp tệp khác', 'Start over'), onClick: () => { clearJob(); setSource('auto'); setFile(null); } }
            : { label: t('Tạo phụ đề', 'Create subtitles'), disabled: !file || locked, onClick: submit }}
        actionHint={waiting && expiry ? <p className={styles.expiry}>
          {t('Hết hạn lúc', 'Expires at')} <time dateTime={expiry.toISOString()}>
            {expiry.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
          </time>
        </p> : undefined}
        secondaryAction={tracking && !working ? { label: t('Hủy job', 'Cancel job'), disabled: Boolean(busy), onClick: cancel } : undefined}
        progress={label ? {
          label, working, percent: working ? status?.progress : undefined,
          error: status?.state === 'failed',
          onCancel: working ? cancel : undefined, cancelDisabled: Boolean(busy),
        } : undefined}
        result={ready ? {
          title: t('Video đã sẵn sàng.', 'Your video is ready.'),
          summary: ['MP4', status.result?.outputBytes ? `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(status.result.outputBytes / 1_000_000)} MB` : undefined,
            qualityLabel, qualityWarning].filter(Boolean).join(' · '),
          expiresAt: status.expiresAt,
          downloadLabel: t('Tải MP4', 'Download MP4'),
          onDownload: () => {
            if (Date.now() >= status.expiresAt) return;
            setIssue('');
            downloadForm.current?.requestSubmit();
          },
          onReset: () => { clearJob(); setSource('auto'); setFile(null); },
        } : undefined}
        error={issue}
        note={notice ? <span role="status">{notice}</span> : t(
          'MediaKit xử lý video trong hạ tầng của mình. Phụ đề được in cố định vào MP4.',
          'MediaKit processes the video within its own infrastructure. Subtitles are permanently burned into the MP4.',
        )}
      />
      {ready && <form ref={downloadForm} action="/api/video/result" method="post" target={downloadTarget} hidden>
        <input type="hidden" name="token" value={token.current} />
      </form>}
      <iframe title={t('Tệp MP4 xuất ra', 'Exported MP4')} name={downloadTarget} hidden
        sandbox="allow-same-origin allow-downloads" onLoad={event => {
          try {
            const content = event.currentTarget.contentDocument?.body?.textContent?.trim();
            if (!content || !ready) return;
            const body = JSON.parse(content);
            if (body?.errorCode === 'EXPIRED') setStatus({ ...status, state: 'expired' });
            setIssue(typeof body?.errorCode === 'string' ? { errorCode: body.errorCode } :
              t('Không thể tải MP4.', 'Could not download the MP4.'));
          } catch { setIssue(t('Không thể tải MP4.', 'Could not download the MP4.')); }
        }} />
    </>
  );
}

function InputFields({ input, disabled }: { input: SubtitleInput; disabled: boolean }) {
  const { t } = useLanguage();
  if (input.kind === 'quality_mode') return (
    <>
      <p>{t('Thời gian còn lại có thể không đủ cho mức dịch hiện tại. Hãy chọn mức nhẹ hơn để tiếp tục.',
        'The current quality level may exceed the remaining time. Choose a lighter mode to continue.')}</p>
      <SelectField label={t('Mức dịch', 'Translation quality')}>
        <select name="quality" required defaultValue="" disabled={disabled}>
          <option value="" disabled>{t('Chọn mức dịch', 'Choose a quality level')}</option>
          {input.options.map(mode => <option key={mode} value={mode}>{mode === 'fast'
            ? t('Nhanh', 'Fast') : t('Cân bằng', 'Balanced')}</option>)}
        </select>
      </SelectField>
    </>
  );
  return input.kind === 'source_language' ? (
    <SelectField label={t('Ngôn ngữ gốc', 'Source language')}>
      <select name="sourceLanguage" required defaultValue="" disabled={disabled}>
        <option value="" disabled>{t('Chọn ngôn ngữ', 'Choose a language')}</option>
        <option value="vi">{t('Tiếng Việt', 'Vietnamese')}</option>
        <option value="en">{t('Tiếng Anh', 'English')}</option>
        <option value="ja">{t('Tiếng Nhật', 'Japanese')}</option>
        <option value="other">{t('Ngôn ngữ khác', 'Other language')}</option>
      </select>
    </SelectField>
  ) : (
    <>
      {!!input.subtitleTracks?.length && <TrackSelect name="subtitleTrackId" tracks={input.subtitleTracks}
        label={t('Luồng phụ đề', 'Subtitle track')} disabled={disabled} />}
      {!!input.audioTracks?.length && <TrackSelect name="audioTrackId" tracks={input.audioTracks}
        label={t('Luồng âm thanh', 'Audio track')} disabled={disabled} />}
    </>
  );
}
