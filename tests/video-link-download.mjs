import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const sample = process.env.TEST_DIRECT_VIDEO_URL;
test('direct MP4 downloads unchanged and unsupported platforms stay local', { skip: !sample }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    let submissions = 0;
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().includes('/api/video?')) submissions++;
    });
    await page.goto((process.env.TEST_BASE_URL || 'http://localhost:3000') + '/video/download');
    const input = page.getByLabel('Liên kết video');
    const submit = page.getByRole('button', { name: 'Lấy video MP4' });
    for (const [provider, url] of [
      ['Facebook', 'https://www.facebook.com/reel/123'],
      ['TikTok', 'https://vm.tiktok.com/test/'],
    ]) {
      await input.fill(url);
      await page.getByText(`Nguồn ${provider} chưa được bật.`).waitFor();
      assert.equal(await submit.isDisabled(), true);
    }
    assert.equal(submissions, 0);
    await input.fill(sample);
    await submit.click();
    await page.getByText('MP4 đã sẵn sàng.').waitFor();
    assert.equal(await page.getByRole('progressbar').count(), 0);
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Tải MP4', exact: true }).click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), 'video.mp4');
    const file = await download.createReadStream();
    const hash = createHash('sha256');
    for await (const chunk of file) hash.update(chunk);
    const expected = createHash('sha256').update(Buffer.from(await (await fetch(sample)).arrayBuffer())).digest('hex');
    assert.equal(hash.digest('hex'), expected);
    assert.equal(submissions, 1);
  } finally {
    await browser.close();
  }
});
