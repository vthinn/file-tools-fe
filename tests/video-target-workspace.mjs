import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const fixture = process.env.TEST_VIDEO_TARGET;
const qa = process.env.TEST_TARGET_QA_API;

test('Workspace validates a target in MB and downloads MP4 within the exact limit', { skip: !fixture }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    if (qa) {
      await page.route(/\/api\/(session|video(?:\/result)?)(?:\?|$)/, async route => {
        const url = new URL(route.request().url());
        await route.fulfill({ response: await route.fetch({ url: qa + url.pathname + url.search }) });
      });
    }
    await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/video/compress');
    await page.locator('input[type=file]').setInputFiles(fixture);
    await page.getByRole('radio', { name: /Theo dung lượng mục tiêu/ }).check();
    const max = page.getByRole('spinbutton', { name: 'Dung lượng tối đa (MB)' });
    const submit = page.getByRole('button', { name: 'Nén Video', exact: true });
    await page.getByRole('button', { name: '25 MB', exact: true }).click();
    assert.equal(await max.inputValue(), '25');
    assert.equal(await submit.isDisabled(), true);
    await page.getByText(/Video đã vừa dung lượng mục tiêu/).waitFor();
    await max.fill('0');
    assert.equal(await submit.isDisabled(), true);
    await max.fill('1');
    assert.equal(await submit.isEnabled(), true);
    const preview = page.getByLabel('Xem trước video nguồn');
    await page.waitForFunction(() => Number.isFinite(document.querySelector('video')?.duration));
    const sourceDuration = await preview.evaluate(video => video.duration);
    for (const width of [1360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    const posted = page.waitForRequest(request => request.method() === 'POST' && request.url().includes('/api/video?'));
    await submit.click();
    assert.equal(new URL((await posted).url()).searchParams.get('targetBytes'), '1000000');
    const downloadButton = page.getByRole('button', { name: 'Tải MP4' });
    await downloadButton.waitFor();
    const download = page.waitForEvent('download');
    await downloadButton.click();
    const file = await download;
    assert.equal(file.suggestedFilename(), 'video-da-nen.mp4');
    const bytes = await readFile(await file.path());
    assert.ok(bytes.length <= 1_000_000);
    const duration = await page.evaluate(async data => {
      const video = document.createElement('video');
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'video/mp4' }));
      try {
        await new Promise((resolve, reject) => {
          video.onloadeddata = resolve;
          video.onerror = reject;
          video.src = url;
        });
        return video.duration;
      } finally {
        URL.revokeObjectURL(url);
      }
    }, bytes.toString('base64'));
    assert.ok(Math.abs(duration - sourceDuration) <= 0.1);
    if (qa) {
      await page.getByText('Phiên xử lý đã hết hạn.', { exact: true }).waitFor({ timeout: 35_000 });
      assert.equal(await downloadButton.count(), 0);
    }
  } finally {
    await browser.close();
  }
});
