"""Rebuild the x64 desktop host with Windows' .NET Framework compiler."""
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
import hashlib, os, subprocess

root = Path(__file__).resolve().parents[1]
out = root / 'tools/window'
tmp = root / 'tmp'
out.mkdir(parents=True, exist_ok=True)
tmp.mkdir(exist_ok=True)
os.environ['TMP'] = os.environ['TEMP'] = str(tmp)
version = '1.0.3537.50'
sdk = tmp / f'Microsoft.Web.WebView2.{version}.nupkg'
if not sdk.is_file():
    with urlopen(f'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{version}/{sdk.name.lower()}', timeout=30) as r:
        sdk.write_bytes(r.read())
if hashlib.sha256(sdk.read_bytes()).hexdigest() != '5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa':
    raise ValueError('WebView2 SDK checksum mismatch')
managed = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Wpf.dll']
with ZipFile(sdk) as package:
    for member in (['lib/net462/' + dll for dll in managed] +
                   ['runtimes/win-x64/native/WebView2Loader.dll', 'LICENSE.txt', 'NOTICE.txt']):
        (out / Path(member).name).write_bytes(package.read(member))

framework = Path(os.environ['WINDIR']) / 'Microsoft.NET/Framework64/v4.0.30319'
refs = ['WindowsBase.dll', 'PresentationCore.dll', 'PresentationFramework.dll', 'System.Xaml.dll'] + managed
subprocess.run([framework / 'csc.exe', '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
                '/codepage:65001', '/lib:' + str(framework / 'WPF'), '/out:BondWindow.exe',
                '/win32icon:' + str(root / 'build/FGO-Bond.ico'),
                *['/reference:' + name for name in refs], root / 'build/BondWindow.cs'], cwd=out, check=True)
subprocess.run([framework / 'csc.exe', '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
                '/codepage:65001', '/reference:System.Windows.Forms.dll', '/out:FGO-Bond.exe',
                '/win32icon:' + str(root / 'build/FGO-Bond.ico'), root / 'build/Launcher.cs'], cwd=root, check=True)
