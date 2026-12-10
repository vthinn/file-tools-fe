import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const fixture = process.env.TEST_VIDEO_REFRAME;

test('Workspace previews Fit and Fill, drags crop position and downloads matching MP4', { skip: !fixture }, async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
    await page.goto(base + '/cong-cu/video');
    await page.getByRole('link', { name: /Đổi khung hình/ }).click();
    await page.getByRole('heading', { level: 1, name: 'Đổi khung hình' }).waitFor();
    await page.locator('input[type=file]').setInputFiles(fixture);
    const video = page.getByLabel('Xem trước video nguồn');
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    const stage = page.getByTestId('reframe-preview');
    const size = async () => {
      const { width, height } = await stage.boundingBox();
      return width / height;
    };
    for (const [label, ratio] of [['1:1', 1], ['16:9', 16 / 9], ['9:16', 9 / 16]]) {
      await page.getByRole('button', { name: label, exact: true }).click();
      assert.ok(Math.abs(await size() - ratio) < 0.01);
    }
    assert.ok(await page.getByLabel('Giữ đủ hình').isChecked());
    assert.ok(parseFloat(await video.evaluate(node => node.style.top)) > 0);
    await page.getByLabel('Cắt đầy khung').check();
    const horizontal = page.getByLabel('Vị trí ngang');
    await horizontal.press('End');
    assert.equal(await horizontal.inputValue(), '1');
    await page.getByRole('button', { name: 'Căn giữa' }).click();
    await stage.scrollIntoViewIfNeeded();
    const box = await stage.boundingBox();
    await page.mouse.move(box.x + 8, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(380, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    assert.equal(await horizontal.inputValue(), '0');
    assert.equal(parseFloat(await video.evaluate(node => node.style.left)), 0);
    const waiting = page.waitForEvent('download');
    const submitted = page.waitForRequest(req => req.method() === 'POST' && req.url().includes('tool=reframe'));
    await page.getByRole('button', { name: 'Đổi khung hình', exact: true }).click();
    const options = new URL((await submitted).url()).searchParams;
    assert.equal(options.get('mode'), 'fill');
    assert.equal(options.get('anchorX'), '0');
    await page.getByRole('button', { name: 'Tải MP4' }).click();
    const file = await waiting;
    assert.equal(file.suggestedFilename(), 'video-da-doi-khung.mp4');
    const bytes = await readFile(await file.path());
    const result = await page.evaluate(async data => {
      const output = document.createElement('video');
      const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'video/mp4' }));
      try {
        await new Promise((resolve, reject) => {
          output.onloadeddata = resolve;
          output.onerror = reject;
          output.src = url;
        });
        await new Promise(resolve => { output.onseeked = resolve; output.currentTime = 0.4; });
        const canvas = document.createElement('canvas');
        canvas.width = output.videoWidth;
        canvas.height = output.videoHeight;
        const context = canvas.getContext('2d');
        context.drawImage(output, 0, 0);
        return [output.videoWidth, output.videoHeight, context.getImageData(20, 20, 1, 1).data[0]];
      } finally { URL.revokeObjectURL(url); }
    }, [...bytes]);
    assert.deepEqual(result.slice(0, 2), [720, 1280]);
    assert.ok(result[2] > 180, JSON.stringify(result));
  } finally { await browser.close(); }
});
