import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { PDFDocument, degrees } from 'pdf-lib';

const { version } = JSON.parse(await readFile(new URL('../node_modules/pdfjs-dist/package.json', import.meta.url), 'utf8'));
const base = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3174';

async function raster(page, pdf, index) {
  return page.evaluate(async ({ data, index, version }) => {
    const assets = '/pdfjs/' + version + '/';
    const pdfjs = await import('/test-pdfjs.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = assets + 'pdf.worker.min.mjs';
    const task = pdfjs.getDocument({ data: new Uint8Array(data), standardFontDataUrl: assets + 'standard_fonts/' });
    try {
      const pdfPage = await (await task.promise).getPage(index);
      const viewport = pdfPage.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await pdfPage.render({ canvas, viewport }).promise;
      const { width, height } = canvas;
      const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      let bounds = [width, height, -1, -1];
      const ink = [];
      let darkest = 255;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const red = pixels[(y * width + x) * 4];
          if (red > 245) continue;
          darkest = Math.min(darkest, red);
          ink.push([x, y]);
          bounds = [Math.min(bounds[0], x), Math.min(bounds[1], y), Math.max(bounds[2], x), Math.max(bounds[3], y)];
        }
      }
      const center = ink.reduce(([sx, sy], [x, y]) => [sx + x / ink.length, sy + y / ink.length], [0, 0]);
      const [xx, yy, xy] = ink.reduce(([xx, yy, xy], [x, y]) => {
        const dx = x - center[0];
        const dy = y - center[1];
        return [xx + dx * dx, yy + dy * dy, xy + dx * dy];
      }, [0, 0, 0]);
      const angle = 90 / Math.PI * Math.atan2(2 * xy, xx - yy);
      const { items } = await pdfPage.getTextContent();
      return { width, height, bounds, darkest, angle, text: items.map(item => item.str).join('') };
    } finally {
      await task.destroy();
    }
  }, { data: [...pdf], index, version });
}

async function download(page) {
  const next = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải PDF' }).click();
  return readFile(await (await next).path());
}

function centered(result, x, y) {
  const [left, top, right, bottom] = result.bounds;
  assert.ok(right > left && bottom > top, JSON.stringify(result));
  assert.ok(Math.abs((left + right) / 2 / result.width - x) < 0.035, JSON.stringify(result));
  assert.ok(Math.abs((top + bottom) / 2 / result.height - y) < 0.035, JSON.stringify(result));
}

async function checkWorkspace(page) {
  const preview = await page.getByRole('region', { name: 'Xem trước' }).boundingBox();
  const settings = await page.getByRole('region', { name: 'Tùy chọn' }).boundingBox();
  assert.ok(preview && settings && preview.x + preview.width <= settings.x, 'preview is left of settings');
}

async function dragMark(page, from, to) {
  const preview = page.getByLabel('Trang PDF xem trước');
  await preview.scrollIntoViewIfNeeded();
  const box = await preview.boundingBox();
  const move = ([x, y], steps) => page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps });
  await move(from, 1);
  await page.mouse.down();
  await move(to, 6);
  await page.mouse.up();
}

