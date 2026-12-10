import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const fixtures = process.env.TEST_VIDEO_EDITS_FIXTURES;

test('rotate preview and muted comparison both download a playable MP4', { skip: !fixtures }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
    for (const tool of ['rotate', 'mute']) {
      const label = tool === 'rotate' ? 'Xoay Video' : 'Tắt tiếng Video';
      await page.goto(base + '/cong-cu/video');
      await page.getByRole('link', { name: new RegExp(label) }).click();
      await page.getByRole('heading', { level: 1, name: label }).waitFor();
      await page.locator('input[type=file]').setInputFiles(join(fixtures, 'landscape.mp4'));
      const preview = page.getByLabel('Xem trước video nguồn');
      await preview.waitFor();
      if (tool === 'rotate') {
        await page.getByRole('button', { name: 'Xoay phải 90°' }).click();
        await page.getByText('90° · Khung dọc').waitFor();
        await page.getByRole('button', { name: 'Đặt lại' }).click();
        assert.ok(await page.getByRole('button', { name: label, exact: true }).isDisabled());
        await page.getByRole('button', { name: 'Xoay phải 90°' }).click();
      } else {
        assert.equal(await preview.evaluate(video => video.muted), true);
        await page.getByLabel('Tắt âm thanh khi xem trước').uncheck();
        assert.equal(await preview.evaluate(video => video.muted), false);
      }
      await page.getByRole('button', { name: label, exact: true }).click();
      const waiting = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Tải MP4' }).click();
      const download = await waiting;
      assert.equal(download.suggestedFilename(), tool === 'rotate' ? 'video-da-xoay.mp4' : 'video-da-tat-tieng.mp4');
      const bytes = await readFile(await download.path());
      const size = await page.evaluate(data => new Promise((resolve, reject) => {
        const video = document.createElement('video');
        const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'video/mp4' }));
        video.onloadeddata = () => { URL.revokeObjectURL(url); resolve([video.videoWidth, video.videoHeight]); };
        video.onerror = () => { URL.revokeObjectURL(url); reject(new Error('MP4 không phát được')); };
        video.src = url;
      }), [...bytes]);
      assert.deepEqual(size, tool === 'rotate' ? [240, 320] : [320, 240]);
    }
  } finally { await browser.close(); }
});
