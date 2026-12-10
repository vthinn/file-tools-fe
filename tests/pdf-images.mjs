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
      if (!request.url().startsWith('http')) return;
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
  await page.getByRole('region', { name: 'Kết quả xử lý' }).getByRole('link', { name: 'Tải kết quả' }).click();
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
  await page.locator('input[type=file]:enabled').setInputFiles(input);
  const preview = page.getByRole('region', { name: 'Xem trước' }).getByAltText('Xem trước trang đầu tiên trong vùng chọn');
  await preview.waitFor();
  await page.getByRole('region', { name: 'Tùy chọn' }).getByLabel('Trang cần xuất').fill('2');
  await page.waitForFunction(() => {
    const image = document.querySelector('img[alt="Xem trước trang đầu tiên trong vùng chọn"]');
    return image?.naturalWidth === 72 && image.naturalHeight === 72;
  });
  await page.getByLabel('Trang cần xuất').fill('1');
  const png = await download(page, 'Xuất PNG', /\.png$/);
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.deepEqual(await inspectImage(page, png), [300, 150, [255, 255, 255, 255]]);
  const replacement = await PDFDocument.create();
  replacement.addPage([72, 108]);
  await page.getByLabel('Tệp PDF').setInputFiles({ ...input, buffer: Buffer.from(await replacement.save()) });
  await page.waitForFunction(() => {
    const image = document.querySelector('img[alt="Xem trước trang đầu tiên trong vùng chọn"]');
    return image?.naturalWidth === 72 && image.naturalHeight === 108;
  });
  assert.equal(await page.getByRole('region', { name: 'Kết quả xử lý' }).count(), 0);
  await page.goto(base + '/pdf/to-jpg');
  await page.locator('input[type=file]:enabled').setInputFiles(input);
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
    await page.locator('input[type=file]:enabled').setInputFiles({ ...item, buffer: Buffer.from('fake') });
    await page.getByRole('alert').filter({ hasText: 'không phải ảnh' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Tạo PDF' }).isDisabled(), true);
    const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
    const variant = index ? Buffer.from(bytes[2]) : Buffer.concat([item.buffer.subarray(0, 2), exif, item.buffer.subarray(2)]);
    const secondName = 'anh-khac.' + extension;
    const picker = page.locator('input[type=file]:enabled');
    if (index) {
      const dataTransfer = await page.evaluateHandle(({ names, payloads }) => {
        const transfer = new DataTransfer();
        for (const [position, name] of names.entries()) {
          transfer.items.add(new File([new Uint8Array(payloads[position])], name, { type: 'image/png' }));
        }
        return transfer;
      }, { names: [item.name, secondName], payloads: [[...item.buffer], [...variant]] });
      try {
        await page.getByLabel('Khu vực chọn tệp').dispatchEvent('drop', { dataTransfer });
      } finally {
        await dataTransfer.dispose();
      }
    } else {
      await picker.setInputFiles([item, { ...item, name: secondName, buffer: variant }]);
    }
    await page.getByLabel('Khổ giấy').selectOption('image');
    const list = page.getByRole('list', { name: 'Thứ tự ảnh trong PDF' });
    const first = list.getByRole('listitem').filter({ hasText: item.name });
    const second = list.getByRole('listitem').filter({ hasText: secondName });
    await second.getByRole('img', { name: secondName }).waitFor();
    await page.waitForFunction(({ name, width, height }) => {
      const thumbnail = [...document.images].find(image => image.alt === name);
      return thumbnail?.naturalWidth === width && thumbnail.naturalHeight === height;
    }, { name: secondName, width: index ? 24 : 40, height: index ? 36 : 80 });
    await second.dragTo(first);
    assert.match(await list.getByRole('listitem').first().innerText(), /anh-khac/);
    await page.getByRole('button', { name: 'Đưa ' + secondName + ' xuống' }).click();
    assert.match(await list.getByRole('listitem').first().innerText(), /^anh\./);
    await page.getByRole('button', { name: 'Đưa ' + secondName + ' lên' }).click();
    const output = await PDFDocument.load(await download(page, 'Tạo PDF', /\.pdf$/));
    const size = index ? [40, 80] : [80, 40];
    assert.deepEqual(output.getPages().map((p) => [p.getWidth(), p.getHeight()]), [index ? [24, 36] : [40, 80], size]);
    if (index) assert.ok(output.context.enumerateIndirectObjects().some(([, object]) => String(object).includes('/SMask')));
    await page.getByRole('button', { name: 'Làm tiếp tệp khác' }).click();
    assert.equal(await list.count(), 0);
  }
}));

test('pixel budgets reject oversized pages and image headers before rendering', () => browserTest(async (page) => {
  const pdf = await PDFDocument.create();
  pdf.addPage([4000, 4000]);
  await page.goto(base + '/pdf/to-png');
  await page.locator('input[type=file]:enabled').setInputFiles({
    name: 'qua-kho.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Xuất PNG', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Vượt giới hạn pixel' }).waitFor();
  await page.goto(base + '/pdf/from-png');
  const header = Buffer.from('89504e470d0a1a0a0000000d494844520000200000002000', 'hex');
  await page.locator('input[type=file]:enabled').setInputFiles({ name: 'qua-kho.png', mimeType: 'image/png', buffer: header });
  await page.getByRole('alert').filter({ hasText: 'Giới hạn 16 MP' }).waitFor();
  assert.equal(await page.getByRole('list', { name: 'Thứ tự ảnh trong PDF' }).count(), 0);
}));
