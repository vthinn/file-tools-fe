import assert from 'node:assert/strict';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

async function openVideo(page) {
  await page.route('**/api/session', route => route.fulfill({ json: { ready: true } }));
  await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/video/youtube');
  await page.getByLabel('Liên kết YouTube').fill('https://www.youtube.com/watch?v=A4njmFNlAfU');
  return page.getByRole('button', { name: 'Lấy video MP4' });
}

test('retrying an ambiguous submission uses the same job token', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    const submit = await openVideo(page);
    const tokens = [];
    const expiresAt = Date.now() + 60_000;
    await page.route(/\/api\/video(?:\?|$)/, route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { state: 'queued', expiresAt } });
      tokens.push(route.request().headers()['x-job-token']);
      return tokens.length === 1 ? route.abort() : route.fulfill({ status: 202, json: { expiresAt } });
    });
    await submit.click();
    await page.getByRole('alert').waitFor();
    await submit.click();
    await page.getByText('Đang chờ xử lý…', { exact: true }).waitFor();
    assert.equal(tokens.length, 2);
    assert.match(tokens[0], /^[a-f0-9]{64}$/);
    assert.equal(tokens[0], tokens[1]);
  } finally { await browser.close(); }
});

test('missing job stops polling and unlocks the link', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    const submit = await openVideo(page);
    const expiresAt = Date.now() + 60_000;
    await page.route(/\/api\/video(?:\?|$)/, route => route.request().method() === 'POST'
      ? route.fulfill({ status: 202, json: { expiresAt } })
      : route.fulfill({ status: 404, json: { error: 'Không tìm thấy phiên xử lý.', errorCode: 'NOT_FOUND' } }));
    await submit.click();
    await page.getByRole('alert').getByText('Không tìm thấy phiên xử lý.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('progressbar').count(), 0);
    assert.ok(await page.getByLabel('Liên kết YouTube').isEnabled());
    assert.ok(await submit.isEnabled());
  } finally { await browser.close(); }
});

test('native download works and an expiry response stays in the workspace', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    const submit = await openVideo(page);
    const expiresAt = Date.now() + 60_000;
    await page.route(/\/api\/video(?:\?|$)/, route => route.request().method() === 'POST'
      ? route.fulfill({ status: 202, json: { expiresAt } })
      : route.fulfill({ json: { state: 'ready', expiresAt } }));
    let expired = false;
    await page.route('**/api/video/result', route => expired
      ? route.fulfill({ status: 410, json: { error: 'Tệp đã hết hạn.', errorCode: 'EXPIRED' } })
      : route.fulfill({ headers: { 'Content-Disposition': 'attachment; filename="youtube-video.mp4"', 'Content-Type': 'video/mp4' }, body: 'fixture' }));
    await submit.click();
    const download = page.waitForEvent('download');
    const button = page.getByRole('button', { name: 'Tải MP4', exact: true });
    await button.click();
    assert.equal((await download).suggestedFilename(), 'youtube-video.mp4');
    expired = true;
    await button.click();
    await page.getByText('Tệp đã hết hạn.', { exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/video/youtube');
    assert.equal(await button.count(), 0);
  } finally { await browser.close(); }
});

async function checkReady(page) {
  await page.getByRole('button', { name: 'Tải MP4', exact: true }).waitFor();
  assert.equal(await page.getByRole('progressbar', { includeHidden: true }).count(), 0);
  assert.doesNotMatch(await page.locator('main').innerText(), /100%|Đang tải|Hủy/);
}

