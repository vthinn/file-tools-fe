import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const fixtures = process.env.TEST_VIDEO_MERGE_FIXTURES;

test('Workspace reorders clips by drag and downloads MP4 in displayed order', { skip: !fixtures }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/cong-cu/video');
    await page.getByRole('link', { name: /Ghép Video.*Ghép các clip/ }).click();
    await page.getByRole('heading', { name: 'Ghép Video', exact: true }).waitFor();
    await page.locator('input[type=file]').setInputFiles(['a.mp4', 'b.mp4', 'c.mp4'].map(name => join(fixtures, name)));
    const clips = page.getByRole('list', { name: 'Thứ tự clip' }).getByRole('listitem');
    await clips.nth(2).dragTo(clips.nth(0));
    await page.getByRole('button', { name: 'Đưa b.mp4 lên' }).press('Enter');
    assert.deepEqual((await clips.allTextContents()).map(row => row.slice(0, 5)), ['c.mp4', 'b.mp4', 'a.mp4']);
    await page.getByRole('button', { name: 'Đưa b.mp4 xuống' }).press('Space');
    assert.deepEqual((await clips.allTextContents()).map(row => row.slice(0, 5)), ['c.mp4', 'a.mp4', 'b.mp4']);
    await page.getByRole('button', { name: 'Ghép Video', exact: true }).click();
    const ready = page.getByRole('region', { name: 'Kết quả xử lý' });
    const downloading = page.waitForEvent('download');
    await ready.getByRole('button', { name: 'Tải MP4' }).click();
    const downloaded = await downloading;
    assert.equal(downloaded.suggestedFilename(), 'video-da-ghep.mp4');
    const bytes = await readFile(await downloaded.path());
    const result = await page.evaluate(async bytes => {
      const video = document.createElement('video');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'video/mp4' }));
      try {
        await new Promise((resolve, reject) => {
          video.onloadeddata = resolve;
          video.onerror = reject;
          video.src = url;
        });
        const colors = [];
        for (const time of [0.4, 1.4, 2.4]) {
          await new Promise(resolve => { video.onseeked = resolve; video.currentTime = time; });
          context.drawImage(video, 640, 360, 1, 1, 0, 0, 1, 1);
          const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
          colors.push(rgb.indexOf(Math.max(...rgb)));
        }
        return { size: [video.videoWidth, video.videoHeight], colors };
      } finally { URL.revokeObjectURL(url); }
    }, [...bytes]);
    assert.deepEqual(result, { size: [1280, 720], colors: [2, 0, 1] });
  } finally { await browser.close(); }
});
