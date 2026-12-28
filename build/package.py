"""Portable source and runtime package. Do not include profiles or raw inputs."""
from pathlib import Path
import zipfile
archive=Path('FGO-Bond-Windows-x64.zip')
items=['web','index','runtime','build','tests','server.py','vision.py','update_cn.py','simulator.py',
       'capture_addon.py','reqable.py','tools/mitmdump.exe','tools/mitmproxy-LICENSE.txt','启动羁绊助手.cmd','LICENSE','README.md','requirements.txt']
items.extend('tools/window/'+name for name in ('BondWindow.exe','Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll','LICENSE.txt','NOTICE.txt'))
for item in items + ['runtime/pythonw.exe','index/images.npz','index/cards.npz','web/img/s1.png','web/classes/saber.png']:
    if not Path(item).exists():raise SystemExit('打包前请先准备 ' + item)
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=4) as z:
    for item in items:
        p=Path(item)
        for f in ([p] if p.is_file() else sorted(p.rglob('*'))):
            if not f.is_file() or '__pycache__' in f.parts:continue
            z.write(f,'FGO-Bond/'+f.as_posix())
with zipfile.ZipFile(archive) as z:
    assert not any(n.startswith(('FGO-Bond/tmp/','FGO-Bond/data/')) for n in z.namelist())
    assert z.testzip() is None
    print(len(z.namelist()),archive.stat().st_size)
