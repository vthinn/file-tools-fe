import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { chromium } from 'playwright-core';

const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const launch = () => chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

async function change(page, name, locale) {
  await page.getByRole('button', { name: /^(Ngôn ngữ|Language) \(/ }).click();
  await page.getByRole('button', { name, exact: true }).click();
  await page.waitForFunction(value => document.documentElement.lang === value, locale);
}

test('locale survives reload and keeps PDF files and order in the same workspace', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    await page.goto(base);
    await page.locator('.hub-grid a[href="/pdf/merge"]').click();
    await page.waitForURL('**/pdf/merge');
    assert.equal(await page.locator('html').getAttribute('lang'), 'vi');
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const buffer = Buffer.from(await pdf.save());
    await page.locator('input[type=file]').setInputFiles(['a.pdf', 'b.pdf'].map(name => ({name, mimeType: 'application/pdf', buffer})));
    await page.getByRole('button', { name: 'Đưa b.pdf lên' }).click();
    await change(page, 'English', 'en');
    assert.ok(page.url().endsWith('/pdf/merge'));
    const files = await page.getByRole('list', { name: 'PDF file order' }).getByRole('listitem').allTextContents();
    assert.match(files[0], /b\.pdf/);
    assert.match(files[1], /a\.pdf/);
    await page.getByRole('button', { name: 'Merge PDF', exact: true }).click();
    const downloaded = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download PDF' }).click();
    assert.equal((await PDFDocument.load(await readFile(await (await downloaded).path()))).getPageCount(), 2);
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    await page.getByRole('link', { name: 'All tools', exact: true }).click();
    await page.getByRole('region', { name: 'Recently used tools' }).getByRole('link', { name: 'Merge PDF' }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await change(page, 'Tiếng Việt', 'vi');
    assert.equal(await page.getByRole('button', { name: /^(Ngôn ngữ|Language) \(/ }).getAttribute('aria-expanded'), 'false');
  } finally { await browser.close(); }
});

test('compression result localizes reduction and target when the language changes', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const expiresAt = Date.now() + 60_000;
    await page.route('**/api/capabilities', route => route.fulfill({ json: { videoTargetCompression: true } }));
    await page.route('**/api/session', route => route.fulfill({ json: { ready: true } }));
    await page.route(/\/api\/video(?:\?|$)/, route => route.request().method() === 'POST'
      ? route.fulfill({ status: 202, json: { expiresAt } })
      : route.fulfill({ json: { state: 'ready', expiresAt, result: { inputBytes: 2_000_000, outputBytes: 800_000 } } }));
    await page.goto(base + '/video/compress');
    await page.locator('input[type=file]').setInputFiles({
      name: 'sample.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(2_000_000),
    });
    await page.getByRole('radio', { name: /Theo dung lượng mục tiêu/ }).check();
    await page.getByRole('spinbutton', { name: 'Dung lượng tối đa (MB)' }).fill('1');
    await page.getByRole('button', { name: 'Nén Video', exact: true }).click();
    await page.getByText(/Giảm 60%.*Mục tiêu 1 MB/).waitFor();
    await change(page, 'English', 'en');
    await page.getByText(/60% smaller.*Target 1 MB/).waitFor();
  } finally { await browser.close(); }
});

test('failed language update preserves selected PDFs and can be retried', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(base + '/pdf/merge');
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const buffer = Buffer.from(await pdf.save());
    await page.locator('input[type=file]').setInputFiles(['a.pdf', 'b.pdf'].map(name => ({
      name, mimeType: 'application/pdf', buffer,
    })));
    await page.getByRole('button', { name: 'Đưa b.pdf lên' }).click();
    let offline = true;
    await page.route('**/pdf/merge', route => offline && route.request().headers()['next-action']
      ? route.abort('failed') : route.continue());
    await page.getByRole('button', { name: 'Ngôn ngữ (Tiếng Việt)' }).click();
    await page.getByRole('button', { name: 'English', exact: true }).click();
    const alert = page.getByRole('banner').getByRole('alert');
    await alert.getByText('Không thể đổi ngôn ngữ. Hãy thử lại.').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), 'vi');
    assert.match(await page.getByRole('listitem').first().innerText(), /b\.pdf/);
    offline = false;
    await change(page, 'English', 'en');
    await alert.waitFor({ state: 'hidden' });
    assert.match(await page.getByRole('list', { name: 'PDF file order' }).getByRole('listitem').first().innerText(), /b\.pdf/);
  } finally { await browser.close(); }
});

