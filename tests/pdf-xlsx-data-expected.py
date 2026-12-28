"""Build independent browser expectations from authored PDF fixture answers.

Usage: python3 tests/pdf-xlsx-data-expected.py /tmp/mediakit-g5c-artifacts
The backend fixture builder supplies source.json, g0/manifest.json and PDFs.
No converter output is read to construct expected values.
"""
import json,datetime,pathlib,copy,sys
root=pathlib.Path(sys.argv[1]);source=json.load(open(root/'source.json'));g0={d['id']:d for d in json.load(open(root/'g0/manifest.json'))['documents']}
def v(value,type=None,format=None):
 o={'value':value,'type':type or ('n' if isinstance(value,(int,float)) else 'inlineStr')}
 if format:o['format']=format
 return o
def sheet(name,rows,merges=[]):
 cells={chr(65+c)+str(r+1):value if isinstance(value,dict) else v(value) for r,row in enumerate(rows) for c,value in enumerate(row) if value!='' and value is not None}
 return {'name':name,'dimension':'A1:'+chr(64+len(rows[0]))+str(len(rows)),'merges':merges,'cells':cells}
indexheader=['Sheet','Trang PDF','Bảng trên trang','Số hàng','Số cột'];originalheader=['Sheet','Ô','Trang PDF','Hàng nguồn','Chuỗi gốc','Kiểu xuất'];reviewheader=['Sheet','Ô','Trang PDF','Độ tin cậy OCR (%)'];name='Trang 1 - Bảng 1'
def typed(value,kind):
 if kind=='date':return v((datetime.datetime.strptime(value,'%d/%m/%Y')-datetime.datetime(1899,12,30)).days,'n','dd/mm/yyyy')
 if kind=='percent':return v(float(value[:-1].replace(',','.'))/100,'n','0.0%' if ',' in value else '0%')
 return v(float(value.replace('.','').replace(',','.')),'n','#,##0.00' if ',' in value else '#,##0')
def make(id,file,groups,summary,locale='vi',scan=False,language='vie+eng'):
 index=[indexheader];originals=[originalheader];tables=[]
 for n,rows,meta,convert in groups:
  # meta has original(page,row) for every row after joining.
  out=copy.deepcopy(rows)
  for r,c,kind in convert:
   out[r-1][c-1]=typed(rows[r-1][c-1],kind)
   page,sourcerow=meta[r-1]
   originals.append([n,chr(64+c)+str(r),str(page),str(sourcerow),rows[r-1][c-1],kind])
  pages=list(dict.fromkeys(p for p,r in meta));index.append([n,', '.join(map(str,pages)),1,len(rows),len(rows[0])]);tables.append(sheet(n,out))
 sheets=[sheet('Nguồn',index),sheet('Dữ liệu gốc',originals)]
 if scan:sheets.append(sheet('Cần rà soát',[reviewheader]))
 sheets+=tables
 return dict(id=id,file=file,scan=scan,locale=locale,language=language,summary=summary,sheets=sheets)
cases=[]
rows=[source['headers']]+source['rows'];meta=[(1,1)]+[(i+1,2) for i in range(6)];convert=[(r,c,kind) for r in range(2,8) for c,kind in [(2,'number'),(3,'percent'),(4,'date')]]
for locale,scan in [('vi',False),('en',False),('vi',True),('en',True)]:cases.append(make('data-'+locale+('-scan' if scan else ''),'data_scan.pdf' if scan else 'data.pdf',[(name,rows,meta,convert)],dict(joinedTables=5,repeatedHeaders=5,typedCells=18),locale,scan))
d=g0['continuation'];a=d['pages'][0]['tables'][0];b=d['pages'][1]['tables'][0];rows=a+b[1:];meta=[(1,1),(1,2),(2,2),(2,3)]
cases.append(make('continuation','continuation.pdf',[(name,rows,meta,[(r,3,'number') for r in range(2,5)])],dict(joinedTables=1,repeatedHeaders=1,typedCells=3)))
groups=[]
for p in range(2):
 rows=g0['independent_tables']['pages'][p]['tables'][0];groups.append((f'Trang {p+1} - Bảng 1',rows,[(p+1,r+1) for r in range(3)],[(2,3,'number'),(3,3,'number')]))
cases.append(make('independent','independent_tables.pdf',groups,dict(joinedTables=0,repeatedHeaders=0,typedCells=4)))
rows=g0['types']['pages'][0]['tables'][0]
for locale in ['vi','en']:cases.append(make('safe-types-'+locale,'types.pdf',[(name,rows,[(1,r+1) for r in range(len(rows))],[])],dict(joinedTables=0,repeatedHeaders=0,typedCells=0),locale))
rows=g0['merged_multiline']['pages'][0]['tables'][0];item=make('merged-multiline','merged_multiline.pdf',[(name,rows,[(1,r+1) for r in range(len(rows))],[(3,3,'number'),(4,3,'number')])],dict(joinedTables=0,repeatedHeaders=0,typedCells=2));item['sheets'][-1]['merges']=['B1:C1'];cases.append(item)
rows=[['Mã','Chi tiết','',''],['','Nội dung','Số tiền','Ngày'],['0012','First line\nSecond line','1.250.000,50','20/12/2026'],['0013','','250.000,00','21/12/2026'],['0014','First line\nSecond line','2.250.000,50','21/12/2026'],['0015','','250.000,00','22/12/2026']]
meta=[(1,1),(1,2),(1,3),(1,4),(2,3),(2,4)];convert=[(r,c,kind) for r in range(3,7) for c,kind in [(3,'number'),(4,'date')]]
for scan in [False,True]:
 item=make('multi'+('-scan' if scan else ''),'multi_scan.pdf' if scan else 'multi.pdf',[(name,rows,meta,convert)],dict(joinedTables=1,repeatedHeaders=2,typedCells=8),scan=scan)
 item['sheets'][-1]['merges']=['A1:A2','B1:D1','B3:B4','B5:B6'];cases.append(item)
json.dump({'cases':cases},open(root/'expected.json','w'),ensure_ascii=False,indent=2)
print('Independent source-derived expected manifest:',len(cases),'cases')
