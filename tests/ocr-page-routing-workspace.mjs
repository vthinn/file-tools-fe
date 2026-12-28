import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('page OCR results explain routed and deferred pages and download the actual PDF', {
  skip: !process.env.TEST_G2_FIXTURES && 'Set TEST_G2_FIXTURES and point the frontend at the G2 QA API',
}, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(60_000);
    for (const [name, summary] of [['scan_clear.pdf', 'Đã OCR trang 1.'], ['mixed_region.pdf', process.env.TEST_G3_ENABLED === '1' ? 'Đã hợp nhất chữ OCR theo vùng ở trang 1.' : 'Giữ bản gốc ở trang hỗn hợp 1.']]) {
      await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/ocr');
      await page.locator('input[type=file]').setInputFiles(join(process.env.TEST_G2_FIXTURES, name));
      await page.getByRole('button', { name: 'Nhận dạng', exact: true }).click();
      const result = page.getByRole('region', { name: 'Kết quả xử lý' });
      await result.getByText(summary, { exact: false }).waitFor();
      const waiting = page.waitForEvent('download');
      await result.getByRole('button', { name: 'Tải PDF tìm kiếm', exact: true }).click();
      const downloaded = await waiting;
      assert.equal((await readFile(await downloaded.path())).subarray(0, 5).toString(), '%PDF-');
    }
  } finally { await browser.close(); }
});
