"""One-shot imports from local Reqable responses or a loopback Android emulator."""
import contextlib, json, os, re, shutil, socket, subprocess, tempfile, threading, time
from pathlib import Path
import reqable
from capture_addon import HOST

ROOT=Path(__file__).resolve().parent
LOCAL=re.compile(r'(?:emulator-\d{4,5}|127\.0\.0\.1:\d{4,5})')
HIDDEN=getattr(subprocess,'CREATE_NO_WINDOW',0)

class CaptureError(ValueError):pass

def environment(home):
    local=str(home.resolve())
    return dict(os.environ,TEMP=local,TMP=local,HOME=local,USERPROFILE=local,
                ANDROID_USER_HOME=str(home/'.android'),PYTHONDONTWRITEBYTECODE='1')

def adb(home,*args):
    tool=shutil.which('adb.exe')
    if not tool:raise CaptureError('未找到 ADB。请将 Android 平台工具加入 PATH。')
    try:
        p=subprocess.run([tool,*args],cwd=home,env=environment(home),capture_output=True,
                         creationflags=HIDDEN,timeout=10)
    except (OSError,subprocess.TimeoutExpired):
        raise CaptureError('ADB 未响应，请检查模拟器的本地调试连接。') from None
    if p.returncode or p.stdout.startswith((b'Error:',b'Exception')):
        raise CaptureError('模拟器连接中断或未授权，请检查本地 ADB 调试权限。')
    return p.stdout.decode('utf8','replace').strip()

def devices(home):
    return list(dict.fromkeys(parts[0] for line in adb(home,'devices').splitlines()
                   if len(parts:=line.split())>=2 and parts[1]=='device' and LOCAL.fullmatch(parts[0])))

def previous(home):
    path=home/'restore-proxy.json'
    if not path.exists():return None
    return json.loads(path.read_bytes())

def restore(home,record):
    serial,port,old=record['device'],record['port'],record['old']
    if not LOCAL.fullmatch(serial) or not 1024<=port<=65535 or old not in ('null','',':0'):
        raise CaptureError('代理恢复记录无效，请检查模拟器网络设置。')
    def call(*args):return adb(home,'-s',serial,*args)
    def proxy():return call('shell','settings','get','global','http_proxy')
    target=f'127.0.0.1:{port}'
    if proxy()==target:
        call('shell','settings','put','global','http_proxy',':0')
        if old!=':0':call('shell','settings','delete','global','http_proxy')
        if proxy()==target:raise CaptureError('请检查模拟器代理设置。')
    link=f'tcp:{port}'
    if any(line.split()[-2:]==[link,link] for line in call('reverse','--list').splitlines()):
        call('reverse','--remove',link)
    (home/'restore-proxy.json').unlink(missing_ok=True)

@contextlib.contextmanager
def debug_session(home,folder):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    opts=['--listen-host','127.0.0.1','--listen-port',str(port),
          '--set','confdir='+str(home/'debug-ca'),'--set','ssl_insecure=false','--set','onboarding=false',
          '--allow-hosts','^'+HOST+r':443$','--set','flow_detail=0','-q',
          '-s',str(ROOT/'capture_addon.py')]
    env=environment(home)
    env['BOND_SESSION']=str(folder)
    proc=subprocess.Popen([str(ROOT/'tools'/'mitmdump.exe'),*opts],cwd=folder,env=env,
                          stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL,creationflags=HIDDEN)
    try:
        yield proc,port
    finally:
        (folder/'stop').touch()
        try:proc.wait(timeout=7)
        except subprocess.TimeoutExpired:
            # The Windows standalone build uses a launcher plus a child process.
            subprocess.run([str(Path(os.environ['SystemRoot'])/'System32'/'taskkill.exe'),
                            '/PID',str(proc.pid),'/T','/F'],capture_output=True,creationflags=HIDDEN)
            proc.wait(timeout=5)

