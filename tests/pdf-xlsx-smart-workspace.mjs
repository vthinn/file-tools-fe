import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { unzipSync, strFromU8 } from 'fflate';

test('Excel downloads preserve every value and cell position in ruled, borderless and scan tables', {
  skip: !process.env.TEST_G5A_FIXTURES && 'Set TEST_G5A_FIXTURES for the enabled smart XLSX QA stack',
}, async () => {
  const root = process.env.TEST_G5A_FIXTURES;
  const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(60_000);
    for (const [locale, source, scan] of [['vi', 'ruled', false], ['vi', 'borderless', false],
      ['vi', 'ruled_scan', true], ['vi', 'types', false], ['en', 'borderless', false]]) {
      await page.context().addCookies([{ name: 'mediakit_locale', value: locale,
        url: process.env.TEST_BASE_URL ?? 'http://localhost:3000' }]);
      await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + (scan ? '/pdf-scan-to-xlsx' : '/pdf-to-xlsx'));
      await page.waitForFunction(() => document.querySelector('input[type=file]')?.disabled === false);
      await page.locator('input[type=file]').setInputFiles(join(root, source + '.pdf'));
      if (scan) await page.getByRole('region', { name: 'Tùy chọn' }).getByLabel('Ngôn ngữ').selectOption('vie+eng');
      const upload = page.waitForResponse(response => response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/pdf-to-xlsx');
      await page.getByRole('button', { name: locale === 'en' ? 'Create Excel' : 'Tạo Excel', exact: true }).click();
      assert.equal((await upload).status(), 202);
      const result = page.getByRole('region', { name: locale === 'en' ? 'Result' : 'Kết quả xử lý' });
      await result.waitFor();
      if (source === 'borderless') await result.getByText(locale === 'en' ? /1 borderless tables/ : /1 bảng không viền/).waitFor();
      const waiting = page.waitForEvent('download');
      await result.getByRole('button', { name: locale === 'en' ? 'Download XLSX' : 'Tải XLSX', exact: true }).click();
      const file = await waiting;
      const zip = unzipSync(await readFile(await file.path()));
      const sheetId = await page.evaluate(value => {
        const doc = new DOMParser().parseFromString(value, 'application/xml');
        return Array.from(doc.querySelectorAll('sheet')).find(sheet => sheet.getAttribute('name')?.startsWith('Trang '))?.getAttribute('sheetId');
      }, strFromU8(zip['xl/workbook.xml']));
      assert.match(sheetId ?? '', /^\d+$/);
      const xml = strFromU8(zip[`xl/worksheets/sheet${sheetId}.xml`]);
      const cells = await page.evaluate(value => {
        const doc = new DOMParser().parseFromString(value, 'application/xml');
        return Array.from(doc.querySelectorAll('c'), cell => ({ address: cell.getAttribute('r'),
          type: cell.getAttribute('t'), formula: cell.querySelector('f')?.textContent,
          value: Array.from(cell.querySelectorAll('t'), text => text.textContent).join('') }));
      }, xml);
      const expected = manifest.documents.find(entry => entry.id === (scan ? 'ruled' : source)).pages[0].tables[0];
      assert.equal(cells.length, expected.flat().length);
      for (const [r, row] of expected.entries()) for (const [c, value] of row.entries()) {
        const cell = cells.find(item => item.address === String.fromCharCode(65+c) + (r+1));
        assert.ok(cell, `${source}: missing cell ${r},${c}`);
        assert.equal(cell.value, value, `${source}: wrong cell ${r},${c}`);
        assert.equal(cell.type, 'inlineStr');
        assert.equal(cell.formula, undefined);
      }
    }
  } finally { await browser.close(); }
});
