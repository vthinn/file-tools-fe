import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const video = process.env.TEST_VIDEO;
const qa = process.env.TEST_EXPIRY_API;
const launch = () => chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);

test('all eight video workspaces are discoverable and fit desktop and mobile', { skip: !video }, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const tools = ['trim', 'compress', 'convert-mp4', 'merge', 'rotate', 'mute', 'reframe', 'extract-audio'];
    for (const path of ['/', '/cong-cu/video']) {
      await page.goto(base + path);
      if (path === '/') await page.getByRole('button', { name: 'Công cụ Video', exact: true }).click();
      for (const tool of tools) {
        await page.locator(`main a[href="/video/${tool}"]`).first().waitFor({ state: 'visible' });
      }
    }
    for (const tool of tools) {
      await page.setViewportSize({ width: 1360, height: 900 });
      const path = '/video/' + tool;
      assert.equal((await page.goto(base + path)).status(), 200, path);
      const workspace = page.locator('.tool-workspace');
      const input = workspace.locator('input[type=file]:enabled').first();
      await input.setInputFiles(tool === 'merge' ? [video, video] : video);
      await workspace.locator('.workspace-file-name').first().waitFor();
      for (const width of [1360, 390]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `${path} overflows at ${width}px`);
        const preview = await workspace.getByRole('region', { name: 'Xem trước', exact: true }).boundingBox();
        const settings = await workspace.getByRole('region', { name: 'Tùy chọn', exact: true }).boundingBox();
        assert.ok(width === 1360 ? preview.x + preview.width <= settings.x : preview.y + preview.height <= settings.y,
          `${path} panels at ${width}px`);
      }
    }
  } finally {
    await browser.close();
  }
});

test('video downloads before real expiry and hides the result afterward', { skip: !(qa && video) }, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.route(/\/api\/(session|video(?:\/result)?)(?:\?|$)/, async route => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: qa + url.pathname + url.search });
      await route.fulfill({ response });
    });
    await page.goto(base + '/video/reframe');
    await page.locator('input[type=file]').setInputFiles(video);
    const submitted = page.waitForRequest(request => request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/video');
    await page.getByRole('button', { name: 'Đổi khung hình', exact: true }).click();
    const key = await (await submitted).headerValue('x-job-token');
    const result = page.getByRole('region', { name: 'Kết quả xử lý' });
    await result.getByText(/Hết hạn tải sau/).waitFor();
    const downloading = page.waitForEvent('download');
    await result.getByRole('button', { name: 'Tải MP4' }).click();
    assert.equal((await readFile(await (await downloading).path())).subarray(4, 8).toString(), 'ftyp');
    await page.getByText('Phiên xử lý đã hết hạn.', { exact: true }).waitFor({ timeout: 35_000 });
    assert.equal(await result.count(), 0);
    const cookies = await page.context().cookies();
    const expired = await page.request.get(qa + '/api/video/result', {
      headers: { 'X-Job-Token': key, Cookie: cookies.map(cookie => `${cookie.name}=${cookie.value}`).join('; ') },
    });
    assert.equal(expired.status(), 410);
  } finally {
    await browser.close();
  }
});

test('an invited visitor returns to Reframe and disabled Merge stays hidden', {
  skip: !(process.env.TEST_BETA_URL && process.env.TEST_BETA_CODE),
}, async () => {
  const beta = process.env.TEST_BETA_URL;
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(beta + '/video/reframe');
    assert.equal(new URL(page.url()).pathname, '/invite');
    assert.equal(new URL(page.url()).searchParams.get('next'), '/video/reframe');
    await page.getByLabel('Mã mời').fill(process.env.TEST_BETA_CODE);
    await page.getByRole('button', { name: 'Vào bản beta' }).click();
    await page.waitForURL('**/video/reframe');
    await page.getByRole('heading', { name: 'Đổi khung hình', exact: true }).waitFor();
    await page.goto(beta + '/cong-cu/video');
    await page.locator('main a[href="/video/reframe"]').waitFor();
    assert.equal(await page.locator('main a[href="/video/merge"]').count(), 0);
    assert.equal((await page.goto(beta + '/video/merge')).status(), 404);
  } finally {
    await browser.close();
  }
});

test('both compression presets download MP4 from the Workspace', { skip: !video }, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(base + '/video/compress');
    await page.locator('input[type=file]').setInputFiles(video);
    const sizes = [];
    for (const preset of ['Giữ chất lượng', 'Tệp nhỏ hơn']) {
      await page.getByRole('radio', { name: new RegExp(preset) }).check();
      await page.getByRole('button', { name: 'Nén Video', exact: true }).click();
      const downloading = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Tải MP4' }).click();
      const bytes = await readFile(await (await downloading).path());
      assert.equal(bytes.subarray(4, 8).toString(), 'ftyp');
      sizes.push(bytes.length);
    }
    assert.ok(sizes[1] < sizes[0], JSON.stringify(sizes));
  } finally {
    await browser.close();
  }
});
