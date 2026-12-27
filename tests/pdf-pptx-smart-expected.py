"""Build browser cases from the BE fixture's authored source answers, never PPTX outputs."""
import json,sys
from pathlib import Path
root=Path(sys.argv[1]);source=json.loads((root/'expected.json').read_text())
cases=[]
def case(key,layout,mode,locale='vi'):
 pages=source[key]['pages']
 slides=([dict(texts=[],tables=[],pictures=1,shapes=0) for _ in pages] if mode=='image' else [dict(texts=p['texts'],tables=p['tables'],pictures=p['pictures'],shapes=p['vectors'],**({'merges':p['merges']} if 'merges' in p else {})) for p in pages])
 if key=='objects' and mode=='editable':slides[0]['textColors']=[dict(text=text,color='334CCC' if i==0 else '000000') for i,text in enumerate(pages[0]['texts'])]
 summary=dict(editableSlides=2 if key=='mixed' else 1,fallbackPages=3 if key=='mixed' else 0,fallbackRegions=1 if key=='mixed' else 0,editableTables=1 if key=='merged_multiline' else 0,editableShapes=2 if key=='objects' else 0)
 return dict(**({'summary':summary} if mode=='editable' else {}),id=f'{key}-{layout}-{mode}-{locale}',source=key+'.pdf',layout=layout,mode=mode,locale=locale,slides=slides,editableSlides=2 if key=='mixed' else 1,fallbackPages=3 if key=='mixed' else 0)
for key in ('objects','merged_multiline','mixed'):
 for layout in ('wide','standard','portrait'):
  for mode in ('image','editable'):cases.append(case(key,layout,mode))
cases.extend([case('objects','standard','editable','en'),case('mixed','wide','editable','en'),case('mixed','portrait','image','en')])
(root/'browser-expected.json').write_text(json.dumps(cases,ensure_ascii=False,indent=2))
print(f'Prepared {len(cases)} source-derived browser cases')
