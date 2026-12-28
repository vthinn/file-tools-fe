import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('published resource caps and safe budget failures work automatically in Vietnamese and English', {
  skip: process.env.TEST_RESOURCE_OLD_CAPS === '1' || (!process.env.TEST_RESOURCE_FIXTURES && 'Set TEST_RESOURCE_FIXTURES for a G7 QA stack with lowered limits'),
}, async () => {
  const root = process.env.TEST_RESOURCE_FIXTURES;
  const base = process.env.TEST_BASE_URL ?? 'http://localhost:3104';
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const cases = [
    { kind: 'ocr', page: '/ocr', file: 'native.pdf', action: ['Nhận dạng', 'Recognize text'], download: ['Tải TXT', 'Download TXT'] },
    { kind: 'docx', page: '/pdf-to-docx', file: 'native.pdf', action: ['Tạo Word', 'Create Word document'], download: ['Tải DOCX', 'Download DOCX'] },
    { kind: 'xlsx', page: '/pdf-to-xlsx', file: 'native.pdf', action: ['Tạo Excel', 'Create Excel'], download: ['Tải XLSX', 'Download XLSX'] },
    { kind: 'scanXlsx', page: '/pdf-scan-to-xlsx', file: 'scan-one.pdf', action: ['Tạo Excel', 'Create Excel'], download: ['Tải XLSX', 'Download XLSX'] },
    { kind: 'pptxImage', page: '/pdf-to-pptx', file: 'native.pdf', action: ['Tạo PowerPoint', 'Create PowerPoint'], download: ['Tải PPTX', 'Download PPTX'] },
    { kind: 'pptxEditable', page: '/pdf-to-pptx?mode=editable', file: 'native.pdf', action: ['Tạo PowerPoint', 'Create PowerPoint'], download: ['Tải PPTX', 'Download PPTX'] },
  ];
  const output = process.env.TEST_RESOURCE_DOWNLOADS ?? '/tmp/mediakit-g7/browser';
  await mkdir(output, { recursive: true });
  const report = [];
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(120_000);
    const capabilities = await (await page.request.get(base + '/api/capabilities')).json();
    assert.equal(capabilities.pdfResources.version, 'resource-v1');
    for (const [locale, languageIndex] of [['vi', 0], ['en', 1]]) {
      for (const entry of cases) {
        await page.context().clearCookies();
        await page.context().addCookies([{ name: 'mediakit_locale', value: locale, url: base }]);
        await page.goto(base + entry.page);
        await page.waitForFunction(() => document.querySelector('input[type=file]')?.disabled === false);
        if (entry.kind === 'ocr') await page.waitForLoadState('networkidle');
        const limits = capabilities.pdfResources.limits[entry.kind];
        assert.ok(limits.maxBytes < (entry.kind === 'ocr' ? 20_000_000 : 30_000_000));
        const body = await page.locator('body').innerText();
        assert.ok(body.includes(`${limits.maxBytes / 1_000_000} MB`), `${entry.kind} byte note`);
        assert.match(body, new RegExp(`${limits.maxPages} ${locale === 'vi' ? 'trang' : '(?:PDF )?pages'}`));
        if (entry.kind === 'scanXlsx') assert.match(body, new RegExp(`${limits.maxCells} ${locale === 'vi' ? 'ô' : 'cells'}`));
        const source = await readFile(join(root, entry.file));
        const tooLarge = Buffer.alloc(limits.maxBytes + 1, 32);
        source.copy(tooLarge);
        await page.locator('input[type=file]').setInputFiles({ name: 'above-limit.pdf', mimeType: 'application/pdf', buffer: tooLarge });
        await page.getByRole('alert').filter({ hasText: locale === 'vi' ? /Chọn một.*tối đa/ : /Choose.*up to/ }).waitFor();
        assert.equal(await page.getByRole('button', { name: entry.action[languageIndex], exact: true }).isDisabled(), true);
        await page.locator('input[type=file]').setInputFiles(join(root, entry.file));
        await page.getByRole('button', { name: entry.action[languageIndex], exact: true }).click();
        const ready = page.getByRole('button', { name: entry.download[languageIndex], exact: true });
        await ready.waitFor();
        const waiting = page.waitForEvent('download');
        await ready.click();
        const file = await waiting;
        await file.saveAs(join(output, `${entry.kind}-${locale}-${file.suggestedFilename()}`));
        report.push({ kind: entry.kind, locale, limits, clientRejectedAboveBytes: true, completed: true });
      }
      await page.context().clearCookies();
      await page.context().addCookies([{ name: 'mediakit_locale', value: locale, url: base }]);
      await page.goto(base + '/pdf-to-pptx');
      await page.waitForFunction(() => document.querySelector('input[type=file]')?.disabled === false);
      await page.locator('input[type=file]').setInputFiles(join(root, 'pptx.pdf'));
      const uploaded = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/pdf-to-pptx');
      await page.getByRole('button', { name: cases[4].action[languageIndex], exact: true }).click();
      const response = await uploaded;
      assert.equal(response.status(), 202);
      const key = await response.request().headerValue('x-job-token');
      await page.getByText(locale === 'vi' ? 'Tài liệu vượt ngân sách tài nguyên. Hãy chia nhỏ tài liệu hoặc chọn ít trang hơn.' : 'This document exceeds the resource budget. Split the document or select fewer pages.', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: cases[4].download[languageIndex], exact: true }).count(), 0);
      const result = await page.request.get(base + '/api/pdf-to-pptx/result', { headers: { 'x-job-token': key } });
      assert.equal(result.status(), 409);
      report.push({ locale, overPages: true, noPartialDownload: true });
      await page.screenshot({ path: join(output, 'budget-error-' + locale + '.png'), fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/pdf-scan-to-xlsx');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: join(output, 'mobile.png'), fullPage: true });
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  } finally { await browser.close(); }
});

test('a backend without resource capabilities keeps all six existing limits', {
  skip: process.env.TEST_RESOURCE_OLD_CAPS !== '1' && 'Set TEST_RESOURCE_OLD_CAPS=1 against a resource-disabled QA API',
}, async () => {
  const base = process.env.TEST_BASE_URL ?? 'http://localhost:3104';
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    assert.equal((await (await page.request.get(base + '/api/capabilities')).json()).pdfResources, undefined);
    for (const locale of ['vi', 'en']) for (const [path, mb, pages] of [
      ['/ocr', 20, 15], ['/pdf-to-docx', 30, 15], ['/pdf-to-xlsx', 30, 30],
      ['/pdf-scan-to-xlsx', 30, 6], ['/pdf-to-pptx', 30, 30], ['/pdf-to-pptx?mode=editable', 30, 15],
    ]) {
      await page.context().clearCookies();
      await page.context().addCookies([{ name: 'mediakit_locale', value: locale, url: base }]);
      await page.goto(base + path);
      const body = await page.locator('body').innerText();
      assert.ok(body.includes(`${mb} MB`), path);
      assert.match(body, new RegExp(`${pages} ${locale === 'vi' ? 'trang' : '(?:PDF )?pages'}`));
    }
  } finally { await browser.close(); }
});
