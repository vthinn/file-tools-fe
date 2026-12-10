import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const fixtures = process.env.TEST_OCR_FIXTURES;
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';

test('OCR Workspaces preview local files and download Vietnamese results', {
  skip: !fixtures && 'Set TEST_OCR_FIXTURES to the backend OCR fixture directory',
}, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(45_000);
    for (const [route, source, preview, action, links] of [
      ['/ocr', 'scan.png', 'Xem trước ảnh OCR', 'Nhận dạng', ['Tải TXT']],
      ['/ocr', 'scan-hon-hop.pdf', 'Xem trước trang 1', 'Nhận dạng', ['Tải TXT', 'Tải PDF tìm kiếm']],
      ['/pdf-scan-to-xlsx', 'clear.pdf', 'Xem trước trang 1', 'Tạo Excel', ['Tải XLSX']],
    ]) {
      await page.goto(base + route);
      await page.locator('input[type=file]').setInputFiles(join(fixtures, source));
      await page.getByRole('region', { name: 'Xem trước' }).getByRole('img', { name: preview }).waitFor();
      const language = page.getByRole('region', { name: 'Tùy chọn' }).getByLabel('Ngôn ngữ');
      await language.selectOption('vie+eng');
      const upload = page.waitForResponse(response => response.request().method() === 'POST' &&
        /\/api\/(ocr|pdf-to-xlsx)\?/.test(response.url()));
      await page.getByRole('button', { name: action, exact: true }).click();
      const response = await upload;
      assert.equal(response.status(), 202);
      assert.equal(new URL(response.url()).searchParams.get('language'), 'vie+eng');
      const result = page.getByRole('region', { name: 'Kết quả xử lý' });
      for (const label of links) {
        const event = page.waitForEvent('download');
        await result.getByRole('button', { name: label, exact: true }).click();
        const downloaded = await event;
        const bytes = await readFile(await downloaded.path());
        if (label === 'Tải TXT') assert.match(bytes.toString().normalize('NFC'), /Cộng hòa xã hội chủ nghĩa Việt Nam/);
        if (label === 'Tải PDF tìm kiếm') assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
        if (label === 'Tải XLSX') {
          assert.equal(downloaded.suggestedFilename(), 'pdf-sang-excel.xlsx');
          assert.equal(bytes.subarray(0, 2).toString(), 'PK');
        }
        if (process.env.TEST_OCR_OUTPUT) {
          await writeFile(join(process.env.TEST_OCR_OUTPUT, source + '-' + downloaded.suggestedFilename()), bytes);
        }
      }
    }
  } finally {
    await browser.close();
  }
});
