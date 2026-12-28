"""Local-only server. Static files, OCR and a single JSON save file, all in this folder."""
import os,sys,threading,time,json,subprocess,webbrowser,hashlib
from http.client import HTTPException
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,unquote
from urllib.request import Request,urlopen
from pathlib import Path
import update_cn,simulator
ROOT=Path(__file__).resolve().parent
WEB=ROOT/'web'
SAVE=ROOT/'data'/'profile.json'
if '--test' in sys.argv:SAVE=ROOT/'tmp'/('test-'+str(os.getpid())+'.json')
os.chdir(ROOT)
os.environ['TEMP']=os.environ['TMP']=str(ROOT/'data')
SAVE.parent.mkdir(exist_ok=True)
HOME=SAVE.parent if '--test' not in sys.argv else SAVE.parent/SAVE.stem
HOME.mkdir(exist_ok=True)
emulator=simulator.Importer(HOME)
os.environ['OPENBLAS_NUM_THREADS']='1'
types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'}
mutex=threading.Lock()
updating=threading.Lock()
status={'message':''}

# The installer includes the recognition banks but no game artwork.
preview_list=ROOT/'index'/'previews.json'
previews=update_cn.load(preview_list) if preview_list.is_file() else {}
downloads=threading.BoundedSemaphore(4)

def preview(name):
    info=previews.get(name)
    if not info or not info['url'].startswith((update_cn.STATIC,'https://media.fgo.wiki/')):
        return None
    target=HOME/'art'/(info['sha256']+'.png')
    try:
        with downloads:
            if target.is_file():return target.read_bytes()
            req=Request(info['url'],headers={'User-Agent':'FGO-Bond-CN/1.1'})
            with urlopen(req,timeout=6) as response:
                raw=response.read(4_000_001)
            if len(raw)>4_000_000 or hashlib.sha256(raw).hexdigest()!=info['sha256']:
                return None
            target.parent.mkdir(exist_ok=True)
            part=target.with_suffix(f'.{threading.get_ident()}.part')
            part.write_bytes(raw)
            part.replace(target)
            return raw
    except (OSError,HTTPException):
        return None

def save_chaldea(raw):
    from capture_addon import project
    clean=project(json.loads(raw))
    rows=clean['cache']['replaced']
    if not rows.get('userGacha'):raise ValueError('未找到卡池记录。')
    rows['userGame']=[{'name':'国服抽卡统计','appuid':''}]
    content=json.dumps(clean,ensure_ascii=False,separators=(',',':')).encode()
    folder=HOME/'Chaldea'
    with mutex:
        folder.mkdir(exist_ok=True)
        # Reuse an identical export, including files saved by earlier versions.
        for path in folder.glob('topLogin-*.json'):
            if not path.stem.removeprefix('topLogin-').isdigit() or path.is_symlink():
                continue
            if path.is_file() and path.stat().st_size==len(content) and path.read_bytes()==content:
                return path
        path=folder/f'topLogin-{time.time_ns()}.json'
        update_cn.write(path,clean)
        return path

def commit(slot):
    import vision
    with mutex:
        update_cn.write(HOME/'cn-active.json',{'slot':slot})
        vision.set_index(HOME/slot)

def sync_catalog():
    if not updating.acquire(blocking=False):return {'error':'国服数据正在更新'}
    try:
        return update_cn.update(HOME,lambda message:status.update(message=message),commit)
    except OSError as error:
        print(repr(error),flush=True)
        return {'error':'无法下载或写入国服资料，请检查网络和磁盘空间。已保留原数据。'}
    except Exception as exc:
        print(repr(exc),flush=True)
        return {'error':'新数据校验未通过，已保留原数据。请稍后重试。'}
    finally:
        status['message']=''
        updating.release()
