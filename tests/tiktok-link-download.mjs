import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('downloads configured TikTok video and short links on mobile', { skip: !process.env.TEST_TIKTOK_FIXTURES }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto((process.env.TEST_BASE_URL || 'http://localhost:3000') + '/video/download');
    const input = page.getByLabel('Liên kết video');
    const submit = page.getByRole('button', { name: 'Lấy video MP4' });
    await input.fill('https://www.tiktok.com/@fixture.one/photo/1001');
    await page.getByText('Dán liên kết của một video TikTok.').waitFor();
    assert.equal(await submit.isDisabled(), true);
    for (const [label, url] of [
      ['TikTok', 'https://www.tiktok.com/@fixture.one/video/1001'],
      ['Link TikTok rút gọn', 'https://vt.tiktok.com/Fixture02/'],
    ]) {
      await input.fill(url);
      await page.getByText(label, { exact: true }).waitFor();
      await submit.click();
      await page.getByText('MP4 đã sẵn sàng.').waitFor();
      assert.equal(await page.getByRole('progressbar').count(), 0);
      const pending = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Tải MP4', exact: true }).click();
      const download = await pending;
      assert.equal(download.suggestedFilename(), 'tiktok-video.mp4');
      assert.equal(await download.failure(), null);
    }
  } finally { await browser.close(); }
});
