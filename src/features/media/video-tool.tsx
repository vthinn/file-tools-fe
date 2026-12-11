'use client';

import { englishTools } from '../../i18n/catalog';
import { useLanguage } from '../../i18n/client';

import type { PointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { ToolWorkspace } from '../../components/tool-workspace';
import { ensureJobSession, sessionHint } from '../job-runtime/session-client';
import { audioOutputs, BYTES_PER_MB, validTargetBytes, MAX_MERGE_CLIPS, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, MIN_TRIM_SECONDS, MP4_SOURCE_FORMATS, ROTATION_ANGLES, VIDEO_FRAMES, reframeGeometry, mp4SourceFormat, presets, validRange } from './contract';
import { videoToolNames } from './tool-names';
import type { AudioFormat, ReframeOptions, VideoAspect, Preset, VideoOptions, VideoStatus } from './contract';

const englishJobStates = {
  queued: 'Queued', running: 'Processing video…', ready: 'Your video is ready.',
  failed: 'Video processing failed.', expired: 'The job has expired.', cancelled: 'Job cancelled.',
};

const englishVideoMessages: Record<string, string> = {
  'Đang tải video lên…': 'Uploading video…',
  'Đang hủy…': 'Cancelling…',
  'Đang chuẩn bị tải xuống…': 'Preparing download…',
};

const labels = {
  queued: 'Đang chờ xử lý…',
  running: 'FFmpeg đang xử lý…',
  ready: 'Video đã sẵn sàng.',
  failed: 'Không thể xử lý video.',
  expired: 'Phiên xử lý đã hết hạn.',
  cancelled: 'Đã hủy job.',
};

const sizesByLocale = {
  vi: new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }),
  en: new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }),
};

function localizedSize(bytes: number, sizes: Intl.NumberFormat) {
  return bytes >= 1_000_000
    ? `${sizes.format(bytes / 1_000_000)} MB`
    : `${sizes.format(bytes / 1000)} KB`;
}

class VideoRequestError extends Error {
  constructor(message: string, readonly english?: string) {
    super(message);
  }
}

async function requestJson<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) {
    const { limit, limitMB } = data.errorParams ?? {};
    const messages: Record<string, string> = {
      QUOTA_ACTIVE_LIMIT: `This session already has ${limit ?? 2} active jobs. Wait for one to finish.`,
      QUOTA_HOURLY_LIMIT: `This session has reached its limit of ${limit ?? 12} uploads per hour.`,
      VIDEO_TOO_LARGE: `Video exceeds the ${limitMB ?? 250} MB limit.`,
    };
    throw new VideoRequestError(data.error ?? 'Không thể kết nối với dịch vụ video.',
      messages[data.errorCode]);
  }
  return data;
}

function createToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, '0')).join('');
}

