import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('downloads approved Facebook sample links on mobile', {
  skip: !process.env.TEST_FACEBOOK_FIXTURES,
}, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto((process.env.TEST_BASE_URL || 'http://localhost:3000') + '/video/download');
    const input = page.getByLabel('Liên kết video');
    for (const [label, link] of [
      ['Facebook Video', 'https://www.facebook.com/watch/?v=1001'],
      ['Facebook Reels', 'https://www.facebook.com/reel/1002/'],
      ['Link chia sẻ Facebook', 'https://fb.watch/VideoQA1/'],
      ['Link chia sẻ Facebook', 'https://www.facebook.com/share/r/ReelQA2/'],
    ]) {
      await input.fill(link);
      await page.getByText(label, { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Lấy video MP4' }).click();
      await page.getByText('MP4 đã sẵn sàng.').waitFor();
      assert.equal(await page.getByRole('progressbar').count(), 0);
      const pending = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Tải MP4', exact: true }).click();
      const download = await pending;
      assert.equal(download.suggestedFilename(), 'facebook-video.mp4');
      assert.equal(await download.failure(), null);
    }
    await input.fill('https://fb.watch/Unapproved/');
    await page.getByRole('button', { name: 'Lấy video MP4' }).click();
    await page.getByText('Video này chưa có nguồn MP4 được cấp quyền.').waitFor();
  } finally { await browser.close(); }
});
