import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { PDFDocument, degrees, rgb } from 'pdf-lib';
import { unzipSync } from 'fflate';

const base = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3174';

async function browserTest(run) {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10_000);
    const outbound = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET' || new URL(request.url()).origin !== new URL(base).origin) {
        outbound.push(request.method() + ' ' + request.url());
      }
    });
    await run(page);
    assert.deepEqual(outbound, []);
  } finally {
    await browser.close();
  }
}

async function download(page, action, name) {
  await page.getByRole('button', { name: action, exact: true }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Tải kết quả' }).click();
  const result = await event;
  assert.match(result.suggestedFilename(), name);
  return readFile(await result.path());
}

function inspectImage(page, bytes) {
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(new Blob([new Uint8Array(data)]));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixel = Array.from(context.getImageData(8, 8, 1, 1).data);
    image.close();
    return [canvas.width, canvas.height, pixel];
  }, [...bytes]);
}

test('PDF → PNG and JPG exports selected pages, rotation and ZIP order', () => browserTest(async (page) => {
  const pdf = await PDFDocument.create();
  pdf.addPage([72, 144]).setRotation(degrees(90));
  pdf.addPage([72, 72]).drawRectangle({ x: 0, y: 0, width: 72, height: 72, color: rgb(0, 0, 1) });
  const input = { name: 'mau.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
  assert.equal((await page.goto(base + '/pdf/to-png')).status(), 200);
  await page.locator('input[type=file]').setInputFiles(input);
  await page.getByLabel('Trang cần xuất').fill('1');
  const png = await download(page, 'Xuất PNG', /\.png$/);
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.deepEqual(await inspectImage(page, png), [300, 150, [255, 255, 255, 255]]);
  await page.goto(base + '/pdf/to-jpg');
  await page.locator('input[type=file]').setInputFiles(input);
  await page.getByLabel('Trang cần xuất').fill('1-2');
  const zip = unzipSync(await download(page, 'Xuất JPG', /\.zip$/));
  assert.deepEqual(Object.keys(zip), ['trang-001.jpg', 'trang-002.jpg']);
  assert.deepEqual([...zip['trang-002.jpg'].slice(0, 2)], [255, 216]);
  const [width, height, pixel] = await inspectImage(page, zip['trang-002.jpg']);
  assert.deepEqual([width, height], [150, 150]);
  assert.ok(pixel[2] > 240 && pixel[0] < 20 && pixel[1] < 20);
}));

test('JPG and PNG → PDF retains requested page order and validates input', () => browserTest(async (page) => {
  const bytes = await page.evaluate(async () => {
    const image = async (width, height, type) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      context.fillStyle = '#f00';
      context.fillRect(0, 0, width / 2, height);
      return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type })).arrayBuffer()));
    };
    return [await image(80, 40, 'image/jpeg'), await image(40, 80, 'image/png'), await image(24, 36, 'image/png')];
  });
  for (const [index, slug] of ['from-jpg', 'from-png'].entries()) {
    const extension = index ? 'png' : 'jpg';
    const item = { name: 'anh.' + extension, mimeType: index ? 'image/png' : 'image/jpeg', buffer: Buffer.from(bytes[index]) };
    assert.equal((await page.goto(base + '/pdf/' + slug)).status(), 200);
    await page.locator('input[type=file]').setInputFiles({ ...item, buffer: Buffer.from('fake') });
    await page.getByRole('button', { name: 'Tạo PDF' }).click();
    await page.getByRole('alert').filter({ hasText: 'không phải ảnh' }).waitFor();
    const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
    const variant = index ? Buffer.from(bytes[2]) : Buffer.concat([item.buffer.subarray(0, 2), exif, item.buffer.subarray(2)]);
    await page.locator('input[type=file]').setInputFiles([item, { ...item, name: 'anh-khac.' + extension, buffer: variant }]);
    await page.getByLabel('Khổ giấy').selectOption('image');
    await page.getByRole('button', { name: 'Đưa anh-khac.' + extension + ' lên' }).click();
    assert.equal(await page.locator('ol li').first().getByText('anh-khac.' + extension).count(), 1);
    const output = await PDFDocument.load(await download(page, 'Tạo PDF', /\.pdf$/));
    const size = index ? [40, 80] : [80, 40];
    assert.deepEqual(output.getPages().map((p) => [p.getWidth(), p.getHeight()]), [index ? [24, 36] : [40, 80], size]);
    if (index) assert.ok(output.context.enumerateIndirectObjects().some(([, object]) => String(object).includes('/SMask')));
  }
}));

test('pixel budgets reject oversized pages and image headers before rendering', () => browserTest(async (page) => {
  const pdf = await PDFDocument.create();
  pdf.addPage([4000, 4000]);
  await page.goto(base + '/pdf/to-png');
  await page.locator('input[type=file]').setInputFiles({
    name: 'qua-kho.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Xuất PNG', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Vượt giới hạn pixel' }).waitFor();
  await page.goto(base + '/pdf/from-png');
  const header = Buffer.from('89504e470d0a1a0a0000000d494844520000200000002000', 'hex');
  await page.locator('input[type=file]').setInputFiles({ name: 'qua-kho.png', mimeType: 'image/png', buffer: header });
  await page.getByRole('button', { name: 'Tạo PDF', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Giới hạn 16 MP' }).waitFor();
}));