last=time.monotonic()
class Site(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    timeout=12
    def reply(self,content,kind='application/json',status=200):
        if not isinstance(content,bytes):content=json.dumps(content,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(content)))
        self.send_header('Cache-Control','private, max-age=43200' if kind=='image/png' and '?' in self.path else 'no-store')
        self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers()
        self.wfile.write(content)
    def log_message(self,*a):pass
    def valid(self):
        return (self.headers.get('Host')==url[7:] and self.headers.get('Origin',url)==url and self.headers.get('Sec-Fetch-Site','none') in ('none','same-origin'))
    def do_GET(self):
        global last
        if not self.valid():return self.reply({},status=403)
        name=unquote(urlsplit(self.path).path)
        if name in ['/state','/ping','/sync-status']:
            last=time.monotonic()
            if name=='/sync-status':return self.reply(status)
            return self.reply(SAVE.read_bytes() if name=='/state' and SAVE.exists() else {})
        if name=='/catalog.json':return self.reply(update_cn.snapshot(HOME).read_bytes())
        file=(WEB/('index.html' if name=='/' else name[1:])).resolve()
        if not file.is_relative_to(WEB) or file.suffix not in types:return self.reply({},status=404)
        if file.parent==WEB/'img':
            other=update_cn.active(HOME)/'img'/file.name
            if other.is_file():file=other
        if not file.is_file():
            image=preview(name[1:])
            if image is not None:return self.reply(image,types['.png'])
            return self.reply({},status=404)
        self.reply(file.read_bytes(),types[file.suffix])
    def do_POST(self):
        if not self.valid() or self.headers.get('X-Bond')!='1':return self.reply({},status=403)
        size=int(self.headers.get('Content-Length',-1))
        if not 0<size<=25*1024*1024:return self.reply({'error':'请使用 25 MB 以内的截图'},status=413)
        raw=self.rfile.read(size)
        if self.path=='/sync':return self.reply(sync_catalog())
        try:
            if self.path.startswith('/emulator/'):
                if size>1024:return self.reply({},status=400)
                data=json.loads(raw)
                if not isinstance(data,dict):return self.reply({},status=400)
                result=emulator.request(self.path.removeprefix('/emulator/'),data)
                return self.reply(result)
            if self.path=='/chaldea':
                return self.reply({'path':str(save_chaldea(raw))})
            with mutex:
                if self.path in ('/state','/import-state'):
                    obj=json.loads(raw)
                    if not isinstance(obj,dict) or len(obj.get('slots',[]))!=6:raise ValueError('存档格式异常')
                    if self.path=='/import-state' and SAVE.exists():
                        update_cn.write(SAVE.with_suffix('.before-import.json'),update_cn.load(SAVE))
                    temp=SAVE.with_suffix('.tmp')
                    temp.write_bytes(raw);temp.replace(SAVE)
                    return self.reply({})
                if self.path in ('/result','/party','/auto'):
                    from vision import recognize,set_index
                    set_index(update_cn.active(HOME))
                    mode=self.path[1:]
                    if mode=='auto':
                        try:return self.reply({'kind':'result','rows':recognize(raw,'result')})
                        except ValueError:mode='party'
                    return self.reply({'kind':mode,'rows':recognize(raw,mode)})
            self.reply({},status=404)
        except ValueError as e:self.reply({'error':str(e)},status=400)
        except Exception as e:
            print(repr(e),flush=True)
            self.reply({'error':'处理失败，请检查截图格式或文件权限'},status=500)
def open_window(url):
    host=ROOT/'tools/window/BondWindow.exe'
    if host.is_file():
        try:
            if subprocess.run([host,url,HOME/'window'],cwd=host.parent).returncode==0:return
        except OSError:
            pass
    # Older Windows installations might not have the WebView2 runtime.
    exe=next((Path(os.getenv(p,''))/app for p in ['ProgramFiles','ProgramFiles(x86)','LOCALAPPDATA'] for app in ['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'] if (Path(os.getenv(p,''))/app).is_file()),None)
    if exe:
        subprocess.Popen([str(exe),'--app='+url,'--user-data-dir='+str(SAVE.parent/'browser'),'--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--disable-component-update','--disable-extensions','--window-size=1480,950'])
    else:webbrowser.open(url)

if __name__=='__main__':
    port=0 if '--test' in sys.argv else 19748
    try:
        server=ThreadingHTTPServer(('127.0.0.1',port),Site)
    except OSError:
        import urllib.request
        url='http://127.0.0.1:'+str(port)
        if b'FGO-Bond' not in urllib.request.urlopen(url,timeout=2).read():raise
        open_window(url);sys.exit()
    url='http://127.0.0.1:'+str(server.server_port)
    print('FGO-Bond  '+url,flush=True)
    if '--test' not in sys.argv:
        threading.Thread(target=open_window,args=(url,),daemon=True).start()
    server.timeout=2
    while updating.locked() or emulator.lock.locked() or time.monotonic()-last<180:server.handle_request()
