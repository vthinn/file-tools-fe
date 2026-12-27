export const PDF_RESOURCE_DEFAULTS = {
  ocr: { maxBytes: 20_000_000, maxPages: 15 },
  docx: { maxBytes: 30_000_000, maxPages: 15 },
  xlsx: { maxBytes: 30_000_000, maxPages: 30, maxCells: 40_000 },
  scanXlsx: { maxBytes: 30_000_000, maxPages: 6, maxCells: 120 },
  pptxImage: { maxBytes: 30_000_000, maxPages: 30 },
  pptxEditable: { maxBytes: 30_000_000, maxPages: 15 },
} as const;

export type PdfResourceKind = keyof typeof PDF_RESOURCE_DEFAULTS;
export type PdfResourceLimit = { maxBytes: number; maxPages: number; maxCells?: number };
export type PdfResourceLimits = Record<PdfResourceKind, PdfResourceLimit>;

export function parsePdfResourceLimits(value: unknown): PdfResourceLimits {
  const result: PdfResourceLimits = { ...PDF_RESOURCE_DEFAULTS };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  const resource = value as Record<string, unknown>;
  if (resource.version !== 'resource-v1' || !resource.limits || typeof resource.limits !== 'object' || Array.isArray(resource.limits)) return result;
  const limits = resource.limits as Record<string, unknown>;
  for (const kind of Object.keys(PDF_RESOURCE_DEFAULTS) as PdfResourceKind[]) {
    const item = limits[kind];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const data = item as Record<string, unknown>;
    const ceiling: PdfResourceLimit = PDF_RESOURCE_DEFAULTS[kind];
    const valid = (number: unknown, maximum: number) => Number.isSafeInteger(number) && (number as number) > 0 && (number as number) <= maximum;
    if (!valid(data.maxBytes, ceiling.maxBytes) || !valid(data.maxPages, ceiling.maxPages) ||
      (ceiling.maxCells !== undefined && !valid(data.maxCells, ceiling.maxCells))) continue;
    result[kind] = { maxBytes: data.maxBytes as number, maxPages: data.maxPages as number,
      ...(ceiling.maxCells === undefined ? {} : { maxCells: data.maxCells as number }) };
  }
  return result;
}

// Existing support copy remains the same; numeric limits follow this server's published caps.
export function pdfResourceText(text: string, limits: PdfResourceLimit) {
  return text.replace(/\d+(?:\.\d+)?(?= MB\b)/g, String(limits.maxBytes / 1_000_000))
    .replace(/\d+(?= trang\b| (?:PDF )?pages\b)/g, String(limits.maxPages))
    .replace(/\d+(?= ô(?:\s|[.,]|$)| cells\b)/g, number => String(limits.maxCells ?? number));
}
