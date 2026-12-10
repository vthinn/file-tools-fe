import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { unzipSync, strFromU8 } from 'fflate';

const fixtures = process.env.TEST_PDF_OFFICE_FIXTURES;
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';

test('PDF Office Workspaces preview sources and download real job results', {
  skip: !fixtures && 'Set TEST_PDF_OFFICE_FIXTURES to the directory of backend PDF → Office test outputs',
}, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(50_000);
    for (const [route, source, action, extension, options] of [
      ['pdf-to-docx', 'docx/ho-so-co-trang-scan.pdf', 'Tạo Word', 'docx', {}],
      ['pdf-to-xlsx', 'xlsx/bang-tieng-viet.pdf', 'Tạo Excel', 'xlsx', { pages: '2' }],
      ['pdf-to-pptx', 'pptx/ho-so-tieng-viet.pdf', 'Tạo PowerPoint', 'pptx', { mode: 'image', layout: 'portrait' }],
      ['pdf-to-pptx', 'editable_pptx/nguon.pdf', 'Tạo PowerPoint', 'pptx', { mode: 'editable', layout: 'standard' }],
    ]) {
      assert.equal((await page.goto(base + '/' + route)).status(), 200);
      await page.locator('input[type=file]:enabled').setInputFiles(join(fixtures, source));
      const preview = page.getByRole('region', { name: 'Xem trước' });
      await preview.getByRole('img', { name: 'Xem trước trang 1' }).waitFor();
      if (options.pages) {
        await page.getByLabel('Phạm vi trang').fill(options.pages);
        await preview.getByRole('img', { name: 'Xem trước trang 2' }).waitFor();
      }
      if (options.mode) {
        await page.getByLabel('Chế độ chuyển đổi').selectOption(options.mode);
        await page.getByLabel('Khổ slide').selectOption(options.layout);
      }
      const accepted = page.waitForResponse(response => response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/' + route);
      await page.getByRole('button', { name: action, exact: true }).click();
      const response = await accepted;
      assert.equal(response.status(), 202);
      for (const [key, value] of Object.entries(options)) {
        assert.equal(new URL(response.url()).searchParams.get(key), value);
      }
      const result = page.getByRole('region', { name: 'Kết quả xử lý' });
      await result.getByText(/Hết hạn tải sau/).waitFor();
      const waiting = page.waitForEvent('download');
      await result.getByRole('button', { name: 'Tải ' + extension.toUpperCase(), exact: true }).click();
      const download = await waiting;
      assert.ok(download.suggestedFilename().endsWith('.' + extension));
      const bytes = await readFile(await download.path());
      const zip = unzipSync(bytes);
      if (extension === 'docx') {
        const xml = strFromU8(zip['word/document.xml']);
        assert.match(xml, /Hồ sơ thanh toán tiếng Việt/);
        assert.match(xml, /<w:tbl>/);
        assert.ok(Object.keys(zip).some(name => name.startsWith('word/media/')));
      } else if (extension === 'xlsx') {
        const xml = Object.entries(zip).filter(([name]) => name.startsWith('xl/worksheets/') || name === 'xl/sharedStrings.xml')
          .map(([, value]) => strFromU8(value)).join('');
        assert.match(xml, />002</);
        assert.match(xml, /Điện thoại liên hệ/);
      } else {
        const size = strFromU8(zip['ppt/presentation.xml']).match(/<p:sldSz cx="(\d+)" cy="(\d+)"/);
        assert.ok(size);
        assert.ok(Math.abs(Number(size[1]) / Number(size[2]) - (options.layout === 'portrait' ? 3 / 4 : 4 / 3)) < 0.001);
        const slide = strFromU8(zip['ppt/slides/slide1.xml']);
        if (options.mode === 'editable') {
          assert.match(slide, /Hồ sơ thanh toán tiếng Việt/);
          assert.match(slide, /<a:tbl>/);
        } else assert.match(slide, /<p:pic>/);
      }
      if (process.env.TEST_PDF_OFFICE_OUTPUT) {
        await writeFile(join(process.env.TEST_PDF_OFFICE_OUTPUT, (options.mode ?? route) + '.' + extension), bytes);
      }
      await result.getByRole('button', { name: 'Làm tiếp tệp khác' }).click();
      assert.equal(await preview.count(), 0);
    }
  } finally {
    await browser.close();
  }
});
