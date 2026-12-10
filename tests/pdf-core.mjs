import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { PDFDocument } from 'pdf-lib';

test('merge preserves order and split extracts the selected page locally', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    const outbound = [];
    page.on('request', request => {
      if (request.method() !== 'GET') outbound.push(request.url());
    });
    const first = await PDFDocument.create();
    first.addPage([300, 400]);
    first.addPage([500, 400]);
    const second = await PDFDocument.create();
    second.addPage([200, 300]);
    const a = { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await first.save()) };
    const b = { name: 'b.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await second.save()) };
    const base = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3185';
    for (const [tool, action, files, expected] of [
      ['merge', 'Ghép PDF', [a, b], [300, 500, 200]], ['split', 'Tách PDF', [a], [500]],
    ]) {
      assert.equal((await page.goto(base + '/pdf/' + tool)).status(), 200);
      await page.locator('input[type=file]').setInputFiles(files);
      if (tool === 'split') await page.getByLabel('Trang cần tách').fill('2');
      await page.getByRole('button', { name: action, exact: true }).click();
      const next = page.waitForEvent('download');
      await page.getByRole('link', { name: /Tải PDF/ }).click();
      const download = await next;
      const document = await PDFDocument.load(await readFile(await download.path()));
      assert.deepEqual(document.getPages().map(item => item.getWidth()), expected);
    }
    assert.deepEqual(outbound, []);
  } finally {
    await browser.close();
  }
});

test('split accepts several ranges in entered order and removes repeated pages', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    const source = await PDFDocument.create();
    for (let index = 1; index <= 10; index++) source.addPage([300 + index, 400]);
    const base = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3185';
    await page.goto(base + '/pdf/split');
    await page.locator('input[type=file]').setInputFiles({
      name: 'ranges.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()),
    });
    const range = page.getByLabel('Trang cần tách');
    const split = page.getByRole('button', { name: 'Tách PDF', exact: true });
    for (const invalid of ['1-3,', '6-2', '11']) {
      await range.fill(invalid);
      await split.click();
      await page.getByRole('alert').filter({ hasText: /Nhập trang|Chọn khoảng/ }).waitFor();
      assert.equal(await page.getByRole('link', { name: 'Tải PDF' }).count(), 0);
    }
    for (const [spec, expected] of [
      ['1-3, 5, 8-10', [301, 302, 303, 305, 308, 309, 310]],
      ['8, 2-3, 8, 3-4', [308, 302, 303, 304]],
    ]) {
      await range.fill(spec);
      await split.click();
      const downloading = page.waitForEvent('download');
      await page.getByRole('link', { name: 'Tải PDF' }).click();
      const pdf = await PDFDocument.load(await readFile(await (await downloading).path()));
      assert.deepEqual(pdf.getPages().map(item => item.getWidth()), expected);
    }
  } finally { await browser.close(); }
});

test('drag-order flows directly from merge to numbering to real compression', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);
    const base = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3185';
    const uploads = [];
    page.on('request', request => { if (request.method() === 'POST') uploads.push(new URL(request.url())); });
    await page.route('**/test-pdfjs.mjs', route => route.fulfill({
      path: new URL('../node_modules/pdfjs-dist/legacy/build/pdf.mjs', import.meta.url).pathname,
      contentType: 'text/javascript',
    }));
    const first = await PDFDocument.create();
    first.addPage([301, 440]); first.addPage([302, 440]);
    const second = await PDFDocument.create();
    second.addPage([201, 440]);
    await page.goto(base + '/pdf/merge');
    await page.locator('input[type=file]').setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await first.save()) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await second.save()) },
    ]);
    const rows = page.getByRole('list', { name: 'Thứ tự tệp PDF' }).locator('li');
    await rows.filter({ hasText: 'second.pdf' }).dragTo(rows.filter({ hasText: 'first.pdf' }));
    assert.match(await rows.first().innerText(), /second\.pdf/);
    // Keyboard-accessible controls remain available after a pointer move.
    await page.getByRole('button', { name: 'Đưa first.pdf lên' }).click();
    assert.match(await rows.first().innerText(), /first\.pdf/);
    await page.getByRole('button', { name: 'Đưa first.pdf xuống' }).click();
    assert.match(await rows.first().innerText(), /second\.pdf/);
    await page.getByRole('button', { name: 'Ghép PDF', exact: true }).click();
    await page.getByRole('button', { name: 'Tiếp tục đánh số trang' }).click();
    await page.waitForURL('**/pdf/page-numbers');
    await page.getByText('pdf-da-gop.pdf · 3 trang').waitFor();
    await page.getByRole('button', { name: 'Tiếp tục sang Nén PDF' }).click();
    await page.waitForURL('**/pdf/compress');
    await page.getByText(/PDF đã đánh số được chuyển tiếp/).waitFor();
    assert.deepEqual(uploads, []);
    await page.getByRole('button', { name: 'Nén PDF', exact: true }).click();
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Tải PDF', exact: true }).click();
    const output = await readFile(await (await downloading).path());
    const pdf = await PDFDocument.load(output);
    assert.deepEqual(pdf.getPages().map(item => item.getWidth()), [201, 301, 302]);
    assert.equal(uploads.filter(url => url.pathname === '/api/pdf').length, 1);
    const { version } = JSON.parse(await readFile(new URL('../node_modules/pdfjs-dist/package.json', import.meta.url), 'utf8'));
    const texts = await page.evaluate(async ({ version, bytes }) => {
      const renderer = await import('/test-pdfjs.mjs');
      renderer.GlobalWorkerOptions.workerSrc = `/pdfjs/${version}/pdf.worker.min.mjs`;
      const job = renderer.getDocument({ data: new Uint8Array(bytes) });
      try {
        const document = await job.promise;
        return await Promise.all(Array.from({ length: document.numPages }, async (_, index) => {
          const part = await document.getPage(index + 1);
          const content = await part.getTextContent();
          return content.items.map(item => item.str).join('');
        }));
      } finally { await job.destroy(); }
    }, { version, bytes: [...output] });
    assert.deepEqual(texts, ['Trang 1 / 3', 'Trang 2 / 3', 'Trang 3 / 3']);
  } finally { await browser.close(); }
});
