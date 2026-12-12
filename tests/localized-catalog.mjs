import assert from 'node:assert/strict';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { chromium } from 'playwright-core';

const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const fixtures = process.env.TEST_LOCALE_FIXTURES;
const video = process.env.TEST_VIDEO;
const launch = () => chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const widths = [1360, 390];

async function switchToEnglish(page) {
  await page.getByRole('button', { name: /^(Ngôn ngữ|Language) \(/ }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
}

test('all 30 workspaces open in Vietnamese and English on desktop and mobile', {
  skip: !(fixtures && video) && 'Set TEST_LOCALE_FIXTURES and TEST_VIDEO',
}, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const document = await PDFDocument.create();
    document.addPage();
    document.addPage();
    const buffer = Buffer.from(await document.save());
    const pdf = name => ({ name, mimeType: 'application/pdf', buffer });
    for (const locale of ['vi', 'en']) {
      await page.setViewportSize({ width: 1360, height: 900 });
      await page.goto(base);
      if (locale === 'en') await switchToEnglish(page);
      await page.waitForFunction(value => window.document.documentElement.lang === value, locale);
      const cards = page.locator('.hub-grid .hub-card');
      await page.locator('.hub-results-heading').getByText(locale === 'en' ? '30 tools' : '30 công cụ', { exact: true }).waitFor();
      const showMore = page.getByRole('button', { name: locale === 'en' ? /^Show \d+ more tools$/ : /^Hiện thêm \d+ công cụ$/ });
      while (await showMore.isVisible()) {
        const count = await cards.count();
        await showMore.click();
        await page.waitForFunction(previous => document.querySelectorAll('.hub-grid .hub-card').length > previous, count);
      }
      assert.equal(await cards.count(), 30);
      const tools = await cards.evaluateAll(links => links.map(link => ({
        href: link.getAttribute('href'), title: link.querySelector('h3').textContent,
      })));
      if (locale === 'en') assert.ok(tools.some(tool => tool.title === 'Extract audio'));
      for (const { href, title } of tools) {
        await page.setViewportSize({ width: 1360, height: 900 });
        assert.equal((await page.goto(base + href)).status(), 200, href);
        const workspace = page.locator('.tool-workspace');
        const heading = page.getByRole('heading', { level: 1 });
        await heading.waitFor();
        if (locale === 'en') assert.equal(await heading.textContent(), title, href);
        assert.equal(await page.locator('html').getAttribute('lang'), locale);
        assert.ok((await page.title()).length > 0, href);
        if (locale === 'en') assert.ok((await page.title()).includes(title), href);

        if (href === '/video/youtube') {
          for (const width of widths) {
            await page.setViewportSize({ width, height: 900 });
            await page.getByLabel(locale === 'en' ? 'YouTube link' : 'Liên kết YouTube').waitFor();
            assert.ok(await page.evaluate(() => window.document.documentElement.scrollWidth <= innerWidth + 1));
          }
          continue;
        }
        const office = { '/word-to-pdf': 'docx', '/excel-to-pdf': 'xlsx', '/pptx-to-pdf': 'pptx' };
        let input = pdf('sample.pdf');
        let filename = 'sample.pdf';
        if (office[href]) {
          filename = `sample.${office[href]}`;
          input = join(fixtures, filename);
        } else if (href.startsWith('/video/')) {
          filename = basename(video);
          input = href === '/video/merge' ? [video, video] : video;
        } else if (href.startsWith('/pdf/from-')) {
          filename = `sample.${href.endsWith('jpg') ? 'jpg' : 'png'}`;
          input = join(fixtures, filename);
        } else if (href === '/pdf/merge') input = [pdf(filename), pdf('second.pdf')];

        await workspace.locator('input[type=file]:enabled').first().setInputFiles(input);
        await workspace.locator('.workspace-file-name').waitFor({ timeout: 12_000 });
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          assert.ok(await page.evaluate(() => window.document.documentElement.scrollWidth <= innerWidth + 1), `${locale} ${href} overflows at ${width}px`);
          if (locale === 'en' && width === 1360) {
            const text = await workspace.innerText();
            const lines = text.split('\n').filter(line => /[ăâđêôơưàáảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/iu.test(line));
            assert.deepEqual(lines, [], `Untranslated Workspace copy on ${href}`);
          }
          await workspace.getByRole('button', { name: locale === 'en' ? /Choose file|Replace|Add/ : /Chọn tệp|Đổi|Thêm/ }).first().waitFor({ state: 'visible' });
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test('search accepts accented Vietnamese, unaccented Vietnamese and English in both locales', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(base);
    for (const locale of ['vi', 'en']) {
      await page.setViewportSize({ width: 1360, height: 900 });
      if (locale === 'en') await switchToEnglish(page);
      await page.waitForFunction(value => document.documentElement.lang === value, locale);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const search = page.getByRole('searchbox', { name: locale === 'en' ? 'Find a tool' : 'Tìm công cụ' });
        for (const query of ['ghép pdf', 'ghep pdf', 'merge pdf']) {
          await search.fill(query);
          await page.locator('.hub-grid a[href="/pdf/merge"]').waitFor();
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test('English UI recognizes Vietnamese text and reports the wrong PDF password in English', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    await page.goto(base + '/ocr');
    await switchToEnglish(page);
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    const encoded = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1100;
      canvas.height = 280;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'black';
      ctx.font = '56px Arial';
      ctx.fillText('Tiếng Việt có dấu', 48, 140);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.locator('input[type=file]').setInputFiles({name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64')});
    const language = page.getByRole('combobox', { name: 'Language' });
    assert.equal(await language.inputValue(), 'vie');
    await page.getByRole('button', { name: 'Recognize text', exact: true }).click();
    const downloadText = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download TXT', exact: true }).click();
    const { readFile } = await import('node:fs/promises');
    assert.match((await readFile(await (await downloadText).path(), 'utf8')).normalize('NFC'), /Tiếng Việt có dấu/i);

    const pdf = await PDFDocument.create();
    pdf.addPage();
    await page.goto(base + '/pdf/protect');
    await page.locator('input[type=file]:enabled').setInputFiles({
      name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    await page.getByLabel('Password to open the PDF').fill('local-qa-password-2026');
    await page.getByLabel('Confirm password').fill('local-qa-password-2026');
    await page.getByRole('button', { name: 'Protect PDF', exact: true }).click();
    const downloadPdf = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
    const protectedPdf = await readFile(await (await downloadPdf).path());

    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(base + '/pdf/unlock');
    await page.locator('input[type=file]:enabled').setInputFiles({
      name: 'locked.pdf', mimeType: 'application/pdf', buffer: protectedPdf,
    });
    await page.getByLabel('Password to open the PDF').fill('wrong-password');
    await page.getByRole('button', { name: 'Unlock PDF', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Incorrect PDF password.' }).waitFor();
  } finally {
    await browser.close();
  }
});
