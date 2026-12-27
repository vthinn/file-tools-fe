"""Synthetic original inputs for local G7 resource tests; run in the BE benchmark image."""
from pathlib import Path
from contextlib import closing
import shutil
import sys
import json

backend, root = Path(sys.argv[1]), Path(sys.argv[2])
root.mkdir(parents=True, exist_ok=True)
sys.path[:0] = [str(backend / 'tests'), str(backend / 'tests/pdf_quality_benchmark'),
               str(backend / 'src/features/pdf-xlsx'), str(backend / 'src/features')]
from corpus import build
from pdf_xlsx_data_test import data_fixture
import pikepdf
import pypdfium2 as pdfium
from docx import Document
from reportlab.pdfgen.canvas import Canvas

entries = {entry['id']: entry for entry in build(root / 'corpus')}
data_fixture(root, 6)
shutil.copyfile(root / 'data.pdf', root / 'xlsx.pdf')
shutil.copyfile(root / 'data_scan.pdf', root / 'scan.pdf')
shutil.copyfile(root / 'data_scan.pdf', root / 'ocr.pdf')
with pikepdf.open(root / 'data_scan.pdf') as source, pikepdf.Pdf.new() as out:
    out.pages.append(source.pages[0])
    out.save(root / 'scan-one.pdf')
shutil.copyfile(entries['ruled']['path'], root / 'native.pdf')
shutil.copyfile(entries['merged_multiline']['path'], root / 'merged.pdf')
with pikepdf.Pdf.new() as out:
    for _ in range(3):
        for key in ('columns_prose', 'scan_clear', 'mixed_region', 'damaged_tounicode', 'illustration'):
            with pikepdf.open(entries[key]['path']) as source:
                out.pages.extend(source.pages)
    out.save(root / 'docx.pdf')
with pikepdf.Pdf.new() as out:
    for key in ('columns_prose', 'scan_clear', 'mixed_region', 'damaged_tounicode', 'illustration'):
        with pikepdf.open(entries[key]['path']) as source:
            out.pages.extend(source.pages)
    out.save(root / 'pptx.pdf')
with pdfium.PdfDocument(root / 'native.pdf') as pdf, closing(pdf[0]) as page, closing(page.render(scale=3.2)) as bitmap:
    with bitmap.to_pil() as image:
        image.save(root / 'ocr.png')
document = Document()
for page in range(12):
    if page:
        document.add_page_break()
    document.add_heading(f'G7 original Office page {page + 1}', 1)
    for line in range(12):
        document.add_paragraph(f'Dữ liệu thử tải {page + 1}/{line + 1}: giữ nguyên chữ, số 00123456 và giá trị 1.250.000,50.')
document.save(root / 'office.docx')
canvas = Canvas(str(root / 'pixels.pdf'), pagesize=(2000, 2000), invariant=1)
canvas.drawString(100, 1900, 'G7 pixel budget boundary')
canvas.showPage()
canvas.save()
json.dump({'synthetic': True, 'pages': {'xlsx.pdf': 6, 'scan.pdf': 6, 'ocr.pdf': 6,
          'native.pdf': 1, 'docx.pdf': 15, 'pptx.pdf': 5, 'pixels.pdf': 1},
          'officePages': 12}, (root / 'source.json').open('w'), ensure_ascii=False, indent=2)
for kind, filename, size in [('ocr', 'ocr.pdf', 20_000_000), ('docx', 'docx.pdf', 30_000_000),
                            ('xlsx', 'xlsx.pdf', 30_000_000), ('scan-xlsx', 'scan.pdf', 30_000_000),
                            ('pptx', 'pptx.pdf', 30_000_000), ('editable-pptx', 'pptx.pdf', 30_000_000)]:
    destination = root / ('large-' + kind + '.pdf')
    with pikepdf.open(root / filename) as pdf:
        padding = pdf.make_stream(b'')
        pdf.Root['/G7Padding'] = padding
        pdf.save(destination, compress_streams=False, static_id=True)
        length = max(0, size - destination.stat().st_size)
        for _ in range(5):
            padding.write(b'0' * length)
            pdf.save(destination, compress_streams=False, static_id=True)
            difference = size - destination.stat().st_size
            if difference == 0:
                break
            length += difference
        assert destination.stat().st_size == size
    with pdfium.PdfDocument(destination) as pdf:
        assert len(pdf) > 0
print('Prepared synthetic PDF, scan image and Office fixtures:', root)
