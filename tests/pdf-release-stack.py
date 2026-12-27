"""Local-only G8 stack helper. Requires isolated mediakit-g8-qa network/Redis and data dirs.

Build/start only explicitly requested targets; never touches production or other prefixes.
"""
import json, os, subprocess, sys
from pathlib import Path

root=Path(os.environ.get('TEST_RELEASE_DIR', '/tmp/mediakit-g8'))
root.mkdir(parents=True, exist_ok=True)
backend=Path(__file__).resolve().parents[2]/'file-tools-backend'
targets={'api':'api','ocr':'ocr-worker','docx':'docx-worker','xlsx':'xlsx-worker','scan-xlsx':'scan-xlsx-worker','pptx':'pptx-worker','editable-pptx':'editable-pptx-worker','media':'media-worker','office':'worker'}
base={'REDIS_URL':'redis://mediakit-g8-redis:6379','BETA_INVITES_REQUIRED':'0','JOB_TTL_SECONDS':'600','JOB_SWEEP_SECONDS':'2',
 'OCR_JOB_DIR':'/data/ocr','DOCX_JOB_DIR':'/data/docx','XLSX_JOB_DIR':'/data/xlsx','SCAN_XLSX_JOB_DIR':'/data/scan-xlsx','PPTX_JOB_DIR':'/data/pptx','EDITABLE_PPTX_JOB_DIR':'/data/editable-pptx','WORD_JOB_DIR':'/data/jobs','MEDIA_JOB_DIR':'/data/media','PDF_JOB_DIR':'/data/pdf','PDF_KEY_DIR':'/data/pdf-key',
 'OCR_PAGE_ROUTING_ENABLED':'1','OCR_REGION_ROUTING_ENABLED':'1','DOCX_SMART_ENABLED':'1','XLSX_SMART_ENABLED':'1','XLSX_STRUCTURE_ENABLED':'1','XLSX_DATA_ENABLED':'1','SCAN_XLSX_ENABLED':'1','PPTX_SMART_ENABLED':'1','EDITABLE_PPTX_ENABLED':'1','PDF_RESOURCE_LIMITS_ENABLED':'1'}
def run(args, **kw):return subprocess.run(args,check=True,**kw)
action=sys.argv[1]
if action=='build':
 for name in sys.argv[2:] or targets:
  path=root/f'build-{name}.log'
  with path.open('w') as log:
   result=subprocess.run(['docker','build','--target',targets[name],'-t','mediakit-g8-'+name,'.'],cwd=backend,stdout=log,stderr=subprocess.STDOUT)
  if result.returncode:print(path.read_text()[-5000:]);raise SystemExit(result.returncode)
  print('Built',name,flush=True)
elif action=='start':
 for name in sys.argv[2:] or targets:
  subprocess.run(['docker','rm','-f','mediakit-g8-'+name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  env=base.copy()
  if name=='api':
   settings=root/'api-env.json'
   if settings.exists():env.update(json.loads(settings.read_text()))
  args=['docker','run','-d','--name','mediakit-g8-'+name,'--network','mediakit-g8-qa','--init','--cpus','2','--memory','1024m' if name=='media' else '768m','--pids-limit','256' if name=='api' else '128','--cap-drop','ALL','--security-opt','no-new-privileges:true','-v',str(root/'data')+':/data']
  if name=='api':args+=['-p','127.0.0.1:3206:3000']
  if name=='media':args+=['-v',str(root/'run')+':/run/video-download']
  for key,value in env.items():args+=['-e',key+'='+str(value)]
  args += [os.environ.get('TEST_RELEASE_API_IMAGE', 'mediakit-g8-api') if name == 'api' else 'mediakit-g8-' + name]
  run(args)
else:raise SystemExit('build or start')
