import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.TEST_SUBTITLES_URL;

test('Selects tracks, confirms the source and downloads in the same job', { skip: !base, timeout: 50_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    for (const [lang, width] of [['vi', 320], ['en', 390], ['vi', 768], ['en', 1280]]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      page.setDefaultTimeout(6000);
      await page.clock.install();
      await page.context().addCookies([{ name: 'mediakit_locale', value: lang, url: base }]);
      await page.route('**/api/session', route => route.fulfill({ json: {} }));
      const expiresAt = Date.now() + 60_000;
      const state = { tool: 'subtitles', expiresAt, revision: 1, state: 'needs_input' };
      let jobToken;
      let confirmations = 0;
      let statusReads = 0;
      await page.route(/\/api\/video(?:[/?]|$)/, async route => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const headers = request.headers();
        if (path.endsWith('/result')) {
          assert.equal(new URLSearchParams(request.postData()).get('token'), jobToken);
          return route.fulfill({ body: 'fixture', headers: { 'content-type': 'video/mp4', 'content-disposition': 'attachment; filename="subtitled.mp4"' } });
        }
        if (path.endsWith('/continue')) {
          assert.equal(headers['x-job-token'], jobToken);
          confirmations++;
          assert.deepEqual(request.postDataJSON(), confirmations === 1
            ? { revision: 1, subtitleTrackId: 4, audioTrackId: 2 }
            : confirmations === 2 ? { revision: 2, sourceLanguage: 'ja' } : { revision: 3, quality: 'balanced' });
          return route.fulfill({ status: 202, json: { revision: confirmations, expiresAt } });
        }
        if (request.method() === 'POST') {
          jobToken = headers['x-job-token'];
          assert.match(jobToken, /^[0-9a-f]{64}$/);
          const query = new URL(request.url()).searchParams;
          assert.equal(query.get('tool'), 'subtitles');
          assert.equal(query.get('target_language'), 'vi');
          assert.equal(query.has('music_video'), false);
          assert.equal(query.has('source_language'), false);
          return route.fulfill({ status: 202, json: { expiresAt, state: 'queued' } });
        }
        statusReads++;
        assert.equal(headers['x-job-token'], jobToken);
        return route.fulfill({ json: confirmations === 0
          ? { ...state, input: { kind: 'tracks', subtitleTracks: [{ id: 3, title: 'English' }, { id: 4, title: '日本語'.repeat(48) }], audioTracks: [{ id: 1 }, { id: 2, default: true }] } }
          : confirmations === 1
            ? { ...state, revision: 2, input: { kind: 'source_language' } }
            : confirmations === 2
              ? { ...state, revision: 3, input: { kind: 'quality_mode', reason: 'TRANSLATION_DEADLINE', options: ['balanced', 'fast'] } }
              : { ...state, state: 'ready', revision: 4, result: { outputBytes: 7 }, translationQuality: 'balanced',
                translationWarnings: ['SEMANTIC_UNCERTAINTY'] } });
      });
      await page.goto(base + '/video/subtitles');
      const en = lang === 'en';
      await page.getByRole('heading', { name: en ? 'Create and translate subtitles' : 'Tạo và dịch phụ đề' }).waitFor();
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: en ? 'Choose file' : 'Chọn tệp', exact: true }).click(),
      ]);
      await chooser.setFiles({ name: 'test.mkv', mimeType: 'video/x-matroska', buffer: Buffer.from('fixture') });
      const source = page.getByLabel(en ? 'Source language' : 'Ngôn ngữ gốc');
      const target = page.getByRole('group', { name: en ? 'Subtitle language' : 'Ngôn ngữ phụ đề' });
      const vietnamese = target.getByRole('radio', { name: en ? 'Vietnamese' : 'Tiếng Việt' });
      const english = target.getByRole('radio', { name: en ? 'English' : 'Tiếng Anh' });
      await source.waitFor();
      assert.equal(await source.inputValue(), 'auto');
      assert.deepEqual(await source.locator('option').evaluateAll(opts => opts.map(o => o.value)), ['auto', 'vi', 'en', 'ja']);
      assert.equal(await target.getByRole('radio').count(), 2);
      assert.ok((await vietnamese.boundingBox()).height >= 44);
      assert.equal(await vietnamese.isChecked(), true);
      await vietnamese.focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await english.isChecked(), true);
      await page.keyboard.press('ArrowLeft');
      assert.equal(await vietnamese.isChecked(), true);
      assert.equal(await page.getByRole('button', { name: en ? 'Replace file' : 'Đổi tệp' }).count(), 1);
      assert.equal(await page.getByRole('checkbox').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.getByRole('button', { name: en ? 'Create subtitles' : 'Tạo phụ đề', exact: true }).click();
      await page.getByLabel(en ? 'Subtitle track' : 'Luồng phụ đề').selectOption('4');
      assert.equal(await page.getByLabel(en ? 'Audio track' : 'Luồng âm thanh').inputValue(), '2');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.locator('time').count(), 1);
      if (process.env.TEST_SUBTITLES_SCREENSHOTS) await page.screenshot({ path: `/tmp/mediakit-subtitles-tracks-${width}.png`, fullPage: true });
      const proceed = page.getByRole('button', { name: en ? 'Continue' : 'Tiếp tục', exact: true });
      await proceed.click();
      await page.getByLabel(en ? 'Source language' : 'Ngôn ngữ gốc').selectOption('ja');
      await proceed.click();
      const quality = page.getByLabel(en ? 'Translation quality' : 'Mức dịch');
      await quality.waitFor();
      assert.equal(await page.locator('time').count(), 1);
      assert.equal(await quality.locator('option[value="high"]').count(), 0);
      await quality.selectOption('balanced');
      await proceed.click();
      await page.getByText(en ? /Some translations may be inaccurate/ : /Một số câu có thể chưa sát nghĩa/).waitFor();
      const downloadButton = page.getByRole('button', { name: en ? 'Download MP4' : 'Tải MP4', exact: true });
      await downloadButton.waitFor();
      const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
      assert.equal(download.suggestedFilename(), 'subtitled.mp4');
      assert.ok(statusReads >= 3);
      await page.clock.fastForward(61_000);
      await page.getByText(en ? 'The job has expired.' : 'Job đã hết hạn.', { exact: true }).waitFor();
      assert.equal(await downloadButton.count(), 0);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('Cancels a job waiting for input and explains a valid stop', { skip: !base, timeout: 25_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    await page.context().addCookies([{ name: 'mediakit_locale', value: 'en', url: base }]);
    await page.route('**/api/session', route => route.fulfill({ json: {} }));
    let uploads = 0;
    let activeToken;
    let cancelled = false;
    const expiresAt = Date.now() + 60_000;
    const state = { tool: 'subtitles', expiresAt, revision: 1 };
    await page.route(/\/api\/video(?:[/?]|$)/, route => {
      const method = route.request().method();
      const token = route.request().headers()['x-job-token'];
      if (method === 'POST') {
        if (activeToken) assert.notEqual(token, activeToken);
        activeToken = token;
        assert.equal(new URL(route.request().url()).searchParams.get('source_language'), uploads ? 'ja' : null);
        uploads++;
        return route.fulfill({ status: 202, json: { expiresAt, state: 'queued' } });
      }
      assert.equal(token, activeToken);
      if (method === 'DELETE') {
        cancelled = true;
        return route.fulfill({ status: 202, json: { ...state, state: 'cancelled' } });
      }
      return route.fulfill({ json: uploads === 1
        ? { ...state, state: 'needs_input', input: { kind: 'source_language' } }
        : { ...state, state: 'stopped', reasonCode: 'UNSUPPORTED_PAIR', sourceLanguage: 'ko', targetLanguage: 'vi' } });
    });
    await page.goto(base + '/video/subtitles');
    async function choose() {
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: 'Choose file', exact: true }).click(),
      ]);
      await chooser.setFiles({ name: 'test.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fixture') });
      if (uploads) await page.getByLabel('Source language').selectOption('ja');
      await page.getByRole('button', { name: 'Create subtitles', exact: true }).click();
    }
    await choose();
    await page.locator('select[name=sourceLanguage]').waitFor();
    await page.getByRole('button', { name: 'Cancel job', exact: true }).click();
    await page.getByText('Job cancelled.', { exact: true }).waitFor();
    assert.equal(cancelled, true);
    await page.getByRole('button', { name: 'Start over' }).click();
    await choose();
    await page.getByText('This language pair is unsupported. Korean → Vietnamese').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Download MP4' }).count(), 0);
  } finally {
    await browser.close();
  }
});

