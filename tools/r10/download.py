"""Run in an empty cache directory. Reuse existing tiles and respect server rate limits."""
from pathlib import Path
import urllib.request,json,time
for name,url in json.loads(Path(__file__).with_name('sources.json').read_text()).items():
    file=Path(name)
    if file.exists():continue
    req=urllib.request.Request(url,headers={'User-Agent':'UMOU-route-planning/1.0 (https://github.com/kebakemo/umou-racing)'})
    data=urllib.request.urlopen(req,timeout=90).read()
    if not name.startswith(('hi','d35','fine')):json.loads(data)
    file.write_bytes(data)
    time.sleep(2)
