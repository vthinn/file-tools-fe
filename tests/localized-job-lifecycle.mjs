import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.TEST_I18N_QA_URL;
const worker = process.env.TEST_I18N_QA_CONTAINER;
const video = process.env.TEST_I18N_QA_VIDEO;
const inviteFile = process.env.TEST_I18N_QA_INVITE_FILE;
const tokenHeader = token => ({ 'X-Job-Token': token });
const token = () => randomBytes(32).toString('hex');

async function errorResponse(response, status, code) {
  assert.equal(response.status(), status);
  const body = await response.json();
  assert.equal(body.errorCode, code);
  assert.ok(body.error, 'legacy clients still receive the error message');
  return body;
}

async function locale(page, lang) {
  await page.getByRole('button', { name: /^(Ngôn ngữ|Language) \(/ }).click();
  await page.getByRole('button', { name: lang === 'en' ? 'English' : 'Tiếng Việt', exact: true }).click();
  await page.waitForFunction(value => document.documentElement.lang === value, lang);
}

function queue(action) {
  execFileSync('docker', ['exec', worker, 'node', '-e', [
    "const { Queue } = require('bullmq')",
    "const queue = new Queue('video-mp4', { connection: { host: 'redis', port: 6379 } })",
    'queue[process.argv[1]]().finally(() => queue.close())',
  ].join(';'), action]);
}

test('beta invite, quotas, worker failure, cancellation, download and expiry in both languages', {
  skip: !(base && worker && video && inviteFile), timeout: 180_000,
}, async () => {
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
  assert.match(worker, /^mediakit-i18n-qa-.*media-worker/);
  const { code } = JSON.parse(await readFile(inviteFile, 'utf8'));
  const bytes = await readFile(video);
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const workspace = '/video/compress';
  const result = '/api/video/result';
  const postVideo = (page, id, data = bytes) => page.request.post(base + '/api/video?tool=compress&preset=small', {
    headers: { ...tokenHeader(id), 'Content-Type': 'application/octet-stream', 'X-File-Name': 'sample.mp4' }, data,
  });
  const open = context => context.newPage();
  const invite = async (page, lang) => {
    const en = lang === 'en';
    await page.getByLabel(en ? 'Invite code' : 'Mã mời').fill(code);
    await page.getByRole('button', { name: en ? 'Enter beta' : 'Vào bản beta' }).click();
    await page.waitForURL(url => url.pathname === workspace);
  };
  const submit = async (page, lang, file = video) => {
    await page.bringToFront();
    const input = page.locator('input[type=file]');
    await input.setInputFiles(file);
    const name = typeof file === 'string' ? basename(file) : file.name;
    await page.locator('.workspace-file-name').filter({ hasText: name }).waitFor();
    const pending = page.waitForResponse(response => new URL(response.url()).pathname === '/api/video' &&
      response.request().method() === 'POST', { timeout: 10_000 });
    try {
      const [, response] = await Promise.all([
        page.getByRole('button', { name: lang === 'en' ? 'Compress video' : 'Nén Video', exact: true }).click(),
        pending,
      ]);
      return response;
    } catch (error) {
      const alerts = (await page.getByRole('alert').allTextContents()).join(' ').trim();
      throw new Error(alerts || error.message, { cause: error });
    }
  };

  try {
    const owner = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const page = await open(owner);
    await page.goto(base + workspace);
    assert.equal(new URL(page.url()).searchParams.get('next'), workspace);
    assert.equal(await page.locator('html').getAttribute('lang'), 'vi');
    await errorResponse(await page.request.post(base + '/api/session'), 401, 'INVITE_REQUIRED');
    await page.getByLabel('Mã mời').fill('invalid-local-qa-code');
    const invalid = page.waitForResponse(r => new URL(r.url()).pathname === '/api/invite' && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Vào bản beta' }).click();
    await errorResponse(await invalid, 403, 'INVITE_INVALID');
    await page.getByRole('alert').filter({ hasText: /Mã mời không hợp lệ/ }).waitFor();
    await locale(page, 'en');
    await page.getByRole('alert').filter({ hasText: /invite code is invalid/ }).waitFor();
    await invite(page, 'en');

    const filler = token();
    queue('pause');
    try {
      assert.equal((await postVideo(page, filler)).status(), 202);
      const queued = await submit(page, 'en');
      assert.equal(queued.status(), 202);
      const queuedId = queued.request().headers()['x-job-token'];
      await page.getByRole('progressbar', { name: 'Job progress' }).waitFor();
      await locale(page, 'vi');
      await page.getByRole('progressbar', { name: 'Tiến trình xử lý' }).waitFor();

      const second = await open(owner);
      await second.goto(base + workspace);
      const limit = await errorResponse(await postVideo(second, token()), 429, 'QUOTA_ACTIVE_LIMIT');
      assert.equal((await submit(second, 'vi')).status(), 429);
      await second.getByText(limit.error, { exact: true }).waitFor();
      await locale(second, 'en');
      await second.getByText(new RegExp(`already has ${limit.errorParams.limit} active jobs`)).waitFor();
      await second.close();
      await page.bringToFront();
      await page.getByRole('button', { name: 'Hủy job' }).click();
      await page.getByText('Đã hủy job.', { exact: true }).waitFor();
      await locale(page, 'en');
      await page.getByText('Job cancelled.', { exact: true }).waitFor();
      await errorResponse(await page.request.get(base + result, { headers: tokenHeader(queuedId) }), 409, 'RESULT_UNAVAILABLE');
      assert.ok((await page.request.delete(base + '/api/video', { headers: tokenHeader(filler) })).ok());
    } finally { queue('resume'); }

    const stranger = await browser.newContext();
    const other = await open(stranger);
    await other.goto(base + '/pdf-to-pptx?mode=editable');
    assert.equal(new URL(other.url()).searchParams.get('next'), '/pdf-to-pptx?mode=editable');
    await other.goto(base + workspace);
    await invite(other, 'vi');

    const ready = await submit(other, 'vi');
    assert.equal(ready.status(), 202);
    const id = ready.request().headers()['x-job-token'];
    const download = other.getByRole('button', { name: 'Tải MP4' });
    await download.waitFor();
    await locale(other, 'en');
    const downloaded = other.waitForEvent('download');
    await other.getByRole('button', { name: 'Download MP4' }).click();
    assert.equal((await readFile(await (await downloaded).path())).subarray(4, 8).toString(), 'ftyp');
    await errorResponse(await page.request.get(base + result, { headers: tokenHeader(id) }), 404, 'NOT_FOUND');
    await locale(other, 'vi');
    await other.getByText('Phiên xử lý đã hết hạn.', { exact: true }).waitFor({ timeout: 45_000 });
    assert.equal(await download.count(), 0);
    await errorResponse(await other.request.get(base + result, { headers: tokenHeader(id) }), 410, 'EXPIRED');
    await locale(other, 'en');
    await other.getByText('The job has expired.', { exact: true }).waitFor();

    const jobDir = '/data/media/' + createHash('sha256').update(id).digest('hex');
    for (let attempt = 0; attempt < 12; attempt++) {
      try { execFileSync('docker', ['exec', worker, 'test', '!', '-e', jobDir]); break; }
      catch (error) { if (attempt === 11) throw error; await sleep(500); }
    }
    await other.reload();
    const damaged = await submit(other, 'en', {
      name: 'damaged.mp4', mimeType: 'video/mp4', buffer: bytes.subarray(0, 24),
    });
    assert.equal(damaged.status(), 202);
    const damagedId = damaged.request().headers()['x-job-token'];
    const failure = 'Choose an MP4 with H.264 video and AAC audio if present.';
    await other.getByText(failure, { exact: true }).waitFor();
    const response = await other.request.get(base + '/api/video', { headers: tokenHeader(damagedId) });
    assert.equal(response.status(), 200);
    const failed = await response.json();
    assert.equal(failed.state, 'failed');
    assert.equal(failed.errorCode, 'VIDEO_FORMAT');
    await locale(other, 'vi');
    await other.getByText(failed.error, { exact: true }).waitFor();
    await errorResponse(await other.request.delete(base + '/api/video', { headers: tokenHeader(damagedId) }), 409, 'JOB_FINISHED');

    const quota = await (await other.request.get(base + '/api/quota')).json();
    for (let count = 0; count < quota.hourlyRemaining; count++) {
      await errorResponse(await postVideo(other, token(), Buffer.alloc(20)), 422, 'INVALID_FILE');
    }
    const hourly = await errorResponse(await postVideo(other, token()), 429, 'QUOTA_HOURLY_LIMIT');
    assert.equal(hourly.errorParams.limit, quota.hourlyLimit);
    await other.reload();
    assert.equal((await submit(other, 'vi')).status(), 429);
    await other.getByText(hourly.error, { exact: true }).waitFor();
    await locale(other, 'en');
    await other.getByText(new RegExp(`limit of ${quota.hourlyLimit} uploads per hour`)).waitFor();

  } finally { await browser.close(); }
});
