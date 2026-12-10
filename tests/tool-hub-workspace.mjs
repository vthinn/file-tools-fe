import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const launch = () => chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

test('hub searches without accents, filters, shows experiments and remembers opened tools', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    await page.goto(base);
    await page.getByText('Lượt còn lại trong giờ').waitFor();
    const start = page.getByRole('link', { name: /Gộp PDF.*Ghép nhiều/ });
    await start.waitFor();
    await page.keyboard.press('Control+k');
    const search = page.getByRole('searchbox', { name: 'Tìm công cụ' });
    assert.equal(await search.evaluate(node => node === document.activeElement), true);
    await search.fill('giu so 0');
    await page.getByRole('link', { name: /PDF sang Excel.*số 0/ }).waitFor();
    await search.press('Escape');
    assert.equal(await search.inputValue(), '');
    await page.getByRole('button', { name: 'OCR', exact: true }).click();
    await page.getByRole('link', { name: /Thử nghiệm.*PDF scan sang Excel/ }).waitFor();
    await page.getByRole('button', { name: 'Video', exact: true }).click();
    const trim = page.getByRole('link', { name: /Cắt video MP4.*Xem trước/ });
    await trim.click();
    await page.waitForURL('**/video/trim');
    await page.goto(base);
    await page.getByRole('region', { name: 'Công cụ dùng gần đây' }).getByRole('link', { name: 'Cắt video MP4' }).waitFor();
    if (process.env.HUB_SCREENSHOT) await page.screenshot({ path: process.env.HUB_SCREENSHOT, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally {
    await browser.close();
  }
});

test('video workspace accepts a file, exposes timeline, and downloads a real job result', {
  skip: !process.env.TEST_VIDEO && 'Set TEST_VIDEO to a short MP4 fixture',
}, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    await page.goto(base + '/video/trim');
    await page.locator('input[type=file]').setInputFiles(process.env.TEST_VIDEO);
    const end = page.getByLabel('Mốc cuối (giây)');
    await page.getByLabel('Xem trước video nguồn').waitFor();
    await page.getByRole('slider', { name: 'Chọn điểm cuối' }).waitFor();
    await end.fill('2');
    await page.getByRole('button', { name: 'Cắt video MP4', exact: true }).click();
    const ready = page.getByRole('region', { name: 'Kết quả xử lý' });
    await ready.getByText(/Hết hạn tải sau/).waitFor({ timeout: 25000 });
    if (process.env.WORKSPACE_SCREENSHOT) await page.screenshot({ path: process.env.WORKSPACE_SCREENSHOT, fullPage: true });
    const event = page.waitForEvent('download');
    await ready.getByRole('button', { name: 'Tải MP4' }).click();
    const file = await event;
    assert.equal(file.suggestedFilename(), 'video-da-cat.mp4');
    assert.equal((await readFile(await file.path())).subarray(4, 8).toString(), 'ftyp');
    await ready.getByRole('button', { name: 'Làm tiếp tệp khác' }).click();
    assert.equal(await ready.count(), 0);
  } finally {
    await browser.close();
  }
});

test('workspace sends cancellation and removes its progress control', {
  skip: !process.env.TEST_VIDEO && 'Set TEST_VIDEO to a short MP4 fixture',
}, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const expiresAt = Date.now() + 60_000;
    let cancelled = false;
    // Stub only the video job to make the running interval deterministic.
    await page.route(/\/api\/video(?:\?|$)/, route => {
      if (route.request().method() === 'DELETE') {
        cancelled = true;
        return route.fulfill({ json: { state: 'cancelled', expiresAt } });
      }
      if (route.request().method() === 'POST') return route.fulfill({ status: 202, json: { expiresAt } });
      return route.fulfill({ json: { state: 'running', progress: 42, expiresAt } });
    });
    await page.goto(base + '/video/compress');
    await page.locator('input[type=file]').setInputFiles(process.env.TEST_VIDEO);
    await page.getByRole('button', { name: 'Nén video MP4', exact: true }).click();
    await page.getByText('42%').waitFor();
    await page.getByRole('button', { name: 'Hủy job', exact: true }).click();
    await page.getByText('Đã hủy job.').waitFor();
    assert.equal(cancelled, true);
    assert.equal(await page.getByRole('progressbar').count(), 0);
  } finally {
    await browser.close();
  }
});
