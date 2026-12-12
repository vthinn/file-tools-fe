'use client';

import { useLanguage } from '../../i18n/client';

import { useEffect, useState } from 'react';
import type { OcrLanguage } from './contract';

export function LanguageField({ value, onChange, disabled }: {
  value: OcrLanguage; onChange: (value: OcrLanguage) => void; disabled: boolean;
}) {
  const { m } = useLanguage();
  return <label className="conversion-field">{m("Ngôn ngữ")}<select value={value} disabled={disabled} onChange={event => onChange(event.target.value === 'vie+eng' ? 'vie+eng' : 'vie')}>
      <option value="vie">{m("Tiếng Việt")}</option>
      <option value="vie+eng">{m("Tiếng Việt và tiếng Anh")}</option>
    </select>
  </label>;
}

export function SourcePreview({ file, page }: { file: File; page?: string }) {
  const { m, t } = useLanguage();
  const [preview, setPreview] = useState<{ file: File; page?: string; url?: string; error?: string }>();
  const current = preview?.file === file && preview.page === page ? preview : undefined;
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    const timer = window.setTimeout(async () => {
      try {
        let blob: Blob;
        if (page) {
          const { rasterize } = await import('../pdf-images/raster');
          blob = (await rasterize(file, page, 72, 'png', 1, controller.signal)).blob;
        } else {
          const { imageThumbnails } = await import('../pdf-images/assemble');
          [blob] = await imageThumbnails([file], /\.png$/i.test(file.name) ? 'png' : 'jpg', 720);
        }
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview({ file, page, url });
      } catch (reason) {
        if (!controller.signal.aborted) setPreview({
          file, page, error: reason instanceof Error ? reason.message : 'Không thể xem trước tệp.',
        });
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, page]);
  return current?.url ? <img src={current.url} alt={page ? t(`Xem trước trang ${page}`, `Preview page ${page}`) : m("Xem trước ảnh OCR")}
    className="mx-auto max-h-96 max-w-full rounded border border-line object-contain" />
    : <p role="status" className="text-sm text-muted">{current?.error ? m(current.error) : m("Đang dựng bản xem trước…")}</p>;
}
