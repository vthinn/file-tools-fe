import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const fixture = process.env.TEST_VIDEO_AUDIO;
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const qa = process.env.TEST_AUDIO_QA_API;

test('Workspace discovers and downloads playable MP3 and WAV', { skip: !fixture }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    if (qa) {
      await page.route(/\/api\/(session|video(?:\/result)?)(?:\?|$)/, async route => {
        const url = new URL(route.request().url());
        await route.fulfill({ response: await route.fetch({ url: qa + url.pathname + url.search }) });
      });
    }
    await page.goto(base + '/cong-cu/video');
    await page.getByRole('link', { name: /Trích xuất âm thanh/ }).click();
    await page.locator('input[type=file]').setInputFiles(fixture);
    for (const [format, mime, width] of [['MP3', 'audio/mpeg', 1360], ['WAV', 'audio/wav', 390]]) {
      await page.setViewportSize({ width, height: 900 });
      await page.getByRole('radio', { name: new RegExp(format) }).check();
      assert.equal(await page.getByRole('button', { name: 'Tải MP3' }).count(), 0);
      await page.getByRole('button', { name: 'Trích xuất âm thanh', exact: true }).click();
      const downloadButton = page.getByRole('button', { name: 'Tải ' + format });
      await downloadButton.waitFor();
      const download = page.waitForEvent('download');
      const response = page.waitForResponse(res => new URL(res.url()).pathname === '/api/video/result');
      await downloadButton.click();
      const file = await download;
      assert.equal(file.suggestedFilename(), 'am-thanh-trich-xuat.' + format.toLowerCase());
      assert.equal((await response).headers()['content-type'], mime);
      assert.match((await response).headers()['content-disposition'], /^attachment/);
      const bytes = await readFile(await file.path());
      const playback = await page.evaluate(async ({ data, mime }) => {
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), char => char.charCodeAt(0))], { type: mime }));
        const audio = document.createElement('audio');
        audio.muted = true;
        audio.src = url;
        try {
          await audio.play();
          await new Promise(resolve => audio.addEventListener('timeupdate', resolve, { once: true }));
          return { duration: audio.duration, advanced: audio.currentTime > 0 };
        } finally {
          audio.pause();
          URL.revokeObjectURL(url);
        }
      }, { data: bytes.toString('base64'), mime });
      assert.ok(playback.advanced && Math.abs(playback.duration - 3) <= 0.15, JSON.stringify(playback));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    if (qa) {
      await page.getByText('Phiên xử lý đã hết hạn.', { exact: true }).waitFor({ timeout: 35_000 });
      assert.equal(await page.getByRole('button', { name: 'Tải WAV' }).count(), 0);
    }
  } finally {
    await browser.close();
  }
});

test('beta invite returns to Extract Audio', { skip: !(process.env.TEST_AUDIO_BETA_URL && process.env.TEST_AUDIO_BETA_CODE) }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    await page.goto(process.env.TEST_AUDIO_BETA_URL + '/video/extract-audio');
    assert.equal(new URL(page.url()).pathname, '/invite');
    assert.equal(new URL(page.url()).searchParams.get('next'), '/video/extract-audio');
    await page.getByLabel('Mã mời').fill(process.env.TEST_AUDIO_BETA_CODE);
    await page.getByRole('button', { name: 'Vào bản beta' }).click();
    await page.waitForURL('**/video/extract-audio');
    await page.getByRole('heading', { name: 'Trích xuất âm thanh', exact: true }).waitFor();
  } finally {
    await browser.close();
  }
});
