import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const fixtures = process.env.TEST_OFFICE_FIXTURES;
const skip = !fixtures && 'Set TEST_OFFICE_FIXTURES to the backend Office test fixture directory';
const { version } = JSON.parse(await readFile(new URL('../node_modules/pdfjs-dist/package.json', import.meta.url)));

async function withBrowser(run) {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(20_000);
    await page.route('**/test-pdfjs.mjs', route => route.fulfill({
      path: new URL('../node_modules/pdfjs-dist/legacy/build/pdf.mjs', import.meta.url).pathname,
      contentType: 'text/javascript',
    }));
    await run(page);
  } finally {
    await browser.close();
  }
}

async function choose(page, route, file) {
  assert.equal((await page.goto(base + route)).status(), 200);
  await page.locator('input[type=file]:enabled').setInputFiles(join(fixtures, file));
  await page.getByText(file, { exact: true }).waitFor();
}

async function convert(page, endpoint, filename, checkQuery = () => {}, sample) {
  const action = page.getByRole('button', { name: 'Chuyển sang PDF' });
  const progress = page.getByRole('region', { name: 'Trạng thái xử lý' });
  // Hold the first status fetch so the queued UI can be inspected before a fast local job finishes.
  async function checkPending(route) {
    const request = route.request();
    if (request.method() !== 'GET') return route.continue();
    await page.unroute(statusUrl, checkPending);
    await progress.getByText('Đang chờ xử lý…', { exact: true }).waitFor();
    const indicator = progress.getByRole('progressbar');
    await indicator.waitFor();
    assert.equal(await indicator.getAttribute('value'), null);
    assert.equal(await action.count(), 0);
    return route.continue();
  }
  const statusUrl = new URL(endpoint, base).href;
  await page.route(statusUrl, checkPending);
  const accepted = page.waitForResponse(response => response.request().method() === 'POST' &&
    new URL(response.url()).pathname === endpoint);
  await action.click();
  const response = await accepted;
  assert.equal(response.status(), 202);
  checkQuery(new URL(response.url()).searchParams);
  const result = page.getByRole('region', { name: 'Kết quả xử lý' });
  await result.getByText(/Hết hạn tải sau/).waitFor();
  assert.equal(await page.getByRole('progressbar', { includeHidden: true }).count(), 0);
  const waiting = page.waitForEvent('download');
  await result.getByRole('button', { name: 'Tải PDF' }).click();
  const download = await waiting;
  assert.equal(download.suggestedFilename(), filename);
  const bytes = await readFile(await download.path());
  if (process.env.TEST_OFFICE_OUTPUT) {
    await writeFile(join(process.env.TEST_OFFICE_OUTPUT, sample || filename), bytes);
  }
  return bytes;
}

