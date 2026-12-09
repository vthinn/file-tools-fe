import { cp, mkdir, readFile } from 'node:fs/promises';

const source = new URL('../node_modules/pdfjs-dist/', import.meta.url);
const { version } = JSON.parse(await readFile(new URL('package.json', source), 'utf8'));
const output = new URL(`../public/pdfjs/${version}/`, import.meta.url);
await mkdir(output, { recursive: true });
await Promise.all([
  ...['cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE'].map((entry) =>
    cp(new URL(entry, source), new URL(entry, output), { recursive: true })),
  cp(new URL('legacy/build/pdf.worker.min.mjs', source), new URL('pdf.worker.min.mjs', output)),
]);