test('locale preserves the running compression job and its downloadable result', { skip: !process.env.TEST_I18N_VIDEO }, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const tokens = new Set();
    let submissions = 0;
    page.on('request', request => {
      if (new URL(request.url()).pathname !== '/api/video') return;
      if (request.method() === 'POST') submissions++;
      const token = request.headers()['x-job-token'];
      if (token) tokens.add(token);
    });
    await page.goto(base + '/video/compress');
    await page.locator('input[type=file]').setInputFiles(process.env.TEST_I18N_VIDEO);
    await page.getByRole('button', { name: 'Nén Video', exact: true }).click();
    await page.getByRole('progressbar', { name: 'Tiến trình xử lý' }).waitFor();
    await page.getByText('FFmpeg đang xử lý…', { exact: true }).waitFor();
    await change(page, 'English', 'en');
    await page.getByRole('progressbar', { name: 'Job progress' }).waitFor();
    assert.match(await page.locator('.workspace-file-name').textContent(), /\.mp4/);
    assert.ok(await page.getByRole('radio', {name: /Keep quality/}).isChecked());
    const downloaded = page.waitForEvent('download', { timeout: 90_000 });
    await page.getByRole('button', { name: 'Download MP4' }).click({ timeout: 90_000 });
    assert.equal((await readFile(await (await downloaded).path())).subarray(4, 8).toString(), 'ftyp');
    assert.equal(submissions, 1);
    assert.equal(tokens.size, 1);
  } finally { await browser.close(); }
});

test('legacy, unknown and unavailable invite errors follow the current language', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    let reply = { error: 'Mã mời không hợp lệ, đã hết hạn hoặc đã hết lượt dùng.' };
    await page.route('**/api/invite', route => reply
      ? route.fulfill({ status: 403, json: reply })
      : route.abort('failed'));
    await page.goto(base + '/invite');
    await page.getByLabel('Mã mời').fill('fixture');
    await page.getByRole('button', { name: 'Vào bản beta' }).click();
    await page.getByText(reply.error, { exact: true }).waitFor();
    await change(page, 'English', 'en');
    await page.getByText('The invite code is invalid, expired or has no uses left.', { exact: true }).waitFor();

    reply = { error: 'Lỗi từ một phiên bản API mới.', errorCode: 'UNRECOGNIZED' };
    await page.getByRole('button', { name: 'Enter beta' }).click();
    await page.getByText('Could not complete the request. Try again.', { exact: true }).waitFor();
    await change(page, 'Tiếng Việt', 'vi');
    await page.getByText(reply.error, { exact: true }).waitFor();

    reply = null;
    await page.getByRole('button', { name: 'Vào bản beta' }).click();
    await page.getByText('Không thể xác minh mã mời.', { exact: true }).waitFor();
    await change(page, 'English', 'en');
    await page.getByText('Could not verify the invite code.', { exact: true }).waitFor();
  } finally { await browser.close(); }
});

test('header language picker opens on desktop hover and mobile tap', async () => {
  const browser = await launch();
  try {
    const desktop = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    await desktop.goto(base);
    const desktopHeader = desktop.getByRole('banner');
    const trigger = desktopHeader.getByRole('button', { name: 'Ngôn ngữ (Tiếng Việt)' });
    assert.match(await trigger.textContent(), /🇻🇳.*Tiếng Việt/);
    await trigger.hover();
    const english = desktopHeader.getByRole('button', { name: 'English', exact: true });
    await english.waitFor();
    assert.match(await english.textContent(), /🇬🇧.*English/);
    const menu = desktopHeader.getByRole('group', { name: 'Ngôn ngữ' });
    const triggerBox = await trigger.boundingBox();
    const menuBox = await menu.boundingBox();
    assert.equal(menuBox.width, triggerBox.width);
    assert.equal(menuBox.x, triggerBox.x);
    const brandBox = await desktopHeader.getByRole('link', { name: 'MediaKit' }).boundingBox();
    const navBox = await desktopHeader.getByRole('navigation').boundingBox();
    assert.ok(navBox.x - (brandBox.x + brandBox.width) > triggerBox.x - (navBox.x + navBox.width));
    await desktopHeader.getByRole('link', { name: 'MediaKit' }).hover();
    await english.waitFor({ state: 'hidden' });
    const search = desktop.getByRole('searchbox');
    await search.fill('pdf');
    await trigger.hover();
    await english.waitFor();
    await desktop.keyboard.press('Escape');
    await english.waitFor({ state: 'hidden' });
    assert.equal(await search.inputValue(), 'pdf');
    assert.equal(await search.evaluate(input => input === document.activeElement), true);
    await trigger.focus();
    await desktop.keyboard.press('Enter');
    await english.waitFor();
    await desktop.keyboard.press('Escape');
    await english.waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate(button => button === document.activeElement), true);

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await mobile.goto(base);
    const mobileHeader = mobile.getByRole('banner');
    await mobileHeader.getByRole('navigation').getByRole('link', { name: 'Công cụ PDF' }).tap();
    await mobile.waitForURL('**/cong-cu/pdf');
    await mobileHeader.getByRole('button', { name: 'Ngôn ngữ (Tiếng Việt)' }).tap();
    const mobileMenu = mobileHeader.getByRole('group', { name: 'Ngôn ngữ' });
    const mobileTrigger = mobileHeader.getByRole('button', { name: 'Ngôn ngữ (Tiếng Việt)' });
    assert.equal((await mobileMenu.boundingBox()).width, (await mobileTrigger.boundingBox()).width);
    await mobileHeader.getByRole('button', { name: 'English', exact: true }).tap();
    await mobileHeader.getByRole('button', { name: 'Language (English)' }).waitFor();
    assert.ok(mobile.url().endsWith('/cong-cu/pdf'));
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await mobile.reload();
    assert.equal(await mobile.locator('html').getAttribute('lang'), 'en');
  } finally { await browser.close(); }
});
