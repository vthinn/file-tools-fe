import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const video = 'https://www.youtube.com/watch?v=abcdefghijk';
const expiresAt = Date.now() + 120_000;

async function withPage(run) {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ locale: 'vi-VN' });
    await page.route('**/api/session', route => route.fulfill({ json: {} }));
    await run(page);
  } finally {
    await browser.close();
  }
}

test('retries with the same token after a 503 and an equivalent YouTube URL', async () => {
  await withPage(async page => {
    const tokens = [];
    await page.route(/\/api\/video\?/, async route => {
      tokens.push(route.request().headers()['x-job-token']);
      if (tokens.length === 1) return route.fulfill({ status: 503, json: { error: 'Thử lại' } });
      return route.fulfill({ status: 202, json: { expiresAt } });
    });
    await page.route(/\/api\/video$/, route => route.fulfill({ json: { state: 'ready', expiresAt } }));
    await page.goto(base + '/video/youtube');
    const link = page.locator('input[type=url]');
    await link.fill(video);
    const submit = page.getByRole('button', { name: 'Lấy video MP4' });
    await submit.click();
    await page.getByText('Thử lại', { exact: true }).waitFor();
    await link.fill('https://youtu.be/abcdefghijk');
    await submit.click();
    await page.getByRole('button', { name: 'Tải MP4', exact: true }).waitFor();
    assert.equal(tokens.length, 2);
    assert.equal(tokens[0], tokens[1]);
  });
});

for (const [errorCode, message] of [
  ['VIDEO_LIMITS', 'Video cần dài tối đa 10 phút, tối đa 1080p và 60 FPS.'],
  ['VIDEO_AUDIO_MISSING', 'Video nguồn không có tiếng.'],
]) {
  test('shows ' + errorCode + ' for YouTube MP3', async () => {
    await withPage(async page => {
      await page.route(/\/api\/video\?/, route => route.fulfill({ status: 202, json: { expiresAt } }));
      await page.route(/\/api\/video$/, route => route.fulfill({ json: { state: 'failed', expiresAt, errorCode } }));
      await page.goto(base + '/video/youtube');
      await page.getByRole('radio', { name: /MP3/ }).check();
      await page.locator('input[type=url]').fill(video);
      await page.getByRole('button', { name: 'Lấy âm thanh MP3' }).click();
      await page.getByText(message, { exact: true }).waitFor();
    });
  });
}
