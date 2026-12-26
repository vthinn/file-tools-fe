import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { unzipSync, strFromU8 } from 'fflate';

test('Cross-page Excel downloads preserve exact values, types, repeated headers and source strings', {
  skip: !process.env.TEST_G5C_FIXTURES && 'Set TEST_G5C_FIXTURES for the enabled data XLSX QA stack',
}, async () => {
  const root = process.env.TEST_G5C_FIXTURES;
  const manifest = JSON.parse(await readFile(join(root, 'expected.json'), 'utf8'));
  assert.ok(manifest.cases.length > 0);
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    for (const item of manifest.cases) {
      const locale = item.locale ?? 'vi';
      const context = await browser.newContext();
      const page = await context.newPage();
      page.setDefaultTimeout(180_000);
      await context.addCookies([{ name: 'mediakit_locale', value: locale,
        url: process.env.TEST_BASE_URL ?? 'http://localhost:3000' }]);
      await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + (item.scan ? '/pdf-scan-to-xlsx' : '/pdf-to-xlsx'));
      await page.waitForFunction(() => document.querySelector('input[type=file]')?.disabled === false);
      await page.locator('input[type=file]').setInputFiles(join(root, item.file));
      if (item.scan) await page.getByRole('region', { name: locale === 'en' ? 'Options' : 'Tùy chọn' })
        .getByLabel(locale === 'en' ? 'Language' : 'Ngôn ngữ').selectOption(item.language ?? 'vie+eng');
      const upload = page.waitForResponse(response => response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/pdf-to-xlsx');
      await page.getByRole('button', { name: locale === 'en' ? 'Create Excel' : 'Tạo Excel', exact: true }).click();
      assert.equal((await upload).status(), 202, item.id);
      const result = page.getByRole('region', { name: locale === 'en' ? 'Result' : 'Kết quả xử lý' });
      await result.waitFor();
      for (const [key, count] of Object.entries(item.summary)) {
        if (!count) continue;
        const label = key === 'joinedTables' ? (locale === 'en' ? `Joined ${count} table parts` : `Nối ${count} phần bảng`)
          : key === 'repeatedHeaders' ? (locale === 'en' ? `Removed ${count} repeated header rows` : `Bỏ ${count} hàng tiêu đề lặp`)
            : locale === 'en' ? `${count} typed cells` : `${count} ô có kiểu dữ liệu`;
        await result.getByText(label, { exact: false }).waitFor();
      }
      const waiting = page.waitForEvent('download');
      await result.getByRole('button', { name: locale === 'en' ? 'Download XLSX' : 'Tải XLSX', exact: true }).click();
      const download = await waiting;
      const output = process.env.TEST_G5C_DOWNLOADS ?? '/tmp/mediakit-g5c-downloads';
      await mkdir(output, { recursive: true });
      await download.saveAs(join(output, item.id + '.xlsx'));
      const zip = unzipSync(await readFile(await download.path()));
      const content = Object.fromEntries(Object.entries(zip).filter(([name]) => name.endsWith('.xml')).map(([name, value]) => [name, strFromU8(value)]));
      const actual = await page.evaluate(content => {
        const xml = name => new DOMParser().parseFromString(content[name], 'application/xml');
        const styles = xml('xl/styles.xml');
        const formats = Object.fromEntries(Array.from(styles.querySelectorAll('numFmts > numFmt'), node => [node.getAttribute('numFmtId'), node.getAttribute('formatCode')]));
        const builtins = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'mm-dd-yy', 49: '@' };
        const cellFormats = Array.from(styles.querySelector('cellXfs').children, node => formats[node.getAttribute('numFmtId')] ?? builtins[node.getAttribute('numFmtId')] ?? node.getAttribute('numFmtId'));
        return Array.from(xml('xl/workbook.xml').querySelectorAll('sheet'), node => {
          const sheet = xml(`xl/worksheets/sheet${node.getAttribute('sheetId')}.xml`);
          const cells = Object.fromEntries(Array.from(sheet.querySelectorAll('c'), cell => {
            const type = cell.getAttribute('t') ?? 'n';
            const value = type === 'inlineStr' ? Array.from(cell.querySelectorAll('t'), t => t.textContent).join('') : cell.querySelector('v')?.textContent ?? '';
            return [cell.getAttribute('r'), { value, type, format: cellFormats[Number(cell.getAttribute('s') ?? 0)], formula: cell.querySelector('f')?.textContent }];
          }).filter(([, cell]) => cell.value !== ''));
          return { name: node.getAttribute('name'), dimension: sheet.querySelector('dimension')?.getAttribute('ref'),
            merges: Array.from(sheet.querySelectorAll('mergeCell'), cell => cell.getAttribute('ref')).sort(), cells };
        });
      }, content);
      assert.deepEqual(actual.map(sheet => sheet.name), item.sheets.map(sheet => sheet.name), `${item.id}: sheets`);
      for (const expected of item.sheets) {
        const sheet = actual.find(sheet => sheet.name === expected.name);
        assert.equal(sheet.dimension, expected.dimension, `${item.id}/${sheet.name}: dimensions`);
        assert.deepEqual(sheet.merges, (expected.merges ?? []).slice().sort(), `${item.id}/${sheet.name}: merged ranges`);
        assert.deepEqual(Object.keys(sheet.cells).sort(), Object.keys(expected.cells).sort(), `${item.id}/${sheet.name}: occupied positions`);
        for (const [address, value] of Object.entries(expected.cells)) {
          const cell = sheet.cells[address];
          assert.equal(cell.formula, undefined, `${item.id}/${sheet.name}/${address}: unsafe formula`);
          assert.equal(cell.type, value.type, `${item.id}/${sheet.name}/${address}: type`);
          if (typeof value.value === 'number') assert.ok(Math.abs(Number(cell.value) - value.value) < 1e-9, `${item.id}/${sheet.name}/${address}: numeric value`);
          else assert.equal(cell.value, value.value, `${item.id}/${sheet.name}/${address}: string value`);
          if (value.format) assert.equal(cell.format, value.format, `${item.id}/${sheet.name}/${address}: display format`);
        }
      }
      await page.screenshot({ path: join(output, item.id + ".png"), fullPage: true });
      await context.close();
    }
  } finally { await browser.close(); }
});