class Importer:
    def __init__(self,home):
        self.home=home
        self.lock=threading.Lock()
        self.cancel=threading.Event()
        self.token=''
        self.message=''
        self.last=0

    def request(self,action,data):
        token=data.get('token','')
        if action in ('status','stop'):
            if not token or token!=self.token:return {}
            if action=='stop':self.cancel.set()
            self.last=time.monotonic()
            return {'message':self.message}
        if not self.lock.acquire(False):raise CaptureError('已有账号获取任务正在运行。')
        try:
            record=previous(self.home)
            if action=='devices':
                return {'devices':devices(self.home),'restore':record and record['device'],
                        'prepared':(self.home/'debug-ca'/'mitmproxy-ca-cert.cer').is_file()}
            if action=='restore' and record:
                restore(self.home,record)
                return {}
            if record and action not in ('reqable','recent'):
                raise CaptureError('请先恢复上次使用的模拟器网络。')
            if action not in ('prepare','capture','reqable','recent') or not re.fullmatch('[a-f0-9-]{36}',token):
                raise CaptureError('账号获取请求无效。')
            self.cancel.clear()
            self.last=time.monotonic()
            self.message='正在连接模拟器…'
            self.token=token
            if action in ('reqable','recent'):
                return self.from_reqable(action=='recent')
            serial=data.get('device')
            if serial not in devices(self.home):raise CaptureError('未连接该模拟器，请刷新列表。')
            return self.run(serial,action=='prepare')
        except (OSError,subprocess.SubprocessError):
            raise CaptureError('调试组件启动或写入失败，请检查目录权限及 tools 文件夹。') from None
        finally:
            self.token=''
            self.lock.release()

    def from_reqable(self, recent):
        try:
            if recent:
                self.message='正在读取最近一次登录…'
                snapshot=reqable.latest(reqable.sources(self.home))
                if not snapshot:
                    raise CaptureError('未找到完整记录。请点「等待新登录」，再用 Reqable 抓包。')
                return {'snapshot':snapshot}
            watch=reqable.Watch(self.home)
            end=time.monotonic()+150
            while True:
                self.check()
                seconds=int(end-time.monotonic())
                if seconds<=0:
                    raise CaptureError('等待超时。请检查电脑端 Reqable 是否已收到本次登录响应。')
                self.message=f'等待新登录　{seconds} 秒'
                snapshot=watch.poll()
                if snapshot:
                    self.check()
                    return {'snapshot':snapshot}
                self.cancel.wait(.8)
        except OSError:
            raise CaptureError('无法读取 Reqable 目录，请改用文件导入。') from None

    def check(self,proc=None):
        if self.cancel.is_set() or time.monotonic()-self.last>25:raise CaptureError('已停止获取。')
        if proc is not None and proc.poll() is not None:raise CaptureError('本机调试组件启动失败，请检查 tools 文件夹。')

    def run(self,serial,prepare):
        home=self.home
        def call(*args):return adb(home,'-s',serial,*args)
        def proxy():return call('shell','settings','get','global','http_proxy')
        cert=home/'debug-ca'/'mitmproxy-ca-cert.cer'
        if not prepare and not cert.exists():raise CaptureError('首次使用请先发送调试证书。')
        self.message='正在启动本机调试组件…'
        with tempfile.TemporaryDirectory(dir=home,ignore_cleanup_errors=True) as tmp:
            folder=Path(tmp)
            with debug_session(home,folder) as (proc,port):
                end=time.monotonic()+35
                while not (folder/'ready').exists():
                    self.check(proc)
                    if time.monotonic()>end:raise CaptureError('调试组件启动超时。')
                    time.sleep(.2)
                self.check(proc)
                if prepare:
                    # Send only the public certificate. Trust must be managed by the user.
                    if not cert.is_file():raise CaptureError('找不到本机调试公钥证书。')
                    call('push',str(cert),'/sdcard/Download/FGO-Bond.cer')
                    return {'prepared':True}
                old=proxy()
                configured=any(call('shell','settings','get','global',k) not in ('null','')
                               for k in ('global_http_proxy_host','global_proxy_pac_url'))
                if configured or old not in ('null','',':0'):
                    raise CaptureError('模拟器已有代理，未覆盖。请先在模拟器里停用原代理。')
                self.message='正在建立本机连接…'
                record={'device':serial,'port':port,'old':old}
                marker=home/'restore-proxy.json'
                part=marker.with_suffix('.part')
                part.write_text(json.dumps(record),encoding='utf8')
                part.replace(marker)
                try:
                    call('reverse','--no-rebind',f'tcp:{port}',f'tcp:{port}')
                    self.check(proc)
                    target=f'127.0.0.1:{port}'
                    call('shell','settings','put','global','http_proxy',target)
                    if proxy()!=target:raise CaptureError('模拟器不允许临时调试代理。')
                    end=time.monotonic()+150
                    result=folder/'snapshot.json'
                    while True:
                        self.check(proc)
                        if result.exists():
                            time.sleep(.6)
                            return {'snapshot':json.loads(result.read_bytes())}
                        if (folder/'invalid').exists():
                            raise CaptureError('收到的登录数据不完整，请确认游戏已成功进入主页。')
                        if (folder/'server-tls').exists():
                            raise CaptureError('助手与国服的安全连接失败，已停止抓包。请先检查直连网络和系统时间。')
                        if (folder/'client-tls').exists():
                            raise CaptureError('游戏与助手的安全连接失败，已停止抓包并恢复网络。请直连登录。即使安装了用户证书，游戏也可能不信任它。')
                        seconds=int(end-time.monotonic())
                        if seconds<=0:raise CaptureError('未收到国服登录数据。请在开始抓包后从标题画面进入游戏。')
                        self.message=f'请从 FGO 国服标题画面进入游戏　{seconds} 秒'
                        time.sleep(.3)
                finally:
                    self.message='正在恢复模拟器网络…'
                    try:restore(home,record)
                    except (CaptureError,OSError):
                        raise CaptureError('网络恢复未完成。请重新连接同一模拟器后点击「恢复网络」。') from None
