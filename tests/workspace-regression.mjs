import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const office = process.env.TEST_OFFICE_FIXTURES;
const ocr = process.env.TEST_OCR_FIXTURES;
const pdfOffice = process.env.TEST_PDF_OFFICE_FIXTURES;
const video = process.env.TEST_VIDEO;
const qa = process.env.TEST_EXPIRY_API;
const launch = () => chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

test('all 23 Workspace routes fit desktop and mobile with files selected', {
  skip: !(office && ocr && pdfOffice && video) && 'Set the Office, OCR, PDF Office and video fixture paths',
}, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const pdf = join(ocr, 'scan-hon-hop.pdf');
    const jpg = join(ocr, 'scan-mo.jpg');
    const png = join(ocr, 'scan.png');
    const routes = [
      ['/pdf/merge', [pdf, join(ocr, 'clear.pdf')]],
      ...['split', 'compress', 'protect', 'unlock', 'sign', 'page-numbers', 'watermark', 'to-jpg', 'to-png']
        .map(tool => ['/pdf/' + tool, pdf]),
      ['/pdf/from-jpg', jpg], ['/pdf/from-png', png],
      ['/word-to-pdf', join(office, 'mau-tieng-viet.docx')], ['/excel-to-pdf', join(office, 'workbook.xlsx')],
      ['/pptx-to-pdf', join(office, 'slides-wide.pptx')], ['/ocr', png], ['/pdf-scan-to-xlsx', join(ocr, 'clear.pdf')],
      ['/pdf-to-docx', pdf], ['/pdf-to-xlsx', join(pdfOffice, 'xlsx/bang-tieng-viet.pdf')],
      ['/pdf-to-pptx', pdf], ['/pdf-to-pptx?mode=editable', pdf],
      ['/video/trim', video], ['/video/compress', video],
    ];
    for (const [route, files] of routes) {
      await page.setViewportSize({ width: 1360, height: 900 });
      assert.equal((await page.goto(base + route)).status(), 200, route);
      const workspace = page.locator('.tool-workspace');
      await workspace.locator('input[type=file]:enabled').first().setInputFiles(files);
      await workspace.locator('.workspace-file-name').waitFor();
      for (const width of [1360, 390]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route} overflows at ${width}px`);
        const preview = workspace.getByRole('region', { name: 'Xem trước', exact: true });
        const settings = workspace.getByRole('region', { name: 'Tùy chọn', exact: true });
        if (await preview.count() && await settings.count()) {
          const left = await preview.boundingBox();
          const right = await settings.boundingBox();
          assert.ok(width === 1360 ? left.x + left.width <= right.x : left.y + left.height <= right.y,
            `${route} panels at ${width}px`);
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test('Workspace downloads before real expiry and removes the download after HTTP 410', {
  skip: !(qa && office) && 'Set TEST_EXPIRY_API to the isolated short-TTL backend',
}, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.route(/\/api\/(session|word(?:\/result)?)(?:\?|$)/, async route => {
      const upstream = await route.fetch({ url: qa + new URL(route.request().url()).pathname });
      await route.fulfill({ response: upstream });
    });
    await page.goto(base + '/word-to-pdf');
    await page.locator('input[type=file]:enabled').setInputFiles(join(office, 'mau-tieng-viet.docx'));
    const submitted = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === '/api/word');
    await page.getByRole('button', { name: 'Chuyển sang PDF' }).click();
    const token = await (await submitted).headerValue('x-job-token');
    const result = page.getByRole('region', { name: 'Kết quả xử lý' });
    await result.getByText(/Hết hạn tải sau/).waitFor();
    const downloading = page.waitForEvent('download');
    await result.getByRole('button', { name: 'Tải PDF' }).click();
    assert.equal((await readFile(await (await downloading).path())).subarray(0, 5).toString(), '%PDF-');
    await page.getByRole('alert').filter({ hasText: 'đã hết hạn' }).waitFor({ timeout: 30_000 });
    assert.equal(await result.count(), 0);
    // APIRequestContext bypasses route interception, so request the TTL backend with the browser session cookie.
    const cookies = await page.context().cookies();
    const expiredQa = await page.request.get(qa + '/api/word/result', {
      headers: { 'X-Job-Token': token, Cookie: cookies.map(cookie => `${cookie.name}=${cookie.value}`).join('; ') },
    });
    assert.equal(expiredQa.status(), 410);
  } finally {
    await browser.close();
  }
});
