"""Package the Windows x64 app from a clean source tree and pinned runtime archives."""
import hashlib
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
cache = root / 'tmp'
cache.mkdir(exist_ok=True)
os.environ['TMP'] = os.environ['TEMP'] = str(cache)
output = root / 'FGO-Bond-Setup-1.0.0-x64.exe'

# Extract only verified upstream archives. Never copy an installed runtime or user folder.
runtime = [
    ('https://www.python.org/ftp/python/3.14.8/python-3.14.8-embed-amd64.zip',
     'a93abe456ab01bd96d7a085b3cdb6566b3063f4241360d114142fbdb07f0a310'),
    ('https://files.pythonhosted.org/packages/74/e2/494516771374b43060c1b778b371cba53d576abd3aee1275eecd73896e3b/numpy-2.5.5-cp314-cp314-win_amd64.whl',
     '20145b11776d2f7570cd61351b156a51d3a341822282095baa819d87272bc710'),
    ('https://files.pythonhosted.org/packages/26/d1/a52c8d8e1cecf86725930170dfba1c7c1f59674ac8f131e96583aa41433d/opencv_python_headless-5.1.0.95-cp37-abi3-win_amd64.whl',
     '2fd11ce2e88feb28869ad5762a31546ce0062e7c55c130c425ccd3918a19e4fa'),
]
files = """
FGO-Bond.exe LICENSE README.md server.py vision.py update_cn.py simulator.py reqable.py capture_addon.py
index/digits.npz index/cards.npz index/images.npz index/manifest.json index/previews.json
web/catalog.json web/index.html web/style.css web/sigil.svg web/app.js web/ui.js web/worker.js
web/engine.js web/account.js web/budget.js web/chaldea.js web/core/bondBonusRules.js
web/core/classConstraint.js web/core/constants.js web/core/servantExclusion.js web/core/teamBondScore.js
tools/window/BondWindow.exe tools/window/Microsoft.Web.WebView2.Core.dll
tools/window/Microsoft.Web.WebView2.Wpf.dll tools/window/WebView2Loader.dll
tools/window/LICENSE.txt tools/window/NOTICE.txt
""".split()


def prepare(stage):
    for name in files:
        (stage / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / name, stage / name)
    for url, expected in runtime:
        path = cache / url.split('/')[-1]
        if not path.exists():
            with urlopen(url, timeout=90) as r:
                data = r.read()
            if hashlib.sha256(data).hexdigest() != expected:
                raise ValueError('下载校验失败 ' + path.name)
            path.write_bytes(data)
        if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            raise ValueError('缓存校验失败 ' + path.name)
        with ZipFile(path) as package:
            dest = stage / ('runtime/Lib/site-packages' if path.suffix == '.whl' else 'runtime')
            package.extractall(dest)
    (stage / 'runtime/python314._pth').write_text('python314.zip\n.\nLib\\site-packages\n..\n', encoding='ascii')
    subprocess.run([stage / 'runtime/python.exe', '-B', '-c',
                    "import vision; vision.bank('digits'); vision.bank('images'); vision.bank('cards')"],
                   cwd=stage, check=True)


def build():
    nsis = shutil.which('makensis.exe')
    if not nsis:
        raise SystemExit('请将 NSIS 3.13 的 Bin 目录加入 PATH')
    with tempfile.TemporaryDirectory(dir=cache) as tmp:
        stage = Path(tmp) / 'app'
        prepare(stage)
        # Remove only files that this installer owns. Never delete data or unknown files.
        entries = sorted(stage.rglob('*'), reverse=True)
        uninstall = Path(tmp) / 'uninstall.nsh'
        with uninstall.open('w', encoding='utf-8-sig') as f:
            for p in entries:
                cmd = 'RMDir' if p.is_dir() else 'Delete'
                name = str(p.relative_to(stage)).replace('$', '$$')
                print(f'{cmd} "$INSTDIR\\{name}"', file=f)
        kb = sum(p.stat().st_size for p in entries if p.is_file()) // 1024
        subprocess.run([nsis, '/V2', '/INPUTCHARSET', 'UTF8', f'/DSTAGE={stage}',
                        f'/DUNINSTALL_LIST={uninstall}', f'/DOUTPUT={output}', f'/DKB={kb}',
                        root / 'build/installer.nsi'], check=True)
    print(output.name, output.stat().st_size, hashlib.sha256(output.read_bytes()).hexdigest())


if __name__ == '__main__':
    build()
