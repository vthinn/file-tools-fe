import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDF_RESOURCE_DEFAULTS, parsePdfResourceLimits, pdfResourceText } from '../src/features/job-runtime/pdf-resources.ts';

test('old or malformed capabilities retain safe existing limits', () => {
  for (const value of [undefined, null, [], {}, { version: 'future', limits: {} }]) {
    assert.deepEqual(parsePdfResourceLimits(value), PDF_RESOURCE_DEFAULTS);
  }
  for (const item of [{ maxBytes: 50_000_000, maxPages: 50 }, { maxBytes: -1, maxPages: 1 },
    { maxBytes: 1, maxPages: 1.5 }, { maxBytes: 1, maxPages: 1, maxCells: 121 }]) {
    const limits = parsePdfResourceLimits({ version: 'resource-v1', limits: { scanXlsx: item } });
    assert.deepEqual(limits.scanXlsx, PDF_RESOURCE_DEFAULTS.scanXlsx);
  }
});

test('published lower limits constrain file validation and preserve support descriptions in both languages', () => {
  const limits = parsePdfResourceLimits({ version: 'resource-v1', limits: {
    scanXlsx: { maxBytes: 2_000_000, maxPages: 3, maxCells: 24, timeoutMs: 1000 },
    ocr: { maxBytes: 4_000_000, maxPages: 2 },
  } });
  assert.deepEqual(limits.scanXlsx, { maxBytes: 2_000_000, maxPages: 3, maxCells: 24 });
  assert.deepEqual(limits.docx, PDF_RESOURCE_DEFAULTS.docx);
  assert.equal(pdfResourceText('Tối đa 30 MB, 6 trang và 120 ô. Giữ mã có số 0 đầu.', limits.scanXlsx),
    'Tối đa 2 MB, 3 trang và 24 ô. Giữ mã có số 0 đầu.');
  assert.equal(pdfResourceText('Up to 30 MB, 6 pages and 120 cells. Values remain text.', limits.scanXlsx),
    'Up to 2 MB, 3 pages and 24 cells. Values remain text.');
  assert.equal(pdfResourceText('Limit: 16 MP per image or 15 PDF pages.', limits.ocr),
    'Limit: 16 MP per image or 2 PDF pages.');
});
