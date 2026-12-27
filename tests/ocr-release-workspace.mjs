import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const normalized = value => value.normalize('NFC').replace(/\s+/g, ' ').trim();
function cer(expected, actual) {
  const a = [...normalized(expected)], b = [...normalized(actual)];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = row;
  }
  return previous[b.length] / Math.max(1, a.length);
}

test('release OCR keeps Vietnamese text across page, region and image jobs in both locales', {
  skip: !process.env.TEST_RELEASE_FIXTURES && 'Set TEST_RELEASE_FIXTURES to source-authored G0 corpus',
  timeout: 180_000,
}, async () => {
  const root = process.env.TEST_RELEASE_FIXTURES;
  const output = process.env.TEST_RELEASE_DOWNLOADS ?? '/tmp/mediakit-g8/downloads/ocr';
  const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  const documents = Object.fromEntries(manifest.documents.map(entry => [entry.id, entry]));
  const base = process.env.TEST_BASE_URL ?? 'http://localhost:3106';
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  const evidence = [];
  try {
    const cases = ['vi', 'en'].flatMap(locale => ['scan_clear', 'mixed_pages', 'mixed_region', 'damaged_tounicode']
      .map(name => ({ locale, name, file: name + '.pdf', language: 'vie+eng' })));
    cases.push({ locale: 'vi', name: 'scan_clear', file: 'scan_clear.png', language: 'vie' },
      { locale: 'en', name: 'scan_clear', file: 'scan_clear.png', language: 'vie+eng' });
    for (const { locale, name, file, language } of cases) {
      const context = await browser.newContext();
      try {
        await context.addCookies([{ name: 'mediakit_locale', value: locale, url: base }]);
        const page = await context.newPage(); page.setDefaultTimeout(30_000);
        await page.goto(base + '/ocr');
        await page.waitForFunction(() => document.querySelector('input[type=file]')?.disabled === false);
        await page.waitForLoadState('networkidle');
        await page.locator('input[type=file]').setInputFiles(join(root, file));
        await page.getByRole('region', { name: locale === 'en' ? 'Options' : 'Tùy chọn', exact: true })
          .getByRole('combobox').selectOption(language);
        await page.getByRole('button', { name: locale === 'en' ? 'Recognize text' : 'Nhận dạng', exact: true }).click();
        const link = page.getByRole('button', { name: locale === 'en' ? 'Download TXT' : 'Tải TXT', exact: true });
        await link.waitFor();
        const waiting = page.waitForEvent('download'); await link.click();
        const download = await waiting; await download.saveAs(join(output, `${file}-${locale}-${language}.txt`));
        const actual = await readFile(await download.path(), 'utf8');
        const expected = documents[name].pages.map(p => p.text).join('\n\n');
        const score = cer(expected, actual);
        if (name === 'scan_clear' || name === 'mixed_pages') assert.ok(score <= .02, `${name}/${locale}: CER ${score}`);
        if (name === 'damaged_tounicode') assert.ok(score <= .05, `${name}/${locale}: CER ${score}`);
        if (name === 'mixed_region') {
          for (const text of ['Tổng hợp chứng từ', 'Kết thúc bảng kê.', '0012', '0045', '0071']) assert.ok(actual.includes(text), text);
          assert.equal(actual.split('Tổng hợp chứng từ').length - 1, 1);
        }
        evidence.push({ locale, source: file, language, cer: score, outputChars: actual.length });
      } finally { await context.close(); }
    }
    await writeFile(join(output, 'report.json'), JSON.stringify(evidence, null, 2));
  } finally { await browser.close(); }
});
