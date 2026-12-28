import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { unzipSync, strFromU8 } from 'fflate';

test('smart Word conversion downloads editable content and explains image fallback', {
  skip: !process.env.TEST_G4_FIXTURES && 'Set TEST_G4_FIXTURES for the enabled smart DOCX QA stack',
}, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(60_000);
    for (const [locale, source] of [['vi', 'ruled.pdf'], ['vi', 'mixed_region.pdf'], ['en', 'mixed_region.pdf']]) {
      await page.context().addCookies([{ name: 'mediakit_locale', value: locale,
        url: process.env.TEST_BASE_URL ?? 'http://localhost:3000' }]);
      await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/pdf-to-docx');
      await page.locator('input[type=file]').setInputFiles(join(process.env.TEST_G4_FIXTURES, source));
      const upload = page.waitForResponse(response => response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/pdf-to-docx');
      await page.getByRole('button', { name: locale === 'en' ? 'Create Word document' : 'Tạo Word', exact: true }).click();
      assert.equal((await upload).status(), 202);
      await page.getByText(locale === 'en' ? /source pages/ : /trang nguồn/).waitFor();
      if (source === 'mixed_region.pdf') {
        await page.getByText(locale === 'en' ? /Preserved complex content as images on pages 1/ : /Giữ nội dung phức tạp bằng ảnh ở trang 1/).waitFor();
      }
      const waiting = page.waitForEvent('download');
      await page.getByRole('button', { name: locale === 'en' ? 'Download DOCX' : 'Tải DOCX', exact: true }).click();
      const download = await waiting;
      const zip = unzipSync(await readFile(await download.path()));
      const xml = strFromU8(zip['word/document.xml']);
      assert.match(xml, /<w:p[ >]/);
      if (source === 'ruled.pdf') assert.match(xml, /<w:tbl>/);
      else assert.ok(Object.keys(zip).some(name => name.startsWith('word/media/')));
    }
  } finally { await browser.close(); }
});