test('browser stamps portrait, landscape and rotated CropBox without uploading files', async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
    await page.route('**/test-pdfjs.mjs', route => route.fulfill({
      path: new URL('../node_modules/pdfjs-dist/legacy/build/pdf.mjs', import.meta.url).pathname,
      contentType: 'text/javascript',
    }));
    page.setDefaultTimeout(15_000);
    const requests = [];
    page.on('request', request => {
      if (!request.url().startsWith('http')) return;
      if (request.method() !== 'GET' || new URL(request.url()).origin !== new URL(base).origin) requests.push(request.url());
    });
    const fixture = await PDFDocument.create();
    fixture.addPage([300, 420]);
    fixture.addPage([420, 300]);
    const rotated = fixture.addPage([340, 480]);
    rotated.setCropBox(20, 30, 300, 420);
    rotated.setRotation(degrees(90));
    fixture.addPage([340, 480]).setRotation(degrees(270));
    fixture.addPage([300, 420]).setRotation(degrees(180));
    const file = { name: 'mau.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await fixture.save()) };

    assert.equal((await page.goto(base + '/pdf/sign')).status(), 200);
    await page.locator('input[accept=".pdf,application/pdf"]:enabled').waitFor({ state: 'attached' });
    await page.getByLabel('Tệp PDF').setInputFiles(file);
    await page.getByLabel('Trang PDF xem trước').waitFor();
    await checkWorkspace(page);
    const pad = page.getByLabel('Vùng vẽ chữ ký');
    await pad.scrollIntoViewIfNeeded();
    const box = await pad.boundingBox();
    await page.mouse.move(box.x + 30, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x + 130, box.y + 82, { steps: 10 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Đặt chữ ký trên trang' }).click();
    await page.getByLabel('Vị trí ngang').waitFor();
    await dragMark(page, [0.5, 0.8], [0.4, 0.72]);
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 90; canvas.height = 30;
      const context = canvas.getContext('2d');
      context.fillStyle = '#222';
      context.fillRect(0, 0, 90, 30);
      return ['image/png', 'image/jpeg'].map(type => canvas.toDataURL(type).split(',')[1]);
    });
    await page.getByLabel('Ảnh dấu').setInputFiles({ name: 'ky.png', mimeType: 'image/png', buffer: Buffer.from(image[0], 'base64') });
    for (const index of [2, 3, 4, 5]) {
      await page.getByLabel('Trang xem trước').selectOption(String(index));
      await page.getByRole('button', { name: 'Đặt chữ ký trên trang' }).click();
    }
    await page.getByLabel('Trang xem trước').selectOption('2');
    await dragMark(page, [0.5, 0.8], [0.64, 0.59]);
    await page.getByLabel('Trang xem trước').selectOption('4');
    await page.getByLabel('Thu phóng').selectOption('150');
    await dragMark(page, [0.5, 0.8], [0.3, 0.65]);
    await page.getByLabel('Thu phóng').selectOption('100');
    const signed = await download(page);
    centered(await raster(page, signed, 1), 0.4, 0.72);
    centered(await raster(page, signed, 2), 0.64, 0.59);
    for (const index of [3, 5]) centered(await raster(page, signed, index), 0.5, 0.8);
    centered(await raster(page, signed, 4), 0.3, 0.65);
    await page.getByRole('button', { name: 'Xóa chữ ký trên trang' }).click();
    assert.equal((await raster(page, await download(page), 4)).bounds[2], -1);

    assert.equal((await page.goto(base + '/pdf/watermark')).status(), 200);
    await page.locator('input[accept=".pdf,application/pdf"]:enabled').waitFor({ state: 'attached' });
    await page.getByLabel('Tệp PDF').setInputFiles(file);
    await page.getByLabel('Trang PDF xem trước').waitFor();
    await checkWorkspace(page);
    await page.getByLabel('Nội dung watermark').fill('Bản sao tiếng Việt');
    await page.getByLabel('Phạm vi trang').fill('1-3');
    await page.getByLabel('Góc xoay').fill('28');
    await page.getByLabel('Độ mờ').fill('45');
    await page.getByLabel('Kích thước').fill('8');
    await page.getByLabel('Trang xem trước').selectOption('2');
    await dragMark(page, [0.5, 0.5], [0.58, 0.38]);
    const stamped = await download(page);
    for (const index of [1, 2, 3]) {
      const result = await raster(page, stamped, index);
      centered(result, 0.58, 0.38);
      assert.equal(result.text, 'Bản sao tiếng Việt');
      assert.ok(Math.abs(result.angle - 28) < 4, JSON.stringify(result));
      assert.ok(result.darkest >= 149 && result.darkest <= 162, JSON.stringify(result));
    }
    assert.equal((await raster(page, stamped, 4)).bounds[2], -1);
    await page.getByLabel('Kiểu watermark').selectOption('image');
    await page.getByLabel('Ảnh dấu').setInputFiles({ name: 'dau.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(image[1], 'base64') });
    const imageMark = await download(page);
    for (const index of [1, 2, 3]) centered(await raster(page, imageMark, index), 0.58, 0.38);

    assert.equal((await page.goto(base + '/pdf/page-numbers')).status(), 200);
    await page.locator('input[accept=".pdf,application/pdf"]:enabled').waitFor({ state: 'attached' });
    await page.getByLabel('Tệp PDF').setInputFiles(file);
    await page.getByLabel('Trang PDF xem trước').waitFor();
    await checkWorkspace(page);
    await page.getByLabel('Định dạng số').selectOption('number');
    await page.getByLabel('Trang xem trước').selectOption('3');
    await dragMark(page, [0.5, 0.94], [0.72, 0.84]);
    const simple = await download(page);
    for (const index of [1, 2, 3, 4, 5]) {
      const result = await raster(page, simple, index);
      assert.equal(result.text, String(index));
      centered(result, 0.72, 0.84);
    }
    await page.getByLabel('Định dạng số').selectOption('label');
    await page.getByLabel('Phạm vi trang').fill('1-3');
    await page.getByLabel('Bỏ trang bìa').check();
    await page.getByLabel('Số bắt đầu').fill('5');
    const numbered = await download(page);
    for (const index of [1, 4]) assert.equal((await raster(page, numbered, index)).bounds[2], -1);
    assert.equal((await raster(page, numbered, 2)).text, 'Trang 5 / 2');
    const number = await raster(page, numbered, 3);
    assert.equal(number.text, 'Trang 6 / 2');
    centered(number, 0.72, 0.84);
    await page.setViewportSize({ width: 390, height: 844 });
    const preview = await page.getByRole('region', { name: 'Xem trước' }).boundingBox();
    const settings = await page.getByRole('region', { name: 'Tùy chọn' }).boundingBox();
    assert.ok(preview && settings && preview.y + preview.height <= settings.y, 'preview stacks above settings');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'workspace fits mobile viewport');

    const dropzone = page.getByLabel('Khu vực chọn tệp');
    const dataTransfer = await page.evaluateHandle(({ name, type, data }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], name, { type }));
      return transfer;
    }, { name: 'keo-tha.pdf', type: file.mimeType, data: [...file.buffer] });
    try {
      await dropzone.dispatchEvent('dragover', { dataTransfer });
      assert.equal(await dropzone.getAttribute('data-dragging'), 'true');
      await dropzone.dispatchEvent('drop', { dataTransfer });
      await page.getByText('keo-tha.pdf · 5 trang').waitFor();
    } finally {
      await dataTransfer.dispose();
    }

    assert.deepEqual(requests, []);
  } finally {
    await browser.close();
  }
});
