import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const fixtures = process.env.TEST_VIDEO_CONVERT_FIXTURES;

test('Workspace converts MOV, AVI, MKV and WebM and downloads playable MP4', { skip: !fixtures }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/cong-cu/video');
    await page.getByRole('link', { name: /Chuyển sang MP4.*PowerPoint/ }).click();
    await page.getByRole('heading', { name: 'Chuyển sang MP4', exact: true }).waitFor();
    const picker = page.locator('input[type=file]');
    for (const format of ['mov', 'avi', 'mkv', 'webm']) {
      await picker.setInputFiles(join(fixtures, 'fixture.' + format));
      await page.getByText('Dùng cho PowerPoint', { exact: true }).waitFor();
      if (format === 'avi') {
        await page.getByRole('alert').filter({ hasText: 'Trình duyệt không phát được video xem trước' }).waitFor();
      }
      await page.getByRole('button', { name: 'Chuyển sang MP4', exact: true }).click();
      const ready = page.getByRole('region', { name: 'Kết quả xử lý' });
      await ready.getByRole('button', { name: 'Tải MP4' }).waitFor();
      const pending = page.waitForEvent('download');
      await ready.getByRole('button', { name: 'Tải MP4' }).click();
      const result = await pending;
      assert.equal(result.suggestedFilename(), 'video-da-chuyen.mp4');
      const bytes = await readFile(await result.path());
      const playback = await page.evaluate(data => new Promise((resolve, reject) => {
        const video = document.createElement('video');
        const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'video/mp4' }));
        video.onloadeddata = () => { URL.revokeObjectURL(url); resolve([video.videoWidth, video.videoHeight]); };
        video.onerror = () => { URL.revokeObjectURL(url); reject(new Error('MP4 không phát được')); };
        video.src = url;
      }), [...bytes]);
      assert.deepEqual(playback, [320, 240]);
      await ready.getByRole('button', { name: 'Làm tiếp tệp khác' }).click();
    }
  } finally {
    await browser.close();
  }
});