async function inspect(page, bytes) {
  return page.evaluate(async ({ bytes, version }) => {
    const pdfjs = await import('/test-pdfjs.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = `/pdfjs/${version}/pdf.worker.min.mjs`;
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
    try {
      const doc = await task.promise;
      const pages = [];
      for (let index = 1; index <= doc.numPages; index++) {
        const page = await doc.getPage(index);
        const { width, height } = page.getViewport({ scale: 1 });
        const { items } = await page.getTextContent();
        const { fnArray } = await page.getOperatorList();
        pages.push({
          width, height,
          text: items.map(item => item.str).join(' ').normalize('NFC').replace(/\s+/g, ' '),
          positions: items.map(item => [item.str, item.transform[4], item.transform[5]]),
          hasImage: fnArray.some(operation => [pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject].includes(operation)),
        });
      }
      return pages;
    } finally {
      await task.destroy();
    }
  }, { bytes: [...bytes], version });
}

test('Word Workspace downloads the Vietnamese document with its table and image', { skip }, () => withBrowser(async page => {
  await choose(page, '/word-to-pdf', 'mau-tieng-viet.docx');
  const [first, ...next] = await inspect(page, await convert(page, '/api/word', 'word-da-chuyen.pdf'));
  assert.equal(next.length, 0);
  assert.match(first.text, /Báo cáo thử nghiệm tiếng Việt/);
  assert.match(first.text, /Chuyển đổi tài liệu có bảng biểu và hình ảnh/);
  const cells = ['Hạng mục', 'Kết quả', 'Kiểm tra phông chữ', 'Đã hoàn tất']
    .map(phrase => first.positions.find(([text]) => text.trim() === phrase));
  assert.ok(cells.every(Boolean), JSON.stringify(first.positions));
  const [, left, top] = cells[0];
  assert.ok(cells[1][1] > left && Math.abs(cells[1][2] - top) < 1);
  assert.ok(Math.abs(cells[2][1] - left) < 1 && cells[2][2] < top);
  assert.ok(Math.abs(cells[3][1] - cells[1][1]) < 1 && Math.abs(cells[3][2] - cells[2][2]) < 1);
  assert.ok(first.hasImage);
  await page.getByRole('button', { name: 'Làm tiếp tệp khác' }).click();
  assert.equal(await page.getByRole('region', { name: 'Kết quả xử lý' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Chuyển sang PDF' }).isDisabled(), true);
}));

test('Excel Workspace preserves print areas and exports selected sheets fitted to width', { skip }, () => withBrowser(async page => {
  await choose(page, '/excel-to-pdf', 'workbook.xlsx');
  const list = page.getByRole('region', { name: 'Xem trước' });
  await list.getByRole('checkbox', { name: 'Báo cáo', exact: true }).waitFor();
  assert.equal(await list.getByRole('checkbox', { name: 'Nội bộ' }).count(), 0);
  const standard = await inspect(page, await convert(page, '/api/office', 'xlsx-da-chuyen.pdf', query => {
    assert.equal(query.get('format'), 'xlsx');
    assert.equal(query.has('sheets') || query.has('fit-width'), false);
  }, 'workbook-default.pdf'));
  const text = standard.map(page => page.text).join(' ');
  assert.match(standard[0].text, /Báo cáo tiếng Việt/);
  assert.match(standard[0].text, /1234\.00/);
  assert.doesNotMatch(text, /NGOÀI VÙNG IN|BẢNG TÍNH ẨN/);

  await list.getByRole('checkbox', { name: 'Bảng rộng' }).check();
  await page.getByRole('region', { name: 'Tùy chọn' }).getByRole('checkbox', { name: 'Vừa chiều ngang trang giấy' }).check();
  assert.equal(await page.getByRole('region', { name: 'Kết quả xử lý' }).count(), 0);
  const fitted = await inspect(page, await convert(page, '/api/office', 'xlsx-da-chuyen.pdf', query => {
    assert.equal(query.get('sheets'), '2');
    assert.equal(query.get('fit-width'), '1');
  }, 'workbook-fit.pdf'));
  assert.ok(fitted.length > 1 && fitted.length < standard.length, `${standard.length} → ${fitted.length}`);
  assert.match(fitted[0].text, /Hồ sơ 01.*Hồ sơ 20/);
  assert.match(fitted.map(page => page.text).join(' '), /Đối chiếu 20/);
  assert.doesNotMatch(fitted[0].text, /Báo cáo tiếng Việt/);
  console.log(`Excel mẫu local: ${standard.length} trang mặc định, ${fitted.length} trang khi chọn Bảng rộng và vừa chiều ngang`);
}));

test('PPTX Workspace downloads visible slides with their order, images and aspect ratio', { skip }, () => withBrowser(async page => {
  for (const [file, ratio] of [['slides-wide.pptx', 16 / 9], ['slides-tall.pptx', 0.6]]) {
    await choose(page, '/pptx-to-pdf', file);
    const slides = await inspect(page, await convert(page, '/api/office', 'pptx-da-chuyen.pdf', query => {
      assert.equal(query.get('format'), 'pptx');
    }, file.replace('.pptx', '.pdf')));
    assert.equal(slides.length, 2);
    assert.match(slides[0].text, /Báo cáo tiếng Việt/);
    assert.match(slides[0].text, /Đà Nẵng/);
    assert.match(slides[1].text, /Kết quả đối chiếu/);
    assert.doesNotMatch(slides.map(page => page.text).join(' '), /NỘI DUNG ẨN/);
    for (const slide of slides) {
      assert.ok(slide.hasImage);
      assert.ok(Math.abs(slide.width / slide.height - ratio) < 0.01);
    }
  }
}));
