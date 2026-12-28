import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { unzipSync, strFromU8 } from 'fflate';

test('Structured Excel downloads preserve merged ranges, multiline content and exact cell positions', {
  skip: !process.env.TEST_G5B_FIXTURES && 'Set TEST_G5B_FIXTURES for the enabled structured XLSX QA stack',
}, async () => {
  const root = process.env.TEST_G5B_FIXTURES;
  const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(60_000);
    for (const [locale, source, scan, language = 'vie+eng'] of [['vi', 'merged_multiline', false], ['en', 'merged_multiline', false], ['vi', 'structured', false], ['en', 'structured', false], ['vi', 'structured_scan', true], ['en', 'structured_scan', true], ['vi', 'merged_multiline_scan', true], ['vi', 'merged_multiline_scan', true, 'vie']]) {
      await page.context().addCookies([{ name: 'mediakit_locale', value: locale,
        url: process.env.TEST_BASE_URL ?? 'http://localhost:3000' }]);
      await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + (scan ? '/pdf-scan-to-xlsx' : '/pdf-to-xlsx'));
      await page.waitForFunction(() => document.querySelector('input[type=file]')?.disabled === false);
      await page.locator('input[type=file]').setInputFiles(join(root, source + '.pdf'));
      if (scan) await page.getByRole('region', { name: locale === 'en' ? 'Options' : 'Tùy chọn' }).getByLabel(locale === 'en' ? 'Language' : 'Ngôn ngữ').selectOption(language);
      const upload = page.waitForResponse(response => response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/pdf-to-xlsx');
      await page.getByRole('button', { name: locale === 'en' ? 'Create Excel' : 'Tạo Excel', exact: true }).click();
      assert.equal((await upload).status(), 202);
      const result = page.getByRole('region', { name: locale === 'en' ? 'Result' : 'Kết quả xử lý' });
      await result.waitFor();
      await result.getByText(locale === 'en' ? /merged ranges/ : /vùng ô gộp/).waitFor();
      await result.getByText(locale === 'en' ? /multiline cells/ : /ô nhiều dòng/).waitFor();
      if (source === 'borderless') await result.getByText(locale === 'en' ? /1 borderless tables/ : /1 bảng không viền/).waitFor();
      const waiting = page.waitForEvent('download');
      await result.getByRole('button', { name: locale === 'en' ? 'Download XLSX' : 'Tải XLSX', exact: true }).click();
      const file = await waiting;
      const output = process.env.TEST_G5B_DOWNLOADS ?? '/tmp/mediakit-g5b-downloads';
      await mkdir(output, { recursive: true });
      await file.saveAs(join(output, `${source}-${locale}${scan ? '-' + language : ''}.xlsx`));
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
      assert.ok(cells.every(cell => cell.formula === undefined), `${source}: formulas must never execute`);
      const expected = manifest.documents.find(entry => entry.id === (scan ? source.replace(/_scan$/, '') : source)).pages[0].tables[0];
      const metadata = manifest.documents.find(entry => entry.id === (scan ? source.replace(/_scan$/, '') : source)).pages[0].tables_meta[0];
      const merged = await page.evaluate(value => {
        const doc = new DOMParser().parseFromString(value, 'application/xml');
        return Array.from(doc.querySelectorAll('mergeCell'), cell => cell.getAttribute('ref'));
      }, xml);
      assert.deepEqual(merged.sort(), metadata.merged_ranges.slice().sort());
      assert.match(xml, new RegExp(`dimension ref=\"A1:${String.fromCharCode(64 + expected[0].length)}${expected.length}\"`));
      assert.ok(cells.every(cell => !cell.value || expected.some((row, r) => row.some((value, c) => cell.address === String.fromCharCode(65+c) + (r+1) && cell.value === value))), `${source}: unexpected occupied cell`);
      for (const [r, row] of expected.entries()) for (const [c, value] of row.entries()) {
        const cell = cells.find(item => item.address === String.fromCharCode(65+c) + (r+1));
        if (!value && !cell) continue; // Covered cells have no independent value in OOXML.
        assert.ok(cell, `${source}: missing cell ${r},${c}`);
        assert.equal(cell.value, value, `${source}: wrong cell ${r},${c}`);
        assert.equal(cell.type, 'inlineStr');
        assert.equal(cell.formula, undefined);
      }
    }
  } finally { await browser.close(); }
});
