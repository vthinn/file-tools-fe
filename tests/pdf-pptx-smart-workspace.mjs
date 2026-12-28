import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { unzipSync, strFromU8 } from 'fflate';

const sizes = { wide: [12191999, 6858000], standard: [9144000, 6858000], portrait: [6858000, 9144000] };

test('PowerPoint image and smart editable modes preserve their source-derived slide contract', {
  skip: !process.env.TEST_G6_FIXTURES && 'Set TEST_G6_FIXTURES for the enabled G6 QA stack',
}, async () => {
  const root = process.env.TEST_G6_FIXTURES;
  const cases = JSON.parse(await readFile(join(root, 'browser-expected.json'), 'utf8'));
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(120_000);
    for (const entry of cases) {
      const { locale = 'vi', mode, layout, source, id } = entry;
      await page.context().clearCookies();
      await page.context().addCookies([{ name: 'mediakit_locale', value: locale, url: process.env.TEST_BASE_URL ?? 'http://localhost:3000' }]);
      await page.goto((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/pdf-to-pptx');
      await page.waitForFunction(() => document.querySelector('input[type=file]')?.disabled === false);
      await page.locator('input[type=file]').setInputFiles(join(root, source));
      const options = page.getByRole('region', { name: locale === 'en' ? 'Options' : 'Tùy chọn' });
      await options.getByLabel(locale === 'en' ? 'Conversion mode' : 'Chế độ chuyển đổi').selectOption(mode);
      await options.getByLabel(locale === 'en' ? 'Slide size' : 'Khổ slide').selectOption(layout);
      const uploaded = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/pdf-to-pptx');
      await page.getByRole('button', { name: locale === 'en' ? 'Create PowerPoint' : 'Tạo PowerPoint', exact: true }).click();
      const uploadedResponse = await uploaded;
      assert.equal(uploadedResponse.status(), 202, id);
      const token = await uploadedResponse.request().headerValue('x-job-token');
      const result = page.getByRole('region', { name: locale === 'en' ? 'Result' : 'Kết quả xử lý' });
      await result.waitFor();
      await result.getByRole('button', { name: locale === 'en' ? 'Download PPTX' : 'Tải PPTX', exact: true }).waitFor();
      const status = await (await page.context().request.get((process.env.TEST_BASE_URL ?? 'http://localhost:3000') + '/api/pdf-to-pptx?mode=' + mode, { headers: { 'X-Job-Token': token } })).json();
      assert.equal(status.state, 'ready', id);
      assert.equal(status.slides, entry.slides.length, id);
      if (entry.summary) for (const [key, count] of Object.entries(entry.summary)) assert.equal(status[key], count, `${id}: ${key}`);
      if (mode === 'image') for (const key of ['editableSlides', 'fallbackPages', 'fallbackRegions', 'editableTables', 'editableShapes']) assert.equal(status[key], undefined, `${id}: image metadata stays independent`);
      if (mode === 'editable' && entry.fallbackPages) await result.getByText(locale === 'en' ? /pages preserved as images/ : /trang giữ bằng ảnh/).waitFor();
      if (mode === 'editable' && entry.editableSlides) await result.getByText(locale === 'en' ? /slides with editable objects/ : /slide có đối tượng chỉnh sửa được/).waitFor();
      const downloaded = page.waitForEvent('download');
      await result.getByRole('button', { name: locale === 'en' ? 'Download PPTX' : 'Tải PPTX', exact: true }).click();
      const download = await downloaded;
      const output = process.env.TEST_G6_DOWNLOADS ?? '/tmp/mediakit-g6-downloads';
      await mkdir(output, { recursive: true });
      await download.saveAs(join(output, id + '.pptx'));
      const zip = unzipSync(await readFile(await download.path()));
      const deck = await page.evaluate(value => {
        const doc = new DOMParser().parseFromString(value, 'application/xml');
        const size = doc.getElementsByTagName('p:sldSz')[0];
        return { width: Number(size.getAttribute('cx')), height: Number(size.getAttribute('cy')), slides: doc.getElementsByTagName('p:sldId').length };
      }, strFromU8(zip['ppt/presentation.xml']));
      assert.deepEqual([deck.width, deck.height], sizes[layout], id);
      assert.equal(deck.slides, entry.slides.length, id);
      for (const [index, expected] of entry.slides.entries()) {
        const xml = strFromU8(zip[`ppt/slides/slide${index + 1}.xml`]);
        const actual = await page.evaluate(value => {
          const doc = new DOMParser().parseFromString(value, 'application/xml');
          const text = node => Array.from(node.getElementsByTagName('a:p'), paragraph => Array.from(paragraph.getElementsByTagName('a:t'), run => run.textContent).join('')).join('\n');
          return {
            texts: Array.from(doc.getElementsByTagName('p:sp')).map(text).filter(Boolean),
            textColors: Array.from(doc.getElementsByTagName('p:sp')).filter(shape => text(shape)).map(shape => ({ text: text(shape), color: shape.getElementsByTagName('a:rPr')[0]?.getElementsByTagName('a:srgbClr')[0]?.getAttribute('val') })),
            boxes: Array.from(doc.getElementsByTagName('a:xfrm')).map(transform => { const off = transform.getElementsByTagName('a:off')[0]; const ext = transform.getElementsByTagName('a:ext')[0]; return off && ext ? [Number(off.getAttribute('x')), Number(off.getAttribute('y')), Number(ext.getAttribute('cx')), Number(ext.getAttribute('cy'))] : null; }).filter(Boolean),
            tables: Array.from(doc.getElementsByTagName('a:tbl'), table => Array.from(table.getElementsByTagName('a:tr'), row => Array.from(row.getElementsByTagName('a:tc'), cell => ({ text: text(cell), gridSpan: Number(cell.getAttribute('gridSpan') ?? 1), rowSpan: Number(cell.getAttribute('rowSpan') ?? 1), hMerge: cell.getAttribute('hMerge') === '1', vMerge: cell.getAttribute('vMerge') === '1' })))),
            pictures: doc.getElementsByTagName('p:pic').length,
            shapes: Array.from(doc.getElementsByTagName('p:sp')).filter(shape => !text(shape)).length + doc.getElementsByTagName('p:cxnSp').length,
          };
        }, xml);
        if (expected.texts) assert.deepEqual(actual.texts, expected.texts, `${id} slide ${index + 1}: exact text and order`);
        else assert.equal(actual.texts.join(' ').replace(/\s+/g, ' ').trim(), expected.textStream.replace(/\s+/g, ' ').trim(), `${id} slide ${index + 1}: complete text and order`);
        for (const [x, y, w, h] of actual.boxes) assert.ok(x >= 0 && y >= 0 && w >= 0 && h >= 0 && x+w <= deck.width+1 && y+h <= deck.height+1, `${id}: object stays within slide`);
        if (expected.textColors) assert.deepEqual(actual.textColors, expected.textColors, `${id}: source text colors`);
        assert.deepEqual(actual.tables.map(table => table.map(row => row.map(cell => cell.text))), expected.tables ?? [], `${id} slide ${index + 1}: all table cells`);
        if (expected.merges) {
          const ranges = actual.tables.flatMap(table => table.flatMap((row, r) => row.flatMap((cell, c) => !cell.hMerge && !cell.vMerge && (cell.gridSpan > 1 || cell.rowSpan > 1) ? [`${String.fromCharCode(65+c)}${r+1}:${String.fromCharCode(64+c+cell.gridSpan)}${r+cell.rowSpan}`] : [])));
          assert.deepEqual(ranges.sort(), expected.merges.slice().sort(), `${id}: merge origins and ranges`);
        }
        if (expected.tableMerges) assert.deepEqual(actual.tables.map(table => table.map(row => row.map(({ text: _, ...cell }) => cell))), expected.tableMerges, `${id}: merged cell geometry`);
        assert.equal(actual.pictures, expected.pictures, `${id} slide ${index + 1}: pictures`);
        if (expected.shapes !== undefined) assert.equal(actual.shapes, expected.shapes, `${id} slide ${index + 1}: shapes`);
      }
      await page.screenshot({ path: join(output, id + '.png'), fullPage: true });
    }
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.getByRole('region', { name: 'Result' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(process.env.TEST_G6_DOWNLOADS ?? '/tmp/mediakit-g6-downloads', 'tablet-result.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.getByRole('region', { name: 'Result' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(process.env.TEST_G6_DOWNLOADS ?? '/tmp/mediakit-g6-downloads', 'mobile-result.png') });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(process.env.TEST_G6_DOWNLOADS ?? '/tmp/mediakit-g6-downloads', 'mobile.png') });
  } finally { await browser.close(); }
});
