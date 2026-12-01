"""Acquire the exact published build and its declared assets for local preservation."""
import base64
import concurrent.futures
import hashlib
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'client'
OUT.mkdir(exist_ok=True)
BASE='https://www.ro-survivors.com/'
seen=set()
failed=[]
records={}

def download(path):
    dest=OUT/path
    dest.parent.mkdir(parents=True,exist_ok=True)
    if not dest.exists():
        proc=subprocess.run(['curl.exe','--fail','--location','--silent','--show-error','--retry','2','--max-time','90',BASE+path,'-o',str(dest)],capture_output=True)
        if proc.returncode:
            dest.unlink(missing_ok=True)
            return path,None
    data=dest.read_bytes()
    records[path]={'size':len(data),'sha256':hashlib.sha256(data).hexdigest()}
    return path,data

def strings(value):
    if isinstance(value,str): yield value
    elif isinstance(value,dict):
        for v in value.values(): yield from strings(v)
    elif isinstance(value,list):
        for v in value: yield from strings(v)

sw=(ROOT/'reference/sw.js').read_text('utf8')
shell=json.loads(base64.b64decode(re.search(r"atob\('([^']+)'",sw)[1]))
manifest=json.loads((ROOT/'reference/manifest.json').read_text('utf8'))
queue={p for p,_ in shell}|{'assets/manifest.json','legal.html','credits.html','talents.html','favicon.ico'}
extensions=re.compile(r'\.(?:json|png|webp|jpg|jpeg|wav|mp3|ogg|bin|glb|gltf|wasm|woff2?)$',re.I)
queue.update('assets/'+p for p in strings(manifest) if extensions.search(p))
queue.update({'splash/geffen.jpg','splash/geffen-mask.svg'})
if (OUT/'rules.json').exists():
    rules=json.loads((OUT/'rules.json').read_text('utf8'))
    queue.update('assets/stages/'+v['id']+'.jpg' for v in rules['story'])
while queue:
    batch=sorted(queue-seen);queue=set()
    if not batch:break
    seen.update(batch)
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        for path,data in pool.map(download,batch):
            if data is None:failed.append(path);continue
            if path.endswith('.json'):
                try:
                    parsed=json.loads(data)
                    values=list(strings(parsed))
                except (ValueError,UnicodeError):continue
                if path.endswith('/models.json'):
                    values.append('models.bin')
                    values.extend('water/w'+str(i)+'.jpg' for i in range((parsed.get('water') or {}).get('frames',0)))
                    for theme,water in parsed.get('themeWater',{}).items():
                        values.extend('water_'+theme+'/w'+str(i)+'.jpg' for i in range(water.get('frames',0)))
                for p in values:
                    if not extensions.search(p) or '://' in p or p.startswith('data:'):continue
                    candidate=urljoin(path,p)
                    if not candidate.startswith('../'):queue.add(candidate)
    print(json.dumps({'downloaded':len(records),'next':len(queue-seen),'failed':len(failed)}),flush=True)
(ROOT/'reference/assets-lock.json').write_text(json.dumps({'build':'9742f92f6','files':records,'failed':failed},indent=2),'utf8')
