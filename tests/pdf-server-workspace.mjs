import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { chromium } from 'playwright-core';

const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const password = 'Mật khẩu hồ sơ mẫu 2026';
const launch = () => chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
function sizeLabel(bytes) {
  const small = bytes < 1_000_000;
  const decimals = small ? 1 : 2;
  const format = new Intl.NumberFormat('vi', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${format.format(bytes / (small ? 1000 : 1_000_000))} ${small ? 'KB' : 'MB'}`;
}

async function downloadResult(page, name) {
  const result = page.getByRole('region', { name: 'Kết quả xử lý' });
  await result.getByText(/Hết hạn tải sau/).waitFor();
  const downloading = page.waitForEvent('download');
  await result.getByRole('button', { name: 'Tải PDF' }).click();
  const file = await downloading;
  assert.equal(file.suggestedFilename(), name);
  return readFile(await file.path());
}

test('PDF compression Workspace downloads both presets and shows actual sizes', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto(base + '/pdf/compress');
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1800;
      canvas.height = 3000;
      const context = canvas.getContext('2d');
      const pixels = context.createImageData(canvas.width, canvas.height);
      let seed = 31;
      for (let offset = 0; offset < pixels.data.length; offset += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const shade = 208 + (seed >>> 27);
        pixels.data.set([shade, shade, shade, 255], offset);
      }
      context.putImageData(pixels, 0, 0);
      context.fillStyle = '#25364a';
      context.font = '48px sans-serif';
      for (let y = 130; y < 2800; y += 145) context.fillText('Hồ sơ đăng ký thử nghiệm', 120, y);
      return canvas.toDataURL('image/jpeg', 0.98).split(',')[1];
    });
    const pdf = await PDFDocument.create();
    const stamp = await pdf.embedJpg(Buffer.from(image, 'base64'));
    pdf.addPage([595, 842]).drawImage(stamp, { x: 0, y: 0, width: 595, height: 842 });
    const original = Buffer.from(await pdf.save());
    await page.locator('input[accept=".pdf,application/pdf"]:enabled').waitFor({ state: 'attached' });
    await page.getByLabel('Tệp PDF').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: original });
    const level = page.getByRole('region', { name: 'Tùy chọn' }).getByLabel('Mức nén');
    const results = [];
    for (const preset of ['quality', 'strong']) {
      await level.selectOption(preset);
      const submitting = page.waitForRequest(request => request.method() === 'POST' &&
        new URL(request.url()).pathname === '/api/pdf');
      await page.getByRole('button', { name: 'Nén PDF', exact: true }).click();
      assert.equal(new URL((await submitting).url()).searchParams.get('preset'), preset);
      const output = await downloadResult(page, 'pdf-da-nen.pdf');
      assert.deepEqual((await PDFDocument.load(output)).getPage(0).getSize(), { width: 595, height: 842 });
      assert.ok(output.length <= original.length);
      await page.getByRole('region', { name: 'Kết quả xử lý' })
        .getByText(`Trước ${sizeLabel(original.length)} · Sau ${sizeLabel(output.length)}`).waitFor();
      results.push(output.length);
    }
    assert.ok(results[1] < results[0], `quality=${results[0]}, strong=${results[1]}`);
    console.log(`PDF mẫu scan (byte) — gốc ${original.length}, giữ chất lượng ${results[0]}, nén mạnh ${results[1]}`);
    await page.getByRole('button', { name: 'Làm tiếp tệp khác' }).click();
    assert.equal(await page.getByRole('region', { name: 'Kết quả xử lý' }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Nén PDF', exact: true }).isDisabled(), true);
  } finally {
    await browser.close();
  }
});

test('PDF password Workspace rejects mismatch, allows retry, and downloads decrypted PDF', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);
    const source = await PDFDocument.create();
    source.addPage([420, 595]);
    const posts = [];
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/pdf') posts.push(request);
    });
    await page.goto(base + '/pdf/protect');
    await page.locator('input[accept=".pdf,application/pdf"]:enabled').waitFor({ state: 'attached' });
    await page.getByLabel('Tệp PDF').setInputFiles({
      name: 'ho-so.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save({ useObjectStreams: false })),
    });
    const secret = page.getByLabel('Mật khẩu mở tệp');
    const confirmation = page.getByLabel('Xác nhận mật khẩu');
    await secret.fill(password);
    await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
    assert.equal(await secret.getAttribute('type'), 'text');
    await page.getByRole('button', { name: 'Ẩn mật khẩu' }).click();
    assert.equal(await secret.getAttribute('type'), 'password');
    await confirmation.fill('xác nhận sai');
    await confirmation.press('Enter');
    await page.getByRole('alert').filter({ hasText: 'Mật khẩu xác nhận chưa khớp.' }).waitFor();
    assert.equal(posts.length, 0);

    await confirmation.fill(password);
    await confirmation.press('Enter');
    const encrypted = await downloadResult(page, 'pdf-da-bao-ve.pdf');
    await assert.rejects(PDFDocument.load(encrypted), /is encrypted/);
    assert.equal(await secret.inputValue(), '');
    assert.equal(await confirmation.inputValue(), '');
    const stranger = await browser.newContext();
    try {
      const token = await posts[0].headerValue('x-job-token');
      const result = await stranger.request.get(base + '/api/pdf/result', { headers: { 'X-Job-Token': token } });
      assert.equal(result.status(), 404);
    } finally {
      await stranger.close();
    }

    await page.goto(base + '/pdf/unlock');
    await page.locator('input[accept=".pdf,application/pdf"]:enabled').waitFor({ state: 'attached' });
    await page.getByLabel('Tệp PDF').setInputFiles({
      name: 'ho-so-bao-ve.pdf', mimeType: 'application/pdf', buffer: encrypted,
    });
    const current = page.getByLabel('Mật khẩu mở tệp');
    await current.fill('sai-mật-khẩu');
    await page.getByRole('button', { name: 'Gỡ mật khẩu PDF' }).click();
    await page.getByRole('region', { name: 'Trạng thái xử lý' }).getByRole('alert').filter({ hasText: 'Mật khẩu PDF không đúng.' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Tải PDF' }).count(), 0);
    await current.fill(password);
    await current.press('Enter');
    const decrypted = await downloadResult(page, 'pdf-da-mo-khoa.pdf');
    assert.deepEqual((await PDFDocument.load(decrypted)).getPage(0).getSize(), { width: 420, height: 595 });
    assert.equal(posts.length, 3);
    assert.ok(posts.every(request => !new URL(request.url()).searchParams.has('password')));
  } finally {
    await browser.close();
  }
});