test('paste YouTube link, receive job, download MP4', { skip: !process.env.TEST_YOUTUBE_URL, timeout: 600_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const directory = await mkdtemp(join(tmpdir(), 'mediakit-youtube-'));
  try {
    const page = await browser.newPage();
    await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/video/youtube');
    const submit = page.getByRole('button', { name: 'Lấy video MP4' });
    await page.getByLabel('Liên kết YouTube').fill('https://example.com/watch?v=untrusted');
    assert.ok(await submit.isDisabled());
    await page.getByLabel('Liên kết YouTube').fill(process.env.TEST_YOUTUBE_URL);
    const started = page.waitForResponse(r => r.url().includes('/api/video?tool=youtube') && r.request().method() === 'POST');
    const observed = new Set();
    page.on('response', async response => {
      if (response.request().method() !== 'GET' || !response.url().endsWith('/api/video') || !response.ok()) return;
      const status = await response.json().catch(() => null);
      if (status?.stage === 'download' && status.progress > 0 && status.progress < 100) observed.add(status.progress);
    });
    await submit.click();
    assert.equal((await started).status(), 202);
    const done = page.getByRole('status').filter({ hasText: /sẵn sàng|Không tải được|hết hạn/ });
    await done.waitFor({ timeout: 550_000 });
    assert.match(await done.innerText(), /sẵn sàng/);
    await checkReady(page);
    if (process.env.TEST_YOUTUBE_EXPECT_PROGRESS === '1') {
      assert.ok(observed.size >= 2, `Expected multiple progress updates, received: ${[...observed]}`);
    }
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Tải MP4', exact: true }).click();
    const download = await pending;
    assert.equal(await download.failure(), null);
    const mp4Path = process.env.TEST_YOUTUBE_OUTPUT ?? join(directory, 'video.mp4');
    await download.saveAs(mp4Path);
    const file = await open(mp4Path);
    try {
      const header = Buffer.alloc(12);
      await file.read(header);
      assert.equal(header.toString('ascii', 4, 8), 'ftyp');
    } finally { await file.close(); }
    await page.goto(pathToFileURL(mp4Path).href);
    const video = page.locator('video');
    await video.evaluate(async element => {
      element.muted = true;
      await element.play();
    });
    await page.waitForFunction(() => {
      const element = document.querySelector('video');
      return element && element.videoWidth > 0 && element.getVideoPlaybackQuality().totalVideoFrames > 0;
    });
  } finally {
    await browser.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('renders measured and indeterminate YouTube progress from the API', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.route('**/api/session', route => route.fulfill({ json: { ok: true } }));
    const expiresAt = Date.now() + 60_000;
    let offline = false;
    let key;
    page.on('request', request => {
      if (request.url().includes('/api/video?tool=youtube')) key = request.headers()['x-job-token'];
    });
    let status = { state: 'running', stage: 'download', downloadedBytes: 10_000_000, expiresAt };
    await page.route(/\/api\/video(?:\?|$)/, route => route.request().method() === 'POST'
      ? route.fulfill({ status: 202, json: { expiresAt } })
      : route.request().method() === 'DELETE'
        ? route.fulfill({ json: { state: 'cancelled', expiresAt } })
        : offline ? route.abort() : route.fulfill({ json: status }));
    await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/video/youtube');
    await page.getByLabel('Liên kết YouTube').fill('https://www.youtube.com/watch?v=A4njmFNlAfU');
    await page.getByRole('button', { name: 'Lấy video MP4' }).click();
    const progress = page.getByRole('progressbar');
    await page.getByText(/Đã tải 10 MB/).waitFor();
    assert.equal(await progress.getAttribute('value'), null);
    status = { ...status, progress: 42, estimated: true };
    await page.getByText(/khoảng 42%/).waitFor();
    assert.equal(await progress.getAttribute('value'), '42');
    offline = true;
    await page.getByText(/Mất kết nối/).waitFor();
    assert.equal(await progress.getAttribute('value'), '42');
    offline = false;
    status = { state: 'running', stage: 'mux', expiresAt };
    await page.getByText(/Đang tạo MP4/).waitFor();
    assert.equal(await page.getByRole('main').getByRole('alert').count(), 0);
    assert.equal(await progress.getAttribute('value'), null);
    status = { state: 'running', stage: 'encode', progress: 67, expiresAt };
    await page.getByText(/Đang chuyển mã/).waitFor();
    await page.getByText(/67%/).waitFor();
    assert.equal(await progress.getAttribute('value'), '67');
    status = { state: 'ready', progress: 100, expiresAt };
    await checkReady(page);
    await page.getByLabel('Liên kết YouTube').press('Enter');
    await checkReady(page);
    await page.route('**/api/video/result', route => route.fulfill({ status: 204 }));
    const result = page.waitForRequest('**/api/video/result');
    await page.getByRole('button', { name: 'Tải MP4', exact: true }).click();
    const request = await result;
    assert.equal(request.method(), 'POST');
    assert.match(key, /^[a-f0-9]{64}$/);
    assert.equal(new URLSearchParams(request.postData()).get('token'), key);
    status = { state: 'running', stage: 'download', progress: 25, expiresAt };
    await page.getByRole('button', { name: 'Lấy lại' }).click();
    await page.getByText(/25%/).waitFor();
    await page.getByRole('button', { name: 'Hủy' }).tap();
    await page.getByText('Đã hủy.').waitFor();
    assert.equal(await progress.count(), 0);
  } finally { await browser.close(); }
});

test('YouTube keeps progress across language changes and clears failed and expired results', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
    await page.route('**/api/session', route => route.fulfill({ json: { ok: true } }));
    const expiresAt = Date.now() + 60_000;
    let status = { state: 'queued', expiresAt };
    await page.route(/\/api\/video(?:\?|$)/, route => route.request().method() === 'POST'
      ? route.fulfill({ status: 202, json: { expiresAt } })
      : route.fulfill({ json: status.state === 'ready' ? { ...status, expiresAt: Date.now() + 2500 } : status }));
    await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/video/youtube');
    const input = page.getByLabel('Liên kết YouTube');
    await input.fill('https://example.org');
    await input.focus();
    await input.press('Tab');
    await page.getByText(/Nhập link HTTPS/).waitFor();
    assert.ok(await page.getByRole('button', { name: 'Lấy video MP4' }).isDisabled());
    await input.fill('https://www.youtube.com/watch?v=A4njmFNlAfU&list=' + 'a'.repeat(500));
    await input.press('Enter');
    await page.getByText(/Đang chờ xử lý/).waitFor();
    const progress = page.getByRole('progressbar');
    assert.equal(await progress.getAttribute('value'), null);
    assert.equal(await page.locator('main').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    status = { state: 'running', stage: 'download', progress: 64, expiresAt };
    await page.getByText('64%').waitFor();
    await page.getByRole('button', { name: /^Ngôn ngữ/ }).click();
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await page.getByText(/Downloading video/).waitFor();
    assert.equal(await progress.getAttribute('value'), '64');
    status = { state: 'failed', expiresAt };
    await page.getByText(/Could not download/).waitFor();
    assert.equal(await progress.count(), 0);
    status = { state: 'ready', progress: 100, expiresAt };
    await page.getByRole('button', { name: 'Get MP4 video' }).click();
    const download = page.getByRole('button', { name: 'Download MP4' });
    await download.waitFor();
    assert.equal(await progress.count(), 0);
    for (const width of [1280, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
      assert.ok((await download.boundingBox()).height >= 44);
    }
    await page.getByText('The file has expired.').waitFor();
    assert.equal(await download.count(), 0);
    assert.equal(await progress.count(), 0);
    await page.getByLabel('YouTube link').fill('');
    assert.equal(await page.getByText('The file has expired.').count(), 0);
  } finally { await browser.close(); }
});
