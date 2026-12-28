"""Isolated simulation. No emulator, account, trust store or external traffic."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import base64, json, os, tempfile, time
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import quote_from_bytes
import reqable
import simulator as sim
import capture_addon as addon

rows={
    'userGame':[dict(name='private',userId=1234,actMax=143,costMax=114,usk='private')],
    'userSvtCollection':[dict(svtId='503000',status=2,friendshipRank='8',totalGetNum='3')],
    'userSvt':[dict(id='private',svtId='503000',treasureDeviceLv1=2)],
    'userItem':[dict(itemId=100,num=12),dict(itemId=99,num=23),dict(itemId=17,num=2)],
    'userGacha':[dict(userId=1234,gachaId='24680',num='25',createdAt=1700000000)],
}
login={'response':[dict(nid='login',resCode='00',usk='private',success={'text':'private'})],
       'cache':dict(serverTime=1780010203,replaced=rows),'sign':'private'}
raw=json.dumps(login).encode()
clean=addon.decode(base64.b64encode(raw))
assert clean==addon.decode(raw) and 'private' not in str(clean) and '1234' not in str(clean)
assert clean['cache']['replaced']['userGacha'][0]['num']==25
assert clean['cache']['replaced']['userItem']==[dict(itemId=17,num=2)]
for bad in [b'{}',b'bad',json.dumps(dict(login,response=[])).encode()]:
    try:addon.decode(bad)
    except (ValueError,KeyError):pass
    else:raise AssertionError('invalid data accepted')
for host in ['le1-bili-fate.bilibiligame.net','line1-s2-ios-fate.bilibiligame.net','line2-s1-uo-fate.bilibiligame.net']:
    req=SimpleNamespace(host=host,scheme='https',port=443,path='/r/ac.php?_key=toplogin&n=1')
    assert addon.matches(req)
    req.host=host+'.invalid'
    assert not addon.matches(req)
    req.host=host
    req.path='/r/ac.php?_key=toplogin2'
    assert not addon.matches(req)
req.path='/r/ac.php?_key=toplogin'
flow=SimpleNamespace(request=req,response=SimpleNamespace(status_code=200,content=raw))
device='emulator-5554'
data=dict(device=device,token='b'*36)
class MockADB:
    def __init__(self):
        self.proxy='null'
        self.link=''
        self.mode='ok'
    def __call__(self,home,*args):
        if args==('devices',):
            return 'List of devices attached\nemulator-5554 device\n127.0.0.1:5557 device\n192.0.2.5:5555 device\nusb device\nemulator-5558 offline'
        assert args[:2]==('-s',device)
        cmd=' '.join(args[2:])
        if cmd.startswith('push '):
            assert args[-1]=='/sdcard/Download/FGO-Bond.cer' and args[-2].endswith('-ca-cert.cer')
        elif cmd in ('shell settings get global global_http_proxy_host','shell settings get global global_proxy_pac_url'):
            return 'null'
        elif cmd=='shell settings get global http_proxy':
            if self.mode=='disconnect' and self.link:raise sim.CaptureError('gone')
            return self.proxy
        elif cmd.startswith('shell settings put global http_proxy '):
            self.proxy=args[-1]
            if self.proxy!=':0':
                if self.mode=='ok':addon.response(flow)
                if self.mode=='cancel':imp.request('stop',data)
                if self.mode in ('client','server'):
                    server=SimpleNamespace(sni=None,address=(req.host,443))
                    tls=SimpleNamespace(conn=SimpleNamespace(sni=None),context=SimpleNamespace(server=server))
                    (addon.tls_failed_client if self.mode=='client' else addon.tls_failed_server)(tls)
                if self.mode=='timeout':imp.last-=200
                if self.mode=='other':
                    self.proxy='user-proxy:8080'
                    imp.request('stop',data)
        elif cmd=='shell settings delete global http_proxy':self.proxy='null'
        elif cmd.startswith('reverse --no-rebind '):self.link=args[-1]
        elif cmd=='reverse --list':return f'local {self.link} {self.link}'
        elif cmd.startswith('reverse --remove '):
            assert args[-1]==self.link
            self.link=''
        else:raise AssertionError(cmd)
        return ''

@contextmanager
def session(home,folder):
    addon.folder=folder
    (folder/'ready').touch()
    yield SimpleNamespace(poll=lambda:None),44556
(sim.ROOT/'tmp').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=sim.ROOT/'tmp') as tmp:
    home=Path(tmp)
    imp=sim.Importer(home)
    adb=MockADB()
    with patch.dict(os.environ, APPDATA=tmp), patch.object(sim,'adb',side_effect=AssertionError):
        capture=home/'Reqable'/'capture'
        capture.mkdir(parents=True)
        previous=capture/'100-4-5-res-extract-body.reqable'
        previous.write_bytes(raw)
        assert imp.request('recent',data)['snapshot']==clean
        watch=reqable.Watch(home)
        assert not watch.poll() and not watch.poll()
        (capture/'105-4-6-req_raw-body.reqable').write_bytes(raw)
        (capture/'106-4-7-res-extract-body.reqable').write_bytes(b'{"unrelated":true}')
        changed=json.dumps(dict(login,cache=dict(login['cache'],serverTime=1790000000)),separators=(',',':')).encode()
        encoded=quote_from_bytes(base64.b64encode(changed),safe='').encode()
        current=capture/'110-4-8-res-extract-body.reqable'
        current.write_bytes(encoded[:120])
        assert not watch.poll() and not watch.poll()
        current.write_bytes(encoded)
        assert not watch.poll()
        with patch.object(reqable,'read_snapshot',side_effect=PermissionError):
            assert not watch.poll()
        assert watch.poll()==addon.decode(changed)
        assert not watch.poll()
        current.unlink()
        previous.unlink()
        exports=home/'Chaldea'
        exports.mkdir()
        stats=dict(rows,userSvtCollection=[dict(svtId=503000,status=2,totalGetNum=3)])
        stats_only=dict(login,cache=dict(replaced=stats))
        (exports/'topLogin-123.json').write_text(json.dumps(stats_only),encoding='utf8')
        assert not reqable.latest(reqable.sources(home))
        (exports/'topLogin-reqable-full.json').write_bytes(raw)
        assert imp.request('recent',data)['snapshot']==clean
        with patch.object(imp.cancel,'wait',side_effect=lambda delay:imp.request('stop',data)):
            try:imp.request('reqable',data)
            except sim.CaptureError as exc:assert '停止' in str(exc)
            else:raise AssertionError('wait did not stop')
        assert not imp.lock.locked()
    if '--component' in sys.argv:
        folder=home/'job'
        folder.mkdir()
        with sim.debug_session(home,folder) as (p,port):
            for _ in range(160):
                if (folder/'ready').exists():break
                assert p.poll() is None
                time.sleep(.2)
            assert (folder/'ready').exists()
        assert p.poll()==0
    else:
        (home/'debug-ca').mkdir()
        (home/'debug-ca'/'mitmproxy-ca-cert.cer').touch()
    with patch.object(sim,'adb',adb),patch.object(sim,'debug_session',session):
        assert imp.request('devices',{})['devices']==[device,'127.0.0.1:5557']
        assert imp.request('prepare',data)['prepared']
        for old in ('null',':0'):
            adb.proxy=old
            assert imp.request('capture',data)['snapshot']==clean
            assert not adb.link and adb.proxy==old and sim.previous(home) is None
        for mode in ('cancel','timeout','client','server','other','disconnect'):
            adb.mode=mode
            adb.proxy='null'
            try:imp.request('capture',data)
            except sim.CaptureError as exc:
                if mode=='client':assert '游戏与助手' in str(exc)
                if mode=='server':assert '助手与国服' in str(exc)
            else:raise AssertionError(mode)
            if mode=='disconnect':
                assert sim.previous(home)
                adb.mode='ok'
                imp.request('restore',{})
            assert not adb.link and sim.previous(home) is None
            assert adb.proxy==('user-proxy:8080' if mode=='other' else 'null')
        adb.proxy='user-proxy:8080'
        try:imp.request('capture',data)
        except sim.CaptureError:pass
        else:raise AssertionError('overrode proxy')
        assert adb.proxy=='user-proxy:8080' and not adb.link
print('PASS: Reqable new/previous/partial responses, CN filters, privacy, cancel, timeout, existing proxy and recovery')