test('Downloads a rendered file through the real MediaKit API', {
  skip: !base || !process.env.TEST_SUBTITLES_FIXTURE, timeout: 160_000,
}, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 390, height: 850 } });
    await page.context().addCookies([{ name: 'mediakit_locale', value: 'vi', url: base }]);
    await page.goto(base + '/video/subtitles');
    await page.locator('input[type=file]').setInputFiles(process.env.TEST_SUBTITLES_FIXTURE);
    await page.getByRole('radio', { name: 'Tiếng Việt' }).check();
    await page.getByRole('button', { name: 'Tạo phụ đề', exact: true }).click();
    const trackSelect = page.getByLabel('Luồng phụ đề');
    const englishTrack = trackSelect.locator('option').filter({ hasText: /eng|English|Anh/i }).last();
    const track = await englishTrack.getAttribute('value');
    assert.ok(track);
    await trackSelect.selectOption(track);
    if (process.env.TEST_SUBTITLES_SCREENSHOTS) await page.screenshot({ path: '/tmp/mediakit-subtitles-live-tracks.png', fullPage: true });
    const proceed = page.getByRole('button', { name: 'Tiếp tục', exact: true });
    await proceed.click();
    const downloadButton = page.getByRole('button', { name: 'Tải MP4', exact: true });
    const language = page.locator('select[name=sourceLanguage]');
    await downloadButton.or(language).waitFor({ timeout: 120_000 });
    if (await language.count()) {
      await language.selectOption('en');
      await proceed.click();
    }
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 120_000 }),
      downloadButton.click({ timeout: 120_000 }),
    ]);
    assert.equal(download.suggestedFilename(), 'video-subtitles.mp4');
    if (process.env.TEST_SUBTITLES_DOWNLOAD) await download.saveAs(process.env.TEST_SUBTITLES_DOWNLOAD);
  } finally {
    await browser.close();
  }
});