export default function VideoTool({ tool }: { tool: VideoOptions['tool'] }) {
  const { t, m, locale } = useLanguage();
  const fileSize = (bytes: number) => localizedSize(bytes, sizesByLocale[locale]);
  const reframing = tool === 'reframe';
  const [frame, setFrame] = useState<ReframeOptions>({
    tool: 'reframe', aspect: '16:9', mode: 'fit', anchorX: 0.5, anchorY: 0.5,
  });
  const frameDrag = useRef<{ x: number; y: number; anchorX: number; anchorY: number } | null>(null);
  const rotating = tool === 'rotate';
  const muting = tool === 'mute';
  const [degrees, setDegrees] = useState(0);
  const [sourceSize, setSourceSize] = useState<{ width: number; height: number } | null>(null);
  const aspect = sourceSize ? sourceSize.width / sourceSize.height : 0;
  const [mutePreview, setMutePreview] = useState(true);
  const [playing, setPlaying] = useState(false);
  const quarterTurn = degrees === 90 || degrees === 270;
  const dimensions = VIDEO_FRAMES[frame.aspect];
  const geometry = reframing && aspect ? reframeGeometry(aspect, frame) : null;
  const previewAspect = reframing ? dimensions.width / dimensions.height : aspect ? (quarterTurn ? 1 / aspect : aspect) : 16 / 9;
  const merging = tool === 'merge';
  const extracting = tool === 'extract-audio';
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');
  const converting = tool === 'convert-mp4';
  const player = useRef<HTMLVideoElement>(null);
  const token = useRef('');
  const dragged = useRef<number | null>(null);
  const [clips, setClips] = useState<File[]>([]);
  const [clipDurations, setClipDurations] = useState(new Map<File, number>());
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('');
  const [preset, setPreset] = useState<Preset | 'target'>('quality');
  const [targetEnabled, setTargetEnabled] = useState(false);
  const [targetMB, setTargetMB] = useState('10');
  const [status, setStatus] = useState<VideoStatus | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | VideoRequestError>('');
  const pending = status?.state === 'queued' || status?.state === 'running';
  const locked = pending || Boolean(busy);
  const targeting = tool === 'compress' && preset === 'target';
  const targetBytes = Number(targetMB) * BYTES_PER_MB;
  const validTarget = /^[0-9]+$/.test(targetMB) && validTargetBytes(targetBytes);
  const alreadyFits = !!file && validTarget && file.size <= targetBytes;

  useEffect(() => {
    if (tool !== 'compress') return;
    const controller = new AbortController();
    void fetch('/api/capabilities', { signal: controller.signal, cache: 'no-store' })
      .then(async response => response.ok && (await response.json()).videoTargetCompression === true)
      .then(enabled => { if (!controller.signal.aborted) setTargetEnabled(enabled); })
      .catch(() => {});
    return () => controller.abort();
  }, [tool]);

  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const result = await requestJson<VideoStatus>(await fetch('/api/video', {
          headers: { 'X-Job-Token': token.current }, signal: controller.signal, cache: 'no-store',
        }));
        if (controller.signal.aborted) return;
        setStatus(current => current?.state === 'cancelled' ? current : result);
        setError('');
        if (result.state !== 'queued' && result.state !== 'running') return;
      } catch {
        if (controller.signal.aborted) return;
        setError('Mất kết nối khi kiểm tra trạng thái. Đang thử lại…');
      }
      timer = window.setTimeout(poll, 1250);
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [pending]);

  useEffect(() => {
    if (status?.state !== 'ready') return;
    const timer = window.setTimeout(() => setStatus({ state: 'expired', expiresAt: status.expiresAt }),
      Math.max(0, status.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [status]);

  function resetJob() {
    token.current = '';
    setStatus(null);
    setError('');
  }

  function choose(next: File | undefined) {
    if (!next || locked) return;
    resetJob();
    setFile(null);
    setDuration(0);
    setDegrees(0);
    setSourceSize(null);
    setMutePreview(true);
    setPlaying(false);
    setStart('0');
    setEnd('');
    if (!(converting ? mp4SourceFormat(next.name) : /\.mp4$/i.test(next.name))) {
      setError(converting ? 'Hãy chọn MP4, MOV, AVI, MKV hoặc WebM.' : 'Hãy chọn một tệp .mp4.');
    }
    else if (!next.size || next.size > MAX_VIDEO_BYTES) setError('Chọn một video có dữ liệu, tối đa 250 MB.');
    else setFile(next);
  }

  const totalBytes = clips.reduce((total, clip) => total + clip.size, 0);
  const totalDuration = clips.reduce((total, clip) => total + (clipDurations.get(clip) ?? 0), 0);

  function chooseClips(selected: File[]) {
    if (locked || !selected.length) return;
    const next = [...clips, ...selected];
    if (next.length > MAX_MERGE_CLIPS || next.some(clip => !clip.size || !/\.mp4$/i.test(clip.name)) ||
        next.reduce((total, clip) => total + clip.size, 0) > MAX_VIDEO_BYTES) {
      setError('Chọn tối đa 5 clip MP4 có dữ liệu, tổng cộng không quá 250 MB.');
      return;
    }
    resetJob();
    setClips(next);
    if (!file) setFile(next[0]);
  }

  function moveClip(from: number, to: number) {
    if (locked || from === to || from < 0 || to < 0 || from >= clips.length || to >= clips.length) return;
    const ordered = [...clips];
    const [clip] = ordered.splice(from, 1);
    ordered.splice(to, 0, clip);
    resetJob();
    setClips(ordered);
  }

  function removeClip(index: number) {
    const removed = clips[index];
    const remaining = clips.filter((_, position) => position !== index);
    resetJob();
    setClips(remaining);
    setClipDurations(previous => {
      const next = new Map(previous);
      next.delete(removed);
      return next;
    });
    if (file === removed) {
      setFile(remaining[0] ?? null);
      setDuration(0);
    }
  }

  function updateFrame(change: Partial<ReframeOptions>) {
    resetJob();
    setFrame(previous => ({ ...previous, ...change }));
  }

  function dragFrame(event: PointerEvent<HTMLDivElement>) {
    if (!frameDrag.current || !geometry || locked || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const moveX = (geometry.scaledWidth - geometry.width) * rect.width / geometry.width;
    const moveY = (geometry.scaledHeight - geometry.height) * rect.height / geometry.height;
    const origin = frameDrag.current;
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    updateFrame({
      anchorX: moveX > 0 ? clamp(origin.anchorX - (event.clientX - origin.x) / moveX) : origin.anchorX,
      anchorY: moveY > 0 ? clamp(origin.anchorY - (event.clientY - origin.y) / moveY) : origin.anchorY,
    });
  }

  async function submit() {
    if (locked || !file) return;
    if (merging && (clips.length < 2 || totalDuration > MAX_VIDEO_SECONDS + 0.01)) return;
    const params = new URLSearchParams({ tool });
    if (reframing) {
      if (aspect && !geometry) return;
      params.set('aspect', frame.aspect);
      params.set('mode', frame.mode);
      params.set('anchorX', String(frame.anchorX));
      params.set('anchorY', String(frame.anchorY));
    }
    if (rotating) {
      if (!ROTATION_ANGLES.some(angle => angle === degrees)) return;
      params.set('degrees', String(degrees));
    }
    if (tool === 'trim') {
      if (!start.trim() || !end.trim() || !validRange(Number(start), Number(end)) ||
          (duration && Number(end) > duration + 0.001)) {
        setError('Nhập hai mốc hợp lệ theo giây. Đoạn cắt cần dài ít nhất 0,1 giây và nằm trong video.');
        return;
      }
      params.set('start', start);
      params.set('end', end);
    } else if (tool === 'compress') {
      if (targeting) {
        if (!targetEnabled || !validTarget || alreadyFits) return;
        params.set('targetBytes', String(targetBytes));
      }
      params.set('preset', preset);
    }

    if (extracting) params.set('format', audioFormat);

    if (!token.current || status) token.current = createToken();
    setStatus(null);
    setError('');
    setBusy('Đang tải video lên…');
    try {
      await ensureJobSession();
      const headers: Record<string, string> = { 'X-Job-Token': token.current };
      let body: File | FormData = file;
      if (merging) {
        const form = new FormData();
        clips.forEach(clip => form.append('files', clip));
        body = form;
      } else {
        headers['X-File-Name'] = encodeURIComponent(file.name);
        headers['Content-Type'] = 'application/octet-stream';
      }
      const response = await fetch(`/api/video?${params}`, {
        method: 'POST',
        headers,
        body,
      });
      if ([400, 408, 413, 422].includes(response.status)) token.current = '';
      const { expiresAt } = await requestJson<{ expiresAt: number }>(response);
      setStatus({ state: 'queued', expiresAt });
    } catch (reason) {
      setError(reason instanceof VideoRequestError ? reason : reason instanceof Error ? reason.message : 'Không thể tải video lên.');
    } finally {
      setBusy('');
    }
  }

  async function cancel() {
    setBusy('Đang hủy…');
    try {
      const result = await requestJson<VideoStatus>(await fetch('/api/video', {
        method: 'DELETE', headers: { 'X-Job-Token': token.current },
      }));
      setStatus(result);
    } catch (reason) {
      setError(reason instanceof VideoRequestError ? reason : reason instanceof Error ? reason.message : 'Không thể hủy job.');
    } finally { setBusy(''); }
  }

  async function download() {
    setBusy('Đang chuẩn bị tải xuống…');
    setError('');
    try {
      const response = await fetch('/api/video/result', { headers: { 'X-Job-Token': token.current } });
      if (!response.ok) await requestJson(response);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.download = tool === 'extract-audio' ? audioOutputs[audioFormat].filename : {
        trim: 'video-da-cat.mp4', compress: 'video-da-nen.mp4', 'convert-mp4': 'video-da-chuyen.mp4',
        merge: 'video-da-ghep.mp4', reframe: 'video-da-doi-khung.mp4', rotate: 'video-da-xoay.mp4', mute: 'video-da-tat-tieng.mp4',
      }[tool];
      link.href = url;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (reason) {
      setError(reason instanceof VideoRequestError ? reason : reason instanceof Error ? reason.message : 'Không thể tải kết quả.');
    } finally { setBusy(''); }
  }

  const max = Math.min(duration, MAX_VIDEO_SECONDS);
  const startPercent = max ? Math.max(0, Math.min(100, Number(start) / max * 100)) : 0;
  const endPercent = max ? Math.max(0, Math.min(100, Number(end) / max * 100)) : 0;
  const result = status?.state === 'ready' ? status.result : undefined;
  const reduction = result && result.inputBytes > 0
    ? Math.round((1 - result.outputBytes / result.inputBytes) * 100) : 0;

  return (
    <ToolWorkspace
      dropzone={{
        accept: converting ? MP4_SOURCE_FORMATS.map(format => '.' + format).join(',') : '.mp4,video/mp4',
        disabled: locked,
        multiple: merging,
        replaceLabel: merging ? m("Thêm clip") : undefined,
        files: merging ? clips.map(clip => clip.name) : file ? [`${file.name} · ${fileSize(file.size)}`] : [],
        hint: merging ? m("Kéo thả từ 2 đến 5 clip MP4, tổng tối đa 250 MB và 10 phút.") : converting ? m("MP4, MOV, AVI, MKV hoặc WebM · tối đa 250 MB, 10 phút, 1080p và 60 FPS.")
          : m("Kéo thả MP4 H.264, tối đa 250 MB, 10 phút, 1080p và 60 FPS."),
        onFiles: files => {
          if (merging) chooseClips(files);
          else if (files.length === 1) choose(files[0]);
          else setError('Chọn một video mỗi lượt.');
        },
      }}
      preview={preview && (
        <div>
          <div className={rotating || reframing ? 'relative mx-auto overflow-hidden rounded-lg bg-black' : undefined}
            data-testid={reframing ? 'reframe-preview' : undefined}
            style={rotating || reframing ? {
              aspectRatio: previewAspect, width: `min(100%, ${50 * previewAspect}vh)`,
              touchAction: reframing && frame.mode === 'fill' ? 'none' : undefined,
            } : undefined}
            onPointerDown={event => {
              if (!reframing || frame.mode !== 'fill' || !geometry || locked || event.button !== 0) return;
              frameDrag.current = { x: event.clientX, y: event.clientY, anchorX: frame.anchorX, anchorY: frame.anchorY };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={dragFrame}
            onLostPointerCapture={() => { frameDrag.current = null; }}>
            <video key={preview} ref={player} src={preview} controls={!rotating && !reframing} muted={muting && mutePreview}
              playsInline preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
              aria-label={t('Xem trước video nguồn', 'Source video preview')} className={rotating ? 'absolute left-1/2 top-1/2 max-w-none object-contain' : reframing ? 'absolute max-w-none' : 'workspace-video'}
              style={rotating ? {
                width: quarterTurn ? `${100 / previewAspect}%` : '100%',
                height: quarterTurn ? `${100 * previewAspect}%` : '100%',
                transform: `translate(-50%, -50%) rotate(${degrees}deg)`,
              } : geometry ? {
                width: `${100 * geometry.scaledWidth / geometry.width}%`,
                height: `${100 * geometry.scaledHeight / geometry.height}%`,
                left: `${-100 * geometry.left / geometry.width}%`,
                top: `${-100 * geometry.top / geometry.height}%`,
              } : undefined}
              onLoadedMetadata={event => {
                const { duration: seconds, videoWidth, videoHeight } = event.currentTarget;
                if (videoWidth && videoHeight) setSourceSize({ width: videoWidth, height: videoHeight });
                if (!Number.isFinite(seconds)) return;
                setDuration(seconds);
                if (merging && file) setClipDurations(previous => new Map(previous).set(file, seconds));
                if (seconds > MAX_VIDEO_SECONDS + 0.01) setError('Video dài hơn 10 phút.');
                setEnd((Math.floor(Math.min(seconds, MAX_VIDEO_SECONDS) * 1000) / 1000).toString());
              }}
              onError={() => setError('Trình duyệt không phát được video xem trước. Máy chủ sẽ kiểm tra định dạng khi nhận tệp.')}
            />
          </div>
          {(rotating || reframing) && <button type="button" className="action secondary mt-2" onClick={() => {
            const video = player.current;
            if (video?.paused) void video.play().catch(() => setError('Không phát được video xem trước.'));
            else video?.pause();
          }}>{playing ? m("Tạm dừng") : m("Phát xem trước")}</button>}
        </div>
      )}
      settings={reframing ? (
        <fieldset disabled={locked} className="grid gap-3">
          <legend>{m("Khung đầu ra")}</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(VIDEO_FRAMES) as VideoAspect[]).map(option => (
              <button key={option} type="button" className="action secondary" aria-pressed={frame.aspect === option}
                onClick={() => updateFrame({ aspect: option, anchorX: 0.5, anchorY: 0.5 })}>{option}</button>
            ))}
          </div>
          <p>{dimensions.width} × {dimensions.height} px</p>
          {geometry && sourceSize &&
            (geometry.scaledWidth > sourceSize.width || geometry.scaledHeight > sourceSize.height) &&
            <p className="text-sm text-muted">{m("Video được phóng lớn và có thể trông kém sắc nét.")}</p>}
          <label className="flex gap-2">
            <input type="radio" name="reframe-mode" checked={frame.mode === 'fit'} onChange={() => updateFrame({ mode: 'fit' })} />{m("Giữ đủ hình")}</label>
          <label className="flex gap-2">
            <input type="radio" name="reframe-mode" checked={frame.mode === 'fill'} onChange={() => updateFrame({ mode: 'fill' })} />{m("Cắt đầy khung")}</label>
          {frame.mode === 'fill' && <div className="grid gap-2">
            <p className="text-sm text-muted">{m("Kéo trong bản xem trước hoặc chỉnh vị trí cắt bằng thanh trượt.")}</p>
            <label className="grid gap-1">{m("Vị trí ngang")}<input type="range" min={0} max={1} step={0.01} value={frame.anchorX}
                disabled={!geometry || geometry.scaledWidth === geometry.width}
                onChange={event => updateFrame({ anchorX: Number(event.target.value) })} />
            </label>
            <label className="grid gap-1">{m("Vị trí dọc")}<input type="range" min={0} max={1} step={0.01} value={frame.anchorY}
                disabled={!geometry || geometry.scaledHeight === geometry.height}
                onChange={event => updateFrame({ anchorY: Number(event.target.value) })} />
            </label>
            <button type="button" className="action secondary" onClick={() => updateFrame({ anchorX: 0.5, anchorY: 0.5 })}>{m("Căn giữa")}</button>
          </div>}
          {aspect > 0 && !geometry && <p role="alert">{m("Tỷ lệ nguồn quá lớn cho khung này.")}</p>}
        </fieldset>
      ) : rotating ? (
        <fieldset disabled={locked} className="grid gap-3">
          <legend>{m("Góc xoay")}</legend>
          <div className="flex flex-wrap gap-2">
            {[[270, m("Xoay trái 90°")], [90, m("Xoay phải 90°")], [180, m("Xoay 180°")], [0, m("Đặt lại")]].map(([amount, label]) =>
              <button key={label} type="button" className="action secondary" onClick={() => {
                resetJob();
                setDegrees(angle => amount === 0 ? 0 : (angle + Number(amount)) % 360);
              }}>{m(String(label))}</button>
            )}
          </div>
          <p role="status">{degrees}°{aspect ? ` · ${previewAspect === 1 ? m("Khung vuông") : previewAspect > 1 ? m("Khung ngang") : m("Khung dọc")}` : ''}</p>
        </fieldset>
      ) : muting ? (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={mutePreview} onChange={event => setMutePreview(event.target.checked)} />{m("Tắt âm thanh khi xem trước")}</label>
      ) : merging ? (
        <fieldset disabled={locked} className="grid gap-3">
          <legend>{m("Thứ tự clip")}</legend>
          <ol className="grid gap-2" aria-label={m("Thứ tự clip")}>
            {clips.map((clip, index) => (
              <li key={index} draggable={!locked}
                className="grid gap-2 rounded-md border border-line p-2"
                onDragStart={event => { dragged.current = index; event.dataTransfer.setData('text/plain', String(index)); }}
                onDragOver={event => event.preventDefault()}
                onDrop={event => {
                  event.preventDefault();
                  if (dragged.current !== null) moveClip(dragged.current, index);
                  dragged.current = null;
                }}
                onDragEnd={() => { dragged.current = null; }}>
                <button type="button" className="break-all text-left" aria-pressed={file === clip}
                  onClick={() => { if (file !== clip) { setDuration(0); setFile(clip); } }}>
                  {clip.name} · {fileSize(clip.size)}
                </button>
                <div className="flex flex-wrap gap-3 text-sm">
                  <button type="button" disabled={index === 0} aria-label={t(`Đưa ${clip.name} lên`, `Move ${clip.name} up`)} onClick={() => moveClip(index, index - 1)}>{m("Lên")}</button>
                  <button type="button" disabled={index === clips.length - 1} aria-label={t(`Đưa ${clip.name} xuống`, `Move ${clip.name} down`)} onClick={() => moveClip(index, index + 1)}>{m("Xuống")}</button>
                  <button type="button" aria-label={t(`Bỏ ${clip.name}`, `Remove ${clip.name}`)} onClick={() => removeClip(index)}>{m("Bỏ")}</button>
                </div>
              </li>
            ))}
          </ol>
          <p className="text-sm text-muted">{fileSize(totalBytes)} · {clipDurations.size === clips.length
            ? t(`${totalDuration.toFixed(1)} giây`, `${totalDuration.toFixed(1)} seconds`) : m("Chọn từng clip để xem trước và đọc thời lượng.")}</p>
          {totalDuration > MAX_VIDEO_SECONDS + 0.01 && <p role="alert">{m("Tổng thời lượng vượt quá 10 phút.")}</p>}
          <p className="text-sm text-muted">{m("Đầu ra MP4 ngang 16:9, 1280 × 720, 30 FPS.")}</p>
        </fieldset>
      ) : extracting ? (
        <fieldset className="grid gap-2" disabled={locked}>
          <legend>{m("Định dạng âm thanh")}</legend>
          {(['mp3', 'wav'] as const).map(format => (
            <label key={format} className="video-option">
              <input type="radio" name="audio-format" value={format} checked={audioFormat === format}
                onChange={() => { resetJob(); setAudioFormat(format); }} />
              <span className="font-semibold">{format.toUpperCase()}</span>
              <span>{format === 'mp3' ? m("Tệp nhỏ để chia sẻ.") : m("PCM 16-bit để chỉnh sửa âm thanh.")}</span>
            </label>
          ))}
          <p className="text-sm text-muted">{m("Trích toàn bộ track AAC mặc định. Nếu nguồn không đánh dấu track mặc định, công cụ dùng track AAC đầu tiên.")}</p>
        </fieldset>
      ) : converting ? (
        <div className="grid gap-2">
          <p className="font-semibold">{m("Dùng cho PowerPoint")}</p>
          <p className="text-sm text-muted">{m("Đầu ra MP4 dùng H.264 và AAC khi nguồn có tiếng.")}</p>
        </div>
      ) : tool === 'trim' ? (
        <fieldset className="grid gap-4" disabled={locked}>
          {max > 0.1 && (
            <div className="video-timeline">
              <div className="video-timeline-track" aria-hidden>
                <span style={{ left: `${startPercent}%`, right: `${100 - Math.max(startPercent, endPercent)}%` }} />
              </div>
              <div className="video-timeline-sliders">
                <label>{m("Chọn điểm đầu")}<input type="range" min={0} max={max} step={0.1} value={Math.min(max, Math.max(0, Number(start)))}
                    onChange={event => {
                      resetJob();
                      setStart(String(Math.max(0, Math.min(Number(event.target.value), Number(end) - MIN_TRIM_SECONDS))));
                    }} />
                </label>
                <label>{m("Chọn điểm cuối")}<input type="range" min={0} max={max} step={0.1} value={Math.min(max, Math.max(0, Number(end)))}
                    onChange={event => {
                      resetJob();
                      setEnd(String(Math.min(max, Math.max(Number(start) + MIN_TRIM_SECONDS, Number(event.target.value)))));
                    }} />
                </label>
              </div>
            </div>
          )}
          {[
            { label: m("Mốc đầu (giây)"), button: m("Đặt mốc đầu tại vị trí phát"), value: start, change: setStart },
            { label: m("Mốc cuối (giây)"), button: m("Đặt mốc cuối tại vị trí phát"), value: end, change: setEnd },
          ].map(({ label, button, value, change }) => (
            <div key={label}>
              <label className="conversion-field">{m(label)}
                <input type="number" min="0" max={duration || MAX_VIDEO_SECONDS} step="0.001"
                  value={value} onChange={event => { resetJob(); change(event.target.value); }} />
              </label>
              <button type="button" className="action secondary mt-2" disabled={!duration || locked} onClick={() => {
                if (!player.current) return;
                resetJob();
                change((Math.floor(player.current.currentTime * 1000) / 1000).toString());
              }}>{m(button)}</button>
            </div>
          ))}
        </fieldset>
      ) : (
        <fieldset disabled={locked} className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">{t('Mức nén', 'Compression mode')}</legend>
          {(Object.keys(presets) as Preset[]).map(id => (
            <label key={id} className="video-option">
              <input type="radio" name="preset" value={id}
                checked={preset === id} onChange={() => { resetJob(); setPreset(id); }} />
              <span className="font-semibold">{t(presets[id].title, id === 'quality' ? 'Keep quality' : 'Smaller file')}</span>
              <span>{t(presets[id].description, id === 'quality' ? 'Keep the original resolution and prioritize detail.' : 'Use stronger compression with a 720p limit.')}</span>
            </label>
          ))}
          {targetEnabled && (
            <label className="video-option">
              <input type="radio" name="preset" value="target" checked={targeting}
                onChange={() => { resetJob(); setPreset('target'); }} />
              <span className="font-semibold">{t('Theo dung lượng mục tiêu', 'Target file size')}</span>
              <span>{t('Đặt kích thước tối đa cho video tải xuống.', 'Set the maximum download size.')}</span>
            </label>
          )}
          {targeting && (
            <div className="grid gap-2">
              <label className="grid gap-1">
                {t('Dung lượng tối đa (MB)', 'Maximum size (MB)')}
                <input className="rounded-lg border border-line bg-canvas px-3 py-2" type="number" min={1} max={250} step={1} inputMode="numeric"
                  value={targetMB} onChange={event => { resetJob(); setTargetMB(event.target.value); }} />
              </label>
              <div className="flex flex-wrap gap-2">
                {[10, 25].map(mb => (
                  <button key={mb} type="button" className="action secondary" aria-pressed={targetMB === String(mb)}
                    onClick={() => { resetJob(); setTargetMB(String(mb)); }}>{mb} MB</button>
                ))}
              </div>
              <p role="status">{!validTarget ? t('Nhập số nguyên từ 1 đến 250 MB.', 'Enter a whole number from 1 to 250 MB.')
                : alreadyFits ? t('Video đã vừa dung lượng mục tiêu. Bạn có thể dùng tệp gốc.', 'The original already fits the target size.')
                : `${t('Tệp nguồn', 'Source')} ${file ? fileSize(file.size) : t('chưa chọn', 'not selected')} · ${t('Mục tiêu tối đa', 'Maximum target')} ${fileSize(targetBytes)}`}</p>
            </div>
          )}
        </fieldset>
      )}
      action={{
        label: t(videoToolNames[tool], englishTools[`/video/${tool}`][0]),
        disabled: !file || locked || (targeting && (!targetEnabled || !validTarget || alreadyFits)) || (rotating && degrees === 0) || (reframing && !!aspect && !geometry) || duration > MAX_VIDEO_SECONDS + 0.01 ||
          (merging && (clips.length < 2 || totalDuration > MAX_VIDEO_SECONDS + 0.01)),
        onClick: () => void submit(),
      }}
      progress={busy || (status && status.state !== 'ready') ? {
        label: busy ? t(busy, englishVideoMessages[busy] ?? busy) : status?.error || (status ? t(labels[status.state], englishJobStates[status.state]) : ''),
        working: pending || Boolean(busy),
        percent: status?.state === 'running' ? status.progress : undefined,
        error: !busy && status?.state === 'failed',
        onCancel: pending ? () => void cancel() : undefined,
        cancelDisabled: Boolean(busy),
      } : undefined}
      result={status?.state === 'ready' ? {
        title: extracting ? m("Âm thanh đã sẵn sàng.") : t(labels.ready, 'Your video is ready.'),
        summary: result?.inputHadAudio === false ? m("Video nguồn đã không có âm thanh.") : result ? `${tool === 'compress' && reduction > 0 ? `Giảm ${reduction}% · ` : ''}${fileSize(result.inputBytes)} → ${fileSize(result.outputBytes)}${targeting ? ` · Mục tiêu ${fileSize(targetBytes)}` : ''}${tool === 'compress' && result.outputBytes >= result.inputBytes ? m("· Kết quả không nhỏ hơn bản gốc.") : ''}` : undefined,
        expiresAt: status.expiresAt,
        downloadLabel: `${t('Tải', 'Download')} ${extracting ? audioFormat.toUpperCase() : 'MP4'}`,
        onDownload: () => void download(),
        onReset: () => { resetJob(); setClips([]); setClipDurations(new Map()); setFile(null); setDegrees(0); setSourceSize(null); setMutePreview(true); setPlaying(false); setDuration(0); setStart('0'); setEnd(''); },
        disabled: Boolean(busy),
      } : undefined}
      error={error instanceof VideoRequestError ? t(error.message, error.english ?? m(error.message)) : error}
      note={t(`Video được tải lên để xử lý. ${sessionHint}`, 'Video is uploaded for processing. Each session supports two active jobs and 12 uploads per hour.')}
    />
  );
}
