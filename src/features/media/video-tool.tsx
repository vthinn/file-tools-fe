'use client';

import { useEffect, useRef, useState } from 'react';
import { ensureJobSession, sessionHint } from '../job-runtime/session-client';
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, presets, validRange, videoTools } from './contract';
import type { Preset, VideoOptions, VideoStatus } from './contract';

const labels = {
  queued: 'Đang chờ xử lý…',
  running: 'FFmpeg đang xử lý…',
  ready: 'Video đã sẵn sàng.',
  failed: 'Không thể xử lý video.',
  expired: 'Phiên xử lý đã hết hạn.',
  cancelled: 'Đã hủy job.',
};

const sizes = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

function fileSize(bytes: number) {
  return bytes >= 1_000_000
    ? `${sizes.format(bytes / 1_000_000)} MB`
    : `${sizes.format(bytes / 1000)} KB`;
}

async function requestJson<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Không thể kết nối với dịch vụ video.');
  return data;
}

function createToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, '0')).join('');
}

export default function VideoTool({ tool }: { tool: VideoOptions['tool'] }) {
  const picker = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const token = useRef('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('');
  const [preset, setPreset] = useState<Preset>('quality');
  const [status, setStatus] = useState<VideoStatus | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const pending = status?.state === 'queued' || status?.state === 'running';
  const locked = pending || Boolean(busy);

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
        setStatus(result);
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
    setStart('0');
    setEnd('');
    if (!/\.mp4$/i.test(next.name)) setError('Hãy chọn một tệp .mp4.');
    else if (!next.size || next.size > MAX_VIDEO_BYTES) setError('Chọn một tệp MP4 có dữ liệu, tối đa 250 MB.');
    else setFile(next);
  }

  async function submit() {
    if (locked || !file) return;
    const params = new URLSearchParams({ tool });
    if (tool === 'trim') {
      if (!start.trim() || !end.trim() || !validRange(Number(start), Number(end)) ||
          (duration && Number(end) > duration + 0.001)) {
        setError('Nhập hai mốc hợp lệ theo giây. Đoạn cắt cần dài ít nhất 0,1 giây và nằm trong video.');
        return;
      }
      params.set('start', start);
      params.set('end', end);
    } else params.set('preset', preset);

    if (!token.current || status) token.current = createToken();
    setStatus(null);
    setError('');
    setBusy('Đang tải video lên…');
    try {
      await ensureJobSession();
      const response = await fetch(`/api/video?${params}`, {
        method: 'POST',
        headers: {
          'X-Job-Token': token.current,
          'X-File-Name': encodeURIComponent(file.name),
          'Content-Type': 'application/octet-stream',
        },
        body: file,
      });
      if ([400, 408, 413, 422].includes(response.status)) token.current = '';
      const { expiresAt } = await requestJson<{ expiresAt: number }>(response);
      setStatus({ state: 'queued', expiresAt });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tải video lên.');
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
      setError(reason instanceof Error ? reason.message : 'Không thể hủy job.');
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
      link.download = tool === 'trim' ? 'video-da-cat.mp4' : 'video-da-nen.mp4';
      link.href = url;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tải video.');
    } finally { setBusy(''); }
  }

  return (
    <form className="mt-8 rounded-2xl border border-line bg-panel p-4 sm:p-7" noValidate
      onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className="rounded-xl border border-dashed border-line p-5 text-center"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (locked) return;
          if (event.dataTransfer.files.length === 1) choose(event.dataTransfer.files[0]);
          else setError('Chọn một video mỗi lượt.');
        }}>
        <input type="file" hidden accept=".mp4,video/mp4" ref={picker} onChange={(event) => {
          choose(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }} />
        <button type="button" className="action" disabled={locked} onClick={() => picker.current?.click()}>
          {file ? 'Đổi video' : 'Chọn video MP4'}
        </button>
        <p className="mt-3 break-all text-muted">{file ? `${file.name} · ${fileSize(file.size)}` :
          'Hoặc kéo thả MP4 H.264, âm thanh AAC nếu có. Tối đa 250 MB, 10 phút, 1080p và 60 FPS.'}</p>
      </div>
      {preview && (
        <video key={preview} ref={player} src={preview} controls playsInline preload="metadata"
          aria-label="Xem trước video nguồn" className="mt-5 max-h-[50vh] w-full rounded-xl bg-black"
          onLoadedMetadata={(event) => {
            const seconds = event.currentTarget.duration;
            if (!Number.isFinite(seconds)) return;
            setDuration(seconds);
            if (seconds > MAX_VIDEO_SECONDS + 0.01) setError('Video dài hơn 10 phút.');
            setEnd((Math.floor(Math.min(seconds, MAX_VIDEO_SECONDS) * 1000) / 1000).toString());
          }}
          onError={() => setError('Trình duyệt không phát được video xem trước. Máy chủ sẽ kiểm tra định dạng khi nhận tệp.')}
        />
      )}
      {tool === 'trim' && file && (
        <fieldset className="mt-5 grid gap-4 sm:grid-cols-2" disabled={locked}>
          {[
            { label: 'Mốc đầu (giây)', value: start, change: setStart },
            { label: 'Mốc cuối (giây)', value: end, change: setEnd },
          ].map(({ label, value, change }) => (
            <div key={label}>
              <label className="block font-semibold">
                {label}
                <input className="mt-2 w-full rounded-lg border border-line bg-[#0e1726] px-3 py-2"
                  type="number" min="0" max={duration || MAX_VIDEO_SECONDS} step="0.001" value={value}
                  onChange={(event) => { resetJob(); change(event.target.value); }} />
              </label>
              <button type="button" className="action secondary mt-2" disabled={!duration || locked} onClick={() => {
                if (!player.current) return;
                resetJob();
                change((Math.floor(player.current.currentTime * 1000) / 1000).toString());
              }}>Dùng vị trí đang phát</button>
            </div>
          ))}
        </fieldset>
      )}
      {tool === 'compress' && (
        <fieldset className="mt-5" disabled={locked}>
          <legend className="font-semibold">Mức nén</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {(Object.keys(presets) as Preset[]).map((id) => (
              <label key={id} className="rounded-lg border border-line p-3 has-checked:border-accent">
                <input className="mr-2 accent-emerald-300" type="radio" name="preset" value={id}
                  checked={preset === id} onChange={() => { resetJob(); setPreset(id); }} />
                <span className="font-semibold">{presets[id].title}</span>
                <span className="mt-1 block text-sm text-muted">{presets[id].description}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className="action" disabled={!file || locked || status?.state === 'ready' ||
          duration > MAX_VIDEO_SECONDS + 0.01}>{videoTools[tool].title}</button>
        {pending && <button type="button" className="action secondary" disabled={!!busy} onClick={() => void cancel()}>Hủy</button>}
        {status?.state === 'ready' &&
          <button type="button" className="action secondary" disabled={!!busy} onClick={() => void download()}>Tải MP4</button>}
        <span role="status">{busy || (status ? (status.error ?? labels[status.state]) : '')}</span>
      </div>
      {status?.state === 'running' && Boolean(status.progress) &&
        <progress className="mt-4 w-full" aria-label="Tiến trình xuất video" value={status.progress} max={100} />}
      {status?.result && (
        <p className="mt-4 text-muted">
          Tệp gốc {fileSize(status.result.inputBytes)} · Kết quả {fileSize(status.result.outputBytes)}
          {tool === 'compress' && status.result.outputBytes >= status.result.inputBytes && ' · Kết quả không nhỏ hơn bản gốc.'}
        </p>
      )}
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/50 bg-red-950/40 p-3 text-red-200">{error}</p>}
      <p className="mt-5 text-sm text-muted">Video được tải lên để FFmpeg xử lý. Kết quả có thể tải trong một giờ.</p>
      <p className="mt-2 text-sm text-muted">{sessionHint}</p>
    </form>
  );
}