for (const code of [404, 503]) {
  test(code === 404 ? 'Stops polling and unlocks the file when the job is inaccessible'
    : 'Shows cancellation after a transient polling failure', { skip: !base, timeout: 20_000 }, async () => {
    const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(4000);
      await page.clock.install();
      await page.context().addCookies([{ name: 'mediakit_locale', value: 'en', url: base }]);
      await page.route('**/api/session', route => route.fulfill({ json: {} }));
      let reads = 0;
      await page.route('**/api/video*', route => {
        const method = route.request().method();
        if (method === 'POST') return route.fulfill({ status: 202, json: { expiresAt: Date.now() + 60_000 } });
        if (method === 'DELETE') return route.fulfill({ status: 202, json: { state: 'cancelled' } });
        reads++;
        return route.fulfill({ status: code, json: {} });
      });
      await page.goto(base + '/video/subtitles');
      await page.locator('input[type=file]').setInputFiles({ name: 'test.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fixture') });
      await page.getByRole('button', { name: 'Create subtitles', exact: true }).click();
      if (code === 503) {
        await page.getByText(/Lost the status connection/).waitFor();
        await page.getByRole('button', { name: 'Cancel job' }).click();
        await page.getByText('Job cancelled.').waitFor();
      } else {
        await page.getByText('This job is no longer accessible. Start over.').waitFor();
      }
      await page.clock.fastForward(3000);
      assert.equal(reads, 1);
      assert.equal(await page.locator('input[type=file]').isEnabled(), true);
      assert.equal(await page.getByText(/Lost the status connection/).count(), 0);
    } finally {
      await browser.close();
    }
  });
}
