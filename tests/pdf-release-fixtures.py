"""Create source-authored G8 inputs in a benchmark container, never infer answers from outputs.

python3 tests/pdf-release-fixtures.py /app/backend /app/frontend /output
Requires the existing benchmark dependencies and fonts.
"""
import json
from pathlib import Path
import shutil
import subprocess
import sys

backend, frontend, root = map(Path, sys.argv[1:])
root.mkdir(parents=True, exist_ok=True)
sys.path[:0] = [str(backend / 'tests'), str(backend / 'tests/pdf_quality_benchmark'),
               str(backend / 'src/features/pdf-xlsx'), str(backend / 'src/features')]
from corpus import build
from pdf_xlsx_data_test import data_fixture, multi_fixture
from pdf_xlsx_structure_test import fixture, raster
import pypdfium2 as pdfium
from contextlib import closing

xlsx = root / 'fixtures/xlsx'
xlsx.mkdir(parents=True, exist_ok=True)
headers, rows = data_fixture(xlsx, 6)
multi_fixture(xlsx)
documents = build(xlsx / 'g0')
for entry in documents:
    shutil.copyfile(entry['path'], xlsx / (entry['id'] + '.pdf'))
(xlsx / 'source.json').write_text(json.dumps({'headers': headers, 'rows': rows}, ensure_ascii=False))
with pdfium.PdfDocument(xlsx / 'g0/scan_clear.pdf') as document, closing(document[0]) as page, closing(page.render(scale=2)) as bitmap:
    with bitmap.to_pil() as image:
        image.save(xlsx / 'g0/scan_clear.png')
subprocess.run([sys.executable, str(frontend / 'tests/pdf-xlsx-data-expected.py'), str(xlsx)], check=True)

structure = root / 'fixtures/structure'
structure.mkdir(parents=True, exist_ok=True)
for entry in documents:
    shutil.copyfile(entry['path'], structure / (entry['id'] + '.pdf'))
values, merges = fixture(structure / 'structured.pdf')
raster(structure / 'structured.pdf', structure / 'structured_scan.pdf')
raster(structure / 'ruled.pdf', structure / 'ruled_scan.pdf')
raster(structure / 'merged_multiline.pdf', structure / 'merged_multiline_scan.pdf')
documents.append({'id': 'structured', 'pages': [{'tables': [values], 'tables_meta': [{'merged_ranges': merges}]}]})
for document in documents:
    if document['id'] == 'merged_multiline':
        document['pages'][0]['tables_meta'][0]['merged_ranges'] = ['B1:C1']
(structure / 'manifest.json').write_text(json.dumps({'documents': documents}, ensure_ascii=False))
subprocess.run([sys.executable, str(backend / 'tests/pdf_pptx_g6_fixtures.py'), str(root / 'fixtures/pptx')], check=True)
subprocess.run([sys.executable, str(frontend / 'tests/pdf-pptx-smart-expected.py'), str(root / 'fixtures/pptx')], check=True)
print('Prepared G8 source PDFs, PNG and independent XLSX/PPTX expectations:', root)
