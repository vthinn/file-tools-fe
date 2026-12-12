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
    const start = page.getByRole('link', { name: /Ghép PDF.*Ghép nhiều/ });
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
    await page.getByRole('button', { name: 'Công cụ Video', exact: true }).click();
    const trim = page.getByRole('link', { name: /Cắt Video.*Xem trước/ });
    await trim.click();
    await page.waitForURL('**/video/trim');
    await page.goto(base);
    await page.getByRole('region', { name: 'Công cụ dùng gần đây' }).getByRole('link', { name: 'Cắt Video' }).waitFor();
    if (process.env.HUB_SCREENSHOT) await page.screenshot({ path: process.env.HUB_SCREENSHOT, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally {
    await browser.close();
  }
});

test('top navigation opens three tool groups and Tất cả công cụ returns to the MediaKit hub', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    page.setDefaultTimeout(6000);
    await page.goto(base);
    const header = page.getByRole('banner');
    const navigation = header.getByRole('navigation');
    assert.deepEqual(await navigation.getByRole('link').allTextContents(), ['Tất cả công cụ', 'Công cụ PDF', 'Công cụ Video', 'Chuyển đổi định dạng']);
    assert.equal(await page.title(), 'MediaKit');
    await header.getByRole('link', { name: 'MediaKit', exact: true }).waitFor();

    await navigation.getByRole('link', { name: 'Công cụ PDF', exact: true }).click();
    await page.getByRole('heading', { level: 1, name: 'Công cụ PDF' }).waitFor();
    await page.getByRole('link', { name: /Ghép PDF.*Ghép nhiều/ }).waitFor();
    assert.deepEqual((await page.locator('.hub-card h3').allTextContents()).slice(0, 3), ['Ghép PDF', 'Tách PDF', 'Word sang PDF']);
    assert.equal(await page.getByRole('link', { name: /Cắt Video.*Xem trước/ }).count(), 0);

    await navigation.getByRole('link', { name: 'Chuyển đổi định dạng', exact: true }).click();
    await page.getByRole('heading', { level: 1, name: 'Chuyển đổi định dạng' }).waitFor();
    await page.getByRole('link', { name: /PDF sang Excel.*Trích bảng/ }).waitFor();
    assert.equal(await page.getByRole('link', { name: /Ghép PDF.*Ghép nhiều/ }).count(), 0);

    await page.setViewportSize({ width: 390, height: 844 });
    const video = navigation.getByRole('link', { name: 'Công cụ Video', exact: true });
    await video.click();
    await page.getByRole('heading', { level: 1, name: 'Công cụ Video' }).waitFor();
    assert.deepEqual((await page.locator('.hub-card h3').allTextContents()).filter(title => title !== 'Chuyển sang MP4' && title !== 'Ghép Video' && title !== 'Xoay Video' && title !== 'Tắt tiếng Video' && title !== 'Đổi khung hình' && title !== 'Trích xuất âm thanh'), ['Tải video YouTube', 'Cắt Video', 'Nén Video']);
    assert.equal(await video.getAttribute('aria-current'), 'page');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole('link', { name: /Cắt Video.*Xem trước/ }).click();
    await page.waitForURL('**/video/trim');
    assert.equal(await video.getAttribute('aria-current'), 'location');

    await page.setViewportSize({ width: 320, height: 844 });
    const home = navigation.getByRole('link', { name: 'Tất cả công cụ', exact: true });
    await home.click();
    await page.getByRole('heading', { level: 1, name: 'Tất cả công cụ' }).waitFor();
    assert.equal(await home.getAttribute('aria-current'), 'page');
    assert.equal(await navigation.getByRole('link', { name: 'Công cụ Video' }).getAttribute('aria-current'), null);
    await page.getByRole('link', { name: /Ghép PDF.*Ghép nhiều/ }).waitFor();
    await page.getByRole('link', { name: /Cắt Video.*Xem trước/ }).waitFor();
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
    await page.getByRole('button', { name: 'Cắt Video', exact: true }).click();
    const ready = page.getByRole('region', { name: 'Kết quả xử lý' });
    await ready.getByText(/Hết hạn tải sau/).waitFor({ timeout: 25000 });
    assert.equal(await page.getByRole('progressbar', { includeHidden: true }).count(), 0);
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
    await page.getByRole('button', { name: 'Nén Video', exact: true }).click();
    await page.getByText('42%').waitFor();
    assert.equal(await page.getByRole('progressbar').getAttribute('value'), '42');
    assert.equal(await page.getByRole('button', { name: 'Nén Video', exact: true }).count(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole('button', { name: 'Hủy job', exact: true }).click();
    await page.getByText('Đã hủy job.').waitFor();
    assert.equal(cancelled, true);
    assert.equal(await page.getByRole('progressbar').count(), 0);
  } finally {
    await browser.close();
  }
});
